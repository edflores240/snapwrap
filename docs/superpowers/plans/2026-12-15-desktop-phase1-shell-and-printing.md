# SnapWrap Desktop, Phase 1: Shell, Kiosk and Silent Printing: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Electron app that opens the SnapWrap booth fullscreen as a kiosk and prints to a chosen printer with no dialog, while the website keeps working unchanged in a normal browser.

**Architecture:** New `desktop/` package (own `package.json`) loads the hosted site in a locked-down window and exposes a small `window.snapwrapDesktop` bridge. The web app detects the bridge in `lib/desktop.ts` and routes its single print funnel (`printDocument` in `lib/print-sheet.ts`) through it. Everything else on the page is the same code as the website.

**Tech Stack:** Electron (pin the latest stable at install time), TypeScript compiled with `tsc` to CommonJS, electron-builder (NSIS for Windows), Node's built-in `node --test` for unit tests, `playwright-core` for Electron smoke tests.

**Spec:** `docs/superpowers/specs/2026-12-15-desktop-app-design.md` (phase 1 only: shell, kiosk, printing, installer).

## Global Constraints

- **New dependencies need Jay's approval before `npm install`** (Electron, electron-builder, playwright-core, all inside `desktop/` only). The web app's `package.json` does not change.
- Never push, deploy, or run migrations without Jay's go-ahead. No signing certificates (unsigned Windows build).
- Security: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The preload is **one self-contained file** (sandboxed preloads cannot require local modules).
- The bridge exists only for our own origin; every argument is validated in the main process.
- Web changes must keep working with no bridge (plain browser): all bridge use is behind `getDesktop()`.
- Root `tsc --noEmit` and `eslint` must still pass: `desktop/` is excluded from the root `tsconfig.json` and ESLint.
- Pure logic tests are `.mjs` files run by `node --test` (the repo has no test runner; do not add one).
- Windows is the target. Real printers, touchscreens and a Windows install can only be checked on Jay's hardware.

## Review Focus

Inputs and conditions the spec implies but the happy path does not exercise, most likely first:

1. **Saved printer is missing** (unplugged, renamed): printing must fail visibly with "Printer not found: X", never silently use another printer.
2. **Very large print jobs** (A4, several copies, multi-MB image data): must not hit data-URL or IPC size problems.
3. **App launched with no network:** show a friendly "No connection" page with Retry, not Chromium's error page.
4. **Double tap on Print:** jobs must run one after another, never overlap or drop.
5. **Malformed bridge calls** (non-string html, NaN or negative size, copies baked wrongly, oversized payloads, a printer name not in the system list): rejected with `invalid`, nothing printed.

Each has a test in the task that owns the code (tagged *Review Focus n*).

---

## File structure

| File | Responsibility |
|---|---|
| `lib/desktop.ts` (new) | Bridge types and `getDesktop()`; no logic beyond detection |
| `lib/print-ready.ts` (modify) | Add pure `buildPrintHtml(body, w, h, { autoPrint })` |
| `lib/print-sheet.ts` (modify) | `printDocument` routes through the bridge; `printSheet`/`printPages` return `Promise<DesktopPrintResult>` |
| `components/booth/PrintPreview.tsx`, `components/PrintStudio.tsx` (modify) | Handle the print result (error banner) |
| `components/booth/OperatorPanel.tsx` (modify) | Desktop section: printer picker, test print, kiosk toggle, exit PIN |
| `desktop/package.json`, `tsconfig.json`, `.gitignore`, `README.md` (new) | Package, build, run instructions |
| `desktop/src/security.ts` (new) | `isAllowedUrl`, `isExternalUrl` |
| `desktop/src/validate.ts` (new) | `parsePrintJob`, `parseSettingsPatch` |
| `desktop/src/settings-store.ts` (new) | Atomic JSON settings file |
| `desktop/src/pin.ts` (new) | scrypt hashing, attempt throttling |
| `desktop/src/print.ts` (new) | Serialized silent printing via hidden window |
| `desktop/src/main.ts` (new) | Window, kiosk, permissions, IPC wiring |
| `desktop/src/preload.ts` (new) | The bridge (single file) |
| `desktop/assets/offline.html`, `pin.html` (new) | Local pages (no connection, exit PIN) |
| `desktop/test/*.test.mjs`, `desktop/e2e/*.mjs` (new) | Unit and Electron smoke tests |
| `.github/workflows/desktop-build.yml` (new) | Windows installer build on a `desktop-v*` tag |

