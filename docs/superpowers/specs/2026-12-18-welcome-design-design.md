# Welcome screen designer: design

Jay's ask (2026-12-18): in the Welcome studio, use the same tools as the print template editor: background image, added pictures and stickers, text, and premade templates.

## Intent
A host can dress the booth's welcome screen like a poster, with the tools they already know from print designs, instead of only picking one of five looks.

## Goals
- The Welcome studio gets a "Design the screen" tool that opens the existing template editor in a **screen mode**: a landscape canvas (1280 x 800), no photo slots, no print settings, no watermark.
- Premade welcome designs to start from, plus a blank one.
- The booth draws the saved design behind the Start button. The quick Look / Words / Colours panel stays for hosts who do not want to design.
- Images added in the editor are moved to storage like template images already are, never stored inside the event row.

## Non-goals
- No separate portrait layout (later, if wanted). One design scales to fit; it fills the screen from the centre and crops the edges.
- No new tables, migration, dependency or server code. The design lives in `event.config.boothSettings.welcomeDesign` as a template-shaped object with an empty slot list.
- No new sticker library. Stickers use the existing sticker picker and uploads.

## Anti-goals
- A design must never hide the Start button or make it hard to tap. Failing that is a failure even if everything else works.
- Old events and events with no design must look exactly as they do today.

## Decisions (my calls, Jay delegated: "proceed with what you think is best")
1. **Reuse the editor, add a `mode="screen"` prop** rather than build a second editor. One tool to learn, one look.
2. **Start button stays live and fixed**: the editor shows a dashed "Start button" box in its safe area (bottom centre) that cannot be selected or deleted. The booth draws the real button there.
3. **With a design, the built-in title, message, description and template fan are hidden**; the host puts the words in the design. The date and the "See the event gallery" link behave as before. Without a design nothing changes.
4. **Premade designs are static** (colours, shapes, text). The animated looks stay in the quick panel; a design replaces the animated backdrop.
5. **Colours**: presets read the event colour scheme where they can, so a new design starts in the event's colours.

## Approaches considered
- A (chosen): screen mode inside the existing editor. Least new UI; most risk is in a 3,400-line file, handled by keeping changes to small conditionals.
- B: a new lightweight "poster" editor. Cleaner code, but a second tool with fewer features and a different feel, against the consistency goal.
- C: only more premade looks, no editor. Cheapest, does not give images, stickers or text of their own.

## Constraints
Works in the desktop app including offline saving; reduced motion; keyboard and touch; no sideways scroll; no claims about unbuilt features; older events keep rendering.

## Open, left to the builder
Exact premade designs (four to six, mine to choose). Whether the editor's Layers tab needs changes (assume not).
