/**
 * FoxHub — Background Audio Handoff, MSE/EME Bridges, Now Playing Selector & Pagehide Handoff
 * Preserves 100% of v2.7.9 Spotify/YouTube/SoundCloud keep-alive & tab-audio auto-pause/resume behavior.
 */

(function (global) {
  const P = (global.FoxHubPopup = global.FoxHubPopup || {});
  const recentPriorityPausedUntilMap = new Map();

  function getSavedAppVolume(appId) {
    const st = P.state;
    const map = st.appSettings && st.appSettings.mediaVolumeMap;
    const saved = appId && map && typeof map === 'object' && Object.prototype.hasOwnProperty.call(map, appId)
      ? map[appId]
      : null;
    const bgNp = st.bgNowPlayingState && st.bgNowPlayingState.appId === appId ? st.bgNowPlayingState : null;
    const vol =
      saved && typeof saved.volume === 'number' && Number.isFinite(saved.volume)
        ? Math.min(1, Math.max(0, saved.volume))
        : bgNp && typeof bgNp.volume === 'number' && Number.isFinite(bgNp.volume)
          ? Math.min(1, Math.max(0, bgNp.volume))
          : 1.0;
    const muted =
      saved && typeof saved.muted === 'boolean'
        ? saved.muted
        : bgNp && typeof bgNp.muted === 'boolean'
          ? bgNp.muted
          : false;
    const lastNonZeroVolume =
      saved && typeof saved.lastNonZeroVolume === 'number' && saved.lastNonZeroVolume > 0.001
        ? saved.lastNonZeroVolume
        : bgNp && typeof bgNp.lastNonZeroVolume === 'number' && bgNp.lastNonZeroVolume > 0.001
          ? bgNp.lastNonZeroVolume
          : vol > 0.001
            ? vol
            : 1.0;
    return { volume: vol, muted, lastNonZeroVolume };
  }

  P.cleanupSidebarMsePlayer = function (appId) {
    const st = P.state;
    const player = st.sidebarMsePlayers.get(appId);
    if (!player) return;
    st.sidebarMsePlayers.delete(appId);
    try {
      player.audioEl.pause();
      player.audioEl.removeAttribute('src');
      player.audioEl.load();
      player.audioEl.remove();
    } catch (_) {}
    try {
      if (player.objUrl) URL.revokeObjectURL(player.objUrl);
    } catch (_) {}
  };

  P.cleanupSidebarSpEmePlayer = function () {};

  P.isAppAllowedForBgAudio = function (appId) {
    const s = P.state.appSettings;
    if (!appId || appId === 'pocketmail' || appId.startsWith('adhoc-')) return false;
    if (s.keepAudioPlayingWhenClosed === false) return false;
    const allowedList = Array.isArray(s.bgAudioAppIds)
      ? s.bgAudioAppIds
      : ['spotify', 'youtube', 'soundcloud'];
    return allowedList.includes(appId);
  };

  P.isPlayableYouTubeUrl = function (url) {
    if (!url || typeof url !== 'string') return false;
    try {
      const u = new URL(url);
      const h = u.hostname.toLowerCase();
      if (h.includes('music.youtube.com')) return true;
      if (!h.includes('youtube.com')) return true;
      const p = u.pathname || '/';
      return (
        p.startsWith('/watch') ||
        p.startsWith('/shorts') ||
        p.startsWith('/live') ||
        p.startsWith('/embed')
      );
    } catch (_) {
      return false;
    }
  };

  P.saveFastBootCache = function (overrideActiveId = '') {
    const st = P.state;
    try {
      const savedUrls = {};
      Object.entries(st.appSettings.persistentSavedAppUrls || {}).forEach(([id, u]) => {
        if (u && !id.startsWith('adhoc-') && !P.isTransientAuthOrBootUrl?.(u)) savedUrls[id] = u;
      });
      st.hibernatedAppUrls.forEach((u, id) => {
        if (u && !id.startsWith('adhoc-') && !P.isTransientAuthOrBootUrl?.(u)) savedUrls[id] = u;
      });
      st.mediaFramePool.forEach((entry, id) => {
        if (id.startsWith('adhoc-')) return;
        const bestUrl =
          entry.currentUrl && !P.isTransientAuthOrBootUrl?.(entry.currentUrl)
            ? entry.currentUrl
            : entry.restoredUrl && !P.isTransientAuthOrBootUrl?.(entry.restoredUrl)
              ? entry.restoredUrl
              : '';
        if (bestUrl) savedUrls[id] = bestUrl;
        if (P.isAppPersistent?.(id)) st.knownOpenPersistentIds.add(id);
      });
      const openPersistentAppIds = Array.from(st.knownOpenPersistentIds).filter((id) => P.isAppPersistent?.(id));
      const candidateId = overrideActiveId || st.activeRailAppId || '';
      const persistentTargetId =
        candidateId && candidateId !== 'pocketmail' && !candidateId.startsWith('adhoc-') && P.isAppPersistent?.(candidateId)
          ? candidateId
          : candidateId === 'pocketmail' && st.appSettings.persistentLastActiveAppId === 'pocketmail'
            ? 'pocketmail'
            : st.appSettings.persistentLastActiveAppId || 'pocketmail';
      window.localStorage.setItem(
        'pm_fast_boot_v1',
        JSON.stringify({
          activeAppId: persistentTargetId,
          openPersistentAppIds,
          savedUrls,
          settings: {
            ...st.appSettings,
            persistentLastActiveAppId: persistentTargetId,
            persistentOpenAppIds: openPersistentAppIds,
            persistentSavedAppUrls: savedUrls
          },
          ts: Date.now()
        })
      );
    } catch (_) {}
  };

  P.syncPersistentSessionToBackground = function (appId, url, playback = null, explicitMailClick = false) {
    const st = P.state;
    if (st.IS_POPOUT_VIEW) return;
    if (appId && appId.startsWith('adhoc-')) return;
    if ((st.appSettings.persistenceMode || 'selected') === 'eco' && !P.isAppAllowedForBgAudio(appId)) return;
    if (appId && (P.isAppPersistent?.(appId) || P.isAppAllowedForBgAudio(appId))) {
      if (P.isAppPersistent?.(appId)) {
        st.knownOpenPersistentIds.add(appId);
      }
      if (url && !P.isTransientAuthOrBootUrl?.(url)) {
        st.hibernatedAppUrls.set(appId, url);
      }
    }
    if (
      st.activeRailAppId &&
      st.activeRailAppId !== 'pocketmail' &&
      !st.activeRailAppId.startsWith('adhoc-') &&
      (P.isAppPersistent?.(st.activeRailAppId) || P.isAppAllowedForBgAudio(st.activeRailAppId))
    ) {
      st.appSettings.persistentLastActiveAppId = st.activeRailAppId;
    } else if (st.activeRailAppId === 'pocketmail' && explicitMailClick) {
      st.appSettings.persistentLastActiveAppId = 'pocketmail';
    }
    P.saveFastBootCache();
    if (!st.sidebarInitCompleted) return;
    const safePlayback =
      playback && appId && !P.isAppAllowedForBgAudio(appId)
        ? { ...playback, isPlaying: false }
        : playback;
    const payload = {
      type: 'UPDATE_PERSISTENT_SESSION',
      activeAppId: st.activeRailAppId,
      explicitMailClick: explicitMailClick || undefined,
      openPersistentAppIds: Array.from(st.knownOpenPersistentIds).filter((id) => P.isAppPersistent?.(id)),
      appId: appId || undefined,
      url: url || undefined,
      playback: safePlayback || undefined
    };
    if (st.sidebarLifecyclePort) {
      try {
        st.sidebarLifecyclePort.postMessage(payload);
        return;
      } catch (_) {}
    }
    browser.runtime.sendMessage(payload).catch(() => {});
  };

  P.pauseOtherSidebarMediaFrames = function (activeAudioAppId) {
    const st = P.state;
    // Strict priority to the currently selected foreground app:
    // background music heartbeats must NEVER auto-pause the user's selected app (e.g., Instagram Reels).
    if (!activeAudioAppId || activeAudioAppId !== st.activeRailAppId) {
      return;
    }

    const activeIsBgAudioApp = P.isAppAllowedForBgAudio(activeAudioAppId);
    const otherIds = new Set([
      ...st.mediaFramePool.keys(),
      ...st.framePlaybackStates.keys(),
      ...st.pendingSidebarAudioTakeoverSet,
      ...st.bgMasterAudioSet,
      ...(st.currentAudibleBgAppId ? [st.currentAudibleBgAppId] : []),
      ...(st.bgNowPlayingState?.appId ? [st.bgNowPlayingState.appId] : [])
    ]);

    let pausedAny = false;
    otherIds.forEach((id) => {
      if (!id || id === activeAudioAppId || String(id).startsWith('tab:')) return;
      const entry = st.mediaFramePool.get(id);
      const pb = st.framePlaybackStates.get(id);
      const isBgNpPlaying = Boolean(st.bgNowPlayingState && st.bgNowPlayingState.appId === id && st.bgNowPlayingState.isPlaying);
      const wasActiveOrPlaying = Boolean(
        (pb && pb.isPlaying) ||
          isBgNpPlaying ||
          st.sidebarMsePlayers.has(id) ||
          st.pendingSidebarAudioTakeoverSet.has(id) ||
          st.bgMasterAudioSet.has(id) ||
          st.currentAudibleBgAppId === id
      );

      if (pb && pb.isPlaying) {
        pb.isPlaying = false;
        pb.updatedAt = Date.now();
        pausedAny = true;
      }
      if (isBgNpPlaying) {
        st.bgNowPlayingState = {
          ...st.bgNowPlayingState,
          isPlaying: false,
          updatedAt: Date.now()
        };
        pausedAny = true;
      }
      if (st.currentAudibleBgAppId === id) {
        st.currentAudibleBgAppId = null;
        pausedAny = true;
      }
      P.cleanupSidebarMsePlayer(id);
      P.cleanupSidebarSpEmePlayer(id);
      const wasPendingTakeover = st.pendingSidebarAudioTakeoverSet.has(id);
      st.pendingSidebarAudioTakeoverSet.delete(id);
      st.bgMasterAudioSet.delete(id);

      const otherIsBgMusicApp = P.isAppAllowedForBgAudio(id);
      if (!activeIsBgAudioApp && otherIsBgMusicApp) {
        // Selected foreground social app (e.g., Instagram Reels) takes audio priority:
        // cleanly pause background music without wiping its track state or double-toggling Spotify's button.
        recentPriorityPausedUntilMap.set(id, Date.now() + 2600);
        if (wasPendingTakeover) {
          browser.runtime.sendMessage({ type: 'ABORT_SIDEBAR_SP_TAKEOVER', appId: id }).catch(() => {});
        }
        if (wasActiveOrPlaying || wasPendingTakeover) {
          pausedAny = true;
          browser.runtime
            .sendMessage({ type: 'TOGGLE_NOW_PLAYING_COMMAND', appId: id, command: 'pause' })
            .then((res) => {
              if (res && res.nowPlaying) {
                st.bgNowPlayingState = res.nowPlaying;
              }
              P.renderOperaRail?.();
              P.renderNowPlayingBar?.();
            })
            .catch(() => {
              if (entry?.frame?.contentWindow) {
                try {
                  entry.frame.contentWindow.postMessage(
                    { target: 'pocketmail-media-frame', cmd: 'PAUSE_LOCAL_MEDIA' },
                    '*'
                  );
                } catch (_) {}
              }
            });
        } else if (entry?.frame?.contentWindow) {
          try {
            entry.frame.contentWindow.postMessage(
              { target: 'pocketmail-media-frame', cmd: 'PAUSE_LOCAL_MEDIA' },
              '*'
            );
          } catch (_) {}
        }
        return;
      }

      if (entry) {
        entry.suppressedWhileInactive = true;
      }
      if (wasActiveOrPlaying || entry) {
        pausedAny = true;
        browser.runtime
          .sendMessage({ type: 'STOP_SINGLE_BG_AUDIO_APP', appId: id, clearPlaybackState: true })
          .catch(() => {});
      }
      if (entry?.frame?.contentWindow) {
        try {
          entry.frame.contentWindow.postMessage(
            { target: 'pocketmail-media-frame', cmd: 'PAUSE_LOCAL_MEDIA' },
            '*'
          );
        } catch (_) {}
      }
    });

    const activeEntry = st.mediaFramePool.get(activeAudioAppId);
    if (activeEntry) {
      activeEntry.suppressedWhileInactive = false;
    }
    if (pausedAny) {
      P.renderOperaRail?.();
      P.renderNowPlayingBar?.();
    }
  };

  let preferredNpSourceKey = '';
  let dismissedPausedSidebarAppId = '';

  function getSidebarNowPlayingCandidate() {
    const st = P.state;
    const appsApi = P.getAppsApi();
    const bgNp = st.bgNowPlayingState;

    const enrich = (raw) => {
      if (!raw || !raw.appId) return null;
      const appMeta = appsApi?.getAppById?.(raw.appId, st.appSettings);
      const isMatch = appMeta && appMeta.id === raw.appId;
      const appName = raw.appName || (isMatch ? appMeta.name : raw.appId);
      const color = raw.color || (isMatch ? appMeta.color : '') || '#1DB954';
      const savedVol = getSavedAppVolume(raw.appId);
      return {
        sourceType: 'app',
        sourceKey: `app:${raw.appId}`,
        appId: raw.appId,
        appName,
        color,
        isPlaying: st.isAutoPausedByExternalTab ? false : Boolean(raw.isPlaying),
        muted: typeof raw.muted === 'boolean' ? raw.muted : savedVol.muted,
        volume:
          typeof raw.volume === 'number' && Number.isFinite(raw.volume)
            ? Math.min(1, Math.max(0, raw.volume))
            : savedVol.volume,
        lastNonZeroVolume:
          typeof raw.lastNonZeroVolume === 'number' && raw.lastNonZeroVolume > 0.001
            ? raw.lastNonZeroVolume
            : savedVol.lastNonZeroVolume,
        title: raw.title || appName,
        artist: raw.artist || '',
        album: raw.album || '',
        artworkUrl: raw.artworkUrl || '',
        currentTime: Number(raw.currentTime) || 0,
        duration: Number(raw.duration) || 0,
        canPrev: raw.canPrev !== false,
        canNext: raw.canNext !== false,
        canSeek: (Number(raw.duration) || 0) > 0,
        canControlPlayback: true,
        resumeUrl: raw.resumeUrl || '',
        updatedAt: raw.updatedAt || Date.now()
      };
    };

    if (bgNp && bgNp.appId && bgNp.isPlaying && !st.isAutoPausedByExternalTab) {
      const localPb = st.framePlaybackStates.get(bgNp.appId);
      if (!localPb || (bgNp.updatedAt || 0) >= (localPb.updatedAt || 0) - 2000) {
        return enrich(bgNp);
      }
    }

    const now = Date.now();
    let bestId = null;
    let bestScore = -1;
    const musicSet = new Set(['spotify', 'youtube', 'soundcloud', 'apple-music']);

    st.framePlaybackStates.forEach((pb, id) => {
      if (!pb || String(id).startsWith('tab:')) return;
      const isMusicOrBg = musicSet.has(id) || P.isAppAllowedForBgAudio(id);
      if (!isMusicOrBg) return;
      const isPlaying =
        !st.isAutoPausedByExternalTab &&
        (Boolean(pb.isPlaying) ||
          st.sidebarMsePlayers.has(id) ||
          st.pendingSidebarAudioTakeoverSet.has(id) ||
          st.bgMasterAudioSet.has(id) ||
          st.currentAudibleBgAppId === id);
      if (!isPlaying && now - (pb.updatedAt || 0) > 30 * 60 * 1000) return;
      const score = (isPlaying ? 10000000000000 : 0) + (pb.updatedAt || 0);
      if (score > bestScore) {
        bestScore = score;
        bestId = id;
      }
    });

    if (bestId) {
      const pb = st.framePlaybackStates.get(bestId);
      const isPlaying =
        !st.isAutoPausedByExternalTab &&
        (Boolean(pb.isPlaying) ||
          st.sidebarMsePlayers.has(bestId) ||
          st.pendingSidebarAudioTakeoverSet.has(bestId) ||
          st.bgMasterAudioSet.has(bestId) ||
          st.currentAudibleBgAppId === bestId);
      return enrich({
        ...pb,
        appId: bestId,
        isPlaying
      });
    }

    if (bgNp && bgNp.appId && now - (bgNp.updatedAt || 0) <= 30 * 60 * 1000) {
      return enrich(bgNp);
    }

    return null;
  }

  function isSidebarAppVisibleForeground(appId) {
    const st = P.state;
    const d = P.dom || {};
    const mediaWs = d.mediaWorkspace;
    if (!appId || st.activeRailAppId !== appId || !mediaWs) return false;
    if (mediaWs.classList.contains('hidden') || mediaWs.classList.contains('pm-workspace-keepalive')) return false;
    const drawers = [d.readerDrawer, d.themeDrawer, d.accountDrawer, d.composeDrawer, d.mediaAppsDrawer];
    return !drawers.some((el) => el && !el.classList.contains('hidden'));
  }

  P.getAllNowPlayingSources = function () {
    const st = P.state;
    const s = st.appSettings || {};
    const autoHidePaused = s.miniNowPlayingAutoHidePaused === true;
    const sources = [];

    const sidebarNp = getSidebarNowPlayingCandidate();
    if (sidebarNp) {
      if (sidebarNp.isPlaying && dismissedPausedSidebarAppId === sidebarNp.appId) {
        dismissedPausedSidebarAppId = '';
      }
      const isDismissed = !sidebarNp.isPlaying && dismissedPausedSidebarAppId === sidebarNp.appId;
      if (!isDismissed && !isSidebarAppVisibleForeground(sidebarNp.appId) && (!autoHidePaused || sidebarNp.isPlaying)) {
        sources.push(sidebarNp);
      }
    }

    if (s.miniNowPlayingBrowserTabs !== false && Array.isArray(st.externalTabMediaList)) {
      const now = Date.now();
      for (let i = 0; i < st.externalTabMediaList.length; i++) {
        const raw = st.externalTabMediaList[i];
        if (!raw || typeof raw.tabId !== 'number') continue;
        if (!raw.isPlaying && now - (raw.updatedAt || 0) > 10 * 60 * 1000) continue;
        if (autoHidePaused && !raw.isPlaying) continue;
        sources.push({
          ...raw,
          sourceType: 'tab',
          sourceKey: `tab:${raw.tabId}`,
          appId: `tab:${raw.tabId}`,
          appName: raw.appName || 'Browser Tab',
          color: raw.color || '#4E82EE',
          isPlaying: Boolean(raw.isPlaying),
          muted: Boolean(raw.muted),
          volume:
            typeof raw.volume === 'number' && Number.isFinite(raw.volume)
              ? Math.min(1, Math.max(0, raw.volume))
              : 1.0,
          lastNonZeroVolume:
            typeof raw.lastNonZeroVolume === 'number' && raw.lastNonZeroVolume > 0.001
              ? Math.min(1, Math.max(0.01, raw.lastNonZeroVolume))
              : 1.0,
          currentTime: Number(raw.currentTime) || 0,
          duration: Number(raw.duration) || 0,
          canPrev: Boolean(raw.canPrev),
          canNext: Boolean(raw.canNext),
          canSeek: Boolean(raw.canSeek && (Number(raw.duration) || 0) > 0),
          canControlPlayback: raw.canControlPlayback !== false,
          updatedAt: raw.updatedAt || now
        });
      }
    }

    return sources;
  };

  P.getResolvedNowPlayingState = function () {
    const sources = P.getAllNowPlayingSources();
    if (sources.length === 0) {
      preferredNpSourceKey = '';
      return null;
    }

    let chosenIdx = -1;
    if (preferredNpSourceKey) {
      chosenIdx = sources.findIndex((src) => src.sourceKey === preferredNpSourceKey);
      if (chosenIdx < 0) preferredNpSourceKey = '';
    }
    if (chosenIdx < 0) {
      chosenIdx = sources.findIndex((src) => src.sourceType === 'app' && src.isPlaying);
    }
    if (chosenIdx < 0) {
      chosenIdx = sources.findIndex((src) => src.sourceType === 'tab' && src.isPlaying);
    }
    if (chosenIdx < 0) {
      let bestUpdated = -1;
      for (let i = 0; i < sources.length; i++) {
        const ts = Number(sources[i].updatedAt) || 0;
        if (ts > bestUpdated) {
          bestUpdated = ts;
          chosenIdx = i;
        }
      }
    }
    if (chosenIdx < 0) chosenIdx = 0;

    const chosen = sources[chosenIdx];
    const nextSrc = sources.length > 1 ? sources[(chosenIdx + 1) % sources.length] : null;
    return {
      ...chosen,
      _sourceIndex: chosenIdx,
      _sourceCount: sources.length,
      _nextSourceLabel: nextSrc
        ? `${nextSrc.appName}${nextSrc.sourceType === 'tab' ? ' (Tab)' : ''}`
        : ''
    };
  };

  P.cycleNowPlayingSource = function () {
    const sources = P.getAllNowPlayingSources();
    if (sources.length < 2) return null;
    const cur = P.getResolvedNowPlayingState();
    const curIdx = cur ? sources.findIndex((s) => s.sourceKey === cur.sourceKey) : 0;
    const next = sources[(Math.max(0, curIdx) + 1) % sources.length];
    preferredNpSourceKey = next.sourceKey;
    P.renderNowPlayingBar?.();
    return next;
  };

  P.clearDismissedNowPlayingSource = function (appId = '') {
    if (!appId || dismissedPausedSidebarAppId === appId) {
      dismissedPausedSidebarAppId = '';
    }
  };

  P.dismissPausedNowPlayingSource = function (np) {
    if (!np) return;
    const isBrowserTab = np.sourceType === 'tab' && typeof np.tabId === 'number';
    if (np.isPlaying && !isBrowserTab) return;
    if (preferredNpSourceKey === np.sourceKey) {
      preferredNpSourceKey = '';
    }
    if (isBrowserTab) {
      const st = P.state;
      if (Array.isArray(st.externalTabMediaList)) {
        st.externalTabMediaList = st.externalTabMediaList.filter((t) => t && t.tabId !== np.tabId);
      }
      browser.runtime
        .sendMessage({ type: 'DISMISS_EXTERNAL_MEDIA_TAB', tabId: np.tabId })
        .catch(() => {});
      P.renderNowPlayingBar?.();
      return;
    }
    if (np.appId) {
      const appId = np.appId;
      const st = P.state;
      dismissedPausedSidebarAppId = appId;
      if (st.bgNowPlayingState && st.bgNowPlayingState.appId === appId) {
        st.bgNowPlayingState = null;
      }
      st.framePlaybackStates.delete(appId);
      st.pendingSidebarAudioTakeoverSet.delete(appId);
      st.bgMasterAudioSet.delete(appId);
      if (st.currentAudibleBgAppId === appId) {
        st.currentAudibleBgAppId = null;
      }
      const entry = st.mediaFramePool.get(appId);
      if (entry && entry.frame && entry.frame.contentWindow) {
        try {
          entry.frame.contentWindow.postMessage(
            { target: 'pocketmail-media-frame', cmd: 'PAUSE_LOCAL_MEDIA', markShouldResume: false },
            '*'
          );
        } catch (_) {}
      }
      browser.runtime
        .sendMessage({ type: 'STOP_SINGLE_BG_AUDIO_APP', appId, clearPlaybackState: true })
        .catch(() => {});
      P.renderOperaRail?.();
      P.renderNowPlayingBar?.();
    }
  };

  P.focusExternalMediaTab = function (tabId, windowId) {
    if (typeof tabId !== 'number') return;
    browser.runtime
      .sendMessage({ type: 'FOCUS_EXTERNAL_MEDIA_TAB', tabId, windowId })
      .then((res) => {
        if (res && res.gone && Array.isArray(P.state.externalTabMediaList)) {
          P.state.externalTabMediaList = P.state.externalTabMediaList.filter((t) => t && t.tabId !== tabId);
          P.renderNowPlayingBar?.();
        }
      })
      .catch(() => {});
  };

  P.handleExternalTabMediaUpdated = function (msg) {
    const st = P.state;
    const nextList = Array.isArray(msg && msg.externalTabMedia) ? msg.externalTabMedia : [];
    const prevPlayingIds = new Set(
      (Array.isArray(st.externalTabMediaList) ? st.externalTabMediaList : [])
        .filter((t) => t && t.isPlaying)
        .map((t) => t.tabId)
    );
    st.externalTabMediaList = nextList;
    if (preferredNpSourceKey && preferredNpSourceKey.startsWith('tab:')) {
      const stillThere = nextList.some((t) => t && `tab:${t.tabId}` === preferredNpSourceKey);
      if (!stillThere) preferredNpSourceKey = '';
    }
    // If a brand-new browser tab just started playing while a paused source was auto/manually selected, follow the new stream smoothly
    if (preferredNpSourceKey && nextList.some((t) => t && t.isPlaying && !prevPlayingIds.has(t.tabId))) {
      const all = P.getAllNowPlayingSources();
      const pinned = all.find((s) => s.sourceKey === preferredNpSourceKey);
      if (!pinned || !pinned.isPlaying) preferredNpSourceKey = '';
    }
    P.renderNowPlayingBar?.();
  };

  P.sendNowPlayingCommand = async function (appId, command, extra = {}) {
    const st = P.state;
    if (!appId || !command) return null;
    if (String(appId).startsWith('tab:')) {
      const tabId = Number(String(appId).slice(4));
      if (!Number.isInteger(tabId) || tabId < 0) return null;
      if (command === 'play_pause' || command === 'play') {
        const curEntry = (Array.isArray(st.externalTabMediaList) ? st.externalTabMediaList : []).find(
          (t) => t && t.tabId === tabId
        );
        preferredNpSourceKey = curEntry && !curEntry.isPlaying ? `tab:${tabId}` : '';
      }
      try {
        const payload = {
          type: 'CONTROL_EXTERNAL_MEDIA_TAB',
          tabId,
          command
        };
        if (command === 'seek' && Number.isFinite(Number(extra?.seekTime))) {
          payload.seekTime = Math.max(0, Number(extra.seekTime));
        }
        if (command === 'set_volume' && Number.isFinite(Number(extra?.volume))) {
          payload.volume = Math.min(1, Math.max(0, Number(extra.volume)));
          if (typeof extra?.muted === 'boolean') payload.muted = extra.muted;
        }
        const res = await browser.runtime.sendMessage(payload);
        if (res && Array.isArray(res.externalTabMedia)) {
          st.externalTabMediaList = res.externalTabMedia;
        }
        P.renderNowPlayingBar?.();
        return res;
      } catch (_) {
        return null;
      }
    }
    if (command === 'play_pause' || command === 'prev' || command === 'next') {
      dismissedPausedSidebarAppId = '';
      const anyTabPlaying = (Array.isArray(st.externalTabMediaList) ? st.externalTabMediaList : []).some(
        (t) => t && t.isPlaying
      );
      const sidebarCur = getSidebarNowPlayingCandidate();
      preferredNpSourceKey = anyTabPlaying && sidebarCur && !sidebarCur.isPlaying ? `app:${appId}` : '';
      recentPriorityPausedUntilMap.delete(appId);
    }
    try {
      const payload = {
        type: 'TOGGLE_NOW_PLAYING_COMMAND',
        appId,
        command
      };
      if (command === 'seek' && Number.isFinite(Number(extra?.seekTime))) {
        payload.seekTime = Math.max(0, Number(extra.seekTime));
      }
      if (command === 'set_volume' && Number.isFinite(Number(extra?.volume))) {
        payload.volume = Math.min(1, Math.max(0, Number(extra.volume)));
        if (typeof extra?.muted === 'boolean') payload.muted = extra.muted;
      }
      const res = await browser.runtime.sendMessage(payload);
      if (res) {
        if (res.nowPlaying) {
          st.bgNowPlayingState = res.nowPlaying;
        }
        if (command === 'set_volume' || command === 'mute_toggle') {
          const prevSaved = getSavedAppVolume(appId);
          const npMatch = res.nowPlaying && res.nowPlaying.appId === appId ? res.nowPlaying : null;
          const nextVol =
            npMatch && typeof npMatch.volume === 'number'
              ? npMatch.volume
              : typeof res.volume === 'number'
                ? res.volume
                : prevSaved.volume;
          const nextMuted =
            npMatch && typeof npMatch.muted === 'boolean'
              ? npMatch.muted
              : typeof res.muted === 'boolean'
                ? res.muted
                : prevSaved.muted;
          const nextLastNonZero =
            npMatch && typeof npMatch.lastNonZeroVolume === 'number' && npMatch.lastNonZeroVolume > 0.001
              ? npMatch.lastNonZeroVolume
              : !nextMuted && nextVol > 0.001
                ? nextVol
                : prevSaved.lastNonZeroVolume;
          if (!st.appSettings.mediaVolumeMap || typeof st.appSettings.mediaVolumeMap !== 'object') {
            st.appSettings.mediaVolumeMap = {};
          }
          st.appSettings.mediaVolumeMap[appId] = {
            volume: nextVol,
            muted: nextMuted,
            lastNonZeroVolume: nextLastNonZero
          };
        }
        const prev = st.framePlaybackStates.get(appId);
        if (
          prev ||
          typeof res.isPlaying === 'boolean' ||
          typeof res.muted === 'boolean' ||
          typeof res.volume === 'number' ||
          typeof res.currentTime === 'number'
        ) {
          st.framePlaybackStates.set(appId, {
            ...(prev || {}),
            isPlaying: typeof res.isPlaying === 'boolean' ? res.isPlaying : Boolean(prev?.isPlaying),
            muted: typeof res.muted === 'boolean' ? res.muted : Boolean(prev?.muted),
            volume:
              typeof res.volume === 'number'
                ? res.volume
                : payload.volume !== undefined
                  ? payload.volume
                  : typeof prev?.volume === 'number'
                    ? prev.volume
                    : 1.0,
            currentTime:
              typeof res.currentTime === 'number'
                ? res.currentTime
                : payload.seekTime !== undefined
                  ? payload.seekTime
                  : Number(prev?.currentTime) || 0,
            updatedAt: Date.now()
          });
        }
        if (res.isPlaying === false && st.currentAudibleBgAppId === appId) {
          st.currentAudibleBgAppId = null;
        } else if (res.isPlaying === true) {
          st.currentAudibleBgAppId = appId;
          st.framePlaybackStates.forEach((pb, otherId) => {
            if (otherId !== appId && pb && pb.isPlaying) {
              pb.isPlaying = false;
            }
          });
        }
      }
      P.renderOperaRail?.();
      P.renderNowPlayingBar?.();
      return res;
    } catch (_) {
      return null;
    }
  };

  P.handleBgAudioStatusChanged = function (msg) {
    if (!msg || typeof msg !== 'object') return;
    const st = P.state;
    const appsApi = P.getAppsApi();
    const isKnownApp = (id) => {
      if (!id) return false;
      if (!appsApi?.getAppById) return true;
      const meta = appsApi.getAppById(id, st.appSettings);
      return Boolean(meta && meta.id === id);
    };

    const rawAudibleId = msg.audibleAppId || null;
    const hasUnknownAudible = Boolean(rawAudibleId && !isKnownApp(rawAudibleId));
    const npAppId = msg.nowPlaying && msg.nowPlaying.appId ? msg.nowPlaying.appId : '';
    const hasUnknownNp = Boolean(npAppId && !isKnownApp(npAppId));

    if (
      (hasUnknownAudible && !npAppId) ||
      (hasUnknownNp && !rawAudibleId) ||
      (hasUnknownAudible && hasUnknownNp)
    ) {
      return;
    }

    if (!rawAudibleId) {
      st.currentAudibleBgAppId = null;
    } else if (!hasUnknownAudible) {
      st.currentAudibleBgAppId = rawAudibleId;
    }

    const activePlayingId =
      (!hasUnknownAudible && rawAudibleId) ||
      (!hasUnknownNp && npAppId && msg.nowPlaying.isPlaying ? npAppId : null);

    if (activePlayingId) {
      st.framePlaybackStates.forEach((pb, otherId) => {
        if (otherId !== activePlayingId && pb && pb.isPlaying) {
          pb.isPlaying = false;
        }
      });
      Array.from(st.pendingSidebarAudioTakeoverSet).forEach((otherId) => {
        if (otherId !== activePlayingId) st.pendingSidebarAudioTakeoverSet.delete(otherId);
      });
      Array.from(st.bgMasterAudioSet).forEach((otherId) => {
        if (otherId !== activePlayingId) st.bgMasterAudioSet.delete(otherId);
      });
    } else if (!rawAudibleId && (!msg.nowPlaying || (!hasUnknownNp && !msg.nowPlaying.isPlaying))) {
      st.framePlaybackStates.forEach((pb, id) => {
        if (pb && pb.isPlaying && !st.sidebarMsePlayers.has(id)) {
          pb.isPlaying = false;
        }
      });
      Array.from(st.pendingSidebarAudioTakeoverSet).forEach((id) => {
        if (!st.sidebarMsePlayers.has(id)) st.pendingSidebarAudioTakeoverSet.delete(id);
      });
      Array.from(st.bgMasterAudioSet).forEach((id) => {
        if (!st.sidebarMsePlayers.has(id)) st.bgMasterAudioSet.delete(id);
      });
    }

    if (msg.nowPlaying !== undefined) {
      if (!msg.nowPlaying || !npAppId) {
        st.bgNowPlayingState = null;
      } else if (!hasUnknownNp) {
        st.bgNowPlayingState = msg.nowPlaying;
        const prev = st.framePlaybackStates.get(npAppId) || {};
        st.framePlaybackStates.set(npAppId, {
          ...prev,
          ...msg.nowPlaying,
          updatedAt: msg.nowPlaying.updatedAt || Date.now()
        });
      }
    }
    if (msg.userVolumeChangedAppId) {
      P.resetNowPlayingVolumeOptimisticLock?.(msg.userVolumeChangedAppId);
    }
    P.renderOperaRail?.();
    P.renderNowPlayingBar?.();
  };

  P.handleForwardMediaCommand = function (msg) {
    const st = P.state;
    if (!msg || !msg.appId) return;
    const entry = st.mediaFramePool.get(msg.appId);
    if (!msg.skipFramePost && entry?.frame?.contentWindow) {
      try {
        entry.frame.contentWindow.postMessage(
          {
            target: 'pocketmail-media-frame',
            cmd: msg.cmd,
            command: msg.command,
            muted: msg.muted,
            volume: msg.volume,
            currentTime: msg.currentTime,
            forceHarmonySeek: msg.forceHarmonySeek,
            isUserScrub: msg.isUserScrub,
            markShouldResume: msg.markShouldResume
          },
          '*'
        );
      } catch (_) {}
    }
    const mse = st.sidebarMsePlayers.get(msg.appId);
    if (mse && mse.audioEl) {
      if (msg.command === 'set_volume' && Number.isFinite(Number(msg.volume))) {
        const nextVol = Math.min(1, Math.max(0, Number(msg.volume)));
        mse.audioEl.volume = nextVol;
        mse.audioEl.muted = typeof msg.muted === 'boolean' ? msg.muted : nextVol <= 0.001;
      } else if (msg.command === 'mute_toggle' && typeof msg.muted === 'boolean') {
        mse.audioEl.muted = msg.muted;
        if (!msg.muted && Number.isFinite(Number(msg.volume)) && Number(msg.volume) > 0) {
          mse.audioEl.volume = Math.min(1, Number(msg.volume));
        }
      } else if (msg.cmd === 'SEEK_SP_MEDIA' && Number.isFinite(Number(msg.currentTime))) {
        try { mse.audioEl.currentTime = Math.max(0, Number(msg.currentTime)); } catch (_) {}
      } else if (msg.cmd === 'PAUSE_LOCAL_MEDIA') {
        try { mse.audioEl.pause(); } catch (_) {}
      } else if (msg.cmd === 'RESUME_BG_SP_MEDIA') {
        mse.audioEl.play().catch(() => {});
      }
    }
  };

  P.handleTabAudioAutoPauseState = function (msg) {
    const st = P.state;
    const autoPaused = Boolean(msg.autoPaused);
    const stayStopped = Boolean(msg.stayStopped);
    st.isAutoPausedByExternalTab = autoPaused && !stayStopped;
    if (autoPaused && preferredNpSourceKey.startsWith('app:')) {
      preferredNpSourceKey = '';
    } else if (!autoPaused && preferredNpSourceKey.startsWith('tab:')) {
      const pinnedTab = (Array.isArray(st.externalTabMediaList) ? st.externalTabMediaList : []).find(
        (t) => t && `tab:${t.tabId}` === preferredNpSourceKey
      );
      if (!pinnedTab || !pinnedTab.isPlaying) preferredNpSourceKey = '';
    }
    if (autoPaused) {
      if (stayStopped) {
        st.pendingSidebarAudioTakeoverSet.clear();
        st.bgMasterAudioSet.clear();
      }
      st.sidebarMsePlayers.forEach((player) => {
        if (player && player.audioEl && !player.audioEl.paused) {
          player.autoPausedByTab = !stayStopped;
          try {
            player.audioEl.pause();
          } catch (_) {}
        }
      });
      st.mediaFramePool.forEach((entry) => {
        try {
          entry?.frame?.contentWindow?.postMessage(
            {
              target: 'pocketmail-media-frame',
              cmd: stayStopped ? 'PAUSE_LOCAL_MEDIA' : 'TAB_AUDIO_AUTO_PAUSE'
            },
            '*'
          );
        } catch (_) {}
      });
    } else {
      st.isAutoPausedByExternalTab = false;
      st.sidebarMsePlayers.forEach((player) => {
        if (player && player.autoPausedByTab && player.audioEl && player.audioEl.paused) {
          player.autoPausedByTab = false;
          player.audioEl.play().catch(() => {});
        }
      });
      st.mediaFramePool.forEach((entry, id) => {
        try {
          const needsDeferredTakeoverResume =
            st.pendingSidebarAudioTakeoverSet.has(id) && !entry.autoResumeSentAt;
          if (needsDeferredTakeoverResume) {
            entry.autoResumeSentAt = Date.now();
            entry?.frame?.contentWindow?.postMessage(
              P.buildAutoResumePayload
                ? P.buildAutoResumePayload(id)
                : { target: 'pocketmail-media-frame', cmd: 'AUTO_RESUME_PLAYBACK' },
              '*'
            );
          } else {
            entry?.frame?.contentWindow?.postMessage(
              { target: 'pocketmail-media-frame', cmd: 'TAB_AUDIO_AUTO_RESUME' },
              '*'
            );
          }
        } catch (_) {}
      });
    }
    P.renderOperaRail?.();
    P.renderNowPlayingBar?.();
  };

  P.handleAudioWindowMessage = function (e, sourceEntry) {
    const st = P.state;
    const data = e.data;
    if (!data) return false;

    const resolveAppId = (fallback = '') =>
      sourceEntry?.appId ||
      (typeof data.flatFrameName === 'string' && data.flatFrameName.startsWith('pm-media-frame-')
        ? data.flatFrameName.replace('pm-media-frame-', '')
        : fallback);

    if (data.type === 'PM_NON_MIRROR_VOLUME_CHANGED') {
      const appId = resolveAppId(data.appId || '');
      if (appId) {
        P.resetNowPlayingVolumeOptimisticLock?.(appId);
        const rawVol = Number(data.volume);
        const nextVol = Number.isFinite(rawVol) ? Math.round(Math.min(1, Math.max(0, rawVol)) * 100) / 100 : 1.0;
        const nextMuted = Boolean(data.muted);
        const prevSaved = getSavedAppVolume(appId);
        const nextLastNonZero = !nextMuted && nextVol > 0.001 ? nextVol : prevSaved.lastNonZeroVolume;
        if (!st.appSettings.mediaVolumeMap || typeof st.appSettings.mediaVolumeMap !== 'object') {
          st.appSettings.mediaVolumeMap = {};
        }
        st.appSettings.mediaVolumeMap[appId] = {
          volume: nextVol,
          muted: nextMuted,
          lastNonZeroVolume: nextLastNonZero
        };
        const prevPb = st.framePlaybackStates.get(appId);
        if (prevPb) {
          prevPb.volume = nextVol;
          prevPb.muted = nextMuted;
          prevPb.lastNonZeroVolume = nextLastNonZero;
        }
        if (st.bgNowPlayingState && st.bgNowPlayingState.appId === appId) {
          st.bgNowPlayingState = {
            ...st.bgNowPlayingState,
            volume: nextVol,
            muted: nextMuted,
            lastNonZeroVolume: nextLastNonZero
          };
        }
        P.renderNowPlayingBar?.();
      }
      return true;
    }

    if (data.type === 'PM_SIDEBAR_TOOK_OVER_AUDIO') {
      const appId = resolveAppId('');
      if (appId) {
        st.pendingSidebarAudioTakeoverSet.delete(appId);
        st.bgMasterAudioSet.delete(appId);
        P.cleanupSidebarMsePlayer(appId);
        P.cleanupSidebarSpEmePlayer(appId);
        browser.runtime.sendMessage({ type: 'STOP_SINGLE_BG_AUDIO_APP', appId }).catch(() => {});
        P.renderOperaRail?.();
        P.renderNowPlayingBar?.();
      }
      return true;
    }

    if (data.type === 'PM_SP_SIDEBAR_PLAYPAUSE_CLICK') {
      const appId = resolveAppId('spotify');
      const aria = String(data.aria || '').toLowerCase();
      if (aria.includes('pause')) {
        st.bgMasterAudioSet.delete(appId);
        st.pendingSidebarAudioTakeoverSet.delete(appId);
        if (st.currentAudibleBgAppId === appId) {
          st.currentAudibleBgAppId = null;
        }
        const prevPb = st.framePlaybackStates.get(appId);
        if (prevPb) {
          prevPb.isPlaying = false;
          prevPb.updatedAt = Date.now();
        }
        P.renderOperaRail?.();
        P.renderNowPlayingBar?.();
      }
      browser.runtime
        .sendMessage({ type: 'PM_SP_SIDEBAR_PLAYPAUSE_CLICK', appId, aria: data.aria || '' })
        .catch(() => {});
      return true;
    }

    if (data.type === 'PM_SP_EME_BRIDGE') {
      const appId = resolveAppId('');
      if (appId) {
        if (!data.alreadyRoutedToBg) {
          try {
            const bgWin =
              browser.extension && typeof browser.extension.getBackgroundPage === 'function'
                ? browser.extension.getBackgroundPage()
                : null;
            if (bgWin && typeof bgWin.__pmHandleSpEmeBridge === 'function') {
              bgWin.__pmHandleSpEmeBridge(appId, data, 'sidebar');
            } else if (st.sidebarLifecyclePort) {
              st.sidebarLifecyclePort.postMessage({ type: 'FORWARD_SP_EME_BRIDGE', appId, data });
            }
          } catch (_) {
            if (st.sidebarLifecyclePort) {
              try {
                st.sidebarLifecyclePort.postMessage({ type: 'FORWARD_SP_EME_BRIDGE', appId, data });
              } catch (__) {}
            }
          }
        }

        if (data.bridgeType === 'STOP_PLAYBACK') {
          if (st.bgMasterAudioSet.has(appId) && !data.explicitStop) return true;
          st.pendingSidebarAudioTakeoverSet.delete(appId);
          st.bgMasterAudioSet.delete(appId);
          const prevPb = st.framePlaybackStates.get(appId);
          const nextUrl =
            (data.href && !data.href.includes('pm_boot=1') ? data.href : '') ||
            sourceEntry?.currentUrl ||
            prevPb?.resumeUrl ||
            '';
          if (sourceEntry && nextUrl) sourceEntry.currentUrl = nextUrl;
          const pb = {
            ...(prevPb || {}),
            isPlaying: false,
            currentTime: 0,
            resumeUrl: nextUrl,
            title: prevPb?.title || '',
            updatedAt: Date.now()
          };
          st.framePlaybackStates.set(appId, pb);
          if (st.currentAudibleBgAppId === appId) st.currentAudibleBgAppId = null;
          P.renderOperaRail?.();
          P.renderNowPlayingBar?.();
          P.syncPersistentSessionToBackground(appId, nextUrl, pb);
        } else if (data.bridgeType === 'SYNC_TIME') {
          const targetEntry = sourceEntry || st.mediaFramePool.get(appId);
          const isSuppressedInactive =
            appId !== st.activeRailAppId &&
            Boolean(targetEntry?.suppressedWhileInactive || !P.isAppAllowedForBgAudio(appId));
          if (isSuppressedInactive && !data.paused) {
            try {
              targetEntry?.frame?.contentWindow?.postMessage(
                { target: 'pocketmail-media-frame', cmd: 'PAUSE_LOCAL_MEDIA' },
                '*'
              );
            } catch (_) {}
            browser.runtime
              .sendMessage({ type: 'STOP_SINGLE_BG_AUDIO_APP', appId, clearPlaybackState: true })
              .catch(() => {});
            return true;
          }
          const isNonPlayableYt =
            appId === 'youtube' &&
            (data.href || sourceEntry?.currentUrl) &&
            !P.isPlayableYouTubeUrl(data.href || sourceEntry?.currentUrl);
          const isInSelectedPriorityPauseGrace =
            appId !== st.activeRailAppId &&
            Date.now() < (recentPriorityPausedUntilMap.get(appId) || 0);
          if (!data.paused && !isNonPlayableYt && !isInSelectedPriorityPauseGrace) {
            if (appId === st.activeRailAppId) {
              P.pauseOtherSidebarMediaFrames(appId);
            }
            let hasPendingStaging = false;
            try {
              const bgWin =
                browser.extension && typeof browser.extension.getBackgroundPage === 'function'
                  ? browser.extension.getBackgroundPage()
                  : null;
              hasPendingStaging = Boolean(bgWin?.FoxHubBg?.bgStagingSpPlayers?.has(appId));
            } catch (_) {}
            if (!hasPendingStaging) {
              st.pendingSidebarAudioTakeoverSet.delete(appId);
            }
            st.bgMasterAudioSet.delete(appId);
            const prevPb = st.framePlaybackStates.get(appId);
            const savedVol = getSavedAppVolume(appId);
            const prevWasPlaying = Boolean(prevPb?.isPlaying);
            const prevAudible = st.currentAudibleBgAppId;
            const liveSec = Math.floor(Number(data.currentTime) || 0);
            let nextResumeUrl =
              (data.href && !data.href.includes('pm_boot=1') ? data.href : '') ||
              sourceEntry?.currentUrl ||
              prevPb?.resumeUrl ||
              (appId === 'youtube' ? 'https://www.youtube.com/' : 'https://open.spotify.com/');
            if (appId === 'youtube' && nextResumeUrl) {
              try {
                const u = new URL(nextResumeUrl);
                if (u.pathname.startsWith('/watch') && liveSec >= 1) {
                  u.searchParams.set('t', `${liveSec}s`);
                  nextResumeUrl = u.href;
                }
              } catch (_) {}
            }
            if (sourceEntry && nextResumeUrl) sourceEntry.currentUrl = nextResumeUrl;
            const pb = {
              ...(prevPb || {}),
              isPlaying: true,
              currentTime: liveSec,
              duration: Number(data.duration) || prevPb?.duration || 0,
              resumeUrl: nextResumeUrl,
              title: (data.trackTitle && String(data.trackTitle).trim()) || prevPb?.title || (appId === 'youtube' ? 'YouTube' : 'Spotify'),
              artist: data.artist !== undefined ? String(data.artist) : (prevPb?.artist || ''),
              artworkUrl: data.artworkUrl !== undefined ? String(data.artworkUrl) : (prevPb?.artworkUrl || ''),
              canPrev: data.canPrev !== undefined ? Boolean(data.canPrev) : (prevPb?.canPrev !== false),
              canNext: data.canNext !== undefined ? Boolean(data.canNext) : (prevPb?.canNext !== false),
              volume: typeof prevPb?.volume === 'number' ? prevPb.volume : savedVol.volume,
              muted: typeof prevPb?.muted === 'boolean' ? prevPb.muted : savedVol.muted,
              lastNonZeroVolume: prevPb?.lastNonZeroVolume || savedVol.lastNonZeroVolume,
              updatedAt: Date.now()
            };
            st.framePlaybackStates.set(appId, pb);
            P.recordTrackUrlTitle?.(appId, pb.resumeUrl, pb.title);
            if (st.currentAudibleBgAppId !== appId) st.currentAudibleBgAppId = appId;
            if (!prevWasPlaying || prevAudible !== st.currentAudibleBgAppId) {
              P.renderOperaRail?.();
              P.renderNowPlayingBar?.();
            }
            if (
              !prevWasPlaying ||
              pb.resumeUrl !== prevPb?.resumeUrl ||
              Date.now() - st.lastPersistentPlaybackSyncAt > 4000
            ) {
              st.lastPersistentPlaybackSyncAt = Date.now();
              P.syncPersistentSessionToBackground(appId, pb.resumeUrl, pb);
            }
          } else {
            if (
              (st.pendingSidebarAudioTakeoverSet.has(appId) || st.bgMasterAudioSet.has(appId)) &&
              !data.explicitPause &&
              !isNonPlayableYt
            ) {
              return true;
            }
            st.pendingSidebarAudioTakeoverSet.delete(appId);
            st.bgMasterAudioSet.delete(appId);
            const prevPb = st.framePlaybackStates.get(appId);
            const prevWasPlaying = Boolean(prevPb?.isPlaying);
            const prevAudible = st.currentAudibleBgAppId;
            const nextUrl =
              (data.href && !data.href.includes('pm_boot=1') ? data.href : '') ||
              sourceEntry?.currentUrl ||
              prevPb?.resumeUrl ||
              '';
            const pb = {
              ...(prevPb || {}),
              isPlaying: false,
              currentTime: Math.floor(Number(data.currentTime) || prevPb?.currentTime || 0),
              resumeUrl: nextUrl,
              title: prevPb?.title || '',
              updatedAt: Date.now()
            };
            st.framePlaybackStates.set(appId, pb);
            if (st.currentAudibleBgAppId === appId) st.currentAudibleBgAppId = null;
            if (prevWasPlaying || prevAudible !== st.currentAudibleBgAppId) {
              P.renderOperaRail?.();
              P.renderNowPlayingBar?.();
              P.syncPersistentSessionToBackground(appId, nextUrl, pb);
            }
          }
        }
      }
      return true;
    }

    if (data.type === 'PM_BG_AUDIO_CHUNK' && data.chunk) {
      const appId = resolveAppId('');
      if (appId) {
        const targetEntry = sourceEntry || st.mediaFramePool.get(appId);
        if (appId !== st.activeRailAppId && (targetEntry?.suppressedWhileInactive || !P.isAppAllowedForBgAudio(appId))) {
          P.cleanupSidebarMsePlayer(appId);
          try {
            targetEntry?.frame?.contentWindow?.postMessage(
              { target: 'pocketmail-media-frame', cmd: 'PAUSE_LOCAL_MEDIA' },
              '*'
            );
          } catch (_) {}
          return true;
        }
        if (st.pendingSidebarAudioTakeoverSet.has(appId)) {
          st.pendingSidebarAudioTakeoverSet.delete(appId);
          browser.runtime.sendMessage({ type: 'STOP_SINGLE_BG_AUDIO_APP', appId }).catch(() => {});
        }
        if (appId === st.activeRailAppId) {
          P.pauseOtherSidebarMediaFrames(appId);
        }
        let player = st.sidebarMsePlayers.get(appId);
        if (!player) {
          const savedMseVol = getSavedAppVolume(appId);
          const ms = new MediaSource();
          const objUrl = URL.createObjectURL(ms);
          const audioEl = document.createElement('audio');
          audioEl.autoplay = true;
          audioEl.muted = Boolean(savedMseVol.muted);
          audioEl.volume = savedMseVol.volume;
          audioEl.src = objUrl;
          document.body.appendChild(audioEl);
          player = { ms, audioEl, sb: null, queue: [], objUrl };
          st.sidebarMsePlayers.set(appId, player);

          const appendNextOrTrim = (item) => {
            try {
              player.sb.appendBuffer(item);
            } catch (err) {
              if (err && err.name === 'QuotaExceededError' && player.sb && !player.sb.updating && player.sb.buffered.length > 0) {
                try {
                  const bStart = player.sb.buffered.start(0);
                  const ct = Number(player.audioEl.currentTime) || 0;
                  const cutEnd = Math.min(Math.max(bStart, ct - 2), Math.max(bStart + 4, ct - 8));
                  if (cutEnd > bStart + 0.1) {
                    player.queue.unshift(item);
                    player.sb.remove(bStart, cutEnd);
                  }
                } catch (_) {}
              }
            }
          };

          ms.addEventListener('sourceopen', () => {
            try {
              player.sb = ms.addSourceBuffer('audio/webm;codecs=opus');
              player.sb.addEventListener('updateend', () => {
                try {
                  if (player.audioEl.currentTime > 35 && !player.sb.updating && player.sb.buffered.length > 0) {
                    const start = player.sb.buffered.start(0);
                    if (player.audioEl.currentTime - start > 25) {
                      player.sb.remove(start, player.audioEl.currentTime - 15);
                      return;
                    }
                  }
                  if (player.queue.length > 0 && !player.sb.updating) {
                    appendNextOrTrim(player.queue.shift());
                  }
                  if (player.audioEl.paused) player.audioEl.play().catch(() => {});
                } catch (_) {}
              });
              if (player.queue.length > 0 && !player.sb.updating) {
                appendNextOrTrim(player.queue.shift());
              }
            } catch (_) {}
          });
        }

        if (player.sb && !player.sb.updating && player.queue.length === 0) {
          try {
            player.sb.appendBuffer(data.chunk);
          } catch (err) {
            if (err && err.name === 'QuotaExceededError' && player.sb && !player.sb.updating && player.sb.buffered.length > 0) {
              try {
                const bStart = player.sb.buffered.start(0);
                const ct = Number(player.audioEl.currentTime) || 0;
                const cutEnd = Math.min(Math.max(bStart, ct - 2), Math.max(bStart + 4, ct - 8));
                if (cutEnd > bStart + 0.1) {
                  player.queue.unshift(data.chunk);
                  player.sb.remove(bStart, cutEnd);
                }
              } catch (_) {}
            } else if (player.queue.length < 120) {
              player.queue.push(data.chunk);
            }
          }
        } else if (player.queue.length < 120) {
          player.queue.push(data.chunk);
        }
      }
      return true;
    }

    if (data.type === 'PM_FRAME_PLAYBACK_STATE') {
      if (typeof data.initialAutoplayPolicy === 'string') {
        st.lastDetectedAutoplayPolicy = data.initialAutoplayPolicy;
      }
      const appId = resolveAppId('');
      if (appId) {
        const targetEntry = sourceEntry || st.mediaFramePool.get(appId);
        const candidateUrl = data.resumeUrl || targetEntry?.currentUrl || '';
        const isNonPlayableYt = appId === 'youtube' && candidateUrl && !P.isPlayableYouTubeUrl(candidateUrl);
        const isDisallowedInactiveFrame =
          appId !== st.activeRailAppId &&
          Boolean(targetEntry?.suppressedWhileInactive || !P.isAppAllowedForBgAudio(appId));
        if (isDisallowedInactiveFrame && data.isPlaying) {
          P.cleanupSidebarMsePlayer(appId);
          if (st.currentAudibleBgAppId === appId) st.currentAudibleBgAppId = null;
          try {
            targetEntry?.frame?.contentWindow?.postMessage(
              { target: 'pocketmail-media-frame', cmd: 'PAUSE_LOCAL_MEDIA' },
              '*'
            );
          } catch (_) {}
          browser.runtime
            .sendMessage({ type: 'STOP_SINGLE_BG_AUDIO_APP', appId, clearPlaybackState: true })
            .catch(() => {});
        }
        const isInSelectedPriorityPauseGrace =
          appId !== st.activeRailAppId &&
          Date.now() < (recentPriorityPausedUntilMap.get(appId) || 0);
        const effectivePlaying =
          isNonPlayableYt || isDisallowedInactiveFrame || isInSelectedPriorityPauseGrace
            ? false
            : Boolean(data.isPlaying);
        if (isNonPlayableYt) {
          st.pendingSidebarAudioTakeoverSet.delete('youtube');
          if (st.currentAudibleBgAppId === 'youtube') st.currentAudibleBgAppId = null;
        }
        if (effectivePlaying && appId === st.activeRailAppId) {
          P.pauseOtherSidebarMediaFrames(appId);
        }
        const prevPb = st.framePlaybackStates.get(appId);
        const prevIsPlaying = Boolean(prevPb?.isPlaying);
        const isTakeoverOrMse =
          !isNonPlayableYt &&
          (st.sidebarMsePlayers.has(appId) ||
            st.pendingSidebarAudioTakeoverSet.has(appId) ||
            st.bgMasterAudioSet.has(appId));
        if (!effectivePlaying && !isTakeoverOrMse && st.currentAudibleBgAppId === appId) {
          st.currentAudibleBgAppId = null;
        }
        const savedPbVol = getSavedAppVolume(appId);
        const pb = {
          isPlaying: Boolean(effectivePlaying || isTakeoverOrMse),
          currentTime: isNonPlayableYt ? 0 : Number(data.currentTime) || 0,
          duration: Number(data.duration) || prevPb?.duration || 0,
          resumeUrl: candidateUrl,
          title: data.title !== undefined ? String(data.title) : (prevPb?.title || ''),
          artist: data.artist !== undefined ? String(data.artist) : (prevPb?.artist || ''),
          album: data.album !== undefined ? String(data.album) : (prevPb?.album || ''),
          artworkUrl: data.artworkUrl !== undefined ? String(data.artworkUrl) : (prevPb?.artworkUrl || ''),
          canPrev: data.canPrev !== undefined ? Boolean(data.canPrev) : (prevPb?.canPrev !== false),
          canNext: data.canNext !== undefined ? Boolean(data.canNext) : (prevPb?.canNext !== false),
          muted:
            typeof data.muted === 'boolean'
              ? data.muted
              : typeof prevPb?.muted === 'boolean'
                ? prevPb.muted
                : savedPbVol.muted,
          volume:
            typeof data.volume === 'number' && Number.isFinite(data.volume)
              ? Math.min(1, Math.max(0, data.volume))
              : typeof prevPb?.volume === 'number' && Number.isFinite(prevPb.volume)
                ? prevPb.volume
                : savedPbVol.volume,
          lastNonZeroVolume: prevPb?.lastNonZeroVolume || savedPbVol.lastNonZeroVolume,
          updatedAt: Date.now()
        };
        st.framePlaybackStates.set(appId, pb);
        P.recordTrackUrlTitle?.(appId, pb.resumeUrl, pb.title);
        if (
          prevIsPlaying !== pb.isPlaying ||
          isNonPlayableYt ||
          pb.title !== prevPb?.title ||
          pb.artist !== prevPb?.artist
        ) {
          P.renderOperaRail?.();
        }
        P.renderNowPlayingBar?.();
        if (pb.resumeUrl && sourceEntry) sourceEntry.currentUrl = pb.resumeUrl;
        if (pb.isPlaying || P.isAppPersistent?.(appId)) {
          P.syncPersistentSessionToBackground(appId, pb.resumeUrl, pb);
        }
      }
      return true;
    }

    return false;
  };

  P.bindPageHideHandoff = function () {
    const st = P.state;
    if (st.IS_POPOUT_VIEW) return;

    window.addEventListener('pagehide', () => {
      const activeMseIds = new Set(st.sidebarMsePlayers.keys());
      st.sidebarMsePlayers.forEach((_, id) => P.cleanupSidebarMsePlayer(id));
      if (!st.sidebarInitCompleted) return;
      if (
        !st.IS_SIDEBAR_VIEW &&
        st.mediaFramePool.size === 0 &&
        st.pendingSidebarAudioTakeoverSet.size === 0 &&
        st.bgMasterAudioSet.size === 0
      ) {
        return;
      }
      const mode = st.appSettings.persistenceMode || 'selected';
      if (mode === 'eco' && st.appSettings.keepAudioPlayingWhenClosed === false) return;

      const savedUrls = {};
      const playingApps = [];
      const addedPlayingIds = new Set();
      st.mediaFramePool.forEach((entry, id) => {
        if (id.startsWith('adhoc-')) return;
        const pb = st.framePlaybackStates.get(id);
        let bestUrl = entry.currentUrl || pb?.resumeUrl || entry.restoredUrl || '';
        if (id === 'youtube' && bestUrl && pb?.resumeUrl) {
          try {
            const curU = new URL(bestUrl);
            const pbU = new URL(pb.resumeUrl);
            if (
              curU.pathname.startsWith('/watch') &&
              pbU.pathname.startsWith('/watch') &&
              curU.searchParams.get('v') === pbU.searchParams.get('v') &&
              pbU.searchParams.get('t')
            ) {
              bestUrl = pb.resumeUrl;
            }
          } catch (_) {}
        }
        if (bestUrl && !P.isTransientAuthOrBootUrl?.(bestUrl) && (P.isAppPersistent?.(id) || P.isAppAllowedForBgAudio(id))) {
          savedUrls[id] = bestUrl;
          st.hibernatedAppUrls.set(id, bestUrl);
          if (P.isAppPersistent?.(id)) st.knownOpenPersistentIds.add(id);
        }
        if (!P.isAppAllowedForBgAudio(id)) {
          try {
            entry.frame.contentWindow?.postMessage(
              { target: 'pocketmail-media-frame', cmd: 'PAUSE_LOCAL_MEDIA' },
              '*'
            );
          } catch (_) {}
          return;
        }
        if (id === 'youtube' && !P.isPlayableYouTubeUrl(bestUrl)) return;
        const wasPlayingOrTakeover =
          (pb && pb.isPlaying && Date.now() - pb.updatedAt < 60000) ||
          activeMseIds.has(id) ||
          st.pendingSidebarAudioTakeoverSet.has(id) ||
          st.bgMasterAudioSet.has(id);
        if (wasPlayingOrTakeover && bestUrl) {
          addedPlayingIds.add(id);
          playingApps.push({
            appId: id,
            url: bestUrl,
            title: pb?.title || '',
            artist: pb?.artist || '',
            currentTime: Number(pb?.currentTime) || 0
          });
        }
      });

      const bgCandidateIds = new Set([
        ...st.pendingSidebarAudioTakeoverSet,
        ...st.bgMasterAudioSet,
        ...(st.currentAudibleBgAppId ? [st.currentAudibleBgAppId] : [])
      ]);
      bgCandidateIds.forEach((bgId) => {
        if (!addedPlayingIds.has(bgId) && P.isAppAllowedForBgAudio(bgId)) {
          const fallbackUrl =
            bgId === 'spotify'
              ? 'https://open.spotify.com/'
              : bgId === 'youtube'
                ? 'https://www.youtube.com/'
                : P.getAppsApi()?.getAppById(bgId, st.appSettings)?.defaultUrl || '';
          const bgUrl =
            st.hibernatedAppUrls.get(bgId) ||
            st.appSettings.persistentSavedAppUrls?.[bgId] ||
            st.framePlaybackStates.get(bgId)?.resumeUrl ||
            fallbackUrl;
          if (bgUrl) {
            addedPlayingIds.add(bgId);
            playingApps.push({
              appId: bgId,
              url: bgUrl,
              title: st.framePlaybackStates.get(bgId)?.title || ''
            });
          }
        }
      });

      P.saveFastBootCache();

      browser.runtime
        .sendMessage({
          type: 'SIDEBAR_CLOSED_HANDOFF',
          activeAppId: st.activeRailAppId && !st.activeRailAppId.startsWith('adhoc-') ? st.activeRailAppId : 'pocketmail',
          openPersistentAppIds: Array.from(st.knownOpenPersistentIds).filter((id) => P.isAppPersistent?.(id)),
          savedUrls,
          playingApps
        })
        .catch(() => {});
    });
  };

  P.recordTrackUrlTitle = function (appId, rawUrl, rawTitle) {
    const st = P.state;
    if (appId !== 'spotify' || !rawUrl || !rawTitle) return;
    const cleanTitle = String(rawTitle).trim();
    if (!cleanTitle || cleanTitle.toLowerCase() === 'spotify') return;
    try {
      const p = (new URL(String(rawUrl)).pathname || '').replace(/\/+$/, '');
      if (!/^\/track\/[^/]+$/i.test(p)) return;
      const key = `${appId}:${p}`;
      if (!st.trackUrlTitleMap.has(key)) {
        st.trackUrlTitleMap.set(key, cleanTitle);
        if (st.trackUrlTitleMap.size > 40) {
          const firstKey = st.trackUrlTitleMap.keys().next().value;
          if (firstKey) st.trackUrlTitleMap.delete(firstKey);
        }
      }
    } catch (_) {}
  };

  P.resolveSpotifyReopenUrl = function (rawUrl, activeMeta = null) {
    const st = P.state;
    if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
    try {
      const u = new URL(rawUrl);
      if (!u.hostname.toLowerCase().includes('spotify.com')) return rawUrl;
      const p = (u.pathname || '').replace(/\/+$/, '');
      if (!/^\/track\/[^/]+$/i.test(p)) return rawUrl;
      const meta = activeMeta || st.pendingTakeoverMeta?.get('spotify') || st.bgNowPlayingState || null;
      const activeTitle = String(meta?.trackTitle || meta?.title || st.bgNowPlayingState?.title || '').trim();
      if (!activeTitle || activeTitle.toLowerCase() === 'spotify') return rawUrl;
      let metaPath = '';
      if (meta?.resumeUrl) {
        try {
          metaPath = (new URL(String(meta.resumeUrl)).pathname || '').replace(/\/+$/, '');
        } catch (_) {}
      }
      const origTitle = String(
        (metaPath === p ? meta?.urlTrackTitle : '') ||
          st.trackUrlTitleMap?.get(`spotify:${p}`) ||
          ''
      ).trim();
      if (origTitle && origTitle.toLowerCase() !== activeTitle.toLowerCase()) {
        return 'https://open.spotify.com/';
      }
    } catch (_) {}
    return rawUrl;
  };

  P.buildAutoResumePayload = function (appId) {
    const st = P.state;
    const meta = st.pendingTakeoverMeta?.get(appId) || null;
    const pb = st.framePlaybackStates?.get(appId) || null;
    const np = st.bgNowPlayingState && st.bgNowPlayingState.appId === appId ? st.bgNowPlayingState : null;
    const rawTitle = meta?.trackTitle || meta?.title || np?.title || pb?.title || '';
    const expectedTrackTitle = rawTitle && rawTitle.toLowerCase() !== 'spotify' ? rawTitle : '';
    const baseTime = Number(meta?.currentTime ?? np?.currentTime ?? pb?.currentTime ?? 0) || 0;
    const expectedDuration = Number(meta?.duration ?? np?.duration ?? pb?.duration ?? 0) || 0;
    const handedOffAt = Number(meta?.handedOffAt) || 0;
    let expectedTime = baseTime;
    if (!st.isAutoPausedByExternalTab && !meta?.autoPausedByTab && handedOffAt > 0 && baseTime >= 0) {
      const elapsedMs = Date.now() - handedOffAt;
      if (elapsedMs > 0 && elapsedMs < 30000) {
        expectedTime = Math.round((baseTime + elapsedMs / 1000) * 10) / 10;
        if (expectedDuration > 0) {
          expectedTime = Math.min(expectedTime, Math.max(0, expectedDuration - 0.5));
        }
      }
    }
    return {
      target: 'pocketmail-media-frame',
      cmd: 'AUTO_RESUME_PLAYBACK',
      expectedTrackTitle,
      expectedArtist: meta?.artist || np?.artist || pb?.artist || '',
      expectedTime,
      expectedDuration
    };
  };

  P.audioController = {
    isAppAllowedForBgAudio: P.isAppAllowedForBgAudio,
    isPlayableYouTubeUrl: P.isPlayableYouTubeUrl,
    getResolvedNowPlayingState: P.getResolvedNowPlayingState,
    sendNowPlayingCommand: P.sendNowPlayingCommand,
    cleanupSidebarMsePlayer: P.cleanupSidebarMsePlayer,
    pauseOtherSidebarMediaFrames: P.pauseOtherSidebarMediaFrames
  };
})(typeof window !== 'undefined' ? window : this);