---

### Task 1: Web side, the bridge and the print funnel

**Files:**
- Create: `lib/desktop.ts`, `test/print-ready.test.mjs`
- Modify: `lib/print-ready.ts`, `lib/print-sheet.ts`, `components/booth/PrintPreview.tsx`, `components/PrintStudio.tsx`

**Interfaces:**
- Produces (used by every later task):
```ts
// lib/desktop.ts
export type DesktopPrintResult =
  | { ok: true }
  | { ok: false; error: 'printer_missing' | 'invalid' | 'failed'; message: string };
export interface DesktopPrinter { name: string; isDefault: boolean }
export interface DesktopSettings { printer: string | null; kiosk: boolean; hasExitPin: boolean }
export type DesktopSettingsPatch = { printer?: string | null; kiosk?: boolean; exitPin?: string | null };
export interface SnapwrapDesktop {
  app: { version: string };
  printers: { list(): Promise<DesktopPrinter[]> };
  print(job: { html: string; widthMm: number; heightMm: number }): Promise<DesktopPrintResult>;
  settings: { get(): Promise<DesktopSettings>; set(patch: DesktopSettingsPatch): Promise<DesktopSettings> };
}
export function getDesktop(): SnapwrapDesktop | null; // window.snapwrapDesktop or null (also null on the server)
// lib/print-ready.ts
export function buildPrintHtml(body: string, widthMm: number, heightMm: number, opts: { autoPrint: boolean }): string;
// lib/print-sheet.ts
export function printSheet(sheetUrl: string, plan: SheetPlan, copies?: number): Promise<DesktopPrintResult>;
export function printPages(pages: string[][], plan: SheetPlan, fit: PrintSetup['fit'], aspects: Record<string, number>): Promise<DesktopPrintResult>;
```

- [ ] **Step 1: Write the failing test** `test/print-ready.test.mjs` (imports `../lib/print-ready.ts`):
  - `buildPrintHtml('<p>x</p>', 102, 152, { autoPrint: false })` contains `@page { size: 102mm 152mm; margin: 0 }` and `<p>x</p>` and does **not** contain `window.print`.
  - With `{ autoPrint: true }` it contains `window.print()`.
  - Width and height are numeric-formatted (a value of `101.6` appears as `101.6mm`).
- [ ] **Step 2: Run it, expect FAIL:** `node --test test/print-ready.test.mjs` fails with "buildPrintHtml is not a function".
- [ ] **Step 3: Implement `buildPrintHtml`** in `lib/print-ready.ts` by moving the document template out of `printDocument` (same CSS: `@page`, `.page`, `.full`); append `PRINT_WHEN_READY` only when `autoPrint`.
- [ ] **Step 4: Run the test, expect PASS.**
- [ ] **Step 5: Create `lib/desktop.ts`** with the types and `getDesktop()` exactly as in Interfaces (`typeof window === 'undefined'` returns null).
- [ ] **Step 6: Change `printDocument(body, width, height)` to `Promise<DesktopPrintResult>`.** When `getDesktop()` exists: `return desktop.print({ html: buildPrintHtml(body, width, height, { autoPrint: false }), widthMm: width, heightMm: height })`. Otherwise keep the current hidden-iframe path using `buildPrintHtml(..., { autoPrint: true })` and resolve `{ ok: true }`. `printSheet` and `printPages` return its promise.
- [ ] **Step 7: Show failures.** In `PrintPreview.tsx` `print()` and the `instant` effect `await printSheet(...)`; on `ok: false` set an `error` state and render a red message (`result.message`) in place of "Sent to the printer", with the Print button still available. In `PrintStudio.tsx` the Print button does the same with a one-line message under the button.
- [ ] **Step 8: Verify:** `npx tsc --noEmit` has 0 errors; `npx eslint components/booth components/PrintStudio.tsx lib -f json` has 0 new errors; in the browser (no bridge) printing still opens the dialog exactly as before.
- [ ] **Step 9: Commit** ("feat(desktop): bridge types and a single print funnel that can use it").

---

### Task 2: Desktop package, locked-down window, offline start page

