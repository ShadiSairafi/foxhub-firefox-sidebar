/**
 * FoxHub Content Core — Notification Mute, Shortcut Bindings Cache & Audio Ping Filter
 */

let siteNotificationsMuted = false;
let siteNotificationsMutedUntil = 0;
let mutedNotificationAppSet = new Set();

const cachedShortcutBindings = {
  globalShortcuts: { popup: 'Alt+Shift+F', sidebar: 'Alt+Shift+M', popout: 'Alt+Shift+W' },
  appShortcuts: {},
  appShortcutOpenMode: 'sidebar',
  quickSwitcherEnabled: true,
  quickSwitcherShortcut: 'Ctrl+K'
};

export function isSiteNotificationsMutedNow(appId = '') {
  return Boolean(
    siteNotificationsMuted ||
      (siteNotificationsMutedUntil > 0 && Date.now() < siteNotificationsMutedUntil) ||
      (appId && mutedNotificationAppSet.has(appId))
  );
}

export function getCachedShortcutBindings() {
  return cachedShortcutBindings;
}

export function syncFrameSettingsCache(s) {
  if (!s || typeof s !== 'object') return;
  if (s.muteSiteNotifications !== undefined || s.socialAppNotifySounds !== undefined) {
    siteNotificationsMuted = Boolean(s.muteSiteNotifications || s.socialAppNotifySounds === false);
  }
  if (s.muteSitesUntil !== undefined) {
    siteNotificationsMutedUntil = Number(s.muteSitesUntil || 0);
  }
  if (Array.isArray(s.mutedNotificationAppIds)) {
    mutedNotificationAppSet = new Set(s.mutedNotificationAppIds.filter((id) => typeof id === 'string' && id));
  }
  if (s.globalShortcuts && typeof s.globalShortcuts === 'object') {
    cachedShortcutBindings.globalShortcuts = {
      popup: 'Alt+Shift+F',
      sidebar: 'Alt+Shift+M',
      popout: 'Alt+Shift+W',
      ...s.globalShortcuts
    };
  }
  if (s.appShortcuts && typeof s.appShortcuts === 'object') {
    cachedShortcutBindings.appShortcuts = { ...s.appShortcuts };
  }
  if (typeof s.appShortcutOpenMode === 'string' && s.appShortcutOpenMode) {
    cachedShortcutBindings.appShortcutOpenMode = s.appShortcutOpenMode;
  }
  if (s.quickSwitcherEnabled !== undefined) {
    cachedShortcutBindings.quickSwitcherEnabled = s.quickSwitcherEnabled !== false;
  }
  if (typeof s.quickSwitcherShortcut === 'string' && s.quickSwitcherShortcut.trim()) {
    cachedShortcutBindings.quickSwitcherShortcut = s.quickSwitcherShortcut.trim();
  }
}

