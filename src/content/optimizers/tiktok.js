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
  let ttProfileActions = null;
  let ttLikeBtn = null;
  let ttLikeLabel = null;
  let ttChatToggleBtn = null;
  let ttChatToggleLabel = null;
  let ttSaveBtn = null;
  let ttSaveLabel = null;
  let ttShareBtn = null;
  let ttShareIconWrap = null;
  let ttShareLabel = null;
  let ttShareCopiedUntil = 0;
  let ttShareResetTimer = null;
  let ttActionSyncTimers = [];
  let ttChatBackdrop = null;
  let ttChatSheetHeader = null;
  let ttChatSheetTitle = null;

  const createSvgIcon = (pathDefs, size = '20', filled = true) => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', size);
    svg.setAttribute('height', size);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    if (filled) {
      svg.setAttribute('fill', 'currentColor');
      svg.setAttribute('stroke', 'none');
    } else {
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2.3');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
    }
    for (let i = 0; i < pathDefs.length; i++) {
      const def = pathDefs[i];
      const node = document.createElementNS(SVG_NS, def.tag || 'path');
      const keys = Object.keys(def);
      for (let k = 0; k < keys.length; k++) {
        if (keys[k] !== 'tag') node.setAttribute(keys[k], def[keys[k]]);
      }
      svg.appendChild(node);
    }
    return svg;
  };

  const createHeartSvg = () =>
    createSvgIcon([
      {
        d: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z'
      }
    ]);

  const createChatBubbleSvg = () =>
    createSvgIcon([
      {
        d: 'M12 3C6.48 3 2 6.94 2 11.8c0 2.18.9 4.18 2.4 5.72L3.1 21.2a.6.6 0 0 0 .77.75l4.12-1.46A11.2 11.2 0 0 0 12 20.6c5.52 0 10-3.94 10-8.8S17.52 3 12 3z'
      }
    ]);

  const createBookmarkSvg = () =>
    createSvgIcon([
      {
        d: 'M6 3h12a1.5 1.5 0 0 1 1.5 1.5v16.1a.6.6 0 0 1-.95.49L12 16.3l-6.55 4.79a.6.6 0 0 1-.95-.49V4.5A1.5 1.5 0 0 1 6 3z'
      }
    ]);

  const createShareSvg = () =>
    createSvgIcon([
      {
        d: 'M14 4.2c0-.53.62-.82 1.02-.47l7.25 6.42a.65.65 0 0 1 0 .97l-7.25 6.42c-.4.35-1.02.06-1.02-.47V13.6c-4.78.08-8.18 1.55-10.52 5.13-.26.4-.88.17-.82-.3C3.42 11.98 7.5 7.98 14 7.45V4.2z'
      }
    ]);

  const createCheckSvg = () =>
    createSvgIcon([{ tag: 'polyline', points: '20 6 9 17 4 12' }], '19', false);

  const createCloseSvg = () =>
    createSvgIcon(
      [
        { tag: 'line', x1: '18', y1: '6', x2: '6', y2: '18' },
        { tag: 'line', x1: '6', y1: '6', x2: '18', y2: '18' }
      ],
      '16',
      false
    );

  const isInsideCommentRow = (el) =>
    Boolean(
      el &&
        el.closest &&
        el.closest(
          '[data-e2e="comment-level-1"], [data-e2e="comment-level-2"], [data-e2e="comment-item"], [data-e2e="browse-comment-list"], div[class*="DivCommentItemContainer"], div[class*="DivReplyContainer"]'
        )
    );

  const queryVideoPaneAction = (commentsPane, selector) => {
    if (!commentsPane) return null;
    try {
      const list = commentsPane.querySelectorAll(selector);
      for (let i = 0; i < list.length; i++) {
        if (!isInsideCommentRow(list[i])) return list[i];
      }
    } catch (_) {}
    return null;
  };

  const extractCompactCount = (el) => {
    if (!el) return '';
    const raw = (el.textContent || '').trim();
    return /^[\d.,KMBkmb]+$/.test(raw) ? raw : '';
  };

  const parseColorRgb = (raw) => {
    const val = String(raw || '').trim().toLowerCase();
    if (!val || val === 'none' || val === 'transparent' || val === 'currentcolor') return null;
    const rgb = val.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
    if (rgb) {
      if (rgb[4] !== undefined && parseFloat(rgb[4]) < 0.25) return null;
      return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    }
    const hex6 = val.match(/^#([0-9a-f]{6})$/);
    if (hex6) {
      const n = parseInt(hex6[1], 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const hex3 = val.match(/^#([0-9a-f]{3})$/);
    if (hex3) {
      return [
        parseInt(hex3[1][0] + hex3[1][0], 16),
        parseInt(hex3[1][1] + hex3[1][1], 16),
        parseInt(hex3[1][2] + hex3[1][2], 16)
      ];
    }
    return null;
  };

  const isNativeActionActive = (btn, icon, kind) => {
    if (btn && btn.getAttribute('aria-pressed') === 'true') return true;
    const matcher =
      kind === 'like'
        ? (r, g, b) => r >= 205 && g <= 95 && b <= 120
        : (r, g, b) => r >= 205 && g >= 160 && b <= 80;
    const rootNode = icon || btn;
    if (!rootNode) return false;
    const nodes = [rootNode];
    if (btn && btn !== rootNode) nodes.push(btn);
    try {
      const desc = rootNode.querySelectorAll('svg, path, use, polygon');
      for (let i = 0; i < desc.length && nodes.length < 14; i++) nodes.push(desc[i]);
    } catch (_) {}
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const attrCandidates = [node.getAttribute?.('fill'), node.getAttribute?.('stroke')];
      for (let a = 0; a < attrCandidates.length; a++) {
        const parsed = parseColorRgb(attrCandidates[a]);
        if (parsed && matcher(parsed[0], parsed[1], parsed[2])) return true;
      }
      try {
        const cs = window.getComputedStyle(node);
        const styleCandidates = [cs.fill, cs.color];
        for (let s = 0; s < styleCandidates.length; s++) {
          const parsed = parseColorRgb(styleCandidates[s]);
          if (parsed && matcher(parsed[0], parsed[1], parsed[2])) return true;
        }
      } catch (_) {}
    }
    return false;
  };

  const findNativeLikeControl = (commentsPane) => {
    const icon = queryVideoPaneAction(commentsPane, '[data-e2e="browse-like-icon"], [data-e2e="like-icon"]');
    let btn = icon ? icon.closest('button, [role="button"]') || icon : null;
    if (!btn) {
      btn = queryVideoPaneAction(
        commentsPane,
        'button[aria-label*="like video" i], button[aria-label^="like" i]'
      );
    }
    if (!btn) return null;
    const countEl =
      queryVideoPaneAction(commentsPane, '[data-e2e="browse-like-count"], [data-e2e="like-count"]') ||
      btn.querySelector('strong');
    return {
      btn,
      count: extractCompactCount(countEl),
      active: isNativeActionActive(btn, icon, 'like')
    };
  };

  const findNativeSaveControl = (commentsPane) => {
    const icon = queryVideoPaneAction(
      commentsPane,
      '[data-e2e="browse-collect-icon"], [data-e2e="collect-icon"], [data-e2e="undefined-icon"]'
    );
    let btn = icon ? icon.closest('button, [role="button"]') || icon : null;
    if (!btn) {
      btn = queryVideoPaneAction(
        commentsPane,
        'button[aria-label*="favorite" i], button[aria-label*="favourite" i], button[aria-label*="bookmark" i]'
      );
    }
    if (!btn) return null;
    const countEl =
      queryVideoPaneAction(
        commentsPane,
        '[data-e2e="browse-collect-count"], [data-e2e="collect-count"], [data-e2e="undefined-count"]'
      ) || btn.querySelector('strong');
    return {
      btn,
      count: extractCompactCount(countEl),
      active: isNativeActionActive(btn, icon, 'save')
    };
  };

  const findNativeCopyLinkButton = (commentsPane) => {
    const direct = queryVideoPaneAction(
      commentsPane,
      '[data-e2e="browse-copy"], [data-e2e="video-share-copy"]'
    );
    if (direct) return direct;
    if (!commentsPane) return null;
    try {
      const btns = commentsPane.querySelectorAll('button, [role="button"]');
      for (let i = 0; i < btns.length && i < 80; i++) {
        const b = btns[i];
        if (isInsideCommentRow(b)) continue;
        const txt = (b.textContent || b.getAttribute('aria-label') || '').trim();
        if (/^copy\s*link$/i.test(txt)) return b;
      }
    } catch (_) {}
    return null;
  };

  const clearActionSyncTimers = () => {
    for (let i = 0; i < ttActionSyncTimers.length; i++) {
      clearTimeout(ttActionSyncTimers[i]);
    }
    ttActionSyncTimers = [];
  };

  const scheduleActionResync = () => {
    clearActionSyncTimers();
    ttActionSyncTimers.push(setTimeout(() => syncTikTokProfileActions(activeTtCommentsPane), 80));
    ttActionSyncTimers.push(setTimeout(() => syncTikTokProfileActions(activeTtCommentsPane), 280));
  };

  const setShareIconCopied = (copied) => {
    if (!ttShareIconWrap || !ttShareBtn) return;
    const currentState = ttShareBtn.classList.contains('is-copied');
    if (currentState === copied && ttShareIconWrap.firstChild) return;
    ttShareBtn.classList.toggle('is-copied', copied);
    while (ttShareIconWrap.firstChild) ttShareIconWrap.removeChild(ttShareIconWrap.firstChild);
    ttShareIconWrap.appendChild(copied ? createCheckSvg() : createShareSvg());
  };

  const flashShareCopied = () => {
    ttShareCopiedUntil = Date.now() + 1500;
    setShareIconCopied(true);
    if (ttShareLabel) ttShareLabel.textContent = 'Copied';
    if (ttShareResetTimer) clearTimeout(ttShareResetTimer);
    ttShareResetTimer = setTimeout(() => {
      ttShareCopiedUntil = 0;
      ttShareResetTimer = null;
      syncTikTokProfileActions(activeTtCommentsPane);
    }, 1550);
  };

  const syncTikTokProfileActions = (commentsPane) => {
    if (!commentsPane || !ttProfileActions) return;
    const likeInfo = findNativeLikeControl(commentsPane);
    if (ttLikeBtn) {
      if (likeInfo) {
        ttLikeBtn.classList.remove('is-hidden');
        ttLikeBtn.classList.toggle('is-liked', likeInfo.active);
        ttLikeBtn.setAttribute('aria-pressed', likeInfo.active ? 'true' : 'false');
        ttLikeBtn.title = likeInfo.active ? 'Unlike video' : 'Like video';
        if (ttLikeLabel) ttLikeLabel.textContent = likeInfo.count || 'Like';
      } else {
        ttLikeBtn.classList.add('is-hidden');
      }
    }
    const saveInfo = findNativeSaveControl(commentsPane);
    if (ttSaveBtn) {
      if (saveInfo) {
        ttSaveBtn.classList.remove('is-hidden');
        ttSaveBtn.classList.toggle('is-saved', saveInfo.active);
        ttSaveBtn.setAttribute('aria-pressed', saveInfo.active ? 'true' : 'false');
        ttSaveBtn.title = saveInfo.active ? 'Remove from Favorites' : 'Add to Favorites';
        if (ttSaveLabel) ttSaveLabel.textContent = saveInfo.count || 'Save';
      } else {
        ttSaveBtn.classList.add('is-hidden');
      }
    }
    if (ttShareBtn) {
      const shareCountEl = queryVideoPaneAction(
        commentsPane,
        '[data-e2e="browse-share-count"], [data-e2e="share-count"]'
      );
      const isCopied = Date.now() < ttShareCopiedUntil;
      setShareIconCopied(isCopied);
      if (ttShareLabel) {
        ttShareLabel.textContent = isCopied ? 'Copied' : extractCompactCount(shareCountEl) || 'Share';
      }
    }
  };

  const clearTtChatAncestors = () => {
    document.querySelectorAll('[data-pm-tt-chat-ancestor="1"]').forEach((el) => {
      el.removeAttribute('data-pm-tt-chat-ancestor');
    });
  };

  const tagTtChatAncestors = (pane) => {
    const root = document.documentElement;
    clearTtChatAncestors();
    if (!pane || !root) return;
    let anc = pane.parentElement;
    while (anc && anc !== document.body && anc !== root) {
      anc.setAttribute('data-pm-tt-chat-ancestor', '1');
      anc = anc.parentElement;
    }
  };

  const setTikTokCustomChatOpen = (open) => {
    const root = document.documentElement;
    if (!root) return;
    root.setAttribute('data-pm-tt-chat-anim', '1');
    if (open) {
      tagTtChatAncestors(activeTtCommentsPane);
      root.setAttribute('data-pm-tt-chat-open', '1');
    } else {
      clearTtChatAncestors();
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
    clearTtChatAncestors();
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
    clearActionSyncTimers();
    ttShareCopiedUntil = 0;
    if (ttShareResetTimer) {
      clearTimeout(ttShareResetTimer);
      ttShareResetTimer = null;
    }
    if (ttProfileActions && ttProfileActions.parentNode) ttProfileActions.style.display = 'none';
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
    const docTheme = (root && (root.getAttribute('data-theme') || root.getAttribute('data-tt-theme'))) || '';
    if (docTheme.toLowerCase() === 'dark') return 'dark';
    if (docTheme.toLowerCase() === 'light') return 'light';
    // Inspect inner TikTok nodes & body (NOT commentsPane itself, which carries our own CSS override once tagged)
    const sampleNodes = [];
    if (commentsPane) {
      const innerSelectors = [
        '[data-e2e="comment-list"]',
        '[data-e2e="browse-comment-list"]',
        '[role="tablist"]',
        '[data-e2e="comment-input"]',
        'input',
        'textarea',
        '[contenteditable="true"]'
      ];
      for (let i = 0; i < innerSelectors.length; i++) {
        const hit = commentsPane.querySelector(innerSelectors[i]);
        if (hit) sampleNodes.push(hit);
      }
      if (commentsPane.firstElementChild) sampleNodes.push(commentsPane.firstElementChild);
      if (!commentsPane.hasAttribute('data-pm-tt-comments-pane')) sampleNodes.push(commentsPane);
    }
    if (document.body) sampleNodes.push(document.body);
    for (let i = 0; i < sampleNodes.length; i++) {
      try {
        const bg = window.getComputedStyle(sampleNodes[i]).backgroundColor || '';
        const m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
        if (m && (m[4] === undefined || parseFloat(m[4]) > 0.25)) {
          const lum = (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
          return lum < 0.45 ? 'dark' : 'light';
        }
      } catch (_) {}
    }
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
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
    if (!ttProfileActions || !document.body.contains(ttProfileActions)) {
      ttProfileActions = document.createElement('div');
      ttProfileActions.id = 'pm-tt-profile-actions';
      ttProfileActions.setAttribute('data-pm-tt-profile-actions', '1');
      ttProfileActions.setAttribute('role', 'toolbar');
      ttProfileActions.setAttribute('aria-label', 'Video actions');

      const buildActionButton = (id, title, initialText, iconNode) => {
        const btn = document.createElement('button');
        btn.id = id;
        btn.type = 'button';
        btn.className = 'pm-tt-action-btn';
        btn.title = title;
        btn.setAttribute('aria-label', title);
        const circle = document.createElement('span');
        circle.className = 'pm-tt-action-circle';
        circle.appendChild(iconNode);
        const label = document.createElement('span');
        label.className = 'pm-tt-action-count';
        label.textContent = initialText;
        btn.appendChild(circle);
        btn.appendChild(label);
        return { btn, circle, label };
      };

      const likeBuilt = buildActionButton('pm-tt-like-btn', 'Like video', 'Like', createHeartSvg());
      ttLikeBtn = likeBuilt.btn;
      ttLikeLabel = likeBuilt.label;
      ttLikeBtn.classList.add('is-hidden');
      ttLikeBtn.setAttribute('aria-pressed', 'false');
      ttLikeBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
        const info = findNativeLikeControl(activeTtCommentsPane);
        if (info && info.btn) {
          info.btn.click();
          syncTikTokProfileActions(activeTtCommentsPane);
          scheduleActionResync();
        }
      });

      const chatBuilt = buildActionButton(
        'pm-tt-chat-toggle-btn',
        'Open comments',
        'Chat',
        createChatBubbleSvg()
      );
      ttChatToggleBtn = chatBuilt.btn;
      ttChatToggleLabel = chatBuilt.label;
      ttChatToggleBtn.setAttribute('data-pm-tt-chat-toggle', '1');
      ttChatToggleBtn.setAttribute('aria-expanded', 'false');
      ttChatToggleBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
        const isOpen = document.documentElement?.getAttribute('data-pm-tt-chat-open') === '1';
        setTikTokCustomChatOpen(!isOpen);
      });

      const saveBuilt = buildActionButton(
        'pm-tt-save-btn',
        'Add to Favorites',
        'Save',
        createBookmarkSvg()
      );
      ttSaveBtn = saveBuilt.btn;
      ttSaveLabel = saveBuilt.label;
      ttSaveBtn.classList.add('is-hidden');
      ttSaveBtn.setAttribute('aria-pressed', 'false');
      ttSaveBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
        const info = findNativeSaveControl(activeTtCommentsPane);
        if (info && info.btn) {
          info.btn.click();
          syncTikTokProfileActions(activeTtCommentsPane);
          scheduleActionResync();
        }
      });

      const shareBuilt = buildActionButton('pm-tt-share-btn', 'Copy video link', 'Share', createShareSvg());
      ttShareBtn = shareBuilt.btn;
      ttShareIconWrap = shareBuilt.circle;
      ttShareLabel = shareBuilt.label;
      ttShareBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
        const copyBtn = findNativeCopyLinkButton(activeTtCommentsPane);
        if (copyBtn) {
          copyBtn.click();
          flashShareCopied();
          return;
        }
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard
            .writeText(window.location.href)
            .then(() => flashShareCopied())
            .catch(() => {
              const fallbackShare = queryVideoPaneAction(
                activeTtCommentsPane,
                '[data-e2e="browse-share-icon"], [data-e2e="share-icon"]'
              );
              const target = fallbackShare ? fallbackShare.closest('button, [role="button"]') || fallbackShare : null;
              if (target) target.click();
            });
          return;
        }
        const fallbackShare = queryVideoPaneAction(
          activeTtCommentsPane,
          '[data-e2e="browse-share-icon"], [data-e2e="share-icon"]'
        );
        const target = fallbackShare ? fallbackShare.closest('button, [role="button"]') || fallbackShare : null;
        if (target) target.click();
      });

      ttProfileActions.appendChild(ttLikeBtn);
      ttProfileActions.appendChild(ttChatToggleBtn);
      ttProfileActions.appendChild(ttSaveBtn);
      ttProfileActions.appendChild(ttShareBtn);
      document.body.appendChild(ttProfileActions);
    }
  };

  const isBareTikTokProfilePath = (rawPath) =>
    /^\/(?:@[^/]+|profile)\/?$/i.test(String(rawPath || '/'));

  const isInsideGridCard = (el) =>
    Boolean(
      el &&
        el.closest &&
        el.closest(
          '[data-e2e="user-post-item"], [data-e2e="user-liked-item"], [data-e2e="favorites-item"], [data-e2e="explore-item"], [data-e2e="search_top-item"]'
        )
    );

  const containsListingGrid = (el) => {
    if (!el || !el.querySelector) return false;
    if (
      el.querySelector(
        '[data-e2e="user-page"], [data-e2e="user-title"], [data-e2e="user-subtitle"], [data-e2e="user-post-item-list"], [data-e2e="explore-item-list"]'
      )
    ) {
      return true;
    }
    return el.querySelectorAll('[data-e2e="user-post-item"], [data-e2e="explore-item"]').length >= 2;
  };

  const isHiddenInAncestry = (el, opts) => {
    if (!el || !el.isConnected) return true;
    const allowCollapsedWidth = Boolean(opts && opts.allowCollapsedWidth);
    const insideManagedComments = Boolean(el.closest && el.closest('[data-pm-tt-comments-pane="1"]'));
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (n.hidden || n.inert || n.getAttribute?.('aria-hidden') === 'true') return true;
      if (n.hasAttribute('data-pm-tt-comments-pane')) {
        // Our CSS sets opacity/pointer-events/transform on the managed drawer when closed,
        // so only inspect TikTok's own inline hiding overrides on that element.
        const inlineDisp = ((n.style && n.style.display) || '').trim().toLowerCase();
        const inlineVis = ((n.style && n.style.visibility) || '').trim().toLowerCase();
        if (inlineDisp === 'none' || inlineVis === 'hidden' || inlineVis === 'collapse') return true;
        continue;
      }
      try {
        const st = window.getComputedStyle(n);
        const op = parseFloat(st.opacity);
        if (
          st.display === 'none' ||
          st.visibility === 'hidden' ||
          st.visibility === 'collapse' ||
          (!Number.isNaN(op) && op < 0.05)
        ) {
          return true;
        }
      } catch (_) {}
    }
    try {
      const r = el.getBoundingClientRect();
      if (r.width < 2 && r.height < 2) return true;
      if (!insideManagedComments) {
        const vw = window.innerWidth || 0;
        const vh = window.innerHeight || 0;
        if (vw > 0 && vh > 0) {
          const horizOut = allowCollapsedWidth
            ? r.right < 0 || r.left > vw
            : r.right <= 0 || r.left >= vw;
          if (r.bottom <= 0 || r.top >= vh || horizOut) {
            return true;
          }
        }
      }
    } catch (_) {}
    return false;
  };

  const isPointHitBySubtree = (rootEl, x, y) => {
    if (!rootEl || typeof document.elementFromPoint !== 'function') return true;
    const topEl = document.elementFromPoint(x, y);
    if (!topEl || topEl === document.documentElement || topEl === document.body) return true;
    if (topEl.closest && topEl.closest('[id^="pm-tt-"], [role="dialog"], [aria-modal="true"]')) return true;
    return rootEl.contains(topEl);
  };

  const isVideoPaneOccluded = (hitRoot) => {
    if (!hitRoot || typeof document.elementFromPoint !== 'function') return false;
    if (document.documentElement?.getAttribute('data-pm-tt-chat-open') === '1') return false;
    const vw = window.innerWidth || 0;
    const vh = window.innerHeight || 0;
    if (vw < 80 || vh < 80) return false;
    const cx = Math.round(vw * 0.5);
    return (
      !isPointHitBySubtree(hitRoot, cx, Math.round(vh * 0.28)) &&
      !isPointHitBySubtree(hitRoot, cx, Math.round(vh * 0.52))
    );
  };

  const hasVisibleBrowseModal = () => {
    const bareProfile = isBareTikTokProfilePath(window.location.pathname);
    const selector = bareProfile
      ? '[data-e2e="browse-video"], [data-e2e="browse-close"], div[class*="DivBrowserModeContainer"]'
      : '[data-e2e="browse-video"], [data-e2e="browse-close"], [data-e2e="browse-username"], div[class*="DivBrowserModeContainer"]';
    const browseMarkers = document.querySelectorAll(selector);
    for (let i = 0; i < browseMarkers.length; i++) {
      const marker = browseMarkers[i];
      if (bareProfile && marker.closest && marker.closest('[data-pm-tt-comments-pane="1"]')) continue;
      if (isHiddenInAncestry(marker, { allowCollapsedWidth: true })) continue;
      if (bareProfile) {
        const r = marker.getBoundingClientRect();
        if (r.width >= 160 && r.height >= 160) {
          if (isVideoPaneOccluded(marker)) continue;
        } else if (
          document.documentElement?.getAttribute('data-pm-tt-chat-open') !== '1' &&
          !isPointHitBySubtree(marker, Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2))
        ) {
          continue;
        }
      }
      return true;
    }
    return false;
  };

  const isTikTokLivePath = (rawPath) => {
    const clean = String(rawPath || '/').replace(/\/+$/, '').toLowerCase() || '/';
    return clean === '/live' || clean.startsWith('/live/') || clean.endsWith('/live');
  };

  document.addEventListener(
    'click',
    (ev) => {
      if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      const anchor = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!anchor) return;
      const rawHref = anchor.getAttribute('href') || anchor.href || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
      try {
        const dest = new URL(rawHref, window.location.href);
        if (dest.origin !== window.location.origin) return;
        if (isTikTokLivePath(window.location.pathname) !== isTikTokLivePath(dest.pathname)) {
          ev.preventDefault();
          ev.stopPropagation();
          ctx.notifyParent('PM_FRAME_NAV_START', {
            title: isTikTokLivePath(dest.pathname) ? 'Opening LIVE…' : 'Opening TikTok…'
          });
          window.location.href = dest.href;
        }
      } catch (_) {}
    },
    true
  );

  const hasVisibleAnchoredFeed = () => {
    const col = document.querySelector('[data-e2e="anchoring-player-column"]');
    return Boolean(col && !isHiddenInAncestry(col));
  };

  const findTikTokDetailSplitPanes = () => {
    const path = window.location.pathname || '/';
    if (path.startsWith('/messages') || isTikTokLivePath(path)) return null;
    if ((window.innerWidth || 420) > 880) return null;

    // Never hijack TikTok's 2026 responsive anchored For You layout (clicking its native Comment icon
    // updates the URL to /@user/video/... and slides open AsideOneColumnSidebar natively, which CSS
    // overlays as a full-width bottom sheet).
    const browseVisible = hasVisibleBrowseModal();
    if (hasVisibleAnchoredFeed() && !browseVisible) return null;

    // Never hijack TikTok's native comment drawer on main For You / Following / Friends / Explore feeds
    // unless a real, visible video-detail browse modal or /video/ | /photo/ route is open.
    const isDetailUrl = path.includes('/video/') || path.includes('/photo/');
    if (!isDetailUrl && !browseVisible) return null;

    const anchorNodes = document.querySelectorAll(
      '[data-e2e="browse-comment-list"], [data-e2e="browse-username"], [data-e2e="browse-music"], [data-e2e="browse-video-desc"], [data-e2e="comment-list"], [data-e2e="comment-input"], [data-e2e="comment-level-1"], [placeholder*="Add comment" i], [aria-label*="Add comment" i], div[class*="DivCommentListContainer"]'
    );
    let commentAnchor = null;
    for (let i = 0; i < anchorNodes.length; i++) {
      const a = anchorNodes[i];
      if (a.closest && a.closest('[data-e2e="recommend-list-item-container"]')) continue;
      if (!isHiddenInAncestry(a)) {
        commentAnchor = a;
        break;
      }
    }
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
    const browseVideoHost = document.querySelector('[data-e2e="browse-video"]');
    let videoEl =
      browseVideoHost && !isHiddenInAncestry(browseVideoHost, { allowCollapsedWidth: true })
        ? browseVideoHost.querySelector('video') || browseVideoHost
        : null;
    if (!videoEl) {
      let bestArea = 0;
      let fallbackVid = null;
      for (let i = 0; i < videos.length; i++) {
        const v = videos[i];
        if (v.closest && v.closest('[data-e2e="recommend-list-item-container"]')) continue;
        if (isInsideGridCard(v)) continue;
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
      const fallbackNodes = document.querySelectorAll(
        'div[class*="DivVideoContainer"], [data-e2e="browse-video"], [data-e2e="browse-close"]'
      );
      for (let i = 0; i < fallbackNodes.length; i++) {
        if (!isInsideGridCard(fallbackNodes[i]) && !isHiddenInAncestry(fallbackNodes[i])) {
          videoEl = fallbackNodes[i];
          break;
        }
      }
    }
    if (!videoEl || videoEl.contains(commentAnchor) || commentAnchor.contains(videoEl)) return null;
    if (videoEl.closest && videoEl.closest('[data-e2e="recommend-list-item-container"]')) return null;
    if (isInsideGridCard(videoEl)) return null;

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
    if (
      containsListingGrid(videoPane) ||
      containsListingGrid(commentsPane) ||
      isHiddenInAncestry(modalRoot) ||
      isHiddenInAncestry(videoPane, { allowCollapsedWidth: true }) ||
      isVideoPaneOccluded(videoPane.hasAttribute('data-pm-tt-video-pane') ? videoPane : modalRoot)
    ) {
      return null;
    }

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
      const commentsPaneSwapped = activeTtCommentsPane !== commentsPane;
      if (activeTtCommentsPane && commentsPaneSwapped) {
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
        if (commentsPaneSwapped && document.documentElement.getAttribute('data-pm-tt-chat-open') === '1') {
          tagTtChatAncestors(commentsPane);
        }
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
      if (ttProfileActions) ttProfileActions.style.display = '';
      syncTikTokProfileActions(commentsPane);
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
  document.addEventListener(
    'click',
    (ev) => {
      const closeTarget =
        ev.target && ev.target.closest ? ev.target.closest('[data-e2e="browse-close"]') : null;
      if (closeTarget) {
        setTimeout(() => syncTikTokDetailCustomChat(), 40);
        setTimeout(() => syncTikTokDetailCustomChat(), 220);
      }
    },
    true
  );
  window.addEventListener(
    'popstate',
    () => {
      syncTikTokDetailCustomChat();
      setTimeout(() => syncTikTokDetailCustomChat(), 120);
    },
    { passive: true }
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
      const onLive = isTikTokLivePath(path);
      const browseVisible = hasVisibleBrowseModal();
      const isAnchoredFeed = hasVisibleAnchoredFeed() && !browseVisible;
      const isBareProfile = isBareTikTokProfilePath(path);
      const isTikTokVideoDetail =
        hasCustomSplit ||
        (!isBareProfile && browseVisible) ||
        (!onLive && !isAnchoredFeed && (path.includes('/video/') || path.includes('/photo/')));
      if (path.startsWith('/messages')) {
        ttView = 'messages';
      } else if (onLive) {
        ttView = 'live';
      } else if (isTikTokVideoDetail) {
        ttView = 'video-detail';
      } else if (isAnchoredFeed) {
        ttView = 'feed';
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
      const isCurrentlyOnSeparateBundle = startPath.startsWith('/messages') || isTikTokLivePath(startPath);
      const isTargetSeparateBundle = destPath.startsWith('/messages') || isTikTokLivePath(destPath);
      if (isCurrentlyOnSeparateBundle !== isTargetSeparateBundle) {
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
      if ((iconType === 'profile' || d === '/profile' || d.startsWith('/@')) && c.startsWith('/@') && !isTikTokLivePath(c) && !c.includes('/video/') && !c.includes('/photo/')) {
        return true;
      }
      if (d.startsWith('/explore') && c.startsWith('/explore')) return true;
      if (d.startsWith('/following') && c.startsWith('/following')) return true;
      if (d.startsWith('/messages') && c.startsWith('/messages')) return true;
      return false;
    },

    findNavEl
  };
}