**Files:**
- Create: `desktop/package.json`, `desktop/tsconfig.json`, `desktop/.gitignore`, `desktop/README.md`, `desktop/src/security.ts`, `desktop/src/main.ts`, `desktop/src/preload.ts`, `desktop/assets/offline.html`, `desktop/test/security.test.mjs`, `desktop/e2e/shell.e2e.mjs`
- Modify: root `tsconfig.json` (add `"desktop"` to `exclude`), `eslint.config.mjs` (add `"desktop/**"` to `globalIgnores`), root `.gitignore` (`/desktop/dist`, `/desktop/node_modules`, `/desktop/release`)

**Interfaces:**
- Produces:
```ts
// desktop/src/security.ts
export function isAllowedUrl(url: string, allowedOrigins: string[]): boolean; // exact origin match, https (or http only for localhost), no credentials in the URL
export function isExternalUrl(url: string, allowedOrigins: string[]): boolean; // a valid http(s) URL that is not allowed
```
- `main.ts` reads `SNAPWRAP_URL` (default `https://www.snapwrap.online`), allowed origins = that origin plus the Supabase origin from `SNAPWRAP_SUPABASE_URL` when set.
- Preload exposes `window.snapwrapDesktop` with only `app.version` at this point (the rest comes in Tasks 3 and 4).

- [ ] **Step 1: Ask Jay to approve the new dependencies**, then run `cd desktop && npm install` (electron, typescript, electron-builder, playwright-core, `@types/node`). Pin exact versions in `package.json`.
- [ ] **Step 2: Write `desktop/test/security.test.mjs`:** `isAllowedUrl('https://www.snapwrap.online/e/x', [origin])` is true; `https://evil.com`, `http://www.snapwrap.online` (downgrade), `https://www.snapwrap.online.evil.com`, `https://user:pw@www.snapwrap.online/` and `javascript:alert(1)` are false; `http://localhost:3000` is allowed only when it is in the allowed list; `isExternalUrl('https://evil.com', [origin])` is true and `isExternalUrl('not a url', ...)` is false.
- [ ] **Step 3: Run, expect FAIL** (`node --test desktop/test/security.test.mjs`), then implement `security.ts` with `new URL()` parsing and exact origin comparison; run again, expect PASS.
- [ ] **Step 4: Implement `main.ts`:** create the `BrowserWindow` (secure `webPreferences`, `preload` path to compiled `preload.js`), load the URL, `setWindowOpenHandler` returns deny and opens external http(s) URLs with `shell.openExternal`, `will-navigate` and `will-redirect` cancel any URL that fails `isAllowedUrl` (external ones open in the browser), `session.setPermissionRequestHandler` grants `media` (camera) only to allowed origins and denies the rest, `setVisualZoomLevelLimits(1, 1)`.
- [ ] **Step 5 (Review Focus 3): offline start.** On `did-fail-load` for the main frame (network errors, not aborts) load `assets/offline.html`: plain page, "No connection", a Retry button that sends `retry` to the main process through a tiny `ipcRenderer.send` exposed by a separate minimal preload for local pages only, and automatic retry every 5 s while online events are false. Test in the e2e below.
- [ ] **Step 6: Implement `preload.ts`** (single file): `contextBridge.exposeInMainWorld('snapwrapDesktop', { app: { version } })` where version is fetched with `ipcRenderer.invoke('app:version')`.
- [ ] **Step 7: `desktop/package.json` scripts:** `build` (`tsc`), `start` (`npm run build && electron .`), `test` (`node --test test/`), `e2e` (`node e2e/shell.e2e.mjs`).
- [ ] **Step 8: Write `e2e/shell.e2e.mjs`** (Playwright `_electron.launch` with `SNAPWRAP_URL` pointing at a tiny local HTTP server started in the script that serves a page with a link to `https://example.org` and a button calling `window.open`). Assert: the page sees `window.snapwrapDesktop.app.version`; `window.require` and `process` are undefined; clicking the external link and `window.open` do **not** open a new window in the app (and `shell.openExternal` was called: stub by `SNAPWRAP_TEST_NO_EXTERNAL=1` recording calls to a file); with the local server stopped before launch the window shows "No connection", and after starting the server the page appears within 8 s without a click.
- [ ] **Step 9: Run `npm test` and `npm run e2e` in `desktop/`, expect PASS.** Root `npx tsc --noEmit` and `npx eslint .` still pass.
- [ ] **Step 10: Commit** ("feat(desktop): Electron shell with a locked-down window and an offline start page").