export function initNotificationMute(ctx, opt = null, hooks = {}) {
  if (ctx.isTopFrame || !ctx.isFoxHubMediaFrame) return;
  if (!window.wrappedJSObject || typeof exportFunction !== 'function') return;

  const frameAppId =
    (opt && opt.appId) ||
    (ctx.appMeta && ctx.appMeta.id) ||
    (typeof ctx.flatFrameName === 'string' && ctx.flatFrameName.startsWith('pm-media-frame-')
      ? ctx.flatFrameName.replace('pm-media-frame-', '')
      : '');

  const suppressUnreadCount = Boolean(
    (opt && opt.disableUnreadDetection) ||
      ctx.hasHost('spotify.com') ||
      ctx.hasHost('youtube.com') ||
      ctx.hasHost('youtu.be') ||
      ctx.hasHost('twitch.tv') ||
      ctx.hasHost('chatgpt.com') ||
      ctx.hasHost('openai.com') ||
      ctx.hasHost('gemini.google.com') ||
      ctx.hasHost('claude.ai') ||
      ctx.hasHost('anthropic.com') ||
      ctx.hasHost('perplexity.ai') ||
      ctx.hasHost('soundcloud.com') ||
      ctx.hasHost('sndcdn.com') ||
      ctx.hasHost('music.apple.com') ||
      ctx.hasHost('notion.so') ||
      ctx.hasHost('notion.site') ||
      ctx.hasHost('calendar.google.com') ||
      ctx.hasHost('keep.google.com')
  );

  const skipSocialAudioMute = Boolean(
    ctx.isMirrorAudioHost ||
      ctx.hasHost('tiktok.com') ||
      ctx.hasHost('twitch.tv') ||
      ctx.hasHost('soundcloud.com') ||
      ctx.hasHost('sndcdn.com') ||
      ctx.hasHost('music.apple.com')
  );

  try {
    const pageWin = window.wrappedJSObject;
    if (pageWin.Notification && !pageWin.__pmNotifWrapped) {
      pageWin.__pmNotifWrapped = true;
      const OrigNotif = pageWin.Notification;
      const WrappedNotif = exportFunction(function (title, options) {
        const mutedForApp = isSiteNotificationsMutedNow(frameAppId);
        if (!mutedForApp && typeof hooks.onWebNotification === 'function') {
          const safeTitle = typeof title === 'string' ? title.slice(0, 120) : '';
          let safeBody = '';
          let safeTag = '';
          try {
            if (options && typeof options === 'object') {
              if (typeof options.body === 'string') safeBody = options.body.slice(0, 220);
              if (typeof options.tag === 'string') safeTag = options.tag.slice(0, 80);
            }
          } catch (_) {}
          hooks.onWebNotification({
            title: safeTitle,
            body: safeBody,
            tag: safeTag,
            countUnread: !suppressUnreadCount
          });
        }
        const dummy = new pageWin.Object();
        exportFunction(() => {}, dummy, { defineAs: 'close' });
        exportFunction(() => {}, dummy, { defineAs: 'addEventListener' });
        exportFunction(() => {}, dummy, { defineAs: 'removeEventListener' });
        return dummy;
      }, pageWin);
      WrappedNotif.prototype = OrigNotif.prototype;
      try {
        Object.defineProperty(WrappedNotif, 'permission', {
          get: exportFunction(() => (isSiteNotificationsMutedNow(frameAppId) ? 'denied' : 'granted'), pageWin),
          configurable: true
        });
        if (typeof OrigNotif.requestPermission === 'function') {
          exportFunction(
            function (cb) {
              const res = isSiteNotificationsMutedNow(frameAppId) ? 'denied' : 'granted';
              if (typeof cb === 'function') {
                try { cb(res); } catch (_) {}
              }
              return pageWin.Promise.resolve(res);
            },
            WrappedNotif,
            { defineAs: 'requestPermission' }
          );
        }
      } catch (_) {}
      pageWin.Notification = WrappedNotif;
    }

    if (!skipSocialAudioMute && pageWin.HTMLMediaElement && pageWin.HTMLMediaElement.prototype && !pageWin.__pmSocialAudioMuteWrapped) {
      pageWin.__pmSocialAudioMuteWrapped = true;
      let lastUserClickInSocialFrameAt = 0;
      window.addEventListener(
        'pointerdown',
        (ev) => {
          if (ev && ev.isTrusted) lastUserClickInSocialFrameAt = Date.now();
        },
        { capture: true, passive: true }
      );
      const origSocialPlay = pageWin.HTMLMediaElement.prototype.play;
      exportFunction(
        function () {
          try {
            if (
              isSiteNotificationsMutedNow(frameAppId) &&
              this &&
              this.tagName === 'AUDIO' &&
              !this.srcObject &&
              Date.now() - lastUserClickInSocialFrameAt > 1500 &&
              (!Number.isFinite(this.duration) || this.duration < 8)
            ) {
              this.muted = true;
              this.volume = 0;
              return pageWin.Promise.resolve();
            }
          } catch (_) {}
          return origSocialPlay.call(this);
        },
        pageWin.HTMLMediaElement.prototype,
        { defineAs: 'play' }
      );
    }
  } catch (_) {}
}
