# FoxHub for Firefox

<p align="center">
  <img src="icons/icon-128.png" width="96" height="96" alt="FoxHub Icon" />
</p>

<p align="center">
  <a href="https://addons.mozilla.org/firefox/addon/foxhub-firefox-sidebar/"><strong>Install on Firefox Add-ons (AMO)</strong></a> · <strong>v2.9.0</strong> · <strong>100% Local &amp; Open Source (MPL-2.0)</strong>
</p>

**FoxHub** is a local multi-account Gmail inbox and Opera GX-style social, AI & media sidebar web panel built for Firefox—with universal Mini "Now Playing" controls covering both sidebar players and regular browser tabs.

Instead of keeping ten pinned tabs open just to grab login verification codes, reply to messages, pause a YouTube tab, change a Spotify track, ask an AI assistant, or scroll Reels while working, FoxHub keeps your inbox and web apps tucked cleanly in the Firefox sidebar (`Alt+Shift+M`), toolbar popup (`Alt+Shift+F`), or a standalone popout window (`Alt+Shift+W`) right next to your active tab.

![FoxHub Demo](demo/foxhub-demo.gif)

> Full high-res video: [`demo/foxhub-demo.mp4`](demo/foxhub-demo.mp4)

## Why I Built This

1. **Copying email verification codes in the same window:** Whenever a site asks for a login code, FoxHub detects it from incoming emails using context-scored parsing and gives you a one-click **Copy** button right in the sidebar—no tab switching required.
2. **Social, AI & media apps that actually fit a sidebar:** Most desktop websites break or overflow horizontally inside a narrow sidebar. FoxHub adapts layouts for **21 built-in web apps** (**WhatsApp**, **Discord**, **Instagram**, **Telegram**, **Messenger**, **TikTok**, **X**, **Reddit**, **Bluesky**, **Spotify**, **YouTube** / **YT Music**, **Twitch**, **SoundCloud**, **Apple Music**, **ChatGPT**, **Google Gemini**, **Claude**, **Perplexity**, **Notion**, **Google Calendar**, and **Google Keep**) plus unlimited custom URLs with per-app Mobile/Desktop User-Agent overrides and a clean bottom navigation bar.
3. **Universal Mini Now Playing bar without webpage bloat:** Control **Spotify**, **YouTube**, **SoundCloud**, and **Apple Music** running in FoxHub *and* active audio/video inside your **regular Firefox browser tabs** from the same slim strip docked inside the sidebar—no floating overlays injected onto websites.
4. **Security & privacy first (100% local, zero telemetry):** Zero bundler/minification, zero external developer servers, zero analytics scripts, and zero data collection. Everything runs locally in Firefox between you and the sites you already use.

## Main Features

* **Multi-Account Gmail Inbox & 1-Click 2FA Code Copier:** Automatically detects signed-in Firefox Google accounts (`u/0`, `u/1`, `u/2`, etc.) in a unified inbox or per-account tabs. Context-scored extraction picks real 4–8 digit codes, alphanumeric OTPs, `G-XXXXXX` codes, and hyphenated activation/Steam keys (`XXXXX-XXXXX-XXXXX`) from the newest thread message while filtering out ZIPs, hex colors, URLs, and reference IDs. Supports quick reply, archive, delete, star, snooze, and Text-to-Speech.
* **21 Built-In Sidebar Web Apps + 4 AI Presets + Custom Apps:**
  * **Messaging & Social:** WhatsApp, Discord, Instagram (DMs, Reels, Feed, Explore, Profile), Telegram, Messenger, TikTok, X (Twitter), Reddit, Bluesky.
  * **Music & Video:** Spotify, YouTube (Home, Shorts, Subs, YT Music, Library), Twitch, SoundCloud, Apple Music.
  * **AI Assistants:** **ChatGPT**, **Google Gemini**, **Claude**, and **Perplexity** (pin to the rail with direct hotkeys using your own web sessions—no third-party wrapper or proxy).
  * **Productivity & Custom:** Notion, Google Calendar, Google Keep, plus unlimited custom apps (custom icon upload, accent color, Mobile/Desktop User-Agent mode) and right-click **"Open in FoxHub Sidebar"** for pages and links.