---

### Task 3: Settings store and silent printing

**Files:**
- Create: `desktop/src/validate.ts`, `desktop/src/settings-store.ts`, `desktop/src/print.ts`, `desktop/test/validate.test.mjs`, `desktop/test/settings-store.test.mjs`, `desktop/e2e/print.e2e.mjs`
- Modify: `desktop/src/main.ts` (IPC handlers), `desktop/src/preload.ts` (bridge methods)

**Interfaces:**
- Consumes: the shapes in Task 1's `lib/desktop.ts` (the desktop package keeps its own copy of the same types in `validate.ts`, noted in a comment).
- Produces:
```ts
// validate.ts
export const MAX_PRINT_HTML_BYTES = 40 * 1024 * 1024;
export function parsePrintJob(raw: unknown): { html: string; widthMm: number; heightMm: number } | null; // 20..1000 mm, finite, html a non-empty string within the limit
export function parseSettingsPatch(raw: unknown): { printer?: string | null; kiosk?: boolean; exitPin?: string | null } | null; // unknown keys rejected; exitPin must be 4 digits or null
// settings-store.ts
export function createSettingsStore(filePath: string): { get(): { printer: string | null; kiosk: boolean; exitPinHash: string | null }; update(patch): void };
// print.ts
export function createPrinter(deps: { listPrinters(): Promise<{ name: string; isDefault: boolean }[]>; getPrinterName(): string | null; pdfDir?: string }): { print(job): Promise<DesktopPrintResult> };
```

