# SnapWrap Booth (desktop)

Electron app that opens the SnapWrap booth fullscreen and prints without a dialog. It shows the same pages as
the website; this folder is its own package and does not touch the website's dependencies.

```bash
cd desktop
npm install
SNAPWRAP_URL=http://localhost:3000 npm start   # against a local dev server (default: https://www.snapwrap.online)
npm test                                       # unit tests
npm run e2e                                    # Electron smoke tests
```

Environment: `SNAPWRAP_URL` (the site to open), `SNAPWRAP_SUPABASE_URL` (extra allowed origin).
