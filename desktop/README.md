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
The app opens as a normal window. Kiosk mode is off until the operator switches it on (operator panel, or Admin → Settings), and development runs (`npm start`) are never locked into it.

## What the app adds to the website

- **Silent printing.** The operator panel (inside the booth page) has a "This computer" section: pick the printer, send a test print, turn kiosk on or off, set the exit PIN. Prints go straight to the chosen printer at the exact paper size. If the saved printer cannot be found the guest sees "Printer not found" instead of the job going to another printer.
- **Camera sources.** Per event (Booth settings → Camera): *Webcam or HDMI* (a webcam, or a camera that shows as one, e.g. Canon EOS Webcam Utility) or *Camera folder*: the camera, or its USB tether software (e.g. Canon EOS Utility), saves JPEGs into a folder and the booth takes each new photo from there (the camera's shutter takes the photo; set the camera to JPEG). The folder is chosen per computer in the same place, where a **Camera test** shows the webcam view or waits for a photo from the folder. Only JPEG and PNG are used (RAW is ignored); photos already in the folder when the booth starts are skipped.
- **Print progress.** While a photo prints, a small badge shows "Sending to the printer…", then "Printing…" (with how many jobs are waiting) until the printer's queue is empty, then "Printed"; a failure stays on screen until dismissed. The print screen has "Keep taking photos while it prints": the print carries on in the background. The queue comes from the system (macOS/Linux `lpstat`, Windows PowerShell `Get-PrintJob`); when it can't be read the badge just ends once the job is handed over.
- **Wi-Fi camera (FTP).** In an event's Camera test (folder mode), "Receive photos from a Wi-Fi camera" starts a small upload-only FTP server (JPEG/PNG into the camera folder; nothing can be read or deleted). Address, port (default 2121, or 21), user `snapwrap` and a generated password are shown there. Plain FTP: use a private network. Test: `node e2e/ftp.e2e.mjs`.
- **New-tab links.** Links to pages with no way back (guest camera, galleries, profile) open in a second window that you just close; the booth and admin stay in the main window. In kiosk mode the booth never opens a second window. Test: `node e2e/link-windows.e2e.mjs`.
- **Kiosk (off by default).** When switched on: fullscreen, the window cannot be closed, reload and developer-tool shortcuts are off, the screen never sleeps. Exit with **Ctrl+Shift+Q**: with no PIN set the app quits at once; with a PIN it asks for it (5 wrong tries lock it for 30 seconds). **Set an operator PIN on every booth you hand over:** in the app, Admin → Settings → Booth PIN (the PIN is kept on this computer only). Then turn on "Require the PIN to leave this booth" in the event's Booth settings. With that on, the app only lets the window visit booth pages once the booth is showing, and "Back to admin" in the operator panel asks for the PIN (with no PIN set it goes straight through). Why the PIN matters: the operator panel opens with a long press on the "Powered by SnapWrap" footer, so without a PIN a guest could change the printer, turn kiosk off, or set their own PIN. Once a PIN is set, every desktop setting asks for it. Printers that save to a file or open a dialog (Print to PDF, XPS, OneNote) are never offered. The kiosk setting applies the next time the app starts.
- **No connection.** If the site cannot be reached the app shows a "No connection" page and opens the booth by itself when the connection returns.

Settings live in `settings.json` in the app's user-data folder (Windows: `%APPDATA%\SnapWrap Booth`). The PIN is stored only as a salted hash.

## Building the installer

Installers are built by GitHub Actions (`.github/workflows/desktop-build.yml`): Windows, Mac with Apple silicon and Mac with Intel. Push a tag like `desktop-v0.2.0` and the run takes the version from the tag and publishes a GitHub release with all three files; the website's `/download` page shows the newest release within about ten minutes. Running the workflow by hand only keeps the files as run artifacts. Building the Windows installer from a Mac is not supported here.

On a Mac you can build an unpacked app to check that the packaging works:

```bash
npm run dist -- --mac --dir
SNAPWRAP_APP_PATH="release/mac-arm64/SnapWrap Booth.app/Contents/MacOS/SnapWrap Booth" node e2e/shell.e2e.mjs
```

The installer is **not signed** (no certificate yet). On a PC that downloaded it, Windows SmartScreen shows "Windows protected your PC": click *More info*, then *Run anyway*. Boxes you install and ship yourself do not hit this.

## Offline booth

Open the event's booth page **with the internet on** and use the operator panel (long press on the "Powered by SnapWrap" footer) > This computer > **Prepare for offline**. The app then:

- saves the event and its templates;
- downloads every image, sticker and background the event refers to, and every font the booth page uses;
- loads the booth page once so its scripts are kept;
- says "Ready for offline", with the size and time, only if all of that worked. Otherwise it says "Not ready" and lists what failed.

After that the booth works with no internet at all, including a cold start: if the site cannot be reached the app reopens the booth that was open last (if it was prepared). Photos are kept in the app's upload queue and uploaded when the connection returns; the app also saves a plain copy of each photo in `Documents\SnapWrap\<event>\` that you can copy off.

What offline does **not** cover:
- A guest's QR link opens only after their photo has uploaded; the booth shows an "Offline" notice meanwhile.
- Pairing a phone as the camera needs internet.
- Images that come from other websites (not SnapWrap's storage) cannot be saved; Prepare skips them. Upload such images to SnapWrap instead.
- Run Prepare again after you change the event or its templates. Files stay on disk until then.
- An event that was never prepared shows "This event is not ready for offline use" when there is no internet.

Only the booth's public pages and files are kept on disk (never admin or login pages).

## Making a Windows booth guest-proof

The app locks its own window, but Windows still lets a guest leave by touch (edge swipes open the notification centre and Settings) or with a keyboard (Win key, Alt+Tab, Ctrl+Alt+Del). For an unattended booth also set up **Windows Assigned Access** (kiosk mode, running only SnapWrap Booth) or turn off edge swipes with the policy `AllowEdgeSwipe = 0`, and give the booth account no admin rights. Install the printer driver and pick the printer in the operator panel before leaving the booth. If no printer is chosen, jobs go to the Windows default printer: make sure that is the photo printer, not "Print to PDF".

Automatic shutdown and logoff: the app lets Windows end the session, but this has not been tested on a real PC yet.

## On-hardware checklist (needs a real Windows PC, printer and touchscreen)

1. Install, open, sign in, and open an event booth.
2. Operator panel, This computer: pick the real printer, press **Test print**. Check the paper size and that there are no margins or cut-off edges on a 4×6.
3. Run a full guest session and print for real. Print twice quickly: two prints come out, one after the other.
4. Rename or remove the printer in Windows and print: the message says "Printer not found: <name>", nothing prints. Then just unplug the USB cable: Windows keeps the printer listed as offline, so the app may still say "Sent" and the job waits in the Windows queue. Note what you see; this case is not detected yet.
5. Turn Wi-Fi off and start the app: the "No connection" page shows. Turn Wi-Fi on: the booth opens within a few seconds.
6. Touchscreen: tap through the booth; pinch-zoom must do nothing.
7. Press Ctrl+Shift+Q with no PIN set: the app quits. Set a PIN, restart, press it again: wrong PIN is refused, right PIN quits.
8. Restart the PC from the Start menu while the booth runs: it must restart without a "preventing shutdown" message. Start the app twice: the second start must just bring the first forward.
9. Offline: at the venue with Wi-Fi on, open the event and press **Prepare for offline** (check it says Ready). Switch Wi-Fi off, close the app and open it again: the booth must open by itself. Take three sessions, print, then switch Wi-Fi on: the uploads finish, the QR pages open, and the photos are also in `Documents\SnapWrap\<event>\`.
10. Leave it idle for 10 minutes: the screen must not sleep.

## Mac disk image (Apple Silicon)

`npm run dist -- --mac` builds the app into `release/mac-arm64`. To hand it to someone, ad-hoc sign it and wrap it in a disk image with macOS's own tools:

```bash
codesign --force --deep --sign - "release/mac-arm64/SnapWrap Booth.app"
```

```bash
hdiutil create -volname "SnapWrap Booth" -srcfolder "release/mac-arm64/SnapWrap Booth.app" -format UDZO -ov release/SnapWrapBooth.dmg
```

It is not notarised, so another Mac asks to allow it under System Settings → Privacy & Security. The installed app opens as a normal window; with kiosk mode switched on, Cmd+Shift+Q quits it.

## Working without internet

While it has a connection the app saves the account (profile, events with their designs, the newest photos), the
admin screens, and everything upcoming events need to run. Without one, the admin pages read that copy and say so.
Older events are kept only when "Keep on this computer" is ticked on the event. Events can be created and changed offline (not deleted). They
are sent when the connection is back: changes to different parts of an event are merged with changes made on the web,
and where both changed the same part, this computer's version is kept and the app says so. Booths work for events made offline too.
Their photos wait on the computer until the event has reached the server. Fonts are saved for the ready designs and
those already in use; another font may show as a plain one offline.


## Updates

The website part of the app (everything on screen) is always the live site, so it updates by itself. A new version of the app itself is announced on the admin screens ("SnapWrap Booth x.y.z is available"):

- **Windows** downloads and installs it from that notice (Update now, then Restart to update). This reads `latest.yml` from the newest GitHub release, which the build writes next to the installer and the release job uploads with it.
- **macOS** opens the installer download for that Mac (Apple Silicon or Intel) in the browser, and the person replaces the app. Silent updates on a Mac need the app signed with an Apple Developer ID; until then it stays this way.

Nothing is installed without a click, and the notice never shows on a booth. A release is made by pushing a tag like `desktop-v0.6.0`; the version is taken from the tag.