- [ ] **Step 1: Write `validate.test.mjs`** (*Review Focus 5*): `parsePrintJob` rejects `null`, a number, `{ html: '' }`, `{ html: 5 }`, `widthMm: NaN`, `-1`, `5`, `5000`, `Infinity`, and an `html` over `MAX_PRINT_HTML_BYTES`; accepts a normal job. `parseSettingsPatch` rejects `{ exitPin: '12' }`, `{ exitPin: 1234 }`, `{ other: 1 }`, `{ kiosk: 'yes' }`; accepts `{ exitPin: '1234' }`, `{ printer: null }`.
- [ ] **Step 2: Run, expect FAIL; implement `validate.ts`; run, expect PASS.**
- [ ] **Step 3: Write `settings-store.test.mjs`:** defaults when the file is missing (`printer: null`, `kiosk: true`); `update` then a new store instance reads the same values; a corrupt file falls back to defaults without throwing; the write is atomic (write to `file.tmp` then rename: assert no `.tmp` left behind).
- [ ] **Step 4: Run, expect FAIL; implement `settings-store.ts`** (JSON file in Electron's `userData`, passed in as `filePath`); run, expect PASS.
- [ ] **Step 5 (Review Focus 2 and 4): implement `print.ts`.** `print(job)`: resolves the target printer first (*Review Focus 1*: when `getPrinterName()` is set and not in `listPrinters()` return `{ ok: false, error: 'printer_missing', message: 'Printer not found: <name>. Choose another in the operator panel.' }` and print nothing; when unset use the system default). Writes `job.html` to a temp `.html` file and loads it with `loadFile` in a hidden sandboxed `BrowserWindow` (no `data:` URL), waits for `document.images` and `document.fonts.ready` via `executeJavaScript`, then `webContents.print({ silent: true, deviceName, printBackground: true, margins: { marginType: 'none' }, pageSize: { width, height } in microns })`. Jobs run through a single promise chain so two calls never overlap. Temp file and window are always cleaned up. When `pdfDir` is set (tests only, from `SNAPWRAP_PRINT_TO_PDF_DIR`) it calls `printToPDF({ preferCSSPageSize: true })` and writes `job-<n>.pdf` instead.
- [ ] **Step 6: Wire IPC in `main.ts`:** handlers for `printers:list` (from `webContents.getPrintersAsync()`), `print:run` (validated with `parsePrintJob`, else `{ ok: false, error: 'invalid' }`), `settings:get`, `settings:set` (validated; a 4-digit PIN is hashed by `pin.ts` in Task 5, until then store nothing for `exitPin` and return `invalid`). Check `event.senderFrame.url` is an allowed origin before every handler.
- [ ] **Step 7: Extend `preload.ts`** with `printers.list`, `print`, `settings.get`, `settings.set` (each an `ipcRenderer.invoke`).
- [ ] **Step 8: Write `e2e/print.e2e.mjs`** (launch with `SNAPWRAP_PRINT_TO_PDF_DIR=<tmp>`), through the bridge from a test page: (a) a 102×152 mm job produces one PDF whose `/MediaBox` is within 1 pt of 289.2 × 430.9; (b) a 2-page HTML (two `.page` divs) produces a 2-page PDF; (c) a roughly 8 MB HTML (a large inline image) prints without error; (d) two `print()` calls fired in the same tick both resolve `ok` and produce two PDFs in order; (e) setting `printer` to `Does Not Exist` then printing returns `printer_missing` and creates no PDF; (f) `print({ html: 5 })` returns `invalid`.
- [ ] **Step 9: Run `npm test` and `npm run e2e`, expect PASS.** Commit ("feat(desktop): settings store and silent printing with validated bridge calls").

---

### Task 4: Operator panel, desktop section

**Files:**
- Modify: `components/booth/OperatorPanel.tsx`, `app/e/[slug]/page.tsx` (only if a prop is needed)
- Create: `e2e/desktop-panel.mjs` (root-level Playwright script run by hand, same style as the guest-camera QA scripts in `qa-bug-hunt/repros/`)

**Interfaces:** Consumes `getDesktop()` and `SnapwrapDesktop` from Task 1. No new exports.

- [ ] **Step 1: Add a "This computer" section** to `OperatorPanel` rendered only when `getDesktop()` is not null, below Printing:
  - A `<select>` of `printers.list()` (default marked), value from `settings.get().printer`, change calls `settings.set({ printer })`. A "Use system default" option sets `null`.
  - **Test print** button: prints a one-page job built with `buildPrintHtml` at the template's paper size (from the `printSetup` prop, else 102×152 mm) containing the text "SnapWrap test print", the printer name and the time; shows "Sent" or the bridge's error message.
  - A "Run fullscreen kiosk" toggle (`settings.set({ kiosk })`) with the hint "Applies the next time the app starts".
  - An "Exit PIN" field (4 digits, saved with `settings.set({ exitPin })`) and a line showing whether a PIN is set (`hasExitPin`), never the PIN itself.
- [ ] **Step 2: Handle errors:** if `settings.set` rejects or returns an unexpected shape, show a one-line message and leave the control in its previous state.
- [ ] **Step 3: Verify in a browser with a fake bridge** (Playwright `addInitScript` defining `window.snapwrapDesktop` with two fake printers and recording calls): the select lists both printers; choosing one records `settings.set({ printer })`; Test print records one `print` call whose html contains the printer name; with the fake returning `{ ok: false, error: 'printer_missing', message }` the message appears; with no fake bridge the "This computer" section is absent. Take a screenshot at 390×844 and 1280×800 and check nothing overflows.
- [ ] **Step 4: Root `npx tsc --noEmit` and eslint on `components/booth` pass.** Commit ("feat(desktop): printer picker, test print, kiosk and PIN settings in the operator panel").

---

### Task 5: Kiosk behaviour and the exit PIN

**Files:**
- Create: `desktop/src/pin.ts`, `desktop/assets/pin.html`, `desktop/test/pin.test.mjs`, `desktop/e2e/kiosk.e2e.mjs`
- Modify: `desktop/src/main.ts`, `desktop/src/preload.ts` (settings patch now accepts `exitPin`)

**Interfaces:**
```ts
// pin.ts
export function hashPin(pin: string): string;                    // scrypt with a random salt, "salt:hash" in hex
export function verifyPin(pin: string, stored: string): boolean; // constant-time
export function createThrottle(now?: () => number): { attempt(ok: boolean): { allowed: boolean; retryInMs: number } };
```

- [ ] **Step 1: Write `pin.test.mjs`:** hash then verify true; a wrong PIN false; two hashes of the same PIN differ (salt); a malformed stored value verifies false and does not throw; the throttle allows 5 wrong attempts, then blocks for 30 s (with an injected clock), and a correct PIN resets the counter.
- [ ] **Step 2: Run, expect FAIL; implement `pin.ts`; run, expect PASS.**
- [ ] **Step 3: Kiosk mode in `main.ts`:** when `settings.kiosk` is true and the app is packaged (or `SNAPWRAP_KIOSK=1`): `kiosk: true`, no menu (`Menu.setApplicationMenu(null)`), `powerSaveBlocker.start('prevent-display-sleep')`, DevTools and reload shortcuts disabled, context menu disabled, `before-input-event` swallowing `F11`, `Alt+F4`, `Ctrl+W`, `Ctrl+R`, `F5`. When kiosk is off, a normal resizable window.
- [ ] **Step 4: Exit shortcut:** `Ctrl+Shift+Q` opens a small modal child window loading `pin.html` (its own tiny preload exposing only `submitPin(pin)` and `cancel()`); the main process verifies with `verifyPin` and the throttle, quits on success, shows "Wrong PIN" or "Try again in N s" otherwise. If no PIN is set the shortcut quits immediately.
- [ ] **Step 5: Make `settings:set` hash `exitPin`** with `hashPin` (store only the hash); `null` clears it; `get` reports `hasExitPin`.
- [ ] **Step 6: Write `e2e/kiosk.e2e.mjs`** with `SNAPWRAP_KIOSK=1`: window is fullscreen; `Ctrl+R` does not reload (a page counter stays); `Ctrl+Shift+Q` with no PIN quits; with a PIN set, a wrong PIN keeps the app open, five wrong PINs then block even the right one, and a correct PIN after the wait quits.
- [ ] **Step 7: Run `npm test`, `npm run e2e`, expect PASS.** Commit ("feat(desktop): kiosk mode and PIN-protected exit").

---

### Task 6: Windows installer and build workflow

**Files:**
- Create: `desktop/electron-builder.yml`, `.github/workflows/desktop-build.yml`
- Modify: `desktop/package.json` (`dist` script), `desktop/README.md`

- [ ] **Step 1: `electron-builder.yml`:** appId `online.snapwrap.desktop`, productName `SnapWrap Booth`, files `dist/**` and `assets/**`, Windows target `nsis` (x64, `oneClick: false`, `allowToChangeInstallationDirectory: true`, desktop shortcut), `win.signAndEditExecutable: false`, no publish block (updates are phase 4), mac target `dir` only for local checks.
- [ ] **Step 2: `npm run dist`** runs `npm run build && electron-builder`. Locally on macOS run `npx electron-builder --mac --dir` and check the unpacked app starts and shows the booth; state in the README that the Windows installer is built by the workflow (cross-building NSIS from macOS is not relied on).
- [ ] **Step 3: Workflow** `desktop-build.yml`: triggers on tags `desktop-v*` and manual dispatch, `windows-latest`, Node 24, `cd desktop && npm ci && npm run dist`, uploads `desktop/release/*.exe` as an artifact. It does nothing until someone pushes such a tag.
- [ ] **Step 4: README:** how to run (`SNAPWRAP_URL=http://localhost:3000 npm start`), tests, settings file location, what "kiosk" and the PIN do, the unsigned-installer SmartScreen note, and the on-hardware checklist: print a 4×6 to the real printer, check the paper size and margins, unplug the printer and confirm the "Printer not found" message, run with Wi-Fi off and confirm the "No connection" page, pull the exit shortcut with and without a PIN.
- [ ] **Step 5: Verify:** the mac `--dir` build launches (e2e `shell.e2e.mjs` run against the packaged binary via `SNAPWRAP_APP_PATH`), root checks still pass. Commit ("build(desktop): Windows installer config and CI workflow").

---

## Self-review

- **Spec coverage (phase 1):** shell and locked window (Task 2), bridge skeleton and print routing (Tasks 1, 3), silent printing and printer picker (Tasks 3, 4), kiosk and PIN exit (Task 5), installer (Task 6). Camera auto-grant is in Task 2 (permission handler). The settings store is Task 3. Offline events, templates and updates are later phases by design.
- **Type consistency:** `DesktopPrintResult`, `SnapwrapDesktop`, `DesktopSettings`, `DesktopSettingsPatch` are defined once in Task 1 and reused unchanged by Tasks 3 to 5; `printSheet`/`printPages` return `Promise<DesktopPrintResult>` in Task 1 and every later caller awaits them.
- **Review Focus** items 1 to 5 each have a named test (Tasks 2, 3 and 4).
- **Proportion:** six tasks, signatures and assertions only; no function bodies.

## Hand-over notes

- Approve the new dependencies before Task 2 (the plan stops there until you do).
- On-hardware checks (real printer, touchscreen, Windows install) are listed in the README and cannot be done from this Mac.
