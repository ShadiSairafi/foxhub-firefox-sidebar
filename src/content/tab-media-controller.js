/**
 * FoxHub On-Demand External Browser Tab Media Controller
 * Injected lazily via browser.tabs.executeScript ONLY into audible/controlled regular tabs.
 * Never alters page visuals or injects overlays; pure metadata read + safe playback control.
 */
(function () {
  if (window.__pmTabMediaCtrlInstalled) return;
  try {
    const rawName = typeof window.name === 'string' ? window.name : '';
    const cleanName = rawName.split(/__pm(?:t|a|ua)=/)[0];
    if (
      /^pm-(media-frame|bg-audio|bg-standby)-/.test(cleanName) ||
      cleanName === 'pm-opera-sidebar' ||
      sessionStorage.getItem('__pm_foxhub_frame') === '1'
    ) {
      return;
    }
  } catch (_) {}

  window.__pmTabMediaCtrlInstalled = true;

  let lastControlledEl = null;
  let lastNonZeroVolume = 1.0;

  const host = (location.hostname || '').toLowerCase();
  const hasHost = (suffix) => host === suffix || host.endsWith('.' + suffix);

  const getSiteBrand = () => {
    if (hasHost('music.youtube.com')) return { name: 'YouTube Music', color: '#FF0000', brandAppId: 'youtube' };
    if (hasHost('youtube.com') || hasHost('youtu.be')) return { name: 'YouTube', color: '#FF0000', brandAppId: 'youtube' };
    if (hasHost('spotify.com')) return { name: 'Spotify', color: '#1DB954', brandAppId: 'spotify' };
    if (hasHost('soundcloud.com')) return { name: 'SoundCloud', color: '#FF5500', brandAppId: 'soundcloud' };
    if (hasHost('twitch.tv')) return { name: 'Twitch', color: '#9146FF', brandAppId: 'twitch' };
    if (hasHost('music.apple.com')) return { name: 'Apple Music', color: '#FA243C', brandAppId: 'apple-music' };
    if (hasHost('netflix.com')) return { name: 'Netflix', color: '#E50914', brandAppId: '' };
    if (hasHost('kick.com')) return { name: 'Kick', color: '#53FC18', brandAppId: '' };
    if (hasHost('vimeo.com')) return { name: 'Vimeo', color: '#1AB7EA', brandAppId: '' };
    if (hasHost('bandcamp.com')) return { name: 'Bandcamp', color: '#1DA0C3', brandAppId: '' };
    if (hasHost('reddit.com')) return { name: 'Reddit', color: '#FF4500', brandAppId: 'reddit' };
    if (hasHost('tiktok.com')) return { name: 'TikTok', color: '#FE2C55', brandAppId: 'tiktok' };
    if (hasHost('x.com') || hasHost('twitter.com')) return { name: 'X', color: '#1D9BF0', brandAppId: 'x' };
    return { name: host.replace(/^www\./i, '') || 'Browser Tab', color: '#4E82EE', brandAppId: '' };
  };

  const cleanDocTitle = (raw) => {
    let t = String(raw || '').trim();
    t = t.replace(/^\(\d+\+?\)\s+/, '').replace(/^[▶►⏸•·]\s+/, '');
    t = t.replace(/\s+[-–—|·]\s+(YouTube Music|YouTube|Spotify|Twitch|SoundCloud|Apple Music|Netflix|Vimeo|Kick)$/i, '');
    return t.trim();
  };

  const collectMediaElements = (root, out, depth) => {
    if (!root || depth > 3 || out.length >= 24) return;
    try {
      const nodes = root.querySelectorAll('video, audio');
      for (let i = 0; i < nodes.length && out.length < 24; i++) {
        out.push(nodes[i]);
      }
      if (depth < 3) {
        const all = root.querySelectorAll('*');
        for (let i = 0; i < all.length && i < 240 && out.length < 24; i++) {
          if (all[i].shadowRoot) {
            collectMediaElements(all[i].shadowRoot, out, depth + 1);
          }
        }
      }
    } catch (_) {}
  };

  const queryControlInRoots = (selectors, root = document, depth = 0) => {
    if (!root || depth > 3) return null;
    for (let s = 0; s < selectors.length; s++) {
      try {
        const matches = root.querySelectorAll(selectors[s]);
        for (let i = 0; i < matches.length; i++) {
          if (isControlUsable(matches[i])) return matches[i];
        }
      } catch (_) {}
    }
    if (depth < 3) {
      try {
        const hosts = root.querySelectorAll('amp-chrome-player, amp-lcd, ytd-player, ytmusic-player-bar');
        for (let i = 0; i < hosts.length; i++) {
          if (hosts[i].shadowRoot) {
            const hit = queryControlInRoots(selectors, hosts[i].shadowRoot, depth + 1);
            if (hit) return hit;
          }
        }
      } catch (_) {}
    }
    return null;
  };

  const isControlUsable = (el) => {
    if (!el || !el.isConnected) return false;
    if (el.disabled || el.hidden) return false;
    if (el.getAttribute('aria-disabled') === 'true' || el.getAttribute('aria-hidden') === 'true') return false;
    if (
      el.tagName === 'A' &&
      (el.classList.contains('ytp-prev-button') || el.classList.contains('ytp-next-button')) &&
      !el.getAttribute('href')
    ) {
      return false;
    }
    try {
      const cs = window.getComputedStyle(el);
      // Do NOT reject opacity:0 or inherited pointer-events:none because players like YouTube
      // auto-hide their control bar with ytp-autohide while programmatic .click() still works.
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false;
    } catch (_) {}
    return true;
  };

  const getSiteControlSelectors = (action) => {
    const isYtShorts = hasHost('youtube.com') && (location.pathname || '').startsWith('/shorts');
    if (action === 'prev') {
      if (hasHost('music.youtube.com')) {
        return ['ytmusic-player-bar tp-yt-paper-icon-button.previous-button', 'ytmusic-player-bar button[aria-label*="Previous" i]', '.previous-button'];
      }
      if (isYtShorts) {
        return ['#navigation-button-up button', 'button[aria-label="Previous video" i]'];
      }
      if (hasHost('youtube.com')) {
        return ['a.ytp-prev-button[href]', 'button.ytp-prev-button'];
      }
      if (hasHost('spotify.com')) {
        return ['[data-testid="control-button-skip-back"]'];
      }
      if (hasHost('soundcloud.com')) {
        return ['.skipControl__previous', 'button.playControls__prev'];
      }
      if (hasHost('music.apple.com')) {
        return ['button[aria-label*="Previous" i]'];
      }
      return ['button[aria-label="Previous track" i]', 'button[aria-label="Previous song" i]'];
    }
    if (action === 'next') {
      if (hasHost('music.youtube.com')) {
        return ['ytmusic-player-bar tp-yt-paper-icon-button.next-button', 'ytmusic-player-bar button[aria-label*="Next" i]', '.next-button'];
      }
      if (isYtShorts) {
        return ['#navigation-button-down button', 'button[aria-label="Next video" i]'];
      }
      if (hasHost('youtube.com')) {
        return ['a.ytp-next-button[href]', 'button.ytp-next-button'];
      }
      if (hasHost('spotify.com')) {
        return ['[data-testid="control-button-skip-forward"]'];
      }
      if (hasHost('soundcloud.com')) {
        return ['.skipControl__next', 'button.playControls__next'];
      }
      if (hasHost('music.apple.com')) {
        return ['button[aria-label*="Next" i]'];
      }
      return ['button[aria-label="Next track" i]', 'button[aria-label="Next song" i]'];
    }
    if (action === 'play_pause') {
      if (hasHost('spotify.com')) {
        return ['[data-testid="control-button-playpause"]'];
      }
      if (hasHost('music.youtube.com')) {
        return ['ytmusic-player-bar #play-pause-button', 'ytmusic-player-bar button[aria-label="Pause" i]', 'ytmusic-player-bar button[aria-label="Play" i]'];
      }
      if (hasHost('soundcloud.com')) {
        return ['button.playControl', '.playControls__play'];
      }
      if (hasHost('music.apple.com')) {
        return ['button[aria-label="Pause" i]', 'button[aria-label="Play" i]'];
      }
    }
    return [];
  };

  const hasAudioTrack = (el) => {
    if (!el) return false;
    if (el.tagName === 'AUDIO') return true;
    if (typeof el.mozHasAudio === 'boolean') return el.mozHasAudio;
    return true;
  };

  const pickPrimaryMedia = () => {
    if (lastControlledEl && !lastControlledEl.isConnected) {
      lastControlledEl = null;
    }
    const list = [];
    collectMediaElements(document, list, 0);
    if (list.length === 0) return null;

    let best = null;
    let bestScore = -1;
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      const audioCapable = hasAudioTrack(el);
      const isPlaying = !el.paused && !el.ended;
      const isAudible = isPlaying && !el.muted && Number(el.volume) > 0 && audioCapable;
      const dur = Number(el.duration);
      const hasDuration = (Number.isFinite(dur) && dur > 0) || dur === Infinity;
      const hasMedia = hasDuration || Number(el.currentTime) > 0 || el.readyState >= 1 || Boolean(el.currentSrc);
      if (!hasMedia && el !== lastControlledEl) continue;
      if (!audioCapable && el.tagName === 'VIDEO' && el.muted && el.loop) continue;

      let score = 0;
      if (isAudible) score += 10000;
      else if (isPlaying && el === lastControlledEl) score += 6000;
      else if (isPlaying && !el.loop && audioCapable) score += 4000;
      else if (el === lastControlledEl) score += 2500;
      else if (hasMedia && audioCapable) score += 500;

      if (Number.isFinite(dur) && dur >= 15) score += 200;
      else if (dur === Infinity) score += 180;
      if (Number(el.currentTime) > 0) score += 120;
      if (el.tagName === 'VIDEO') {
        try {
          const r = el.getBoundingClientRect();
          if (r.width >= 180 && r.height >= 100) score += 150;
        } catch (_) {}
      }
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (best && !best.paused && !best.ended && !best.muted && Number(best.volume) > 0.001) {
      lastControlledEl = best;
      lastNonZeroVolume = Math.min(1, Math.max(0, Number(best.volume)));
    }
    return best;
  };

  const readMediaSessionMeta = () => {
    const out = { title: '', artist: '', album: '', artworkUrl: '' };
    try {
      const rawNav = window.wrappedJSObject && window.wrappedJSObject.navigator
        ? window.wrappedJSObject.navigator
        : navigator;
      const meta = rawNav && rawNav.mediaSession ? rawNav.mediaSession.metadata : null;
      if (!meta) return out;
      if (typeof meta.title === 'string') out.title = meta.title.trim();
      if (typeof meta.artist === 'string') out.artist = meta.artist.trim();
      if (typeof meta.album === 'string') out.album = meta.album.trim();
      const artList = meta.artwork;
      if (artList && typeof artList.length === 'number' && artList.length > 0) {
        let bestUrl = '';
        let bestPx = -1;
        for (let i = 0; i < artList.length && i < 12; i++) {
          const item = artList[i];
          const src = item && typeof item.src === 'string' ? item.src.trim() : '';
          if (!/^https?:\/\//i.test(src)) continue;
          const sizeMatch = typeof item.sizes === 'string' ? item.sizes.match(/(\d+)\s*x\s*(\d+)/i) : null;
          const px = sizeMatch ? Number(sizeMatch[1]) * Number(sizeMatch[2]) : 0;
          if (!bestUrl || px > bestPx) {
            bestUrl = src;
            bestPx = px;
          }
        }
        out.artworkUrl = bestUrl;
      }
    } catch (_) {}
    return out;
  };

  const isLiveStream = (el) => {
    if (!el) return false;
    if (el.duration === Infinity) return true;
    if (hasHost('twitch.tv') && !(location.pathname || '').startsWith('/videos/')) return true;
    if (hasHost('youtube.com')) {
      const liveBadge = document.querySelector('.ytp-live .ytp-live-badge');
      if (liveBadge && isControlUsable(liveBadge)) return true;
    }
    return false;
  };

  const buildSnapshot = (el) => {
    const brand = getSiteBrand();
    const playPauseBtn = queryControlInRoots(getSiteControlSelectors('play_pause'));
    const prevBtn = queryControlInRoots(getSiteControlSelectors('prev'));
    const nextBtn = queryControlInRoots(getSiteControlSelectors('next'));
    if (!el && !playPauseBtn) return null;

    const ms = window.top === window.self ? readMediaSessionMeta() : { title: '', artist: '', album: '', artworkUrl: '' };
    const isPlaying = el
      ? Boolean(!el.paused && !el.ended)
      : Boolean(playPauseBtn && /pause/i.test(playPauseBtn.getAttribute('aria-label') || playPauseBtn.title || ''));
    const live = isLiveStream(el);
    const rawDur = el ? Number(el.duration) : 0;
    const duration = !live && Number.isFinite(rawDur) && rawDur > 0 ? Math.round(rawDur * 10) / 10 : 0;
    const rawCt = el ? Number(el.currentTime) : 0;
    const currentTime = !live && Number.isFinite(rawCt) && rawCt >= 0 ? Math.round(rawCt * 10) / 10 : 0;
    const vol = el && Number.isFinite(Number(el.volume)) ? Math.min(1, Math.max(0, Number(el.volume))) : 1.0;
    const muted = el ? Boolean(el.muted || vol <= 0.001) : false;
    if (!muted && vol > 0.001) lastNonZeroVolume = vol;

    const fallbackTitle = window.top === window.self ? cleanDocTitle(document.title) : '';
    return {
      hasMedia: true,
      isTopFrame: window.top === window.self,
      isPlaying,
      isLive: live,
      canControlPlayback: Boolean(el || playPauseBtn),
      canSeek: Boolean(el && duration > 0 && !live),
      canVolume: Boolean(el),
      canPrev: Boolean(prevBtn),
      canNext: Boolean(nextBtn),
      title: ms.title || fallbackTitle || brand.name,
      artist: ms.artist || '',
      album: ms.album || '',
      artworkUrl: ms.artworkUrl || '',
      siteName: brand.name,
      brandAppId: brand.brandAppId,
      color: brand.color,
      currentTime,
      duration,
      volume: Math.round(vol * 100) / 100,
      muted,
      lastNonZeroVolume: Math.round(lastNonZeroVolume * 100) / 100,
      updatedAt: Date.now()
    };
  };

  const executeCommand = async (msg) => {
    const cmd = String(msg.command || '');
    const el = pickPrimaryMedia();
    const sitePlayBtn = queryControlInRoots(getSiteControlSelectors('play_pause'));
    if (el) lastControlledEl = el;

    if (cmd === 'play_pause' || cmd === 'play' || cmd === 'pause') {
      const preferSiteBtn = Boolean(
        sitePlayBtn && (hasHost('spotify.com') || hasHost('music.youtube.com') || hasHost('soundcloud.com') || hasHost('music.apple.com') || !el)
      );
      const currentlyPlaying = el
        ? !el.paused && !el.ended
        : Boolean(sitePlayBtn && /pause/i.test(sitePlayBtn.getAttribute('aria-label') || sitePlayBtn.title || ''));
      const wantPlay = cmd === 'play' ? true : cmd === 'pause' ? false : !currentlyPlaying;

      if (preferSiteBtn && sitePlayBtn) {
        if (wantPlay !== currentlyPlaying) sitePlayBtn.click();
      } else if (el) {
        if (wantPlay) {
          try {
            const p = el.play();
            if (p && typeof p.catch === 'function') await p.catch(() => {});
          } catch (_) {}
          if (el.paused) {
            const fallbackBtn = queryControlInRoots(['.ytp-play-button', 'button[aria-label="Play" i]', 'button[data-a-target="player-play-pause-button"]']);
            if (fallbackBtn) fallbackBtn.click();
          }
        } else {
          try {
            el.pause();
          } catch (_) {}
        }
      } else {
        return undefined;
      }
      return { ok: true, snapshot: buildSnapshot(el) };
    }

    if (cmd === 'prev' || cmd === 'next') {
      const btn = queryControlInRoots(getSiteControlSelectors(cmd));
      if (!btn) return undefined;
      btn.click();
      return { ok: true, snapshot: buildSnapshot(el) };
    }

    if (cmd === 'seek') {
      if (!el || isLiveStream(el)) return undefined;
      const dur = Number(el.duration);
      if (!Number.isFinite(dur) || dur <= 0) return undefined;
      const target = Math.min(Math.max(0, Number(msg.seekTime) || 0), Math.max(0, dur - 0.5));
      try {
        el.currentTime = target;
      } catch (_) {
        return undefined;
      }
      return { ok: true, snapshot: buildSnapshot(el) };
    }

    if (cmd === 'set_volume') {
      if (!el) return undefined;
      const vol = Math.min(1, Math.max(0, Number(msg.volume)));
      const safeVol = Number.isFinite(vol) ? vol : lastNonZeroVolume;
      const wantMuted = typeof msg.muted === 'boolean' ? msg.muted : safeVol <= 0.001;
      try {
        if (wantMuted) {
          if (el.volume > 0.001) lastNonZeroVolume = el.volume;
          el.muted = true;
        } else {
          const targetVol = safeVol > 0.001 ? safeVol : lastNonZeroVolume > 0.001 ? lastNonZeroVolume : 0.8;
          lastNonZeroVolume = targetVol;
          el.muted = false;
          el.volume = targetVol;
        }
      } catch (_) {
        return undefined;
      }
      return { ok: true, snapshot: buildSnapshot(el) };
    }

    return undefined;
  };

  if (typeof browser !== 'undefined' && browser.runtime && browser.runtime.onMessage) {
    browser.runtime.onMessage.addListener((msg) => {
      if (!msg || typeof msg !== 'object') return undefined;
      if (msg.type === 'PM_TAB_MEDIA_QUERY') {
        const snap = buildSnapshot(pickPrimaryMedia());
        return snap ? Promise.resolve(snap) : undefined;
      }
      if (msg.type === 'PM_TAB_MEDIA_CMD') {
        return executeCommand(msg);
      }
      return undefined;
    });
  }
})();
