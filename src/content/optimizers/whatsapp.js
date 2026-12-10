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
  let waTabMainFocused = false;
  let lastNonSideMainKey = '';
  let lastClickedNonChatsRail = false;

  const isChatsRailButton = (btn, headerEl) => {
    if (!btn) return true;
    if (btn.getAttribute('data-navbar-item-index') === '0') return true;
    const hdr = headerEl || (btn.closest && btn.closest('.two > header, .two > [data-pm-wa-role="icon-rail"]'));
    if (hdr) {
      const firstBtn = hdr.querySelector('button, [role="button"]');
      if (firstBtn && btn === firstBtn) return true;
    }
    if (btn.querySelector('[data-icon*="chat" i], [data-testid*="chat" i]')) return true;
    const lbl = (btn.getAttribute('aria-label') || '').trim();
    return /^chats?\b/i.test(lbl);
  };

  const readMainHeaderKey = (mainEl) => {
    if (!mainEl) return '';
    const hdr = mainEl.querySelector(':scope > header, header');
    return ((hdr && hdr.textContent) || '').trim().slice(0, 80);
  };

  const isChatsListContainer = (el) => {
    if (!el || !el.querySelector) return false;
    if (el.querySelector('[data-icon*="wa-wordmark" i], [aria-label="New list" i]')) {
      return true;
    }
    if (el.querySelector('[aria-label="New chat" i]') && el.querySelector('[aria-label="Menu" i]')) {
      return true;
    }
    const headings = el.querySelectorAll('h1, h2');
    for (let i = 0; i < headings.length && i < 6; i++) {
      if (/wa-wordmark/i.test((headings[i].textContent || '').trim())) return true;
    }
    return false;
  };

  document.addEventListener(
    'click',
    (ev) => {
      const t = ev.target;
      if (!t || !t.closest) return;
      const railHdr = t.closest('.two > header, .two > [data-pm-wa-role="icon-rail"]');
      if (railHdr) {
        const clickedBtn = t.closest('button, [role="button"]');
        if (clickedBtn) {
          lastClickedNonChatsRail = !isChatsRailButton(clickedBtn, railHdr);
        }
        waTabMainFocused = false;
        lastNonSideMainKey = readMainHeaderKey(document.getElementById('main'));
        scheduleRoleSync();
        setTimeout(scheduleRoleSync, 140);
        setTimeout(scheduleRoleSync, 360);
        return;
      }
      if (t.closest('.two > [data-pm-wa-role="tab-panel-col"] [role="listitem"], .two > [data-pm-wa-role="tab-panel-col"] [role="row"], .two > [data-pm-wa-role="tab-panel-col"] [role="button"]')) {
        lastNonSideMainKey = readMainHeaderKey(document.getElementById('main'));
        setTimeout(() => {
          const curMain = document.getElementById('main');
          const curKey = readMainHeaderKey(curMain);
          if (curMain && !document.getElementById('side') && curKey && curKey !== lastNonSideMainKey) {
            waTabMainFocused = true;
            lastNonSideMainKey = curKey;
            scheduleRoleSync();
          }
        }, 160);
      }
    },
    true
  );

  const syncWhatsAppLayoutRoles = () => {
    rafScheduled = false;
    try {
      const rootEl = document.documentElement;
      const sideEl = document.getElementById('side');
      const twoEl =
        (sideEl && sideEl.closest('.two')) ||
        document.querySelector('.two') ||
        (sideEl && sideEl.parentElement && sideEl.parentElement.parentElement);
      const hasRailHeader = Boolean(twoEl && twoEl.querySelector(':scope > header'));
      if (!twoEl || (!sideEl && !hasRailHeader)) {
        if (rootEl) {
          rootEl.removeAttribute('data-pm-wa-app');
          rootEl.removeAttribute('data-pm-wa-tab-main');
          rootEl.removeAttribute('data-pm-wa-nonchat-side');
          rootEl.removeAttribute('data-pm-wa-nonchat-external');
          rootEl.removeAttribute('data-pm-wa-media-open');
        }
        return;
      }
      if (rootEl) rootEl.setAttribute('data-pm-wa-app', '1');
      const mainEl = document.getElementById('main');
      if (sideEl || !mainEl) {
        waTabMainFocused = false;
      }
      if (rootEl) {
        if (!sideEl && mainEl && waTabMainFocused) {
          rootEl.setAttribute('data-pm-wa-tab-main', '1');
        } else {
          rootEl.removeAttribute('data-pm-wa-tab-main');
        }
      }

      const ACTIVE_DRAWER_SEL =
        '[data-icon="back"], [data-icon="x"], [data-icon="x-viewer"], [data-icon*="close" i], [data-icon*="send" i], ' +
        '[aria-label*="Back" i], [aria-label*="Close" i], [aria-label*="Cancel" i], [aria-label*="Send" i], ' +
        '[aria-label*="Add file" i], [aria-label*="caption" i], [aria-label*="Remove" i], ' +
        '[role="textbox"], [contenteditable="true"], [role="dialog"], input:not([type="file"]):not([type="hidden"]), ' +
        'canvas, video, img[src^="blob:"], img[src^="data:"], [data-animate-media-editor]';

      const MEDIA_CUE_SEL =
        'canvas, video, img[src^="blob:"], img[src^="data:"], [data-animate-media-editor], ' +
        '[data-testid="media-caption-input-container"], [data-testid="btn-close"], [data-tab="10"], ' +
        '[aria-label*="Add file" i], [aria-label*="Add a caption" i], [aria-label*="Type a caption" i], ' +
        '[aria-label*="Crop" i], [aria-label*="Undo" i], [aria-label*="Draw" i], ' +
        '[data-icon*="crop" i], [data-icon*="undo" i], [data-icon*="redo" i], [data-icon*="draw" i], ' +
        '[data-icon*="pen" i], [data-icon*="sticker" i], [data-icon*="blur" i], [data-icon*="mosaic" i], ' +
        '[data-icon*="hd" i], [data-icon*="view-once" i], [data-icon*="plus" i]';

      const MEDIA_SEND_SEL =
        '[data-icon*="send" i], [data-testid="wds-ic-send-filled"], [data-testid="media-editor-send-button"], ' +
        '[data-testid="send"], [aria-label="Send" i], button[aria-label*="Send" i], [role="button"][aria-label*="Send" i]';

      const HARD_MEDIA_CUE_SEL =
        'canvas, video, img[src^="blob:"], img[src^="data:"], [data-animate-media-editor], ' +
        '[data-testid="media-caption-input-container"], [data-tab="10"], ' +
        '[aria-label*="Add a caption" i], [aria-label*="Type a caption" i], [aria-label*="Add file" i], ' +
        '[data-icon*="crop" i], [data-icon*="undo" i], [data-icon*="draw" i], [aria-label*="Crop" i]';

      const appRoot = document.getElementById('app') || document.body;
      const mainHeader = mainEl ? mainEl.querySelector(':scope > header') : null;
      const mainFooter = mainEl ? mainEl.querySelector(':scope > footer, footer') : null;
      const mainMsgList = mainEl ? mainEl.querySelector('[role="application"], [data-testid="conversation-panel-messages"]') : null;

      // Clear stale media-editor breakout tags before scanning
      document.querySelectorAll('[data-pm-wa-media-pane="1"]').forEach((el) => el.removeAttribute('data-pm-wa-media-pane'));
      document.querySelectorAll('[data-pm-wa-media-ancestor="1"]').forEach((el) => el.removeAttribute('data-pm-wa-media-ancestor'));

      const findMediaEditorPane = () => {
        if (!appRoot) return null;
        const seeds = Array.from(
          appRoot.querySelectorAll(`[data-testid="media-caption-input-container"], ${MEDIA_SEND_SEL}`)
        );
        for (let s = 0; s < seeds.length; s++) {
          const seed = seeds[s];
          if (!seed || !seed.closest) continue;
          if (seed.closest('#main footer, [role="application"], [role="row"], [data-id], #side')) continue;
          const dlg = seed.closest('[role="dialog"]');
          if (dlg && dlg.querySelector('[role="checkbox"], [role="listitem"]') && !dlg.querySelector(HARD_MEDIA_CUE_SEL)) {
            continue;
          }
          let cur = seed.parentElement;
          let best = null;
          while (cur && cur !== mainEl && cur !== twoEl && cur !== sideEl && cur !== appRoot && cur !== document.body) {
            if (
              (mainEl && cur.contains(mainEl)) ||
              (sideEl && cur.contains(sideEl)) ||
              (mainHeader && cur.contains(mainHeader)) ||
              (mainFooter && cur.contains(mainFooter)) ||
              (mainMsgList && cur.contains(mainMsgList))
            ) {
              break;
            }
            if (cur.tagName === 'DIV' && cur.querySelector(MEDIA_CUE_SEL)) {
              best = cur;
            }
            cur = cur.parentElement;
          }
          if (best && (best.querySelector(HARD_MEDIA_CUE_SEL) || (best.querySelector(MEDIA_SEND_SEL) && best.querySelector('[aria-label*="Close" i], [aria-label*="Cancel" i], [data-icon="x"], [data-icon="x-viewer"], [data-testid="btn-close"]')))) {
            return best;
          }
        }
        return null;
      };

      const PANEL_INTERACTIVE_SEL =
        '[role="list"], [role="grid"], [role="listitem"], [role="row"], [role="textbox"], [contenteditable="true"], ' +
        '[role="dialog"], [role="tablist"], [data-icon="back"], [data-icon="x"], [data-icon="x-viewer"], ' +
        '[data-icon*="close" i], [data-icon*="send" i], [aria-label*="Back" i], [aria-label*="Close" i], ' +
        '[aria-label*="Send" i], canvas, video, input:not([type="file"]):not([type="hidden"])';

      const ACTIVE_DETAIL_SEL =
        '[data-icon="back"], [data-icon="x"], [data-icon="x-viewer"], [data-icon*="close" i], ' +
        '[data-icon*="send" i], [aria-label*="Back" i], [aria-label*="Close" i], [aria-label*="Send" i], ' +
        '[role="textbox"], [contenteditable="true"], [role="dialog"], canvas, video';

      const INTRO_SPLASH_RE =
        /end-to-end encrypted|download whatsapp|whatsapp for windows|whatsapp for mac|click on a contact|send and receive messages without keeping your phone/i;

      const hasVisibleNodeContent = (el) => {
        if (!el) return false;
        if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
        if (el.style && (el.style.display === 'none' || el.style.visibility === 'hidden')) return false;
        if (el.querySelector(ACTIVE_DRAWER_SEL)) return true;
        if (el.querySelector('h1, h2, h3, [role="list"], [role="grid"], [role="listitem"], button, [role="button"], a[href], img')) {
          return true;
        }
        return (el.textContent || '').trim().length > 0 && Boolean(el.querySelector('*'));
      };

      const isIntroSplash = (el) => {
        if (!el) return true;
        if (el.querySelector(PANEL_INTERACTIVE_SEL)) return false;
        const txt = (el.textContent || '').trim();
        if (INTRO_SPLASH_RE.test(txt)) return true;
        if (mainEl && txt.length > 0 && Boolean(el.querySelector('*'))) return false;
        return !el.querySelector('button, [role="button"], h1, h2, h3, a[href]');
      };

      document.querySelectorAll('[data-pm-wa-inner]').forEach((el) => el.removeAttribute('data-pm-wa-inner'));
      const children = Array.from(twoEl.children);
      for (let i = 0; i < children.length; i++) {
        children[i].removeAttribute('data-pm-wa-media-editor');
        children[i].removeAttribute('data-pm-wa-role');
      }

      const railHeaderEl = twoEl.querySelector(':scope > header');
      const activeRailBtn = railHeaderEl
        ? railHeaderEl.querySelector('[aria-pressed="true"], [aria-selected="true"], [data-active="true"]')
        : null;
      const nonChatsTabRequested = activeRailBtn
        ? !isChatsRailButton(activeRailBtn, railHeaderEl)
        : lastClickedNonChatsRail;
      if (activeRailBtn && isChatsRailButton(activeRailBtn, railHeaderEl)) {
        lastClickedNonChatsRail = false;
      }

      const TAB_PANEL_CUE_SEL =
        'h1, h2, h3, [role="list"], [role="grid"], [role="listitem"], [role="row"], [role="tablist"], [data-icon*="call" i], [aria-label*="call" i]';

      if (sideEl) {
        const sideChildIndices = [];
        for (let i = 0; i < children.length; i++) {
          if (children[i].id === 'side' || children[i].querySelector('[id="side"]')) {
            sideChildIndices.push(i);
          }
        }
        let sideIdx = sideChildIndices.length > 0 ? sideChildIndices[0] : -1;
        if (sideChildIndices.length > 1) {
          const preferredIdx = sideChildIndices.find((idx) =>
            nonChatsTabRequested ? !isChatsListContainer(children[idx]) : isChatsListContainer(children[idx])
          );
          if (preferredIdx !== undefined) sideIdx = preferredIdx;
        }
        const sideColEl = sideIdx >= 0 ? children[sideIdx] : null;
        // WhatsApp Web's Calls tab mounts its own id="side" (and may reuse #pane-side) while keeping
        // the inactive Chats column (wa-wordmark / duplicate id="side") mounted right after it.
        const otherChatsSibling = children.some((ch, i) => i !== sideIdx && isChatsListContainer(ch));
        const sideIsNonChatsTab = Boolean(
          nonChatsTabRequested &&
            sideColEl &&
            !isChatsListContainer(sideColEl) &&
            (otherChatsSibling || sideChildIndices.length > 1 || !sideColEl.querySelector('#pane-side'))
        );
        if (rootEl) {
          if (sideIsNonChatsTab) {
            rootEl.setAttribute('data-pm-wa-nonchat-side', '1');
            rootEl.removeAttribute('data-pm-wa-nonchat-external');
          } else {
            rootEl.removeAttribute('data-pm-wa-nonchat-side');
          }
        }
        let hasLeftDrawer = false;
        let hasAnyDrawer = false;
        const fallbackCandidates = [];
        for (let i = 0; i < children.length; i++) {
          const ch = children[i];
          if (ch.tagName === 'HEADER') {
            ch.setAttribute('data-pm-wa-role', 'icon-rail');
          } else if (i === sideIdx) {
            ch.setAttribute('data-pm-wa-role', sideIsNonChatsTab ? 'tab-panel-col' : 'side-col');
          } else if (mainEl && (ch === mainEl || ch.contains(mainEl))) {
            ch.setAttribute('data-pm-wa-role', 'main-col');
          } else if (sideIsNonChatsTab && isChatsListContainer(ch)) {
            ch.setAttribute('data-pm-wa-role', 'empty-placeholder');
          } else {
            const isLeftSlot = sideIdx >= 0 && i < sideIdx;
            const hasExplicitDrawer = Boolean(ch.querySelector(ACTIVE_DRAWER_SEL));
            const hasTabCue = Boolean(ch.querySelector(TAB_PANEL_CUE_SEL));
            const hasContent = hasVisibleNodeContent(ch);
            const splash = isIntroSplash(ch);
            if (hasContent) fallbackCandidates.push({ ch, hasExplicitDrawer, hasTabCue, splash, isLeftSlot });
            if (isLeftSlot && hasContent) {
              hasLeftDrawer = true;
              hasAnyDrawer = true;
              ch.setAttribute('data-pm-wa-role', 'drawer-col');
              if (ch.querySelector(MEDIA_SEND_SEL) && ch.querySelector(MEDIA_CUE_SEL)) {
                ch.setAttribute('data-pm-wa-media-editor', '1');
              }
            } else if (!isLeftSlot && !splash && (hasExplicitDrawer || hasTabCue || (mainEl && hasContent))) {
              if ((hasLeftDrawer || sideIsNonChatsTab) && !ch.querySelector(ACTIVE_DETAIL_SEL)) {
                ch.setAttribute('data-pm-wa-role', 'empty-placeholder');
              } else {
                hasAnyDrawer = true;
                ch.setAttribute('data-pm-wa-role', 'drawer-col');
                if (ch.querySelector(MEDIA_SEND_SEL) && ch.querySelector(MEDIA_CUE_SEL)) {
                  ch.setAttribute('data-pm-wa-media-editor', '1');
                }
              }
            } else {
              ch.setAttribute('data-pm-wa-role', 'empty-placeholder');
            }
          }
        }
        if (nonChatsTabRequested && !sideIsNonChatsTab && !hasAnyDrawer && fallbackCandidates.length > 0) {
          fallbackCandidates.sort((a, b) => {
            const score = (x) =>
              (x.hasExplicitDrawer ? 8 : 0) +
              (x.hasTabCue ? 4 : 0) +
              (!x.splash ? 2 : 0) +
              (x.isLeftSlot ? 1 : 0);
            return score(b) - score(a);
          });
          const bestTab = fallbackCandidates[0].ch;
          bestTab.setAttribute('data-pm-wa-role', 'drawer-col');
          hasAnyDrawer = true;
        }
        if (rootEl && !sideIsNonChatsTab) {
          if (nonChatsTabRequested && !hasAnyDrawer) {
            rootEl.setAttribute('data-pm-wa-nonchat-external', '1');
          } else {
            rootEl.removeAttribute('data-pm-wa-nonchat-external');
          }
        }
      } else {
        if (rootEl) {
          rootEl.removeAttribute('data-pm-wa-nonchat-side');
          rootEl.removeAttribute('data-pm-wa-nonchat-external');
        }
        // Non-Chats top-level tab (Calls, Status, Channels, Communities, Meta AI, Settings, Profile)
        let assignedTabPanel = false;
        for (let i = 0; i < children.length; i++) {
          const ch = children[i];
          if (ch.tagName === 'HEADER') {
            ch.setAttribute('data-pm-wa-role', 'icon-rail');
          } else if (mainEl && (ch === mainEl || ch.contains(mainEl))) {
            ch.setAttribute('data-pm-wa-role', 'main-col');
          } else if (hasVisibleNodeContent(ch)) {
            if (!assignedTabPanel) {
              assignedTabPanel = true;
              ch.setAttribute('data-pm-wa-role', 'tab-panel-col');
            } else if (!isIntroSplash(ch) && ch.querySelector(ACTIVE_DETAIL_SEL)) {
              ch.setAttribute('data-pm-wa-role', 'tab-detail-col');
            } else {
              ch.setAttribute('data-pm-wa-role', 'empty-placeholder');
            }
            if (ch.querySelector(MEDIA_SEND_SEL) && ch.querySelector(MEDIA_CUE_SEL)) {
              ch.setAttribute('data-pm-wa-media-editor', '1');
            }
          } else {
            ch.setAttribute('data-pm-wa-role', 'empty-placeholder');
          }
        }
      }

      const mediaPane = findMediaEditorPane();
      if (mediaPane) {
        mediaPane.setAttribute('data-pm-wa-media-pane', '1');
        let anc = mediaPane.parentElement;
        while (anc && anc !== document.body && anc !== document.documentElement) {
          anc.setAttribute('data-pm-wa-media-ancestor', '1');
          anc = anc.parentElement;
        }
        if (document.documentElement) {
          document.documentElement.setAttribute('data-pm-wa-media-open', '1');
        }
      } else if (document.documentElement) {
        document.documentElement.removeAttribute('data-pm-wa-media-open');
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
          rootObs.observe(target, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['aria-pressed', 'aria-selected', 'data-active', 'aria-hidden', 'hidden']
          });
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
