# Welcome screen designer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Hosts can design the booth welcome screen with the print editor's tools (background image, pictures, stickers, text, shapes) and start from premade designs.

**Architecture:** `TemplateDesigner` gains `mode="screen"`. A design is a `TemplateConfig` with no slots saved at `boothSettings.welcomeDesign`. `WelcomeScreen` draws it behind the button through `TemplatePreview`. The Welcome studio gets a Design tool.

**Tech Stack:** Next.js 16, React, TypeScript, existing `TemplateDesigner` / `TemplatePreview`, `lib/config-assets`, `node --test`, Playwright on the offline test copy.

**Spec:** `docs/superpowers/specs/2026-12-18-welcome-design-design.md` (builds on phase 1: `docs/superpowers/plans/2026-12-18-event-studios-phase1.md`)

## Global Constraints
- No migration, no new dependency, no server code. Never write to production Supabase.
- New admin UI uses `--sw-*` variables and the custom `Select`, never a native select.
- Events without `welcomeDesign` render exactly as today (pixel-compare the five looks again).
- Images go to storage via `externalizeDataUrls(value, slug)` before saving.
- Commit only when Jay approves; never commit `supabase/.temp/cli-latest` or `docs/brand/`.

## Review Focus
- A design with a huge background photo: save does not put a data URL in the event row.
- A design with text placed over the Start button zone: the button stays tappable and on top.
- Phone-sized booth screen: the 1280x800 design fills and crops from the centre, no sideways scroll.
- Removing the design returns the screen to its chosen look and words.
- Template editor still works unchanged in `strip` mode (open, edit, save a print design).

---

### Task 1: Welcome design helpers
**Files:** Create `lib/welcome-design.ts`; Test `test/welcome-design.test.mjs`.
**Interfaces:**
- Produces: `WELCOME_CANVAS = { width: 1280, height: 800 }`; `START_ZONE = { x: 30, y: 78, width: 40, height: 16 }` (percent, bottom-centre safe area); `readWelcomeDesign(raw: unknown): TemplateConfig | null` (null unless an object with string `id`, positive numeric `width`/`height`, arrays tolerated missing; always returns `slots: []`); `WELCOME_DESIGN_PRESETS: { id: string; name: string; make(scheme: ColorScheme): TemplateConfig }[]` (4 to 6 designs plus a `blank`).
- [ ] Write failing tests: `readWelcomeDesign returns null for junk and for strip templates with slots`, `readWelcomeDesign fills missing arrays`, `every preset keeps its text outside START_ZONE`, `every preset is 1280x800 with no slots`, `presets use the event colours` (primary appears in at least one colour field of a preset).
- [ ] Run `node --test test/welcome-design.test.mjs`. Expected: FAIL (module not found).
- [ ] Implement per Interfaces. Expected after: `node --test test/*.test.mjs` all pass.

### Task 2: Screen mode in the template editor
**Files:** Modify `components/templates/TemplateDesigner.tsx` (and `designer.module.css` only if needed).
**Interfaces:** Consumes Task 1. Produces prop `mode?: 'strip' | 'screen'` (default `'strip'`); in `'screen'`: tabs limited to presets (welcome presets from Task 1, not print presets), style, text, stickers, shapes, layers; no Layout tab, slot tools, print/paper settings or watermark; canvas fixed to `WELCOME_CANVAS`; a non-selectable dashed "Start button" box over `START_ZONE`; `onSave` receives the design (slots `[]`).
- [ ] Add the prop and gate each strip-only control behind `mode === 'strip'` with the smallest conditionals possible.
- [ ] Verify strip mode unchanged: open an existing print design on the test copy, edit and save. Expected: works as before.
- [ ] Verify screen mode: add background image, a sticker, text; save returns a `TemplateConfig` with `slots: []`. `npx tsc --noEmit -p .` clean.

### Task 3: Booth draws the design
**Files:** Modify `components/booth/WelcomeScreen.tsx`, `app/e/[slug]/page.tsx`; Test visual.
**Interfaces:** `WelcomeScreen` gains optional `design?: TemplateConfig | null`. With a design: render it as a cover-fit background layer (`TemplatePreview` scaled to the screen, centred, cropped), hide title, message, description and template fan, keep date, Start button (above the design, in `START_ZONE`) and gallery link; the animated backdrop is not drawn. The booth passes `readWelcomeDesign(boothSettings.welcomeDesign)`.
- [ ] Before screenshots (no design) for classic and neon at 1280x800 and 390x800; after the change they must match. Expected: same as before except animation noise.
- [ ] With a design: Start button is clickable at both sizes, no sideways scroll.

### Task 4: Design tool in the Welcome studio
**Files:** Modify `components/studio/WelcomeStudio.tsx`.
**Interfaces:** New tool "Design" with: premade design cards (from `WELCOME_DESIGN_PRESETS`, made with the event scheme), "Design the screen" (opens `TemplateDesigner mode="screen"` over the studio), "Remove design". Saving the editor runs `externalizeDataUrls(design, event.slug)` then `save({ boothSettings: { welcomeDesign } })`; Remove saves `welcomeDesign: null`. The preview passes the design to `WelcomeScreen`.
- [ ] Walk it on the test copy: pick a premade, edit, save, reload, open `/e/<slug>`; remove it and confirm the look returns. Expected: all work; saved JSON has no `data:` strings.
- [ ] Failed save shows the error and keeps the design.

### Task 5: Whole check
- [ ] `node --test test/*.test.mjs`, `cd desktop && npm test`, `npx tsc --noEmit -p .`, eslint on touched files. Expected: all pass, no new errors.
- [ ] Walk the Review Focus list on the test copy; report with screenshots and the honest limits (real desktop, phone, Safari, offline not tested). Wait for Jay's approval before committing.
