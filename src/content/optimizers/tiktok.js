/**
 * FoxHub Per-App Optimizer — TikTok
 */

export function initOptimizer(ctx) {
  if (typeof browser !== 'undefined' && browser.runtime && browser.runtime.sendMessage) {
    let lastSyncedCookieStr = '';
    const syncLiveTikTokCookies = () => {
      try {
        const raw = document.cookie || '';
        if (raw && raw !== lastSyncedCookieStr) {
          lastSyncedCookieStr = raw;
          browser.runtime
            .sendMessage({
              type: 'PM_SYNC_LIVE_FRAME_COOKIES',
              origin: 'https://www.tiktok.com',
              cookieStr: raw
            })
            .catch(() => {});
        }
      } catch (_) {}
    };
    syncLiveTikTokCookies();
    window.addEventListener('pointerup', () => setTimeout(syncLiveTikTokCookies, 80), { capture: true, passive: true });
    document.addEventListener('visibilitychange', syncLiveTikTokCookies, { passive: true });
  }

  function resolveOwnProfileUrl() {
    try {
      const rehydEl = document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__');
      if (rehydEl && rehydEl.textContent) {
        const parsed = JSON.parse(rehydEl.textContent);
        const appCtx = parsed && parsed.__DEFAULT_SCOPE__ && parsed.__DEFAULT_SCOPE__['webapp.app-context'];
        const uniqueId = appCtx && appCtx.user && appCtx.user.uniqueId;
        if (uniqueId && typeof uniqueId === 'string') {
          const fullUrl = `https://www.tiktok.com/@${uniqueId}`;
          try { window.localStorage.setItem('pm_tiktok_own_profile_v2', fullUrl); } catch (_) {}
          return fullUrl;
        }
      }
      const sigiEl = document.getElementById('SIGI_STATE');
      if (sigiEl && sigiEl.textContent) {
        const parsed = JSON.parse(sigiEl.textContent);
        const uniqueId = parsed?.AppContext?.appContext?.user?.uniqueId;
        if (uniqueId && typeof uniqueId === 'string') {
          const fullUrl = `https://www.tiktok.com/@${uniqueId}`;
          try { window.localStorage.setItem('pm_tiktok_own_profile_v2', fullUrl); } catch (_) {}
          return fullUrl;
        }
      }
      const profE2e = document.querySelector('[data-e2e="nav-profile"]');
      const navProf =
        profE2e &&
        (profE2e.tagName === 'A' ? profE2e : profE2e.closest('a[href]') || profE2e.querySelector('a[href]'));
      if (navProf) {
        const href = navProf.getAttribute('href') || navProf.href || '';
        if (href && href.includes('/@')) {
          const fullUrl = new URL(href, window.location.origin).href;
          try { window.localStorage.setItem('pm_tiktok_own_profile_v2', fullUrl); } catch (_) {}
          return fullUrl;
        }
      }
      const cached = window.localStorage.getItem('pm_tiktok_own_profile_v2');
      if (cached && cached.includes('tiktok.com/@')) return cached;
    } catch (_) {}
    return '';
  }

  function findNavEl(cleanTarget, iconType) {
    if (cleanTarget === '/' || cleanTarget === '/foryou' || iconType === 'home') {
      return document.querySelector('[data-e2e="nav-foryou"], a[href="/foryou"], [data-e2e="nav-side"] a[href="/"]');
    }
    if (cleanTarget.startsWith('/explore') || iconType === 'explore') {
      return document.querySelector('[data-e2e="nav-explore"], a[href="/explore"], a[href^="/explore?"]');
    }
    if (cleanTarget.startsWith('/following') || iconType === 'users') {
      return document.querySelector('[data-e2e="nav-following"], a[href="/following"], a[href^="/following?"]');
    }
    if (cleanTarget.startsWith('/messages') || iconType === 'messages') {
      return document.querySelector('a[href="/messages"], a[href^="/messages?"], [data-e2e="nav-messages"]');
    }
    if (iconType === 'profile' || cleanTarget.startsWith('/@') || cleanTarget.startsWith('/profile')) {
      return document.querySelector('[data-e2e="nav-profile"]');
    }
    return null;
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  let activeTtModalRoot = null;
  let activeTtVideoPane = null;
  let activeTtCommentsPane = null;
  let ttChatToggleBtn = null;
  let ttChatToggleLabel = null;
  let ttChatBackdrop = null;
  let ttChatSheetHeader = null;
  let ttChatSheetTitle = null;

  const createChatBubbleSvg = () => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z');
    svg.appendChild(path);
    return svg;
  };

  const createCloseSvg = () => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.4');
    svg.setAttribute('stroke-linecap', 'round');
    const l1 = document.createElementNS(SVG_NS, 'line');
    l1.setAttribute('x1', '18');
    l1.setAttribute('y1', '6');
    l1.setAttribute('x2', '6');
    l1.setAttribute('y2', '18');
    const l2 = document.createElementNS(SVG_NS, 'line');
    l2.setAttribute('x1', '6');
    l2.setAttribute('y1', '6');
    l2.setAttribute('x2', '18');
    l2.setAttribute('y2', '18');
    svg.appendChild(l1);
    svg.appendChild(l2);
    return svg;
  };

  const setTikTokCustomChatOpen = (open) => {
    const root = document.documentElement;
    if (!root) return;
    root.setAttribute('data-pm-tt-chat-anim', '1');
    if (open) {
      root.setAttribute('data-pm-tt-chat-open', '1');
    } else {
      root.removeAttribute('data-pm-tt-chat-open');
    }
    if (ttChatToggleBtn) {
      ttChatToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
  };

  const clearTikTokCustomChat = () => {
    const root = document.documentElement;
    if (root) {
      root.removeAttribute('data-pm-tt-custom-chat');
      root.removeAttribute('data-pm-tt-chat-open');
      root.removeAttribute('data-pm-tt-chat-anim');
      root.removeAttribute('data-pm-tt-chat-theme');
    }
    if (activeTtModalRoot) {
      activeTtModalRoot.removeAttribute('data-pm-tt-modal-root');
      activeTtModalRoot = null;
    }
    if (activeTtVideoPane) {
      activeTtVideoPane.removeAttribute('data-pm-tt-video-pane');
      activeTtVideoPane = null;
    }
    if (activeTtCommentsPane) {
      activeTtCommentsPane.removeAttribute('data-pm-tt-comments-pane');
      activeTtCommentsPane = null;
    }
    if (ttChatToggleBtn && ttChatToggleBtn.parentNode) ttChatToggleBtn.style.display = 'none';
    if (ttChatBackdrop && ttChatBackdrop.parentNode) ttChatBackdrop.style.display = 'none';
    if (ttChatSheetHeader && ttChatSheetHeader.parentNode) ttChatSheetHeader.style.display = 'none';
  };

  const detectCommentCountLabel = (commentsPane) => {
    if (!commentsPane) return 'Comments';
    try {
      const countEl = commentsPane.querySelector(
        '[data-e2e="browse-comment-count"], [data-e2e="comment-count"]'
      );
      if (countEl) {
        const raw = (countEl.textContent || '').trim();
        if (raw && /^[\d.,KMBkmb]+$/.test(raw)) return `Comments (${raw})`;
      }
      const nodes = commentsPane.querySelectorAll('div, span, p, button, h2, h3');
      for (let i = 0; i < nodes.length && i < 120; i++) {
        const el = nodes[i];
        if (el.childElementCount > 1) continue;
        const txt = (el.textContent || '').trim();
        const m = txt.match(/^Comments\s*\(([^)]{1,12})\)$/i);
        if (m) return `Comments (${m[1]})`;
      }
    } catch (_) {}
    return 'Comments';
  };

  const detectPaneTheme = (commentsPane) => {
    const root = document.documentElement;
    const pmTheme = root ? root.getAttribute('data-pm-social-theme') || '' : '';
    if (pmTheme === 'true-night' || pmTheme === 'midnight-oled') return 'dark';
    if (root && root.getAttribute('data-theme') === 'dark') return 'dark';
    if (commentsPane) {
      try {
        const bg = window.getComputedStyle(commentsPane).backgroundColor || '';
        const m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
        if (m && (m[4] === undefined || parseFloat(m[4]) > 0.2)) {
          const lum = (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
          return lum < 0.45 ? 'dark' : 'light';
        }
      } catch (_) {}
    }
    return 'dark';
  };

  const ensureTikTokCustomChatUi = () => {
    if (!document.body) return;
    if (!ttChatBackdrop || !document.body.contains(ttChatBackdrop)) {
      ttChatBackdrop = document.createElement('div');
      ttChatBackdrop.id = 'pm-tt-chat-backdrop';
      ttChatBackdrop.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        setTikTokCustomChatOpen(false);
      });
      document.body.appendChild(ttChatBackdrop);
    }
    if (!ttChatSheetHeader || !document.body.contains(ttChatSheetHeader)) {
      ttChatSheetHeader = document.createElement('div');
      ttChatSheetHeader.id = 'pm-tt-chat-sheet-header';
      const pill = document.createElement('div');
      pill.className = 'pm-tt-sheet-pill';
      const row = document.createElement('div');
      row.className = 'pm-tt-sheet-row';
      ttChatSheetTitle = document.createElement('span');
      ttChatSheetTitle.className = 'pm-tt-sheet-title';
      ttChatSheetTitle.textContent = 'Comments';
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'pm-tt-sheet-close';
      closeBtn.setAttribute('aria-label', 'Close comments');
      closeBtn.appendChild(createCloseSvg());
      closeBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        setTikTokCustomChatOpen(false);
      });
      row.appendChild(ttChatSheetTitle);
      row.appendChild(closeBtn);
      ttChatSheetHeader.appendChild(pill);
      ttChatSheetHeader.appendChild(row);
      document.body.appendChild(ttChatSheetHeader);
    }
    if (!ttChatToggleBtn || !document.body.contains(ttChatToggleBtn)) {
      ttChatToggleBtn = document.createElement('button');
      ttChatToggleBtn.id = 'pm-tt-chat-toggle-btn';
      ttChatToggleBtn.type = 'button';
      ttChatToggleBtn.setAttribute('data-pm-tt-chat-toggle', '1');
      ttChatToggleBtn.setAttribute('aria-expanded', 'false');
      ttChatToggleBtn.title = 'Open comments';
      ttChatToggleBtn.appendChild(createChatBubbleSvg());
      ttChatToggleLabel = document.createElement('span');
      ttChatToggleLabel.textContent = 'Comments';
      ttChatToggleBtn.appendChild(ttChatToggleLabel);
      ttChatToggleBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
        const isOpen = document.documentElement?.getAttribute('data-pm-tt-chat-open') === '1';
        setTikTokCustomChatOpen(!isOpen);
      });
      document.body.appendChild(ttChatToggleBtn);
    }
  };

  const findTikTokDetailSplitPanes = () => {
    const path = window.location.pathname || '/';
    if (path.startsWith('/messages')) return null;
    if ((window.innerWidth || 420) > 820) return null;

    let commentAnchor = document.querySelector(
      '[data-e2e="comment-list"], [data-e2e="browse-comment-list"], [data-e2e="comment-input"], [data-e2e="comment-level-1"], [data-e2e="browse-username"], [data-e2e="browse-music"], [data-e2e="browse-video-desc"], [placeholder*="Add comment" i], [aria-label*="Add comment" i], div[class*="DivCommentListContainer"]'
    );
    if (!commentAnchor && (path.includes('/video/') || path.includes('/photo/'))) {
      const candidates = document.querySelectorAll('div, span, p, button, input');
      for (let i = 0; i < candidates.length && i < 240; i++) {
        const el = candidates[i];
        if (el.id && el.id.startsWith('pm-')) continue;
        if (el.childElementCount > 1) continue;
        const txt = (el.textContent || el.getAttribute?.('placeholder') || '').trim();
        if (/^(?:Comments\s*\(\d|Add comment)/i.test(txt)) {
          commentAnchor = el;
          break;
        }
      }
    }
    if (!commentAnchor) return null;

    const videos = Array.from(document.querySelectorAll('video'));
    let videoEl = document.querySelector('[data-e2e="browse-video"] video');
    if (!videoEl) {
      let bestArea = 0;
      let fallbackVid = null;
      for (let i = 0; i < videos.length; i++) {
        const v = videos[i];
        if (v.closest && v.closest('[data-e2e="recommend-list-item-container"]')) continue;
        if (!fallbackVid) fallbackVid = v;
        const r = v.getBoundingClientRect();
        const area = r.width * r.height;
        if (r.width >= 100 && r.height >= 120 && area > bestArea) {
          bestArea = area;
          videoEl = v;
        }
      }
      if (!videoEl) videoEl = fallbackVid;
    }
    if (!videoEl) {
      videoEl = document.querySelector('div[class*="DivVideoContainer"], [data-e2e="browse-video"], [data-e2e="browse-close"]');
    }
    if (!videoEl || videoEl.contains(commentAnchor) || commentAnchor.contains(videoEl)) return null;
    if (videoEl.closest && videoEl.closest('[data-e2e="recommend-list-item-container"]')) return null;

    const vAncestors = new Set();
    let cur = videoEl;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      vAncestors.add(cur);
      cur = cur.parentElement;
    }
    let modalRoot = null;
    cur = commentAnchor;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (vAncestors.has(cur)) {
        modalRoot = cur;
        break;
      }
      cur = cur.parentElement;
    }
    if (!modalRoot) return null;

    const directChildContaining = (parent, leaf) => {
      let n = leaf;
      while (n && n.parentElement && n.parentElement !== parent) {
        n = n.parentElement;
      }
      return n && n.parentElement === parent ? n : null;
    };
    const videoPane = directChildContaining(modalRoot, videoEl);
    const commentsPane = directChildContaining(modalRoot, commentAnchor);
    if (!videoPane || !commentsPane || videoPane === commentsPane) return null;
    if (videoPane.tagName === 'HEADER' || commentsPane.tagName === 'HEADER') return null;

    return { modalRoot, videoPane, commentsPane };
  };

  const syncTikTokDetailCustomChat = () => {
    try {
      const split = findTikTokDetailSplitPanes();
      if (!split) {
        if (activeTtModalRoot || document.documentElement?.hasAttribute('data-pm-tt-custom-chat')) {
          clearTikTokCustomChat();
        }
        return false;
      }
      const { modalRoot, videoPane, commentsPane } = split;
      if (activeTtModalRoot && activeTtModalRoot !== modalRoot) {
        activeTtModalRoot.removeAttribute('data-pm-tt-modal-root');
      }
      if (activeTtVideoPane && activeTtVideoPane !== videoPane) {
        activeTtVideoPane.removeAttribute('data-pm-tt-video-pane');
      }
      if (activeTtCommentsPane && activeTtCommentsPane !== commentsPane) {
        activeTtCommentsPane.removeAttribute('data-pm-tt-comments-pane');
      }
      activeTtModalRoot = modalRoot;
      activeTtVideoPane = videoPane;
      activeTtCommentsPane = commentsPane;

      modalRoot.setAttribute('data-pm-tt-modal-root', '1');
      videoPane.setAttribute('data-pm-tt-video-pane', '1');
      commentsPane.setAttribute('data-pm-tt-comments-pane', '1');
      if (document.documentElement) {
        document.documentElement.setAttribute('data-pm-tt-custom-chat', '1');
        document.documentElement.setAttribute('data-pm-tt-chat-theme', detectPaneTheme(commentsPane));
      }

      ensureTikTokCustomChatUi();
      const label = detectCommentCountLabel(commentsPane);
      const countMatch = label.match(/\(([^)]+)\)/);
      if (ttChatToggleLabel) {
        ttChatToggleLabel.textContent = countMatch ? countMatch[1] : 'Chat';
      }
      if (ttChatSheetTitle) {
        ttChatSheetTitle.textContent = label;
      }
      if (ttChatToggleBtn) ttChatToggleBtn.style.display = 'inline-flex';
      if (ttChatBackdrop) ttChatBackdrop.style.display = '';
      if (ttChatSheetHeader) ttChatSheetHeader.style.display = '';
      return true;
    } catch (_) {
      return false;
    }
  };

  window.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key === 'Escape' && document.documentElement?.getAttribute('data-pm-tt-chat-open') === '1') {
        ev.preventDefault();
        ev.stopPropagation();
        setTikTokCustomChatOpen(false);
      }
    },
    true
  );
  window.addEventListener('resize', () => syncTikTokDetailCustomChat(), { passive: true });
  setInterval(() => syncTikTokDetailCustomChat(), 450);

  return {
    appId: 'tiktok',
    disablePageMemory: true,
    disableSmartInvert: true,
    skipTitleUnread: true,

    syncDomState(pendingSpaTarget) {
      const root = document.documentElement;
      if (!root) return;
      const hasCustomSplit = syncTikTokDetailCustomChat();
      const path = window.location.pathname || '/';
      let ttView = 'feed';
      const isTikTokVideoDetail =
        hasCustomSplit ||
        path.includes('/video/') ||
        path.includes('/photo/') ||
        Boolean(document.querySelector('div[class*="DivBrowserModeContainer"]'));
      if (path.startsWith('/messages')) {
        ttView = 'messages';
      } else if (isTikTokVideoDetail) {
        ttView = 'video-detail';
      } else if (pendingSpaTarget && pendingSpaTarget.tiktokView) {
        ttView = pendingSpaTarget.tiktokView;
      } else if (path.startsWith('/explore')) {
        ttView = 'explore';
      } else if (path.startsWith('/@') || path.startsWith('/profile')) {
        ttView = 'profile';
      } else if (path.startsWith('/upload') || path.startsWith('/studio') || path.startsWith('/setting')) {
        ttView = 'other';
      }
      if (root.getAttribute('data-pm-tiktok-view') !== ttView) {
        root.setAttribute('data-pm-tiktok-view', ttView);
      }
    },

    onPeriodicCheck() {
      syncTikTokDetailCustomChat();
    },

    buildPendingSpaTarget(destPath, icon) {
      return {
        tiktokView: destPath.startsWith('/messages')
          ? 'messages'
          : destPath.startsWith('/explore')
          ? 'explore'
          : destPath.startsWith('/@') || destPath.startsWith('/profile') || icon === 'profile'
          ? 'profile'
          : 'feed'
      };
    },

    beforeSpaNavigate({ targetUrl, startPath, destPath, icon, label }, _ctx, helpers) {
      const isCurrentlyOnMessages = startPath.startsWith('/messages');
      const isTargetMessages = destPath.startsWith('/messages');
      if (isCurrentlyOnMessages !== isTargetMessages) {
        helpers.pauseActiveVideosSoftly();
        ctx.notifyParent('PM_FRAME_NAV_START', { title: label ? `Opening ${label}…` : undefined });
        if (destPath === '/profile' || icon === 'profile') {
          const ownUrl = resolveOwnProfileUrl();
          if (ownUrl) {
            window.location.href = ownUrl;
            return true;
          }
          const profEl = helpers.findNativeInAppNavElement('/profile', 'profile', label);
          if (profEl) {
            profEl.click();
            return true;
          }
          window.location.href = 'https://www.tiktok.com/?pm_goto_profile=1';
          return true;
        }
        window.location.href = targetUrl;
        return true;
      }

      const isLeavingFeed =
        (startPath === '/' || startPath.startsWith('/foryou') || startPath.startsWith('/following')) &&
        (destPath.startsWith('/explore') || destPath.startsWith('/@') || destPath === '/profile' || icon === 'profile');
      if (isLeavingFeed) {
        helpers.pauseActiveVideosSoftly();
      }
      return false;
    },

    adjustPlaybackState(stateObj, _ctx, mediaEl) {
      if (Date.now() - (ctx.state.lastTikTokFeedScrollAt || 0) < 2200) {
        try {
          const vh = window.innerHeight || 600;
          const vids = document.querySelectorAll('video');
          for (let i = 0; i < vids.length; i++) {
            const v = vids[i];
            if (!v.paused && v !== mediaEl) {
              const r = v.getBoundingClientRect();
              if (r.bottom < -vh * 0.35 || r.top > vh * 1.35) v.pause();
            }
          }
        } catch (_) {}
      }
      return stateObj;
    },

    ensureSpecialRoutesReady() {
      const path = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
      const wantsProfile = path === '/profile' || (window.location.search || '').includes('pm_goto_profile=1');
      if (wantsProfile) {
        const ownUrl = resolveOwnProfileUrl();
        if (ownUrl) {
          window.location.replace(ownUrl);
          return;
        }
        const navProf = findNavEl('/profile', 'profile');
        if (navProf) navProf.click();
        return;
      }
      if (path.startsWith('/messages')) {
        setTimeout(() => {
          if (!window.location.pathname.startsWith('/messages')) return;
          const hasInbox = Boolean(
            document.querySelector('[data-e2e="inbox-list"], div[class*="DivConversationList"], div[class*="DivChatBox"]')
          );
          if (!hasInbox) {
            const msgBtn = findNavEl('/messages', 'messages');
            if (msgBtn) msgBtn.click();
          }
        }, 650);
      }
    },

    syncDarkDom(enableDark, _ctx, { getCookieVal }) {
      const docEl = document.documentElement;
      if (!docEl) return;
      if (enableDark) {
        if (docEl.getAttribute('data-theme') !== 'dark') {
          docEl.dataset.pmPrevTtTheme = docEl.getAttribute('data-theme') || '';
          docEl.dataset.pmAddedTtDark = '1';
          docEl.setAttribute('data-theme', 'dark');
        }
        try {
          if (getCookieVal('tiktok_webapp_theme') !== 'dark') {
            document.cookie = 'tiktok_webapp_theme=; path=/; max-age=0; SameSite=None; Secure';
            document.cookie =
              'tiktok_webapp_theme=dark; domain=.tiktok.com; path=/; max-age=31536000; SameSite=None; Secure';
          }
        } catch (_) {}
      } else if (docEl.dataset.pmAddedTtDark === '1') {
        const prevTt = docEl.dataset.pmPrevTtTheme || '';
        delete docEl.dataset.pmAddedTtDark;
        delete docEl.dataset.pmPrevTtTheme;
        if (prevTt) docEl.setAttribute('data-theme', prevTt);
        else docEl.removeAttribute('data-theme');
      }
    },

    getAppThemeCss() {
      return `
        html, body, [data-theme="dark"] {
          background-color: #000000 !important;
          color: #FFFFFF !important;
        }
      `;
    },

    detectUnread() {
      const dmBadge = document.querySelector('[data-e2e="message-icon"] sup, a[href*="/messages"] sup');
      if (dmBadge) {
        const n = parseInt((dmBadge.textContent || '').trim(), 10);
        if (!isNaN(n) && n >= 0) return { unreadCount: n, hasUnread: n > 0 };
      }
      return { unreadCount: 0, hasUnread: false };
    },

    isVisuallyPainted() {
      return Boolean(
        document.querySelector('#app > div, video, [data-e2e="recommend-list-item-container"], [data-e2e="inbox-list"], main')
      );
    },

    resolveOwnProfileUrl,

    isRouteMatch(c, d, iconType) {
      if (c === d) return true;
      if ((d === '/' || d === '/foryou') && (c === '/' || c === '/foryou')) return true;
      if ((iconType === 'profile' || d === '/profile' || d.startsWith('/@')) && c.startsWith('/@')) return true;
      if (d.startsWith('/explore') && c.startsWith('/explore')) return true;
      if (d.startsWith('/following') && c.startsWith('/following')) return true;
      if (d.startsWith('/messages') && c.startsWith('/messages')) return true;
      return false;
    },

    findNavEl
  };
}
