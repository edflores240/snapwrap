# Event studios, phase 1: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The event Overview shows four studio cards, and the Welcome screen has its own full-screen studio with a live preview; the booth can use the event's full colour scheme.

**Architecture:** A reusable `StudioShell` frame (top bar, tools, live preview, device switch) and a merge-safe save helper sit under `app/admin/events/[id]/studio/[kind]`. The welcome screen markup is extracted from the booth page into one component that both the booth and the studio preview render, so the preview is the real screen. A sixth welcome look, "Event colours", applies the scheme's background and accent.

**Tech Stack:** Next.js 16 App Router, React, TypeScript, Tailwind with the app's `--sw-*` theme variables, Supabase client, `node --test` for logic tests, Playwright against the offline test copy for visual checks.

**Spec:** `docs/superpowers/specs/2026-12-18-event-studios-design.md`

## Global Constraints

- No server code, no new tables, no migration, no new dependencies. Settings stay in `event.config` JSON.
- Use the app's custom dropdown (`components/ui/Select`) never a native select; use `--sw-*` theme variables, not hard-coded hex, in new admin UI.
- Studios are routes (`/admin/events/[id]/studio/[kind]`), not modals.
- Events saved before this change must open, save and render the booth exactly as before.
- Honest cards: only the Welcome card says "Open studio"; the other three say "Open" until their phase ships.
- Commit steps are prepared but nothing is committed or pushed until Jay approves that phase. Never commit `supabase/.temp/cli-latest` or `docs/brand/`.

## Review Focus

- An event with no `colorScheme`, no `boothSettings.welcome*` keys: studio opens with Classic and the booth welcome screen looks the same as before the extraction.
- Two browser tabs: Booth settings saved in one, the welcome studio in the other. Neither overwrites the other's keys.
- "Event colours" look with a light background colour (for example `#FFF8F0` secondary, `#171717` primary): text and button stay readable.
- Phone width (390px): studio frame has no sideways scroll, tools reachable, keyboard does not hide the Save button.
- A title of 60 characters, a button label of 24, and emoji in both fit the preview without overflow.
- Leaving the studio with unsaved changes asks first; Save failing shows the error and keeps the changes.

---

### Task 1: Merge-safe config saving

**Files:**
- Create: `lib/studio-config.ts`
- Test: `test/studio.test.mjs`

**Interfaces:**
- Produces:
  - `type StudioKey = 'welcome' | 'guest' | 'gallery' | 'designs'`; `STUDIO_KEYS: readonly StudioKey[]`; `isStudioKey(v: string): v is StudioKey`
  - `studioHref(eventId: string, key: StudioKey): string` returns `/admin/events/${eventId}/studio/${key}`
  - `mergeConfig(current: Config, patch: Record<string, unknown>): Record<string, unknown>` where a patch key whose current and patch values are both plain objects is shallow-merged, anything else (arrays, strings, null) replaces; inputs are not mutated; a null/undefined `current` is treated as `{}`
  - `saveEventConfig(client: ConfigClient, eventId: string, userId: string, patch: Record<string, unknown>): Promise<Record<string, unknown>>` where `ConfigClient` is `{ from(t: 'events'): ... }` shaped like the supabase client's `select('config').eq('id', …).eq('user_id', …).maybeSingle()` and `update({config}).eq('id', …).eq('user_id', …).select('id')`. It reads the current config, merges, writes, returns the saved config. It throws `Error('You may have been signed out. Sign in again and retry.')` when the update matches no row, and the client's error when a call fails; it writes nothing if the read failed.

