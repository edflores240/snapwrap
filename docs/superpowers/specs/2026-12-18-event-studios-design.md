# Event studios: design

Status: draft for Jay's approval. Not committed.

## Intent

An event has four things people see and touch: the booth welcome screen, the guest camera (and its album and slideshow), the public gallery page, and the print designs. Today each is edited in a differently built tab of one 1,473-line page (`app/admin/events/[id]/page.tsx`), so the admin looks like several products and only the print designer feels like a real studio.

The goal is that an operator opens an event, sees four obvious cards, opens a full-screen studio for one of them, and sees the change live as they make it. All four use one set of event colours, so the booth, gallery and guest camera look like the same event. That makes an operator's events look professional and branded, and it is what makes the product look finished.

## Goals

1. The event Overview shows four large cards: Welcome screen, Guest camera, Gallery page, Print designs. Each says what it controls and opens its studio.
2. Each studio is a full-screen route with the same frame: back and save at the top, tools on the left, a live preview on the right, a phone and tablet preview switch.
3. All four studios use one visual language (the app's theme colours and spacing, not hard-coded colours), so they look consistent with each other and with the rest of admin.
4. The event's one colour scheme is applied by the booth as fully as by the gallery and guest pages.
5. Behaviour settings (countdown, camera choice, prints, PIN) stay in a plain Booth settings tab and do not mix with look.
6. Delivered in phases; each phase is shippable and is committed only when Jay approves.

## Non-goals

- New backend, new database tables or a migration. Look settings stay in `event.config` JSON.
- Custom domains, per-event subdomains, payments.
- Rewriting the print designer. It is opened from its card; it is only restyled to match if cheap.
- Logo upload or background images (a candidate for a later phase, after the frame exists).

## Anti-goals

- A studio that edits a setting the live page ignores.
- A save in one studio overwriting another studio's settings (see Constraints).
- Features advertised on the cards that are not built.
- Worse performance or a heavier first load of the event page.

## Current state (checked in the code)

- One shared scheme already exists: `lib/event-theme.ts` (`config.colorScheme`: preset, primary, secondary; `resolveEventTheme`, `applyColorScheme`). The gallery, guest app, album, locked album and download page read it. The edit bar is `ColorSchemeBar`, on the Overview.
- The booth page (`app/e/[slug]/page.tsx`) does not read it. It reads `boothSettings.themeColor`, which `applyColorScheme` mirrors from the primary colour. So the booth gets the accent but not the background colour.
- Welcome screen settings (style, title, button, animation, message) live in the Booth tab form. The five looks are `lib/welcome.ts` and `components/booth/WelcomeBackdrop.tsx`.
- Gallery has the closest thing to a studio: `GalleryEditor` (five sub-tabs) with `GalleryPreview`, but it is inside a tab.
- Guest camera admin (`GuestCameraAdmin`, 674 lines) has 64 hard-coded hex colours. The Booth tab uses hard-coded `#2A2724`, `#FAF8F5`, `#ECE8DF`.
- The designer is `components/templates/TemplateDesigner.tsx`, opened as an editor from the Designs tab.

## Approaches

- **A. Shared studio frame, one studio per area, in phases. Chosen.** Reuses the gallery editor and designer, adds the frame and two new studios, gives the four cards and one look.
- B. Restyle the tabs only. Cheapest, but no live previews and no studios.
- C. One big studio that switches between all screens. Best overall preview, but riskiest and heaviest, and not the four obvious cards Jay asked for.

Jay chose A and full-screen studios.

## Design

**Routes.** `app/admin/events/[id]/studio/[kind]/page.tsx` with `kind` one of `welcome`, `guest`, `gallery`, `designs`. The Overview cards link to them. The old tabs stay until their studio ships, then each tab becomes a short summary plus its card.

**Frame.** `components/studio/StudioShell.tsx`. Props: `title`, `backHref`, `dirty`, `saving`, `onSave`, `tools` (a list of sections with a label, icon and content), `preview` (a node), `devices` (phone/tablet). It owns the top bar, the tool list (a left rail on wide screens, a bottom sheet on phones), the preview stage with the device switch, the unsaved-changes prompt and the keyboard focus order. It uses theme variables and the app's existing custom dropdown, never the browser's native select.

**Event config access.** `components/studio/useEventConfig.ts`: loads the event, returns `config`, and `saveConfig(patch)`. A save re-reads the current config, merges only the keys that studio owns, and writes it, so one studio cannot overwrite another's settings. It writes through the same path the event page uses today, so desktop offline behaviour is unchanged.

**One look.** The studios read colours through `resolveEventTheme`. The booth is changed to use the full scheme (primary for accents, secondary for backgrounds where a screen has one), so a colour change in any studio shows on the booth too. The `ColorSchemeBar` moves into the frame as an "Event colours" tool available from every studio.

**Welcome studio.** Looks (the five presets), title, button text, animation, message, and a live preview that renders the real `WelcomeBackdrop` and welcome layout at tablet and phone size. Behaviour settings are not in it.

**Gallery studio.** `GalleryEditor` and `GalleryPreview` moved into the frame with their five sub-tabs unchanged.

**Guest studio.** The guest camera's look: its welcome, camera screen, album and slideshow appearance, with a live preview of the guest app. Its behaviour (shots per guest, open and close times, moderation) stays in a plain settings view. The 64 hard-coded colours become theme variables.

**Designs.** The card opens the existing designer. Restyle only if it is cheap.

**Overview and Booth settings.** Four cards (name, one line on what it controls, a small live thumbnail where cheap, an "Open studio" button). Photos and Booth settings remain as tabs.

## Phases

1. Frame, `useEventConfig`, the Overview cards, and the booth applying the full colour scheme. Welcome studio. Tabs for the other three stay as they are.
2. Gallery studio in the frame.
3. Guest studio, including clearing the hard-coded colours.
4. Designs card, restyle of the remaining tabs and the Booth settings tab to match.

Each phase has its tests and a visual check on a test copy (desktop and phone widths), and ends with a commit that Jay approves.

## Constraints

- No server code and no migration; config stays JSON in `event.config`.
- Works inside the desktop app, including offline editing and its back button.
- Respect reduced motion; keyboard and touch use; no sideways scroll on phones.
- Do not claim features that are not built. Use the app's own custom dropdowns.
- Public booth, gallery and guest pages must keep rendering for events saved before this change.

## Decisions I made (Jay can change them)

- Studios are routes, not modals, so the browser back button and a direct link work.
- The look and behaviour split above; behaviour stays out of the studios.
- Logo and background upload are left for a later phase.

## Checked while writing this

- Offline saving: on desktop the shared `supabase` client is wrapped (`withOfflineSession`), and the event page saves with a plain `supabase.from('events').update(...)`. `useEventConfig` does the same, so offline behaviour is unchanged. My call, marked as such.
- Today's event page saves the whole config from its own in-page state (`{ ...event.config, boothSettings, publicPage }`). Separate studio routes would each hold only part of that state, which is why `saveConfig` re-reads and merges only the keys a studio owns.

## Still open for the builder

- Where `colorScheme.secondary` should show on each booth screen, since the booth is mostly dark today. Phase 1 settles this with Jay looking at a preview.
- How much of the print designer can be restyled without risk (phase 4).