* **Universal Mini "Now Playing" Bar (Sidebar + Regular Browser Tabs):** Compact Opera GX/Arc-style strip docked inside FoxHub with a top-edge movable seek scrubber, inline volume slider & mute/restore (persisted per sidebar app; synced with Firefox's native tab mute for regular browser tabs without bloating saved settings), automatic switching with a subtle `1/2` source-switcher pill when 2+ sources are active/recent, click-to-focus the sidebar app or jump directly to the browser tab & window, always-visible `×` on browser tabs to hide a tab without pausing or closing it, lazy on-demand injection (`tab-media-controller.js` loads only on audible/controlled tabs), short (`< 4s`) ping filtering, and an ON/OFF toggle in **Settings → Audio**. *(Skip Prev/Next appears where a site exposes enabled skip controls like YouTube playlists/Shorts, YouTube Music, Spotify Web, SoundCloud, and Apple Music; live streams and basic embeds show Play/Pause and Mute.)*
* **Smart Audio Priority & External Tab Auto-Pause:** Foreground sidebar apps (like Instagram Reels) automatically take priority over background sidebar music, and regular Firefox tabs can automatically **Pause & Resume**, **Pause Only**, or **Play Together**.
* **Background Audio Keep-Alive:** Keeps **Spotify** (with gapless playlist transitions, forward-only timestamp continuity, and anti-throttling), **YouTube**, and **SoundCloud** playing smoothly even when FoxHub is closed or Firefox is minimized.
* **Unified Per-App Notifications, Chimes & Per-App Video Scrubber:** Per-app desktop notification toggles (`ON`/`OFF`) paired directly with chime selectors (or silent) in **Settings → Audio**, timed Quick Mute (`15m`, `1h`, `8h`, `24h`), bridged subframe web notifications, and per-app toggles (`TikTok`, `Instagram Reels`, `YouTube Shorts`) for FoxHub's interactive video loadbar.
* **Quick Switcher (`Ctrl+K` / `Cmd+K`), Frame Memory Cap & Theme Studio:** Spotlight-style command palette, capped keep-alive iframe pool (up to **6** frames, prioritizing messaging, notification-enabled, and active audio apps) with selectable persistence modes (*Selected*, *All*, *Eco*), live-searchable unified Settings, JSON export/import backup, customizable global & per-app shortcuts, optional copy-paste Firefox `userChrome.css` snippets (hide sidebar header, hover-to-expand drawer, rounded sidebar), and **True Night OLED (`#000`)** + 8 warm themes & custom wallpapers.

## Good to Know (Scope & Firefox Limits)

* **Sidebar placement:** Per Firefox/AMO rules, extensions run inside Firefox's native sidebar panel (`Alt+Shift+M`), toolbar popup (`Alt+Shift+F`), or popout window (`Alt+Shift+W`) rather than injecting directly into Firefox's browser chrome. Optional `userChrome.css` snippets are available to copy inside **Settings** if you want chrome-level tweaks.
* **Notifications while closed:** Gmail polls in the background even when FoxHub is closed. Social and messaging web panels send notifications while the sidebar or popout window stays open (Firefox tears down sidebar iframes when closed).
* **Intentionally focused:** FoxHub caps memory across its own sidebar frame pool, but does **not** bundle a cache/history cleaner or estimated RAM limiter for unrelated Firefox tabs.
* **WhatsApp call permissions:** Embedded frames delegate `microphone *`, `camera *`, `speaker-selection *`, `display-capture *`, and `fullscreen *`. If Firefox suppresses the permission prompt inside the sidebar, allow and remember mic/camera once on `web.whatsapp.com` in a normal tab.

## What's New in v2.9.0

* **Cross-Tab Browser Media Controls in Mini Now Playing:** Added lazy on-demand `src/content/tab-media-controller.js` and `src/background/bg-tab-media-ctrl.js` so FoxHub's existing Mini Now Playing bar can Play/Pause, seek, adjust volume/mute (synced with Firefox tab mute), skip Prev/Next (including auto-hidden YouTube overlays, playlists & Shorts, YouTube Music, Spotify Web, SoundCloud, and Apple Music), switch cleanly between active/recent sources (`1/2` pill), jump straight to the playing tab & window, or hide any browser tab with `×` (playing or paused) without closing or pausing it. Toggleable via **Settings → Audio → Control Regular Browser Tabs** with zero new permissions and zero webpage overlays.
* **WhatsApp Web Calls, All Tabs, PDF Viewer & Media Editor:** Fixed non-Chats tabs (**Calls**, **Status**, **Channels**, **Communities**, **Meta AI**, **Settings**, and **Profile**)—including WhatsApp's duplicate `id="side"` layout on **Calls** so it renders flush against the `56px` icon rail with both empty and open `#main` states; narrowed static CDN exclusions so `webtp.whatsapp.net/pdf-viewer/` opens in-app; expanded the media preview/editor to full `100vw` width; widened the compact avatar-rail breakpoint from `680px` to `880px`; and added WebRTC `microphone *` / `camera *` / `speaker-selection *` / `display-capture *` / `fullscreen *` iframe delegation plus a `!srcObject` guard so live call audio is never muted by the short notification-ping filter.
* **TikTok 2026 Feed, Profile Floating Action Rail & LIVE Recovery:** Kept TikTok's 2026 anchored For You action bar visible and clickable; styled the native open `AsideOneColumnSidebar` comments panel as a full-width slide-up bottom sheet at `z-index: 90` so verification prompts and dialogs remain visible above it; upgraded narrow profile video modals with a frosted floating **Like / Comments / Bookmark / Copy Link** vertical rail synced to native controls inside the sheet; fixed lingering floating actions (and hover-preview scrubber dots) on `/@username` profile grids after closing a modal via visibility, listing-grid, and `elementFromPoint` checks; fixed `/live` and `/@creator/live` cross-bundle navigation, `min-w-[960px]` lock, and blank-screen recovery; and protected Firefox's natively sent TikTok cookies (such as `msToken`).
* **YouTube Sidebar 2-Second Pause Fix:** Marked the current YouTube `/watch` ID as consumed as soon as playback runs, passes `1.5s`, receives a pause/gesture command, or sees a trusted click / `Space` / `k` / `MediaPlayPause` keypress so pausing sticks on the first attempt.
* **Instagram Comment Spacing:** Scoped flattening rules to prevent modal comment usernames from colliding with comment text.
* **Unified Notifications/Audio Hub & Per-App Video Loadbar Toggles:** Consolidated per-app notification toggles (`ON`/`OFF`) and chime dropdowns inside **Settings → Audio** (removing duplication from **Apps** and adding a direct jump button), bridged cross-origin subframe web notifications with an `8s` unread bounce guard and eviction-resistance bonus, hid badges on muted apps, and added per-app loadbar toggles for **TikTok**, **Instagram Reels**, and **YouTube Shorts**.

<details>
<summary>Previous Releases (v2.8.3, v2.8.2, v2.8.1, v2.8.0 &amp; earlier)</summary>

* **v2.8.3:** Strict normal-tab & Google account switcher (`ogs.google.com` / `AccountChooser`) isolation, WhatsApp `*.whatsapp.net` media upload/CORS bypass, zero-snap layout & `^ Nav` pill clearance, TikTok hashed-class slide-up comments drawer, and Instagram 2026 carousel height/clipping fixes.
* **v2.8.2:** WhatsApp leftmost icon rail alignment (`56px` rail + `64px` avatar rail + flexible `#main`), Instagram profile modal carousel/auto-start/mute isolation fixes, TikTok `video-detail` stacked comments layout, and context-scored Gmail 2FA/OTP code extractor.
* **v2.8.1:** WhatsApp Web (and Telegram / Discord) login session stability, messaging eviction priority, keep-alive pool cap raised `4` → `6`, and strict sidebar-only `onHeadersReceived` header isolation.
* **v2.8.0:** Mini "Now Playing" bar with top break-line movable scrubber, persistent per-app volume slider & mute/restore, Spotify close/reopen & multi-minute background audio overhaul, selected-app audio priority, 21 built-in presets, `Ctrl+K` Quick Switcher, right-click *"Open in FoxHub Sidebar"*, searchable unified Settings with JSON Backup/Restore & `userChrome.css` presets, and modular ES architecture.
* **v2.7.6–v2.7.9:** Extended WASAPI/Cubeb audio drain verification, gapless Spotify `bgNextSpPlayers` transitions, Web Audio keepalive + 1-minute alarm wake pulse, Quick Mute timed popover, customizable global & per-app keyboard shortcuts, True Night OLED (`#000`) zero-flash dark mode, and Live Audio Diagnostics Log viewer.
* **v2.6.5:** Sidebar right-click context menu, multi-message Gmail 2FA thread code extractor, interactive Reels/TikTok/Shorts video scrubber, Instagram lightbox comment/audio toggles, and Discord compact rail support.

</details>

## Privacy & Security

* **No Telemetry:** Zero tracking, zero usage metrics, and zero crash reporters.
* **No Middleman Servers:** Your emails and messages never pass through any third-party proxy or backend server.
* **Local Storage Only:** Preferences, themes, shortcuts, and local cache are stored strictly in Firefox's `browser.storage.local`. See [PRIVACY.md](PRIVACY.md) for details.

## How to Install

### Option 1: Firefox Add-ons (Official Signed Release)
Install the latest signed release directly from Mozilla Add-ons:
**[FoxHub: Gmail, Social & Media Sidebar on AMO](https://addons.mozilla.org/firefox/addon/foxhub-firefox-sidebar/)**

### Option 2: Install Packaged Add-on
Install or inspect [`foxhub-firefox.xpi`](foxhub-firefox.xpi) / [`foxhub-firefox.zip`](foxhub-firefox.zip) included in this repository (built straight from source with zero bundler or minification).

### Option 3: Load in Firefox Developer / Debugging Mode
1. Open Firefox and go to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on...**
3. Select [`manifest.json`](manifest.json) or [`foxhub-firefox.zip`](foxhub-firefox.zip) in this repository.

## Project Structure

```text
├── icons/                  # Transparent warm FoxHub icons (16px to 128px + SVG)
├── src/
│   ├── background/         # Modular Gmail sync, MSE/Widevine audio engine, tab-audio watcher, cross-tab media controller, shortcuts & framing
│   ├── content/            # Lightweight <8 KB tab watcher + lazy-loaded tab media controller, per-app optimizers, CSS & media mirror
│   ├── popup/              # Sidebar, popup & popout UI, Mini Now Playing bar, Quick Switcher & Theme Studio
│   ├── options/            # Full-page Settings synchronized with the sidebar drawer
│   └── shared/             # Schema, shared Settings UI, themes, Gmail client & 21-app catalog
├── tests/                  # 5-tier automated Firefox E2E, adversarial hardening & AMO lint suite
├── demo/                   # Demo video (.mp4) and preview (.gif)
├── manifest.json           # Firefox WebExtension manifest (v2.9.0)
├── STORE_LISTING.md        # Copy-ready AMO store summary, full description & release notes
├── PRIVACY.md              # Local-first privacy policy
└── LICENSE                 # Mozilla Public License 2.0 (MPL-2.0)
```

## Feedback & Feature Requests

If you have any feedback, run into a bug, or want to see a specific app or feature added, feel free to leave a review on the [Firefox Add-ons page](https://addons.mozilla.org/firefox/addon/foxhub-firefox-sidebar/) or open an issue right here on GitHub. I read everything and actively update the extension based on what people actually use.

## License

Released under the [Mozilla Public License 2.0 (MPL-2.0)](LICENSE).
