/**
 * FoxHub Per-App Optimizer — WhatsApp Web
 */

export function initOptimizer() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(() => {});
    }
  } catch (_) {}

  let rafScheduled = false;
  const syncWhatsAppLayoutRoles = () => {
    rafScheduled = false;
    try {
      const sideEl = document.getElementById('side');
      if (!sideEl) return;
      const twoEl =
        sideEl.closest('.two') ||
        document.querySelector('.two') ||
        (sideEl.parentElement && sideEl.parentElement.parentElement);
      if (!twoEl) return;
      const mainEl = document.getElementById('main');

      const ACTIVE_DRAWER_SEL =
        '[data-icon="back"], [data-icon="x"], [data-icon="x-viewer"], [data-icon*="close" i], [data-icon*="send" i], ' +
        '[aria-label*="Back" i], [aria-label*="Close" i], [aria-label*="Cancel" i], [aria-label*="Send" i], ' +
        '[aria-label*="Add file" i], [aria-label*="caption" i], [aria-label*="Remove" i], ' +
        '[role="textbox"], [contenteditable="true"], [role="dialog"], input:not([type="file"]):not([type="hidden"]), ' +
        'canvas, video, img[src^="blob:"], img[src^="data:"], [data-animate-media-editor]';

      const MEDIA_CUE_SEL =
        'canvas, video, img[src^="blob:"], img[src^="data:"], [data-animate-media-editor], ' +
        '[aria-label*="Add file" i], [aria-label*="Add a caption" i], [aria-label*="Type a caption" i], [data-icon*="crop" i], [data-icon*="sticker" i], [data-tab="10"]';

      const MEDIA_SEND_SEL = '[data-icon*="send" i], [aria-label="Send" i], button[aria-label*="Send" i]';

      const children = Array.from(twoEl.children);
      let hasInMainMediaEditor = false;
      for (let i = 0; i < children.length; i++) {
        const ch = children[i];
        ch.removeAttribute('data-pm-wa-media-editor');
        if (ch.tagName === 'HEADER') {
          ch.setAttribute('data-pm-wa-role', 'icon-rail');
        } else if (ch === sideEl || ch.contains(sideEl)) {
          ch.setAttribute('data-pm-wa-role', 'side-col');
        } else if (mainEl && (ch === mainEl || ch.contains(mainEl))) {
          ch.setAttribute('data-pm-wa-role', 'main-col');
          // Detect Media Preview / Image Editor mounted as a sibling of #main inside main-col, or as a non-footer overlay inside #main
          const sendNodes = ch.querySelectorAll(MEDIA_SEND_SEL);
          for (let s = 0; s < sendNodes.length; s++) {
            const sn = sendNodes[s];
            if (sn.closest && sn.closest('#main footer, [role="application"], [role="row"]')) continue;
            const isSiblingOfMain = ch !== mainEl && !mainEl.contains(sn);
            const hostOverlay =
              (sn.closest && sn.closest('[data-animate-media-editor], [role="dialog"]')) ||
              (isSiblingOfMain ? ch : null) ||
              (sn.closest && sn.closest('#main > div:not(:has(footer)):not(:has([role="application"]))'));
            if (
              hostOverlay &&
              (hostOverlay.querySelector(
                '[data-animate-media-editor], [data-tab="10"], [aria-label*="Add a caption" i], [aria-label*="Type a caption" i], [aria-label*="Add file" i], [data-icon*="crop" i], [aria-label*="Crop" i]'
              ) ||
                (isSiblingOfMain && hostOverlay.querySelector(MEDIA_CUE_SEL)))
            ) {
              hasInMainMediaEditor = true;
              ch.setAttribute('data-pm-wa-media-editor', '1');
              break;
            }
          }
        } else {
          const hasExplicitDrawer = Boolean(ch.querySelector(ACTIVE_DRAWER_SEL));
          const hasOpenChatOverlay = Boolean(
            mainEl &&
              (ch.querySelector('button, [role="button"]') ||
                ((ch.textContent || '').trim().length > 0 && ch.querySelector('*')))
          );
          if (hasExplicitDrawer || hasOpenChatOverlay) {
            ch.setAttribute('data-pm-wa-role', 'drawer-col');
            if (ch.querySelector(MEDIA_SEND_SEL) && ch.querySelector(MEDIA_CUE_SEL)) {
              ch.setAttribute('data-pm-wa-media-editor', '1');
            }
          } else {
            ch.setAttribute('data-pm-wa-role', 'empty-placeholder');
          }
        }
      }

      if (document.documentElement) {
        if (hasInMainMediaEditor) {
          document.documentElement.setAttribute('data-pm-wa-media-open', '1');
        } else {
          document.documentElement.removeAttribute('data-pm-wa-media-open');
        }
      }

      // Mark intermediate wrappers strictly between .two child and #side / #main so nested flex/width constraints never shrink them
      const markChain = (leaf, roleAttr) => {
        if (!leaf) return;
        let cur = leaf.parentElement;
        while (cur && cur !== twoEl && cur !== document.body) {
          if (cur.parentElement !== twoEl) {
            cur.setAttribute('data-pm-wa-inner', roleAttr);
          }
          cur = cur.parentElement;
        }
      };
      markChain(sideEl, 'side');
      if (mainEl) markChain(mainEl, 'main');
    } catch (_) {}
  };

  const scheduleRoleSync = () => {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(syncWhatsAppLayoutRoles);
  };

  try {
    if (typeof MutationObserver === 'function') {
      const rootObs = new MutationObserver(scheduleRoleSync);
      const startObs = () => {
        const target = document.getElementById('app') || document.body || document.documentElement;
        if (target) {
          rootObs.observe(target, { childList: true, subtree: true });
          syncWhatsAppLayoutRoles();
        }
      };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startObs, { once: true });
      } else {
        startObs();
      }
    }
  } catch (_) {}

  return {
    appId: 'whatsapp',
    disablePageMemory: true,
    disableSmartInvert: true,

    syncDomState() {
      syncWhatsAppLayoutRoles();
    },

    onPeriodicCheck() {
      syncWhatsAppLayoutRoles();
    },

    getFitWidthFloor() {
      return 620;
    },

    syncDarkDom(enableDark) {
      const docEl = document.documentElement;
      if (!docEl) return;
      if (enableDark) {
        if (!docEl.classList.contains('dark') && !(document.body && document.body.classList.contains('dark'))) {
          docEl.dataset.pmAddedWaDark = '1';
        }
        if (!docEl.classList.contains('dark')) docEl.classList.add('dark');
        if (document.body && !document.body.classList.contains('dark')) document.body.classList.add('dark');
      } else if (docEl.dataset.pmAddedWaDark === '1') {
        delete docEl.dataset.pmAddedWaDark;
        docEl.classList.remove('dark');
        if (document.body) document.body.classList.remove('dark');
      }
    },

    getAppThemeCss() {
      return `
        html, body, body.dark {
          background-color: #000000 !important;
          --app-background: #000000 !important;
          --background-default: #000000 !important;
          --background-default-hover: #0F0F15 !important;
          --panel-header-background: #0A0A0F !important;
          --search-input-container-background: #0A0A0F !important;
          --search-input-background: #14141D !important;
          --compose-input-background: #14141D !important;
          --rich-text-panel-background: #0A0A0F !important;
          --incoming-background: #14141E !important;
          --primary-strong: #FFFFFF !important;
          --secondary: #B4B8C4 !important;
        }
      `;
    },

    detectUnread() {
      const badges = document.querySelectorAll('span[data-testid="icon-unread-count"], [aria-label*="unread message" i]');
      let domSum = 0;
      badges.forEach((b) => {
        const n = parseInt((b.textContent || '').trim(), 10);
        if (!isNaN(n) && n > 0) domSum += n;
      });
      return { unreadCount: domSum, hasUnread: domSum > 0 };
    },

    isVisuallyPainted() {
      return Boolean(document.querySelector('#app > div, #side, #main, canvas, [data-ref]'));
    },

    findNavEl() {
      return document.querySelector('button[aria-label="Chats" i], [data-icon="chat"]');
    }
  };
}
