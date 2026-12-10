# Firefox Add-ons (AMO) Store Listing Copy

Below is accurate, balanced copy you can paste directly when publishing `foxhub-firefox.zip` (**v2.9.0**) on [addons.mozilla.org](https://addons.mozilla.org/developers/). Every claim matches shipped behavior with honest caveats where browser or website limits apply.

## Name
FoxHub: Gmail, Social & Media Sidebar

## Short Summary (131 characters — under AMO's 132-character manifest limit)
Opera GX-style sidebar for WhatsApp, Discord, Instagram, TikTok, Spotify, YouTube, 4 AI apps, cross-tab media controls & Gmail 2FA.

## Full Description
100% Open-Source on GitHub (unminified source, MPL-2.0): https://github.com/ShadiSairafi/foxhub-firefox-sidebar — zero developer servers, zero analytics, and zero tracking.

I built FoxHub because I missed Opera GX's sidebar web panels in Firefox and wanted a clean way to keep messages, AI chats, music controls, and Gmail verification codes next to my active tab without juggling a row of pinned tabs.

FoxHub runs inside Firefox's sidebar (`Alt+Shift+M`), toolbar popup (`Alt+Shift+F`), or a standalone popout window (`Alt+Shift+W`), all customizable.

**Key Features:**

* **21 Built-In Sidebar Web Panels + Unlimited Custom Apps:** Pin any combination of **WhatsApp**, **Discord**, **Instagram** (DMs, Reels, Feed, Explore, Profile), **Telegram**, **Messenger**, **TikTok**, **X (Twitter)**, **Reddit**, **Bluesky**, **Spotify**, **YouTube** (including Shorts & YouTube Music), **Twitch**, **SoundCloud**, **Apple Music**, **ChatGPT**, **Google Gemini**, **Claude**, **Perplexity**, **Notion**, **Google Calendar**, and **Google Keep**. Add any custom website URL with per-app Mobile/Desktop User-Agent overrides, custom icons/accents, direct hotkeys, and right-click *"Open in FoxHub Sidebar"*.
* **Built-In AI Assistants (4 Presets + Custom URLs):** One-click sidebar access and assignable hotkeys for **ChatGPT**, **Google Gemini**, **Claude**, and **Perplexity** side-by-side with whatever page you are reading or working on. *(Uses your own signed-in web sessions—no paid add-on wrapper or third-party API proxy.)*
* **Universal Media Controls & Mini "Now Playing" Bar (Sidebar + Browser Tabs):** Control both sidebar music apps (**Spotify**, **YouTube**, **SoundCloud**, **Apple Music**) and active audio/video playing in your **regular Firefox browser tabs** from the single compact strip docked inside FoxHub—with **zero floating overlays injected onto webpages**:
  * Play/Pause, top-edge interactive seek bar, volume slider & mute (synced with Firefox's native tab mute for browser tabs), and click-title to switch straight to the sidebar app or jump directly to the browser tab & window.
  * Automatic source switching with a compact counter pill (`1/2`, `2/2`) whenever two or more streams are active/recent, plus an always-available `×` button on browser tabs to hide a tab from the bar without pausing or closing it (and a toggle in **Settings → Audio** to turn browser-tab tracking off completely).
  * *Honest site note:* Prev/Next skip buttons appear only when a webpage exposes enabled skip controls (such as YouTube playlists/Shorts, YouTube Music, Spotify Web, SoundCloud, and Apple Music). Live streams and simple embeds show Play/Pause and Mute; browser-protected Mozilla pages support tab mute and jump-to-tab.
* **Background Audio Keep-Alive & Smart Tab Auto-Pause:** Keep **Spotify** (with gapless playlist transitions and timestamp continuity), **YouTube**, and **SoundCloud** playing even when the sidebar is closed. Foreground sidebar apps (like Instagram Reels) automatically pause background sidebar music instead of overlapping, and audio in regular Firefox tabs can automatically **Pause & Resume**, **Pause Only**, or **Play Together**.
* **Multi-Account Gmail Inbox & 1-Click 2FA Codes:** Detects signed-in Firefox Google accounts (`u/0`, `u/1`, `u/2`, etc.) with unified or per-account inbox tabs, context-scored 1-click copying for OTP / `G-XXXXXX` verification codes and hyphenated keys from the newest thread message, plus quick reply, archive, delete, star, snooze, and text-to-speech.
* **Sidebar-Adapted Layouts & Per-App Video Scrubber:** Tailored narrow-sidebar layouts so desktop sites stay usable beside your tabs—including **WhatsApp Web** (collapsible avatar rail, Chats, Calls, Status, Channels, Communities, Meta AI, Settings & Profile tabs, full-width media editor, in-app PDF viewing, and mic/camera delegation for calls), **TikTok** (anchored For You feed, bottom-sheet comments, profile-video floating Like/Comments/Bookmark/Copy Link bar, and responsive LIVE view), **Instagram** (DMs, carousels, Reels & readable modal comment spacing), **Discord**, **Spotify**, **X**, and **Reddit**—plus an interactive reel scrubber with per-app toggles for TikTok, Instagram Reels, and YouTube Shorts.
* **Per-App Notifications, Chimes & Audio Hub:** Unified **Settings → Audio** controls with per-app desktop notification `ON`/`OFF` toggles, custom chime selection (or silent), timed Quick Mute (`15m`, `1h`, `8h`, `24h`), and background-audio toggles.
* **Quick Switcher, Memory Pool Cap, Themes & Backup:** Spotlight-style Quick Switcher (`Ctrl+K` / `Cmd+K`), capped keep-alive sidebar iframe pool (up to 6 frames, prioritizing messaging, notification-enabled, and active audio apps) with selectable persistence modes (*Selected*, *All*, *Eco*), searchable Settings, JSON export/import backup, customizable global & per-app shortcuts, and **True Night OLED (`#000`)** + 8 warm themes & custom wallpapers.

**Good to Know (Scope & Firefox Limits):**
* **Firefox sidebar rules:** Extensions live inside Firefox's built-in sidebar container and cannot permanently rewrite Firefox's outer toolbar chrome on their own (AMO policy). You can toggle FoxHub anytime with `Alt+Shift+M`, and **Settings** includes 3 optional copy-paste `userChrome.css` snippets (hide sidebar header, hover-to-expand drawer, rounded sidebar) if you want to customize Firefox's chrome yourself.
* **Background notifications:** Gmail checks in the background even when FoxHub is closed. Social and messaging web panels notify while the sidebar or popout window is open (Firefox unloads sidebar iframes once completely closed).
* **Focused, not a browser utility suite:** FoxHub manages its own sidebar frame memory cap, but intentionally does **not** include a cache/history cleaner or estimated RAM limiter for unrelated Firefox tabs.
* **WhatsApp calls mic permission:** If Firefox suppresses the microphone/camera prompt inside the sidebar on a call, allow and remember the permission once on `web.whatsapp.com` in a normal tab.

**Privacy & Security:**
* **100% open-source, readable code:** Built without bundlers or minifiers so anyone can inspect every file in the package or on GitHub (`ShadiSairafi/foxhub-firefox-sidebar`).
* **Zero telemetry or middleman servers:** FoxHub has no analytics, tracking, or remote backend. Your browser connects directly to Gmail and the sites you choose, and all preferences stay locally in `browser.storage.local`.

**Feedback & Support:**
Notice a layout break after a website updates, or want a feature added? Leave a review on AMO or open an issue on GitHub—fixes ship frequently based on real feedback.

---

## AMO Version Release Notes (v2.9.0)
Copy into the **"Release Notes for this version"** box when uploading v2.9.0:

* **New — Cross-Tab Browser Media Controls (in Mini Now Playing):** Control audio and video playing in your regular Firefox tabs right from FoxHub's existing Mini Now Playing bar—no floating overlays injected onto webpages and no new permissions required. Supports Play/Pause, seek (non-live media), volume/mute synced with Firefox's tab mute, Prev/Next skip where the page exposes enabled controls (including auto-hidden YouTube overlays, playlists & Shorts, YouTube Music, Spotify Web, SoundCloud, and Apple Music), click-to-jump straight to the tab, a compact `1/2` source-switcher pill when multiple streams are active/recent, an `×` button to hide any browser tab (playing or paused) without closing or pausing it, short (`< 4s`) notification-ping filtering, and an ON/OFF toggle in **Settings → Audio → Mini Now Playing**.
* **WhatsApp Web Fixes:**
  * Fixed the **Calls** tab (and non-Chats tabs including Status, Channels, Communities, Meta AI, Settings, and Profile), including WhatsApp's duplicate `id="side"` layout so Calls opens flush beside the icon rail instead of getting covered by the inactive Chats list.
  * Fixed in-app PDF viewer framing on `webtp.whatsapp.net/pdf-viewer/`.
  * Expanded the media preview/editor to full `100vw` sidebar width for easier captions and multi-image sending, and widened the collapsible avatar-rail breakpoint from `680px` to `880px`.
  * Enabled cross-origin iframe delegation for `microphone *`, `camera *`, `speaker-selection *`, `display-capture *`, and `fullscreen *`, and exempted live WebRTC `srcObject` call streams from the short notification-ping mute filter.
* **TikTok Fixes & Profile Action Stack:**
  * Restored visibility and clicks for TikTok's 2026 anchored For You action bar and styled the open native comments sidebar as a full-width slide-up bottom sheet layered below TikTok's dialogs and verification prompts.
  * Added a sleek frosted floating **Like / Comments / Bookmark / Copy Link** vertical rail on narrow profile video modals synced live with TikTok's native controls inside the drawer.
  * Fixed the floating action overlay (and custom video scrubber dot) lingering on `/@username` profile grids after closing a video modal, plus backdrop blur alignment and light/dark theme detection.
  * Fixed TikTok **LIVE** (`/live` and `/@creator/live`) bundle navigation, horizontal `min-width` lock, and blank-screen recovery when navigating back to For You, and preserved Firefox's natively attached TikTok cookies (such as `msToken`).
* **YouTube Sidebar Pause Fix:** Fixed a bug where pausing a YouTube `/watch` video inside the sidebar for the first time could auto-resume 2 seconds later.
* **Instagram Polish:** Added proper inline spacing between usernames and comment text inside Instagram modals.
* **Unified Notifications, Audio Hub & Per-App Loadbar Controls:**
  * Consolidated per-app notification toggles (`ON`/`OFF`) and custom chime selectors into **Settings → Audio** (removing duplicates from the **Apps** tab, with a quick jump link), bridged cross-origin subframe web notifications with repeat-alert bounce handling and eviction protection, and hid unread badges for muted apps.
  * Added per-app toggles (`TikTok`, `Instagram Reels`, `YouTube Shorts`) under the custom video loadbar setting so you can disable FoxHub's bar only on sites whose native bar you prefer.
