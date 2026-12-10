/**
 * FoxHub Background — External Browser Tab Universal Media Controller
 * Tracks audible/recently-controlled regular Firefox tabs and injects
 * src/content/tab-media-controller.js lazily on demand (zero overhead on quiet tabs).
 */
(function (global) {
  const bg = (global.FoxHubBg = global.FoxHubBg || {});
  const externalTabs = (bg.externalTabMediaMap = bg.externalTabMediaMap || new Map());
  const dismissedTabIds = new Set();
  const pendingProbeTimers = new Map();
  const inFlightProbes = new Set();
  const MAX_TRACKED_TABS = 5;
  const PAUSED_TTL_MS = 10 * 60 * 1000;
  let lastBroadcastSig = '';
  let broadcastTimer = null;

  function isFeatureEnabled() {
    const s = bg.state && bg.state.currentSettings;
    return Boolean(!s || (s.miniNowPlayingEnabled !== false && s.miniNowPlayingBrowserTabs !== false));
  }

  function isControllableTab(tab, allowMuted = false) {
    if (!tab || typeof tab.id !== 'number') return false;
    if (dismissedTabIds.has(tab.id)) return false;
    if (tab.windowId && (bg.companionWindowIds.has(tab.windowId) || tab.windowId === bg.state.activeLoginWindowId)) {
      return false;
    }
    if (!allowMuted && tab.mutedInfo && tab.mutedInfo.muted) return false;
    const url = String(tab.url || '');
    if (!/^https?:\/\//i.test(url)) return false;
    return true;
  }

  function isScriptableUrl(rawUrl) {
    try {
      const u = new URL(String(rawUrl || ''));
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      const h = u.hostname.toLowerCase();
      if (
        h === 'addons.mozilla.org' ||
        h === 'accounts-static.cdn.mozilla.net' ||
        h === 'discovery.addons.mozilla.org' ||
        h === 'support.mozilla.org' ||
        h === 'install.mozilla.org'
      ) {
        return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function getBrandForUrl(rawUrl) {
    try {
      const h = new URL(String(rawUrl || '')).hostname.toLowerCase();
      const has = (s) => h === s || h.endsWith('.' + s);
      if (has('music.youtube.com')) return { name: 'YouTube Music', color: '#FF0000', brandAppId: 'youtube' };
      if (has('youtube.com') || has('youtu.be')) return { name: 'YouTube', color: '#FF0000', brandAppId: 'youtube' };
      if (has('spotify.com')) return { name: 'Spotify', color: '#1DB954', brandAppId: 'spotify' };
      if (has('soundcloud.com')) return { name: 'SoundCloud', color: '#FF5500', brandAppId: 'soundcloud' };
      if (has('twitch.tv')) return { name: 'Twitch', color: '#9146FF', brandAppId: 'twitch' };
      if (has('music.apple.com')) return { name: 'Apple Music', color: '#FA243C', brandAppId: 'apple-music' };
      if (has('netflix.com')) return { name: 'Netflix', color: '#E50914', brandAppId: '' };
      if (has('kick.com')) return { name: 'Kick', color: '#53FC18', brandAppId: '' };
      if (has('vimeo.com')) return { name: 'Vimeo', color: '#1AB7EA', brandAppId: '' };
      if (has('bandcamp.com')) return { name: 'Bandcamp', color: '#1DA0C3', brandAppId: '' };
      if (has('reddit.com')) return { name: 'Reddit', color: '#FF4500', brandAppId: 'reddit' };
      if (has('tiktok.com')) return { name: 'TikTok', color: '#FE2C55', brandAppId: 'tiktok' };
      if (has('x.com') || has('twitter.com')) return { name: 'X', color: '#1D9BF0', brandAppId: 'x' };
      return { name: h.replace(/^www\./i, '') || 'Browser Tab', color: '#4E82EE', brandAppId: '' };
    } catch (_) {
      return { name: 'Browser Tab', color: '#4E82EE', brandAppId: '' };
    }
  }

  function cleanTabTitle(raw, fallback) {
    let t = String(raw || '').trim();
    t = t.replace(/^\(\d+\+?\)\s+/, '').replace(/^[▶►⏸•·]\s+/, '');
    t = t.replace(/\s+[-–—|·]\s+(YouTube Music|YouTube|Spotify|Twitch|SoundCloud|Apple Music|Netflix|Vimeo|Kick)$/i, '');
    return t.trim() || fallback;
  }

  function sanitizeArtUrl(raw) {
    const s = String(raw || '').trim();
    if (/^https?:\/\//i.test(s)) return s;
    if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(s) && s.length <= 65536) return s;
    return '';
  }

  function pruneEntries() {
    const now = Date.now();
    externalTabs.forEach((entry, tabId) => {
      if (!entry) {
        externalTabs.delete(tabId);
        return;
      }
      if (!entry.isPlaying && now - (entry.updatedAt || 0) > PAUSED_TTL_MS) {
        externalTabs.delete(tabId);
      }
    });
    if (externalTabs.size > MAX_TRACKED_TABS) {
      const sorted = Array.from(externalTabs.values()).sort((a, b) => {
        if (Boolean(a.isPlaying) !== Boolean(b.isPlaying)) return a.isPlaying ? -1 : 1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
      for (let i = MAX_TRACKED_TABS; i < sorted.length; i++) {
        externalTabs.delete(sorted[i].tabId);
      }
    }
  }

  function getExternalTabMediaList() {
    if (!isFeatureEnabled()) return [];
    pruneEntries();
    return Array.from(externalTabs.values())
      .sort((a, b) => {
        if (Boolean(a.isPlaying) !== Boolean(b.isPlaying)) return a.isPlaying ? -1 : 1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      })
      .map((e) => ({ ...e }));
  }

  function broadcastExternalTabMedia(force = false) {
    const list = getExternalTabMediaList();
    const sig = list
      .map(
        (e) =>
          `${e.tabId}:${e.isPlaying ? 1 : 0}:${e.muted ? 1 : 0}:${e.volume}:${Math.floor(e.currentTime || 0)}:${Math.floor(e.duration || 0)}:${e.canPrev ? 1 : 0}${e.canNext ? 1 : 0}:${e.title}:${e.artist}:${e.artworkUrl}`
      )
      .join('|');
    if (!force && sig === lastBroadcastSig) return;
    lastBroadcastSig = sig;
    if (broadcastTimer) clearTimeout(broadcastTimer);
    broadcastTimer = setTimeout(() => {
      broadcastTimer = null;
      try {
        browser.runtime
          .sendMessage({
            type: 'PM_EXTERNAL_TAB_MEDIA_UPDATED',
            externalTabMedia: getExternalTabMediaList()
          })
          .catch(() => {});
      } catch (_) {}
    }, force ? 0 : 45);
  }

  function upsertFromTabMeta(tab, playingOverride) {
    if (!tab || typeof tab.id !== 'number') return null;
    const prev = externalTabs.get(tab.id);
    const brand = getBrandForUrl(tab.url || (prev && prev.url) || '');
    const tabMuted = Boolean(tab.mutedInfo && tab.mutedInfo.muted);
    const isPlaying =
      typeof playingOverride === 'boolean'
        ? playingOverride
        : Boolean(tab.audible || (prev && prev.isPlaying && tabMuted));
    const url = String(tab.url || (prev && prev.url) || '');
    const urlChanged = Boolean(prev && prev.url && url && prev.url !== url);
    const nextTitle = urlChanged
      ? cleanTabTitle(tab.title, brand.name)
      : (prev && prev.hasRichTitle && prev.title) || cleanTabTitle(tab.title, brand.name);
    const nextArt =
      (!urlChanged && prev && prev.hasRichArt && prev.artworkUrl) ||
      sanitizeArtUrl(tab.favIconUrl) ||
      (!urlChanged && prev && prev.artworkUrl) ||
      '';
    const lastNz =
      prev && typeof prev.lastNonZeroVolume === 'number' && prev.lastNonZeroVolume > 0.001
        ? prev.lastNonZeroVolume
        : 1.0;
    const prevVol = prev && typeof prev.volume === 'number' ? prev.volume : 1.0;
    const entry = {
      sourceType: 'tab',
      sourceKey: `tab:${tab.id}`,
      appId: `tab:${tab.id}`,
      tabId: tab.id,
      windowId: tab.windowId,
      url,
      appName: brand.name,
      brandAppId: brand.brandAppId,
      color: brand.color,
      title: nextTitle,
      artist: urlChanged ? '' : (prev && prev.artist) || '',
      album: urlChanged ? '' : (prev && prev.album) || '',
      artworkUrl: nextArt,
      hasRichTitle: urlChanged ? false : Boolean(prev && prev.hasRichTitle),
      hasRichArt: urlChanged ? false : Boolean(prev && prev.hasRichArt),
      isPlaying,
      isLive: urlChanged ? false : Boolean(prev && prev.isLive),
      muted: tabMuted || (!tabMuted && prev ? Boolean(prev.elMuted) : false),
      elMuted: prev ? Boolean(prev.elMuted) : false,
      volume: tabMuted ? 0 : prevVol,
      lastNonZeroVolume: lastNz,
      currentTime: urlChanged ? 0 : (prev && prev.currentTime) || 0,
      duration: urlChanged ? 0 : (prev && prev.duration) || 0,
      canPrev: urlChanged ? false : Boolean(prev && prev.canPrev),
      canNext: urlChanged ? false : Boolean(prev && prev.canNext),
      canSeek: urlChanged ? false : Boolean(prev && prev.canSeek),
      canControlPlayback: prev ? Boolean(prev.canControlPlayback) : isScriptableUrl(url),
      canVolume: prev ? Boolean(prev.canVolume) : isScriptableUrl(url),
      updatedAt: Date.now()
    };
    externalTabs.set(tab.id, entry);
    pruneEntries();
    return entry;
  }

  function applyControllerSnapshot(tab, snap) {
    if (!tab || typeof tab.id !== 'number' || !snap || !snap.hasMedia) return null;
    // Ignore short completed notification pings/chimes (< 4s)
    if (!snap.isPlaying && !snap.isLive && snap.duration > 0 && snap.duration < 4) {
      externalTabs.delete(tab.id);
      broadcastExternalTabMedia();
      return null;
    }
    const prev = externalTabs.get(tab.id);
    const brand = getBrandForUrl(tab.url || (prev && prev.url) || '');
    const tabMuted = Boolean(tab.mutedInfo && tab.mutedInfo.muted);
    const elMuted = Boolean(snap.muted);
    const effectiveMuted = tabMuted || elMuted;
    const rawVol = Number.isFinite(Number(snap.volume)) ? Math.min(1, Math.max(0, Number(snap.volume))) : 1.0;
    const lastNz =
      !effectiveMuted && rawVol > 0.001
        ? rawVol
        : Number(snap.lastNonZeroVolume) > 0.001
          ? Math.min(1, Number(snap.lastNonZeroVolume))
          : prev && prev.lastNonZeroVolume > 0.001
            ? prev.lastNonZeroVolume
            : 1.0;
    const richArt = sanitizeArtUrl(snap.artworkUrl);
    const fallbackFav = sanitizeArtUrl(tab.favIconUrl);
    const cleanFallbackTitle = cleanTabTitle(tab.title, brand.name);
    const snapTitle = String(snap.title || '').trim();
    const useSnapTitle = Boolean(snapTitle && (snap.isTopFrame || snapTitle !== snap.siteName));
    const entry = {
      sourceType: 'tab',
      sourceKey: `tab:${tab.id}`,
      appId: `tab:${tab.id}`,
      tabId: tab.id,
      windowId: tab.windowId,
      url: String(tab.url || (prev && prev.url) || ''),
      appName: snap.isTopFrame ? snap.siteName || brand.name : brand.name,
      brandAppId: brand.brandAppId || snap.brandAppId || '',
      color: brand.color || snap.color || '#4E82EE',
      title: useSnapTitle ? snapTitle : cleanFallbackTitle,
      artist: String(snap.artist || '').trim(),
      album: String(snap.album || '').trim(),
      artworkUrl: richArt || fallbackFav || (prev && prev.artworkUrl) || '',
      hasRichTitle: useSnapTitle,
      hasRichArt: Boolean(richArt),
      isPlaying: Boolean(snap.isPlaying),
      isLive: Boolean(snap.isLive),
      muted: effectiveMuted,
      elMuted,
      volume: effectiveMuted ? 0 : rawVol,
      lastNonZeroVolume: Math.round(lastNz * 100) / 100,
      currentTime: Number(snap.currentTime) || 0,
      duration: Number(snap.duration) || 0,
      canPrev: Boolean(snap.canPrev),
      canNext: Boolean(snap.canNext),
      canSeek: Boolean(snap.canSeek),
      canControlPlayback: Boolean(snap.canControlPlayback),
      canVolume: Boolean(snap.canVolume),
      updatedAt: Date.now()
    };
    externalTabs.set(tab.id, entry);
    pruneEntries();
    return entry;
  }

  async function ensureControllerInjected(tabId, allFrames = false) {
    if (!browser.tabs || typeof browser.tabs.executeScript !== 'function') return false;
    try {
      await browser.tabs.executeScript(tabId, {
        file: '/src/content/tab-media-controller.js',
        allFrames: Boolean(allFrames),
        runAt: 'document_idle'
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function sendToTabWithTimeout(tabId, payload, timeoutMs = 450) {
    if (!browser.tabs || typeof browser.tabs.sendMessage !== 'function') return null;
    return Promise.race([
      browser.tabs.sendMessage(tabId, payload).catch(() => null),
      new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs))
    ]);
  }

  async function probeTabMedia(tabId, forceBroadcast = false) {
    if (!isFeatureEnabled() || typeof tabId !== 'number') return null;
    if (inFlightProbes.has(tabId)) return externalTabs.get(tabId) || null;
    inFlightProbes.add(tabId);
    try {
      const tab = await browser.tabs.get(tabId).catch(() => null);
      if (!tab || !isControllableTab(tab, externalTabs.has(tabId))) {
        if (externalTabs.delete(tabId)) broadcastExternalTabMedia(forceBroadcast);
        return null;
      }
      if (!isScriptableUrl(tab.url)) {
        const metaEntry = upsertFromTabMeta(tab);
        broadcastExternalTabMedia(forceBroadcast);
        return metaEntry;
      }
      let snap = await sendToTabWithTimeout(tabId, { type: 'PM_TAB_MEDIA_QUERY' }, 380);
      if (!snap) {
        const injectedTop = await ensureControllerInjected(tabId, false);
        if (injectedTop) {
          snap = await sendToTabWithTimeout(tabId, { type: 'PM_TAB_MEDIA_QUERY' }, 380);
        }
      }
      if (!snap && (tab.audible || externalTabs.has(tabId))) {
        const injectedAll = await ensureControllerInjected(tabId, true);
        if (injectedAll) {
          snap = await sendToTabWithTimeout(tabId, { type: 'PM_TAB_MEDIA_QUERY' }, 420);
        }
      }
      if (snap && snap.hasMedia) {
        const entry = applyControllerSnapshot(tab, snap);
        broadcastExternalTabMedia(forceBroadcast);
        return entry;
      }
      if (tab.audible) {
        const metaEntry = upsertFromTabMeta(tab, true);
        broadcastExternalTabMedia(forceBroadcast);
        return metaEntry;
      }
      const prev = externalTabs.get(tabId);
      if (prev) {
        prev.isPlaying = false;
        prev.updatedAt = Date.now();
        broadcastExternalTabMedia(forceBroadcast);
        return prev;
      }
      return null;
    } finally {
      inFlightProbes.delete(tabId);
    }
  }

  function scheduleTabProbe(tabId, delayMs = 220) {
    if (typeof tabId !== 'number' || !isFeatureEnabled()) return;
    const prev = pendingProbeTimers.get(tabId);
    if (prev) clearTimeout(prev);
    pendingProbeTimers.set(
      tabId,
      setTimeout(() => {
        pendingProbeTimers.delete(tabId);
        probeTabMedia(tabId);
      }, delayMs)
    );
  }

  function onExternalTabMediaPlaying(tab) {
    if (!isFeatureEnabled() || !isControllableTab(tab, externalTabs.has(tab && tab.id))) return;
    upsertFromTabMeta(tab, true);
    broadcastExternalTabMedia();
    scheduleTabProbe(tab.id, 140);
  }

  function onExternalTabMediaStopped(tabId) {
    if (typeof tabId !== 'number') return;
    const prev = externalTabs.get(tabId);
    if (!prev) return;
    if (!prev.isLive && prev.duration > 0 && prev.duration < 4) {
      externalTabs.delete(tabId);
      broadcastExternalTabMedia();
      return;
    }
    prev.isPlaying = false;
    prev.updatedAt = Date.now();
    broadcastExternalTabMedia();
    scheduleTabProbe(tabId, 240);
  }

  async function syncAudibleExternalTabs(resetDismissed = false) {
    if (resetDismissed) dismissedTabIds.clear();
    if (!isFeatureEnabled()) {
      dismissedTabIds.clear();
      if (externalTabs.size > 0) {
        externalTabs.clear();
        broadcastExternalTabMedia(true);
      }
      return [];
    }
    try {
      const audible = await browser.tabs.query({ audible: true }).catch(() => []);
      const audibleIds = new Set();
      for (let i = 0; i < (audible || []).length; i++) {
        const t = audible[i];
        if (!isControllableTab(t, false)) continue;
        audibleIds.add(t.id);
        upsertFromTabMeta(t, true);
      }
      const trackedIds = Array.from(externalTabs.keys());
      for (let i = 0; i < trackedIds.length; i++) {
        const tid = trackedIds[i];
        if (!audibleIds.has(tid)) {
          const info = await browser.tabs.get(tid).catch(() => null);
          if (!info || !isControllableTab(info, true)) {
            externalTabs.delete(tid);
            continue;
          }
          const entry = externalTabs.get(tid);
          const tabMuted = Boolean(info.mutedInfo && info.mutedInfo.muted);
          if (entry && entry.isPlaying && !tabMuted) {
            entry.isPlaying = false;
            entry.updatedAt = Date.now();
          }
        }
      }
      broadcastExternalTabMedia();
      for (const tid of audibleIds) {
        probeTabMedia(tid);
      }
    } catch (_) {}
    return getExternalTabMediaList();
  }

  async function controlExternalMediaTab(tabId, command, opts = {}) {
    const id = Number(tabId);
    if (!Number.isInteger(id) || id < 0 || !command) {
      return { ok: false, externalTabMedia: getExternalTabMediaList() };
    }
    const tab = await browser.tabs.get(id).catch(() => null);
    if (!tab || !isControllableTab(tab, true)) {
      externalTabs.delete(id);
      broadcastExternalTabMedia(true);
      return { ok: false, gone: true, externalTabMedia: getExternalTabMediaList() };
    }

    const prev = externalTabs.get(id) || upsertFromTabMeta(tab);
    const scriptable = isScriptableUrl(tab.url);

    if (command === 'set_volume') {
      const rawVol = Number.isFinite(Number(opts.volume))
        ? Math.min(1, Math.max(0, Number(opts.volume)))
        : prev.lastNonZeroVolume || 1.0;
      const wantMuted = typeof opts.muted === 'boolean' ? opts.muted : rawVol <= 0.001;
      const nextVol = wantMuted ? 0 : rawVol > 0.001 ? rawVol : prev.lastNonZeroVolume || 0.8;
      if (!wantMuted && nextVol > 0.001) {
        prev.lastNonZeroVolume = Math.round(nextVol * 100) / 100;
      } else if (wantMuted && prev.volume > 0.001) {
        prev.lastNonZeroVolume = prev.volume;
      }
      prev.muted = wantMuted;
      prev.elMuted = wantMuted;
      prev.mutedByFoxHub = wantMuted;
      prev.volume = Math.round(nextVol * 100) / 100;
      prev.updatedAt = Date.now();
      try {
        await browser.tabs.update(id, { muted: wantMuted });
      } catch (_) {}
      if (scriptable) {
        let res = await sendToTabWithTimeout(id, {
          type: 'PM_TAB_MEDIA_CMD',
          command: 'set_volume',
          volume: nextVol,
          muted: wantMuted
        });
        if (!res) {
          if (await ensureControllerInjected(id, false)) {
            res = await sendToTabWithTimeout(id, {
              type: 'PM_TAB_MEDIA_CMD',
              command: 'set_volume',
              volume: nextVol,
              muted: wantMuted
            });
          }
        }
        if (res && res.snapshot) {
          applyControllerSnapshot({ ...tab, mutedInfo: { muted: wantMuted } }, res.snapshot);
        }
      }
      broadcastExternalTabMedia(true);
      return { ok: true, entry: externalTabs.get(id) || prev, externalTabMedia: getExternalTabMediaList() };
    }

    if (!scriptable) {
      return { ok: false, unscriptable: true, entry: prev, externalTabMedia: getExternalTabMediaList() };
    }

    const payload = { type: 'PM_TAB_MEDIA_CMD', command };
    if (command === 'seek' && Number.isFinite(Number(opts.seekTime))) {
      payload.seekTime = Math.max(0, Number(opts.seekTime));
    }
    let res = await sendToTabWithTimeout(id, payload, 500);
    if (!res) {
      if (await ensureControllerInjected(id, false)) {
        res = await sendToTabWithTimeout(id, payload, 500);
      }
    }
    if (!res) {
      if (await ensureControllerInjected(id, true)) {
        res = await sendToTabWithTimeout(id, payload, 500);
      }
    }
    if (res && res.snapshot) {
      applyControllerSnapshot(tab, res.snapshot);
      broadcastExternalTabMedia(true);
    }
    if (command === 'prev' || command === 'next') {
      scheduleTabProbe(id, 280);
      setTimeout(() => probeTabMedia(id), 950);
    } else if (command === 'play_pause' || command === 'play' || command === 'pause') {
      scheduleTabProbe(id, 300);
    }
    return {
      ok: Boolean(res && res.ok),
      entry: externalTabs.get(id) || prev,
      externalTabMedia: getExternalTabMediaList()
    };
  }

  async function focusExternalMediaTab(tabId, windowId) {
    const id = Number(tabId);
    if (!Number.isInteger(id) || id < 0) return { ok: false };
    const tab = await browser.tabs.get(id).catch(() => null);
    if (!tab) {
      externalTabs.delete(id);
      broadcastExternalTabMedia(true);
      return { ok: false, gone: true };
    }
    try {
      await browser.tabs.update(id, { active: true });
      const winId = typeof tab.windowId === 'number' ? tab.windowId : windowId;
      if (typeof winId === 'number' && browser.windows && typeof browser.windows.update === 'function') {
        await browser.windows.update(winId, { focused: true }).catch(() => {});
      }
      return { ok: true };
    } catch (_) {
      return { ok: false };
    }
  }

  function dismissExternalMediaTab(tabId) {
    const id = Number(tabId);
    if (Number.isInteger(id) && id >= 0) {
      dismissedTabIds.add(id);
    }
    const t = pendingProbeTimers.get(id);
    if (t) {
      clearTimeout(t);
      pendingProbeTimers.delete(id);
    }
    externalTabs.delete(id);
    broadcastExternalTabMedia(true);
    return { ok: true, externalTabMedia: getExternalTabMediaList() };
  }

  if (browser.tabs && browser.tabs.onUpdated) {
    browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (!isFeatureEnabled()) return;
      if (changeInfo.audible === true && isControllableTab(tab, false)) {
        onExternalTabMediaPlaying(tab);
        return;
      }
      const tracked = externalTabs.get(tabId);
      if (!tracked) return;
      if (!isControllableTab(tab, true)) {
        externalTabs.delete(tabId);
        broadcastExternalTabMedia();
        return;
      }
      if (changeInfo.audible === false) {
        if (tab && tab.mutedInfo && tab.mutedInfo.muted) {
          upsertFromTabMeta(tab, tracked.isPlaying);
          broadcastExternalTabMedia();
        } else {
          onExternalTabMediaStopped(tabId);
        }
        return;
      }
      if (changeInfo.mutedInfo !== undefined) {
        const nowMuted = Boolean(changeInfo.mutedInfo.muted);
        if (!nowMuted && tracked.mutedByFoxHub) {
          tracked.mutedByFoxHub = false;
          tracked.elMuted = false;
          const restoreVol = tracked.lastNonZeroVolume || 1.0;
          tracked.volume = restoreVol;
          if (isScriptableUrl(tab && tab.url)) {
            sendToTabWithTimeout(tabId, {
              type: 'PM_TAB_MEDIA_CMD',
              command: 'set_volume',
              volume: restoreVol,
              muted: false
            });
          }
        }
        tracked.muted = nowMuted || Boolean(tracked.elMuted);
        if (nowMuted) {
          tracked.volume = 0;
        } else if (tracked.volume <= 0.001) {
          tracked.volume = tracked.lastNonZeroVolume || 1.0;
        }
        tracked.updatedAt = Date.now();
        broadcastExternalTabMedia();
        scheduleTabProbe(tabId, 160);
      }
      if (changeInfo.url) {
        upsertFromTabMeta(tab);
        broadcastExternalTabMedia();
        scheduleTabProbe(tabId, 480);
      } else if (changeInfo.title || changeInfo.favIconUrl) {
        upsertFromTabMeta(tab);
        broadcastExternalTabMedia();
      } else if (changeInfo.status === 'complete') {
        scheduleTabProbe(tabId, 320);
      }
    });
  }

  if (browser.tabs && browser.tabs.onRemoved) {
    browser.tabs.onRemoved.addListener((tabId) => {
      dismissedTabIds.delete(tabId);
      const t = pendingProbeTimers.get(tabId);
      if (t) {
        clearTimeout(t);
        pendingProbeTimers.delete(tabId);
      }
      if (externalTabs.delete(tabId)) {
        broadcastExternalTabMedia(true);
      }
    });
  }

  setInterval(() => {
    if (!isFeatureEnabled()) return;
    const uiOpen = (bg.state.sidebarPortCount || 0) > 0 || (bg.state.popupPortCount || 0) > 0;
    if (!uiOpen || externalTabs.size === 0) return;
    const playing = Array.from(externalTabs.values())
      .filter((e) => e && e.isPlaying)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (playing.length > 0) {
      probeTabMedia(playing[0].tabId);
    }
  }, 3500);

  bg.getExternalTabMediaList = getExternalTabMediaList;
  bg.onExternalTabMediaPlaying = onExternalTabMediaPlaying;
  bg.onExternalTabMediaStopped = onExternalTabMediaStopped;
  bg.syncAudibleExternalTabs = syncAudibleExternalTabs;
  bg.controlExternalMediaTab = controlExternalMediaTab;
  bg.focusExternalMediaTab = focusExternalMediaTab;
  bg.dismissExternalMediaTab = dismissExternalMediaTab;
  bg.broadcastExternalTabMedia = broadcastExternalTabMedia;
})(window);
