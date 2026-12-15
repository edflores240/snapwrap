# SnapWrap Booth (desktop)

Electron app that opens the SnapWrap booth fullscreen and prints without a dialog. It shows the same pages as
the website; this folder is its own package and does not touch the website's dependencies.

```bash
cd desktop
npm install
SNAPWRAP_URL=http://localhost:3000 npm start   # against a local dev server (default: https://www.snapwrap.online)
npm test                                       # unit tests
npm run e2e                                    # Electron smoke tests (kiosk, printing to PDF, offline page)
```

Environment: `SNAPWRAP_URL` (the site to open), `SNAPWRAP_SUPABASE_URL` (extra allowed origin).
Development runs (`npm start`) are never locked into kiosk mode; the installed app is, unless switched off in the operator panel.

## What the app adds to the website

- **Silent printing.** The operator panel (inside the booth page) has a "This computer" section: pick the printer, send a test print, turn kiosk on or off, set the exit PIN. Prints go straight to the chosen printer at the exact paper size. If the saved printer cannot be found the guest sees "Printer not found" instead of the job going to another printer.
- **Kiosk.** Fullscreen, the window cannot be closed, reload and developer-tool shortcuts are off, the screen never sleeps. Exit with **Ctrl+Shift+Q**: with no PIN set the app quits at once; with a PIN it asks for it (5 wrong tries lock it for 30 seconds). The kiosk setting applies the next time the app starts.
- **No connection.** If the site cannot be reached the app shows a "No connection" page and opens the booth by itself when the connection returns.

Settings live in `settings.json` in the app's user-data folder (Windows: `%APPDATA%\SnapWrap Booth`). The PIN is stored only as a salted hash.

## Building the installer

The Windows installer is built by GitHub Actions (`.github/workflows/desktop-build.yml`): push a tag like `desktop-v0.1.0`, or run the workflow by hand, then download the `snapwrap-booth-windows` artifact. Building the Windows installer from a Mac is not supported here.

On a Mac you can build an unpacked app to check that the packaging works:

```bash
npm run dist -- --mac --dir
SNAPWRAP_APP_PATH="release/mac-arm64/SnapWrap Booth.app/Contents/MacOS/SnapWrap Booth" node e2e/shell.e2e.mjs
```

The installer is **not signed** (no certificate yet). On a PC that downloaded it, Windows SmartScreen shows "Windows protected your PC": click *More info*, then *Run anyway*. Boxes you install and ship yourself do not hit this.

## On-hardware checklist (needs a real Windows PC, printer and touchscreen)

1. Install, open, sign in, and open an event booth.
2. Operator panel, This computer: pick the real printer, press **Test print**. Check the paper size and that there are no margins or cut-off edges on a 4×6.
3. Run a full guest session and print for real. Print twice quickly: two prints come out, one after the other.
4. Unplug the printer (or rename it) and print: the message says "Printer not found: <name>", nothing prints.
5. Turn Wi-Fi off and start the app: the "No connection" page shows. Turn Wi-Fi on: the booth opens within a few seconds.
6. Touchscreen: tap through the booth; pinch-zoom must do nothing.
7. Press Ctrl+Shift+Q with no PIN set: the app quits. Set a PIN, restart, press it again: wrong PIN is refused, right PIN quits.
8. Leave it idle for 10 minutes: the screen must not sleep.
