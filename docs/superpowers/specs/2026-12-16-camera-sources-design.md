# Camera sources and camera tester (desktop app)

Approved by Jay on 2026-12-16 ("let's go with your plan"). Branch: `desktop-phase1`.

## Intent
Let the booth use a proper camera (Canon with Wi-Fi now; cameras without Wi-Fi too), and let the operator test the camera
from the event's Booth settings instead of on the booth itself.

## Goals
- Per event: choose the camera source: **Webcam / HDMI** (today's behaviour), **Watched folder**, later **FTP**.
- A **camera test panel** in the event's Booth settings: webcam shows the live view and a test photo; folder shows the folder,
  waits for a shot from the camera and displays it.
- The booth takes its photos from the chosen source.

## Non-goals (for now)
- Direct USB control (PTP / Canon SDK): later, only if the three sources above are not enough.
- RAW files (CR3): only JPEG/PNG are used. Set the camera to JPEG (or RAW+JPEG).

## Approaches considered
1. Webcam only: works today for Canon (EOS Webcam Utility) and HDMI capture cards. No stills, no new code.
2. **Watched folder + FTP receiver (chosen):** any camera with tether software (USB) or FTP (Wi-Fi); full-resolution stills; no
   vendor SDK. Shutter is the camera's own.
3. PTP / vendor SDKs: live view and shutter from the app, but per-brand work, driver trouble on Windows, Canon licence needed.

## Design
- The folder is a per-computer setting (`cameraFolder`, desktop settings); the source is per event (`boothSettings.cameraSource`).
- Desktop main process polls the folder for new JPEG/PNG files (ignores files that were there when watching started; a file counts
  once its size has stopped changing) and pushes each to the page that started the watch (`camera.onPhoto`).
- FTP (phase 3C): a small FTP receiver in the app that writes into the same folder; shows address/user/password in the tester.
- Booth (phase 3B): with an external source the capture step waits for the camera's next photo instead of running the
  countdown, crops it to the slot like the webcam path, then continues as usual.

## Constraints
- No new dependency without Jay's approval (the FTP receiver needs a decision: own minimal server vs library).
- Only our own pages may use the bridge; file size capped; only image files are read from the folder.