- [ ] **Step 1: Write failing tests** in `test/studio.test.mjs`: `mergeConfig keeps keys the patch does not mention`, `mergeConfig shallow-merges boothSettings so behaviour fields survive a welcome change`, `mergeConfig replaces arrays and does not mutate its input`, `mergeConfig treats null as empty`, `isStudioKey accepts the four names only`, `studioHref builds the route`, and with a fake client: `saveEventConfig writes the merge of the fresh config and the patch`, `saveEventConfig throws the signed-out message when no row is updated`, `saveEventConfig writes nothing when the read fails`.
- [ ] **Step 2: Run** `node --test test/studio.test.mjs`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `lib/studio-config.ts` to the interfaces above (no supabase import; the client is passed in).
- [ ] **Step 4: Run** `node --test test/*.test.mjs`. Expected: all pass, 0 fail.
- [ ] **Step 5: Stage** `lib/studio-config.ts test/studio.test.mjs` (commit only on Jay's approval).

### Task 2: The "Event colours" welcome look

**Files:**
- Modify: `lib/event-theme.ts` (add `contrastRatio`), `lib/welcome.ts`, `components/booth/WelcomeBackdrop.tsx`, `components/booth/welcome.module.css`
- Test: `test/welcome.test.mjs`

**Interfaces:**
- Consumes: `ColorScheme`, `contrastOn`, `accentOnDark` from `lib/event-theme.ts`.
- Produces:
  - `contrastRatio(a: string, b: string): number` (WCAG relative-luminance ratio of two `#rrggbb` colours; 1 to 21; non-hex input returns 1)
  - `WELCOME_STYLES` gains `'brand'`; `WELCOME_STYLE_INFO.brand = { name: 'Event colours', hint: 'Your colour scheme, front to back' }`; `welcomeLook` still falls back to `classic` for unknown values
  - `brandColors(scheme: ColorScheme): { background: string; ink: string; accent: string }` in `lib/welcome.ts`: `background` is `scheme.secondary`; `ink` is `contrastOn(secondary)`; `accent` is `scheme.primary` when `contrastRatio(primary, secondary) >= 3`, otherwise `ink`
  - `WelcomeBackdrop` props gain optional `background?: string`; style `'brand'` draws the secondary colour with a soft glow of `color`

- [ ] **Step 1: Write failing tests**: `contrastRatio of black on white is 21 and of a colour on itself is 1`; `brand is one of the welcome looks and an unknown look still falls back to classic`; `brandColors on a dark background gives white ink`; `brandColors on a light background gives black ink`; `brandColors swaps a low-contrast primary for the ink colour` (primary `#FFE4E1` on secondary `#FFFFFF`); `brandColors keeps a readable primary` (primary `#171717` on `#FFF8F0`).
- [ ] **Step 2: Run** `node --test test/welcome.test.mjs`. Expected: new tests FAIL.
- [ ] **Step 3: Implement** the helpers and the `brand` backdrop (CSS class `.brandBg` using `background: var(--wb)` and a radial glow from `--wc`; honour the existing reduced-motion rule).
- [ ] **Step 4: Run** `node --test test/*.test.mjs`. Expected: all pass.
- [ ] **Step 5: Stage** the changed files.

### Task 3: One welcome screen component for the booth and the preview

**Files:**
- Create: `components/booth/WelcomeScreen.tsx`
- Modify: `app/e/[slug]/page.tsx` (replace the `step === 'welcome'` block, about lines 1354 to 1395, with the component)

**Interfaces:**
- Consumes: `WelcomeBackdrop`, `welcomeTitleClass`, `welcomePulseClass`, `welcomeRiseClass`, `WelcomeLook`, `brandColors`, `resolveEventTheme`, `TemplatePreview`, the booth's existing `hexToHSL` helper.
- Produces: `WelcomeScreen(props: { look: WelcomeLook; accent: string; scheme: ColorScheme; eventName: string; eventDate: string; description?: string | null; message?: string; templates: Template[]; photosLeft: number | null; handheld: boolean; slug: string; onStart: () => void; preview?: boolean })`. The markup, classes and stagger are moved unchanged from the booth page. When `look.style === 'brand'` the screen uses `brandColors(scheme)`: background, and text and the secondary link use that `ink` instead of `text-white/*`. `preview` disables the start button's `photosLeft` check, hides the gallery link, and makes `onStart` a no-op.

- [ ] **Step 1: Capture the "before" screenshots** of `/e/<slug>` for the Neon and Elegant looks at 1280x800 and 390x800 on the offline test copy (the scratchpad harness), saved outside the repo.
- [ ] **Step 2: Extract** the block into `WelcomeScreen.tsx` and render it from the booth page, passing `scheme={resolveEventTheme(event.config)}` and the same values the block used.
- [ ] **Step 3: Verify no change**: rebuild the test copy, capture the "after" screenshots for the classic, neon and elegant looks and compare with the "before" ones. Expected: identical pixels (or only animation-frame differences with animation switched off in both).
- [ ] **Step 4: Run** `npx tsc --noEmit -p .` and `node --test test/*.test.mjs`. Expected: clean, all pass.
- [ ] **Step 5: Stage** the two files.

### Task 4: The studio frame, the route and the Welcome studio

**Files:**
- Create: `components/studio/StudioShell.tsx`, `components/studio/studio.module.css`, `components/studio/useEventConfig.ts`, `components/studio/WelcomeStudio.tsx`, `app/admin/events/[id]/studio/[kind]/page.tsx`
- Modify: `app/admin/events/[id]/page.tsx` (read `?tab=` for the initial tab)

**Interfaces:**
- Consumes: `isStudioKey`, `studioHref`, `saveEventConfig`, `WelcomeScreen`, `welcomeLook`, `WELCOME_STYLES`, `WELCOME_STYLE_INFO`, `MAX_WELCOME_TITLE`, `MAX_WELCOME_BUTTON`, `ColorSchemeBar`, `applyColorScheme`, `resolveEventTheme`, the shared `supabase` client, `components/ui/Select`.
- Produces:
  - `useEventConfig(eventId: string): { event: StudioEvent | null; status: 'loading' | 'ready' | 'missing' | 'error'; save: (patch: Record<string, unknown>) => Promise<void> }` where `StudioEvent = { id; name; slug; date; description; config }`; `save` calls `saveEventConfig` with the signed-in user's id and updates `event.config`
  - `StudioShell(props: { title: string; backHref: string; dirty: boolean; saving: boolean; error?: string; onSave: () => void; tools: { id: string; label: string; icon: ReactNode; content: ReactNode }[]; children: ReactNode })` where `children` is the preview; it owns the top bar, the left tool rail (a bottom sheet under 768px), the device switch (`tablet` 4:3, `phone` 9:19; the preview is the child scaled to fit), the unsaved-changes prompt (`beforeunload` and a confirm on Back) and focus order
  - the route renders `WelcomeStudio` for `welcome`; for `guest`, `gallery` and `designs` it redirects to `/admin/events/${id}?tab=<tab>` (`guest`, `gallery-config`, `templates`); an unknown kind is `notFound()`
  - `WelcomeStudio` tools: Look (a radiogroup of the six looks, each with its name and hint), Text (title up to 60, button up to 24, message), Motion (animation switch), Colours (`ColorSchemeBar`, applied with `applyColorScheme`). Save patches only `boothSettings.{welcomeStyle, welcomeTitle, welcomeButton, welcomeMessage, welcomeAnimate}` (and the colour keys when a scheme is applied)

- [ ] **Step 1: Implement** `useEventConfig` and the `?tab=` support (ignore values that are not a known tab id).
- [ ] **Step 2: Implement** `StudioShell` and its CSS using only `--sw-*` variables.
- [ ] **Step 3: Implement** `WelcomeStudio` and the route.
- [ ] **Step 4: Visual check** on the offline test copy at 1440x900 and 390x800: open `/admin/events/e1/studio/welcome`; pick each look; edit the title and button; confirm the preview changes live; Save; reload and confirm it persisted; confirm `/e/<slug>` shows the same screen. Expected: all work, no sideways scroll, no console errors.
- [ ] **Step 5: Check** a failed save (make the fake server return an error): the studio shows the error and keeps the edits.
- [ ] **Step 6: Run** `npx tsc --noEmit -p .`, `npx eslint` on the new files, `node --test test/*.test.mjs`. Expected: clean, all pass.
- [ ] **Step 7: Stage** the new and changed files.

### Task 5: Overview cards and a lighter Booth tab

**Files:**
- Create: `components/admin/StudioCards.tsx`
- Modify: `app/admin/events/[id]/page.tsx`

**Interfaces:**
- Consumes: `studioHref`, `StudioKey`.
- Produces: `StudioCards(props: { eventId: string; welcome: string; guest: string; gallery: string; designs: string })`: four large cards in a 2x2 grid (one column on phones), each with an icon, a title (`Welcome screen`, `Guest camera`, `Gallery page`, `Print designs`), the hint string it is given, and a link to `studioHref`; the Welcome card's button reads "Open studio", the others read "Open". The Overview tab shows `StudioCards` in place of the five text tiles, keeps a Photos tile, keeps the `ColorSchemeBar`, and the Booth tab replaces its welcome message, look, title and button fields with one card linking to the Welcome studio.

- [ ] **Step 1: Implement** `StudioCards` and use it on the Overview (hints: welcome = the current look's name; guest = `On` or `Off`; gallery = `Layout and look`; designs = count or `Add your first one`).
- [ ] **Step 2: Replace** the welcome fields in the Booth tab with the linking card; leave every behaviour field and `handleSaveBoothSettings` as they are.
- [ ] **Step 3: Visual check** the Overview and Booth tab at 1440x900 and 390x800; click each card and confirm where it goes (welcome opens the studio; the others reach their old tab through the redirect).
- [ ] **Step 4: Run** `npx tsc --noEmit -p .`, `npx eslint app/admin/events components/admin/StudioCards.tsx`, `node --test test/*.test.mjs`. Expected: no new errors (an existing `prefer-const` error in `app/u/[username]/page.tsx` is not ours), all pass.
- [ ] **Step 5: Stage** the files.

### Task 6: Whole-phase check

- [ ] **Step 1: Run** the full web tests, the desktop tests (`cd desktop && npm test`), `npx tsc --noEmit -p .`. Expected: all pass, clean.
- [ ] **Step 2: Walk** the Review Focus list on the offline test copy and note each result, including an event saved before this change (no `boothSettings` keys).
- [ ] **Step 3: Report** to Jay with screenshots and the honest limits (not tested: real desktop app, real phone, Safari, offline saving), and wait for approval to commit.
