# SnapWrap Desktop, Phase 2: Offline Booth: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A booth the operator has "Prepared" while online keeps working with no internet at all (cold start, templates, fonts, stickers, taking and printing photos), keeps every photo safe on disk, and uploads when the connection returns.

**Architecture:** The desktop app's main process answers `http(s)` requests through `protocol.handle` with a small disk cache: network first for the booth's public pages, cache first for immutable build files, and the cached copy when the network fails or is slow. "Prepare for offline" is run from the online booth page: the page hands the event JSON to the app, which stores it as a pack, downloads every file the event references, warms the booth page itself in a hidden window, and says "ready" only if all of it is on disk. The booth page loads its event through `lib/booth-data.ts` (network first, then the pack). Photos keep using the existing IndexedDB upload queue; the app also writes each photo to `Documents/SnapWrap/<event>/`.

**Tech Stack:** Same as phase 1 (Electron 45, TypeScript to CommonJS, `node --test` for pure logic, `playwright-core` for Electron e2e). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-15-desktop-app-design.md` ("Offline" section and phase 2). Phase 1 plan and ledger are the baseline: `docs/superpowers/plans/2026-12-15-desktop-phase1-shell-and-printing.md`.

## Global Constraints

- **No new dependencies.** The web app's `package.json` does not change; `desktop/package.json` gains no packages.
- Never push, deploy or run migrations without Jay's go-ahead. Work stays on branch `desktop-phase1`.
- Security from phase 1 still holds: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; every bridge call is validated in the main process and honoured only for our own pages (`fromOurPage`).
- **Only public booth content is ever cached.** On our origin that means paths under `/e/` and `/_next/`, plus the files in `public/`; the Supabase origin only under `/storage/v1/object/public/`; Google Fonts CSS and font files. Never `/admin`, `/auth`, `/api`, Supabase REST/auth/realtime, or any non-GET request.
- The browser (no bridge) must behave exactly as today: all new web code is behind `getDesktop()`.
- Root `tsc --noEmit` stays clean; `desktop/` stays excluded from root lint and tsc.
- Pure logic tests are `node --test` `.mjs` files in `desktop/test/`; Electron checks are `desktop/e2e/*.e2e.mjs`. Printing in tests goes to PDF; never to a real printer.
- Windows is the target; real hardware checks go in the README checklist, not claimed as done.

## Review Focus

1. **A half-finished Prepare must not say "ready".** If any referenced file fails to download, the pack is marked not ready and lists what failed; the booth refuses an unprepared event offline with a plain message.
2. **Private pages are never cached** (admin, auth, API, non-GET, other origins), and one operator's cache is never served for a different path than the one requested.
3. **Slow network, not just no network:** a request that hangs for more than 5 s falls back to the cached copy instead of freezing the booth.
4. **Photo backup cannot write outside its folder:** event names like `../..`, odd characters, huge files and non-JPEG bytes are refused.
5. **Corrupt or missing cache entries and a full disk** fall back to the network or fail that one request; the app never crashes or serves a half-written file.

## File structure

| File | Responsibility |
|---|---|
| `desktop/src/cache-policy.ts` (new) | `classifyRequest`, `cacheKey`: pure rules for what may be cached and how |
| `desktop/src/disk-cache.ts` (new) | Atomic on-disk response store (get, put, size, clear) |
| `desktop/src/offline-pack.ts` (new) | Pack store (save, load, status, list) and `collectUrls` |
| `desktop/src/photo-backup.ts` (new) | `safeEventFolder`, `backupPhoto`: validated writes to `Documents/SnapWrap/<event>/` |
| `desktop/src/net-cache.ts` (new) | `protocol.handle` wiring: network-first, timeout, fallback, record |
| `desktop/src/prepare.ts` (new) | Prepare flow: store pack, download files, warm booth page, verify |
| `desktop/src/validate.ts`, `main.ts`, `preload.ts` (modify) | New bridge calls and their argument checks |
| `lib/desktop.ts` (modify) | `offline` and `photos` bridge types |
| `lib/booth-data.ts` (new) | `loadBoothEvent(slug)`: network first, pack second, plain error third |
| `app/e/[slug]/page.tsx` (modify) | Use `loadBoothEvent`; back up photos; show an "Offline" chip |
| `components/booth/OperatorPanel.tsx` (modify) | "Prepare for offline" button and status |
| `desktop/assets/offline.html`, `main.ts` (modify) | Cold start with no network opens the last prepared booth |
| `desktop/README.md` (modify) | What Prepare does, limits, on-hardware checklist additions |

---

### Task 1: Cache rules and disk cache

**Files:**
- Create: `desktop/src/cache-policy.ts`, `desktop/src/disk-cache.ts`
- Test: `desktop/test/cache-policy.test.mjs`, `desktop/test/disk-cache.test.mjs`

**Interfaces:**
- Produces: `classifyRequest(url: string, method: string, ourOrigin: string, supabaseOrigin: string | null): 'immutable' | 'network-first' | 'bypass'`; `cacheKey(url: string): string` (sha256 hex of the URL with the fragment removed, query kept); `createDiskCache(dir: string, opts?: { maxEntryBytes?: number }) => { get(key): CachedResponse | null; put(key, r: CachedResponse): boolean; sizeBytes(): number; clear(): void }` where `CachedResponse = { status: number; contentType: string; body: Buffer; storedAt: number }`.

- [ ] **Step 1: Write failing tests** for `classifyRequest`: `/_next/static/...` on our origin is `immutable`; `/e/some-slug`, `/e/some-slug?_rsc=abc`, `/_next/image?...`, a `public/` file (`/favicon.ico`, `/templates/x.png`) are `network-first`; Supabase `/storage/v1/object/public/...` is `network-first`; `fonts.googleapis.com/css2?...` and `fonts.gstatic.com/...` are `network-first` (gstatic `immutable`); `/admin/...`, `/auth/...`, `/api/...`, `/u/...`, `/`, Supabase `/rest/v1/...`, `/auth/v1/...`, `/realtime/...`, any other host, any non-GET method, `data:`/`blob:`/`file:` URLs are `bypass`. For `cacheKey`: same URL gives the same key, a different query gives a different key, the fragment is ignored. For the disk cache: put then get round-trips status, type and bytes; a missing key is `null`; an entry bigger than `maxEntryBytes` is refused (`put` returns false, nothing stored); a corrupt file on disk (truncated or garbage) reads as `null`, never throws; no `.tmp` files remain after puts; `sizeBytes` counts stored entries and `clear` empties them.
- [ ] **Step 2: Run** `npm --prefix desktop test`. Expected: the two new files FAIL (modules missing).
- [ ] **Step 3: Implement** both modules. The disk cache writes `<key>.bin` plus `<key>.json` (metadata with a length and a checksum field so truncated bodies read as `null`), each through temp file and rename; default `maxEntryBytes` 25 MB. No electron imports in these files.
- [ ] **Step 4: Run** `npm --prefix desktop test`. Expected: all PASS.
- [ ] **Step 5: Commit** ("feat(desktop): cache rules and an atomic disk cache").

### Task 2: Pack store, URL collection and photo backup

**Files:**
- Create: `desktop/src/offline-pack.ts`, `desktop/src/photo-backup.ts`
- Test: `desktop/test/offline-pack.test.mjs`, `desktop/test/photo-backup.test.mjs`

**Interfaces:**
- Produces: `collectUrls(value: unknown): string[]` (every `http`/`https` string anywhere in the JSON, de-duplicated, order of first appearance; ignores non-strings and other schemes); `createPackStore(dir: string) => { save(slug, pack: { event: unknown; urls: string[]; ready: boolean; failed: string[]; preparedAt: number; bytes: number }): void; load(slug): Pack | null; status(slug): { prepared: boolean; ready: boolean; preparedAt: number | null; bytes: number; failed: string[] }; list(): { slug: string; name: string; ready: boolean }[] }` (pack file `pack-<safe slug>.json`, atomic writes, `name` read from `event.name`); `safeEventFolder(slug: string): string | null` (only `[a-z0-9][a-z0-9_-]{0,80}`, case-insensitive, else `null`); `backupPhoto(root: string, slug: string, fileName: string, bytes: Uint8Array): { ok: true; path: string } | { ok: false; reason: 'invalid' | 'too_large' | 'failed' }` (file name `[A-Za-z0-9_-]{1,80}\.jpg`, bytes start with the JPEG signature `FF D8 FF`, max 40 MB, written inside `<root>/<slug>/` only).

- [ ] **Step 1: Write failing tests.** `collectUrls`: nested objects and arrays, duplicates once, `data:`/`blob:`/relative strings and numbers skipped, a URL inside a longer sentence is not extracted (whole-string URLs only). Pack store: save then load and status round-trip; a corrupt pack file reads as unprepared and does not throw; `list` returns names and ready flags; a slug with `../` is refused on save and load (returns `null`/throws a clear error, never touches a path outside `dir`). `backupPhoto`: valid JPEG is written under `<root>/<slug>/<name>`; slugs `..`, `../x`, `a/b`, empty, 100-character, and file names `../x.jpg`, `x.png`, `a b.jpg`, empty are `invalid` and leave the folder tree untouched; non-JPEG bytes `invalid`; 41 MB is `too_large`; writing the same file name twice keeps the later bytes and leaves no temp file.
- [ ] **Step 2: Run** `npm --prefix desktop test`. Expected: new files FAIL (modules missing).
- [ ] **Step 3: Implement** `collectUrls`, `createPackStore`, `safeEventFolder`, `backupPhoto` (temp file then rename; no electron imports).
- [ ] **Step 4: Run** `npm --prefix desktop test`. Expected: all PASS.
- [ ] **Step 5: Commit** ("feat(desktop): offline pack store and validated photo backup").

### Task 3: The caching network layer

**Files:**
- Create: `desktop/src/net-cache.ts`, `desktop/e2e/offline.e2e.mjs`
- Modify: `desktop/src/main.ts` (register the handler after `app.whenReady()`), `desktop/package.json` (`e2e` script runs the new file)

**Interfaces:**
- Consumes: `classifyRequest`, `cacheKey`, `createDiskCache` (Task 1).
- Produces: `installNetCache(opts: { session: Session; ourOrigin: string; supabaseOrigin: string | null; cache: DiskCache; timeoutMs?: number }): void` (registers `protocol.handle` for `http` and `https` on that session; `timeoutMs` default 5000). Behaviour: `bypass` requests go straight to `net.fetch(request, { bypassCustomProtocolHandlers: true })`; `immutable` serves the cache first and fills it on a miss; `network-first` fetches with the timeout, stores successful (status 200) bodies, and on error or timeout returns the cached copy, or a plain `504` response if there is none. Responses over `maxEntryBytes` stream through uncached. Env `SNAPWRAP_TEST_NET_TIMEOUT_MS` overrides the timeout for tests.

- [ ] **Step 1: Write the failing e2e** (`offline.e2e.mjs`, local stub server on its own port, temp user-data dir, `SNAPWRAP_URL` pointing at it). The stub serves a booth page `/e/test` that loads `/_next/static/app.js` (sets `window.__js = 1`), `/templates/bg.png` and an image from `/storage/v1/object/public/sticker.png`, plus `/admin/secret` (unique body each request) and `/api/data`. Checks: (a) with the server up, load `/e/test`; wait until the three files loaded; (b) stop the server, close the app, start it again on the same user-data dir with `SNAPWRAP_START_PATH=/e/test`-style load (use `page.goto` through the app's window): the page, script and both images load from cache and `window.__js === 1`; (c) `/admin/secret` and `/api/data` fail while the server is down (never cached) and a repeated online fetch of `/admin/secret` returns the new body each time; (d) with the server up but answering `/e/test` only after 8 s and `SNAPWRAP_TEST_NET_TIMEOUT_MS=1500`, the page loads from cache within about 3 s; (e) a POST is not cached (stub counts it per request); (f) after truncating one cache entry file on disk, loading that file falls back to a network fetch (server up) and does not crash the app.
- [ ] **Step 2: Run** `node desktop/e2e/offline.e2e.mjs` (after `npm --prefix desktop run build`). Expected: FAIL on (b), (d), (f).
- [ ] **Step 3: Implement** `installNetCache` and call it from `main.ts` with the cache directory `join(app.getPath('userData'), 'net-cache')`; `supabaseOrigin` from `SNAPWRAP_SUPABASE_URL` or the default production project URL taken from an env/constant already used by the site (read `lib/supabase.ts` for the URL pattern; do not hard-code a secret, the project URL is public).
- [ ] **Step 4: Run** the e2e and `npm --prefix desktop test`. Expected: all PASS. Then break the handler on purpose (let `/admin` through to the cache) and confirm check (c) FAILS; restore.
- [ ] **Step 5: Commit** ("feat(desktop): network-first disk cache for the booth's public files").

### Task 4: Prepare for offline and the bridge

**Files:**
- Create: `desktop/src/prepare.ts`, `desktop/e2e/prepare.e2e.mjs`
- Modify: `desktop/src/validate.ts`, `desktop/src/main.ts`, `desktop/src/preload.ts`, `lib/desktop.ts`, `desktop/package.json` (`e2e` script)
- Test: `desktop/test/validate.test.mjs` (extend)

**Interfaces:**
- Consumes: pack store, `collectUrls`, `backupPhoto` (Task 2); `installNetCache` (Task 3).
- Produces in `desktop/src/validate.ts`: `parsePrepareRequest(raw: unknown): { slug: string; event: Record<string, unknown> } | null` (slug passes `safeEventFolder` rules, `event` a plain object whose `slug` equals the request slug, serialized size at most 5 MB); `parsePhotoBackup(raw: unknown): { slug: string; fileName: string; bytes: Uint8Array } | null`.
- Produces in `desktop/src/prepare.ts`: `prepareEvent(deps: { packs: PackStore; fetchUrl(url: string): Promise<{ ok: boolean; bytes: number }>; warmBoothPage(slug: string): Promise<{ ok: boolean }> }, slug: string, event: Record<string, unknown>): Promise<{ ready: boolean; bytes: number; failed: string[] }>`.
- Produces in `lib/desktop.ts` (and the preload): `offline: { prepareEvent(slug: string, event: unknown): Promise<{ ready: boolean; bytes: number; failed: string[] }>; status(slug: string): Promise<{ prepared: boolean; ready: boolean; preparedAt: number | null; bytes: number; failed: string[] }>; loadEvent(slug: string): Promise<unknown | null> }` and `photos: { backup(slug: string, fileName: string, bytes: Uint8Array): Promise<{ ok: boolean }> }`. A pack that is not `ready` is never returned by `loadEvent`.

- [ ] **Step 1: Write failing tests.** Unit (`validate.test.mjs`): `parsePrepareRequest` accepts a normal request and rejects a bad slug, a non-object event, an event whose slug differs, a 6 MB event; `parsePhotoBackup` accepts `Uint8Array`/`ArrayBuffer` bytes with a valid name and rejects wrong types. Unit for `prepareEvent` with fake deps: all downloads fine and warm ok gives `ready: true` and a saved pack; one failing URL gives `ready: false` with that URL in `failed`, pack saved as not ready; a failing warm gives `ready: false`. E2e (`prepare.e2e.mjs`, same stub server idea): from the page call `snapwrapDesktop.offline.prepareEvent('test', event)` where the event JSON references the stub's sticker and background URLs: result `ready` true, `status('test')` ready with bytes greater than 0; stop the server; `loadEvent('test')` still returns the event; a second event whose sticker URL 404s returns `ready: false` with the URL listed, and `loadEvent` returns `null` for it; `photos.backup` with a JPEG writes under the temp Documents root (`SNAPWRAP_TEST_DOCUMENTS_DIR`), and with slug `../x` returns `{ ok: false }`; bridge calls from a `file://` page and a foreign origin are refused.
- [ ] **Step 2: Run** unit and e2e. Expected: FAIL (functions and bridge calls missing).
- [ ] **Step 3: Implement.** `prepareEvent` downloads every URL from `collectUrls(event)` plus the booth page through `fetchUrl` (which in `main.ts` is `net.fetch` on the app session so the cache records it), then `warmBoothPage` opens `/e/<slug>` in a hidden sandboxed window on the same session, waits for `did-stop-loading` plus 2 s of quiet, runs `[...document.fonts].map(f => f.load())` to pull in every font file, then closes the window. Download concurrency 4, per-file timeout 20 s. IPC handlers `offline:prepare`, `offline:status`, `offline:load`, `photos:backup` check `fromOurPage` and validate arguments; `loadEvent` returns the event only for a ready pack.
- [ ] **Step 4: Run** unit and e2e. Expected: all PASS; then make `prepareEvent` ignore a failed URL and confirm the "not ready" tests FAIL; restore.
- [ ] **Step 5: Commit** ("feat(desktop): Prepare for offline, pack loading and photo backup through the bridge").

### Task 5: The booth page uses the pack, plus the operator controls

**Files:**
- Create: `lib/booth-data.ts`, `e2e/desktop-offline.cjs` and its page template `e2e/desktop-offline.page.tsx.txt` (the browser harness pattern from phase 1)
- Modify: `app/e/[slug]/page.tsx` (`fetchEvent` and the photo save path, an offline chip), `components/booth/OperatorPanel.tsx` (Prepare section), `app/e/[slug]/page.tsx` passes the event and slug to the panel

**Interfaces:**
- Consumes: bridge `offline.*`, `photos.backup` (Task 4).
- Produces: `loadBoothEvent(slug: string, deps?: { fetchEvent?: (slug: string) => Promise<EventRow>; timeoutMs?: number }): Promise<{ event: EventRow; source: 'network' | 'pack' }>` which asks the network with a 6 s limit, and on error, timeout or no connection uses `offline.loadEvent(slug)` when the bridge exists; with neither it throws `Error('This event is not ready for offline use. Connect to the internet once and open it.')`. In a browser (no bridge) it only ever uses the network and behaves as today.

- [ ] **Step 1: Write the failing harness** (fake bridge, stub Supabase returning an event, then failing): (a) network up: event from the network, `source: 'network'`; (b) network failing and pack present: event from the pack, booth shows the "Offline" chip and still reaches the template picker; (c) network failing, no pack: the plain not-prepared message is shown; (d) no bridge, network failing: today's behaviour (error state), unchanged; (e) the operator panel shows "Prepare for offline", pressing it calls `offline.prepareEvent(slug, event)` with the loaded event and shows "Ready for offline · N MB · date" on success and a list of what failed on `ready: false`; the button is disabled while preparing; (f) taking a photo calls `photos.backup` once per saved photo with the event slug and a `.jpg` name, and a failing backup never blocks the guest.
- [ ] **Step 2: Run** the harness. Expected: FAIL (b), (c), (e), (f).
- [ ] **Step 3: Implement** `loadBoothEvent` and use it in `fetchEvent`; add the Prepare section and chip; call `photos.backup` where the full-size photo is queued for upload (fire and forget, errors swallowed). Keep every existing `localStorage` template fallback as it is.
- [ ] **Step 4: Run** the harness, root `npx tsc --noEmit`, and the phase 1 harnesses (`e2e/desktop-panel.cjs`, `e2e/desktop-print-preview.cjs`). Expected: all PASS.
- [ ] **Step 5: Commit** ("feat(desktop): booth loads its event from the offline pack, with Prepare controls").

### Task 6: Cold start offline, README and the real-site check

**Files:**
- Modify: `desktop/src/main.ts`, `desktop/assets/offline.html`, `desktop/README.md`, `desktop/e2e/offline.e2e.mjs` (extend)

- [ ] **Step 1: Extend the failing e2e:** after a Prepare for `test` and a full close, start the app with the server down: the window shows the prepared booth (`/e/test`) by itself from cache instead of "No connection"; with no prepared event it still shows the "No connection" page; the last opened booth is remembered across restarts (`last-booth.json` in the user-data folder, written when a `/e/<slug>` page finishes loading).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement:** on `did-fail-load` for the start URL, if a ready pack exists for the last booth, `loadURL` that booth (the cache layer answers); otherwise the existing offline page. When the network returns, the offline page's retry logic is unchanged for the no-pack case.
- [ ] **Step 4: Real-site check** (manual, recorded in the ledger): run the website (`next build` and `next start`, with a local fake of the Supabase `events` query as in the earlier QA harness), start the app against it, Prepare an event from the booth page, stop the website, restart the app, and confirm in a real run that the booth opens, templates and fonts render, a photo can be taken (fake camera flag `--use-fake-device-for-media-stream`) and lands in `Documents/SnapWrap/<event>/`. Record what worked and what did not.
- [ ] **Step 5: README** (what Prepare does and does not cover: guests' QR links cannot open until photos upload; phone-as-camera pairing needs internet; cache is cleared by re-preparing; checklist additions: Prepare at the venue's Wi-Fi, switch Wi-Fi off, restart, take 3 sessions, print, switch Wi-Fi on and watch the uploads and the QR pages). Commit ("feat(desktop): open the prepared booth at start-up with no network; docs").

---

## Self-review

- **Spec coverage (phase 2):** asset cache (Tasks 1, 3), Prepare for offline with the "ready only if complete" rule (Task 4), `booth-data.ts` (Task 5), offline indicator (Task 5), disk backup of photos (Tasks 2, 4, 5), cold start offline (Task 6). Auth offline needs nothing: the booth page reads a public event row (anonymous key), so no operator session is required to run an event; Prepare runs from the booth page while online. Offline templates and sync are phase 3.
- **Type consistency:** `CachedResponse`, `PackStore`, the `offline` and `photos` bridge shapes are defined once (Tasks 1, 2, 4) and reused unchanged by Tasks 5 and 6.
- **Review Focus** items 1 to 5 each have a named test (Tasks 1 to 5).
- **Proportion:** six tasks with signatures and assertions only; no function bodies.

## Hand-over notes

- Task 6 step 4 is a real-site check on this Mac, not on Windows or the venue's network; the README checklist covers hardware.
- Known limits stated in the spec and kept: a guest cannot open their QR link while the booth is offline; phone-as-camera needs internet.
