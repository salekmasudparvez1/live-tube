# LiveTube v1.1

Fast, privacy-focused YouTube web client rewritten from the Android Kotlin/Compose **LiveTube** project (`salekmasudparvez1/live-tube`) into a full-stack **React 19 + Vite + Express** application.

## What's New in v1.1

- **Resilient NewPipe/BravePipe-Inspired Video Player**: Streams directly via `/api/stream-proxy` with HTTP `Range` (`206 Partial Content`) forwarding, and automatically fails over to YouTube No-Cookie / Standard Embed (`enablejsapi=1` `postMessage` sync) whenever a native stream fails or returns restricted access.
- **YouTube Pro Obsidian UI**: Collapsible desktop left sidebar (expanded 240px with Library shortcuts & Subscriptions, collapsed 72px rail), sticky pill search bar with instant autocomplete dropdown, Theater Mode, Fullscreen, keyboard shortcuts (`Space`/`K`, `J`/`L`, `←`/`→`, `M`, `F`, `T`, `Esc`), mobile bottom navigation, and Dark/Light/System theme switching.
- **SponsorBlock Integration**: Automatic skipping for Sponsor, Self-Promo, Interaction, Intro, and Outro segments with color-coded seekbar markers and one-tap Undo.
- **Background Audio & Draggable Popup**: Switch seamlessly between full watch page, docked mini-player, draggable floating popup window, and audio-only background playback.
- **Local Privacy & Backup**: Zero Google login required. Subscriptions, playlists (including Watch Later), watch history, search history, and downloads stay in `localStorage`. Supports full JSON backup/restore as well as NewPipe/BravePipe JSON and YouTube Takeout CSV imports.
- **Installable App (PWA) & Local APK Slot**: Hosted directly from this project with standalone manifest, Workbox caching, Android/Desktop install button, iOS Add-to-Home-Screen guide, and offline banner. Placing a signed APK at `public/downloads/LiveTube-v1.0.apk` automatically activates `/downloads/LiveTube-v1.0.apk` direct downloads.

## Backend Proxy Routes (`server.ts`)

- `GET /api/feed` — Category feeds via YouTube InnerTube with Piped fallback
- `GET /api/suggestions` — Live autocomplete suggestions
- `GET /api/search` — Search with type & sort filters
- `GET /api/resolve` — Direct YouTube URL / Shorts / `@handle` resolver
- `GET /api/stream/:videoId` — Stream metadata, adaptive/muxed formats, and Up Next related videos
- `GET /api/stream-proxy` — Allowlisted HTTPS media streaming proxy supporting HTTP `Range` requests
- `GET /api/proxy-download` — Download proxy with attachment headers
- `GET /api/channel/:channelId` — Channel profile and uploaded videos
- `POST /api/subscriptions/feed` — Aggregated local RSS feed across subscribed channels
- `GET /api/sponsorblock/:videoId` — SponsorBlock skip segments
- `GET /api/diagnostics` — Latency & connectivity diagnostics

## Scripts

- `npm run dev` — Run Express + Vite middleware dev server on port `3000`
- `npm run build` — Build Vite client (`dist/client`) and bundle Express server (`dist/server.js`)
- `npm start` — Serve production build
- `npm run lint` — TypeScript check (`tsc --noEmit`)

## Credits

Created by **Salek Masud Parvez** — AI Engineer · Bangladesh (BD)  
[Portfolio](https://salekmasudparvez.vercel.app) · [salekmasudparvez@gmail.com](mailto:salekmasudparvez@gmail.com)
