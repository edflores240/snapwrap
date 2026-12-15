# SnapWrap desktop app (Electron): design

Status: draft for the owner's approval. Nothing is built. Builds on `docs/DESKTOP_STRATEGY.md` and differs from it where noted (section "Differences from the strategy doc").

## Intent

Operators who run booths for customers need a booth that does not depend on venue Wi-Fi and prints without a dialog. The owner also plans a low-cost booth box (touchscreen, mini PC, webcam or DSLR, any printer) that ships with this app pre-installed. The app must also let operators **create and edit templates offline** and sync later. Login still needs internet.

Success: on a Windows laptop or the box, an operator signs in once online, prepares an event, then runs the whole booth with the network off (capture, templates, print), and everything syncs when the network returns, with no lost photos.

## What already exists (and shapes the design)

- The booth is the client page `/e/[slug]` (`app/e/[slug]/page.tsx`). It already saves every photo into an **IndexedDB upload queue** (`lib/upload-queue.ts`) with back-off and an online/offline banner, so capture is already offline tolerant.
- What still needs the network at start: loading the event (`events` select by slug), templates from `event.config.templates`, fonts and stickers from Supabase storage, and the app code itself.
- Printing today is a browser print popup (`window.print`, `lib/print-ready.ts`), which always shows the system dialog.
- The booth page is public (slug only); the admin and the template designer need a Supabase login.

## Goals
1. Windows app (Electron) first; the same build works on macOS for testing.
2. Kiosk-grade booth: fullscreen, camera permission pre-granted, screen never sleeps, operator-only exit.
3. Silent printing to a chosen printer with correct paper size and copies.
4. "Prepare for offline" per event; the booth then runs with no network.
5. Offline template editing with safe sync.
6. One web codebase: the app shows the same pages as the website, with a small optional bridge.

## Non-goals and anti-goals
- No code signing or notarization now (the owner accepts the Windows SmartScreen warning for self-installed copies; pre-installed boxes avoid it). Mac auto-update is therefore out.
- No DSLR tethering and no LAN server for guest phones in v1 (each gets its own design later).
- No forked "desktop UI". If a screen differs, it is the same component with a feature check.
- Anti-goal: an app that loses a photo. Photos reach disk before anything else.
- Android and iPad stay web/PWA.

## Approaches considered

**A. Thin shell on the hosted site, with a caching layer and a data bridge (chosen).** Electron loads `https://www.snapwrap.online`. The main process keeps a disk cache of immutable app assets and, per prepared event, the booth page and its data. Cheap to build, ships site updates instantly, no second build of the UI.
**B. Bundle a static export of the booth into the app.** True offline cold start, but the site is server-rendered with dynamic routes, so it needs a second build pipeline and a client-only booth entry. Deferred: revisit if A's cold-start offline proves fragile.
**C. Embed a local Next.js server.** Heaviest installer and update story. Rejected.

## Design

### Repository layout
New folder `desktop/` with its own `package.json` (Electron, TypeScript for `main` and `preload`, electron-builder, electron-updater). The web app's dependencies do not change. The web app gains `lib/desktop.ts` (feature detection and the bridge's types).

### Security (the app loads remote pages, so this is the main risk)
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Only a narrow `contextBridge` API.
- Navigation allow-list: our origin and Supabase only; any other link opens in the system browser.
- The bridge validates every argument in the main process and works only for our origin.

### Bridge `window.snapwrapDesktop` (absent in a normal browser)
- `printers.list()`; `print({ imageDataUrl, widthMm, heightMm, copies, printer })` (silent).
- `settings.get/set` (chosen printer, kiosk options, saved per machine).
- `offline.prepareEvent(slug)`, `offline.status(slug)`, `offline.loadEvent(slug)` returning the saved event pack.
- `templates.saveDraft/listDrafts/markSynced` (phase 3).
- `app.version`, `app.quitWithPin()`.

### Kiosk behaviour
Fullscreen, no menu bar, auto-grant camera for our origin, `powerSaveBlocker` so the screen stays on, pinch-zoom and drag-navigation disabled, optional start at login. Exit only through an operator shortcut that asks for a 4-digit PIN set in settings.

### Silent printing
The main process opens a hidden window at the exact paper size, loads the print layout and calls `webContents.print({ silent: true, deviceName, margins: none, copies })`. The existing print screen calls the bridge when present and falls back to the browser popup. The printer picker lives in `OperatorPanel`.

### Offline
- **App assets:** `/_next/static/**`, fonts and public images are cached cache-first on disk, and never purged until the next "Prepare" for that event (old chunks stay so a cached page never points at missing files).
- **Prepare for offline (per event):** online only. Saves the event row, its templates, the operator's profile fields the booth uses, and every image, font and sticker those templates reference to disk, plus the booth page's HTML and chunks. Shows a clear "Ready for offline" state with the pack size and date, and refuses to say ready if anything failed.
- **Booth data path:** `lib/booth-data.ts` wraps `loadEvent(slug)`: bridge pack first when offline or when the network call fails, otherwise the network. The booth page calls it instead of querying Supabase directly.
- **Photos:** unchanged: IndexedDB queue (persistent in Electron). Phase 2 also writes each full-size photo to `Documents/SnapWrap/<event>/` as a plain backup the operator can copy off.
- **Auth offline:** the Supabase session persists locally. When the token expires while offline the app stays usable in "offline mode" (booth and drafts), and refreshes silently when the network returns. A signed-out machine must sign in online first.

### Offline templates and sync (phase 3)
- Edits save as a local draft: `{ templateId, eventId, baseUpdatedAt, body, savedAt }` in a JSON file store (atomic writes; SQLite only if this outgrows it).
- On reconnect each draft is compared to the server copy. If the server's `updatedAt` equals `baseUpdatedAt`, the draft is pushed. If not, nothing is overwritten: the draft is saved as a new template "[name] (offline edit)" and the operator is told.
- Sync status is always visible: pending, syncing, done, needs attention.

### Updates and distribution
electron-builder produces a Windows installer (NSIS) and electron-updater checks a release feed. Unsigned Windows installers auto-update fine. Release feed host is the owner's choice (GitHub Releases is the default call).

## Phases
1. **Shell and printing:** window, kiosk, camera permission, remote load, bridge skeleton, silent printing, printer picker, Windows installer.
2. **Offline booth:** asset cache, Prepare for offline, `booth-data.ts`, offline indicators, disk backup of photos.
3. **Offline templates:** drafts, sync, conflict copies.
4. **Updates and Mac build.**
5. Separate designs later: DSLR tethering, LAN server for guest phones, signed builds.

## Differences from `DESKTOP_STRATEGY.md`
- SQLite and an Express LAN server are deferred: events and templates are small JSON, and offline guest phones are a separate feature.
- Offline mode keeps the existing IndexedDB queue instead of adding a second queue.

## Testing
- Unit tests for the pack save/load, draft/conflict decision and bridge argument validation.
- Playwright can drive Electron: start the app against a stub backend, go offline, take a photo, print to a virtual PDF printer, come back online and check the photo uploaded once.
- Not testable here: real printers (DNP, Selphy), real touchscreens, and a Windows install. These need the owner's hardware.

## Risks
- Cold start offline depends on a prior online "Prepare" (mitigation: the app refuses an unprepared event offline with a plain message).
- Site updates can change page code while an event is prepared (mitigation: the pack pins the cached build until re-prepared).
- Electron is a new, large dependency (needs the owner's go-ahead before `npm install`).
- Windows printer drivers vary; silent printing and exact paper sizes need testing on real printers.

## Left to the builder
Window sizing rules, the PIN screen's look, the pack file format and the update feed URL.
