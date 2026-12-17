// Designing and printing offline needs the typefaces on the computer: load the ones the ready designs and the
// account's own designs use, so the desktop app keeps them.
import { ensureFonts, libraryFont } from '../fonts';

let done = false;

export async function saveFonts(events: { config?: unknown }[]) {
    if (done) return;
    const { PRESET_TEMPLATES } = await import('../template-presets');
    type Design = { textElements?: { fontFamily?: string }[] };
    const designs: Design[] = [...PRESET_TEMPLATES, ...events.flatMap((e) => (e.config as { templates?: Design[] } | null)?.templates ?? [])];
    const fonts = new Map(designs.flatMap((d) => d.textElements ?? []).flatMap((t) => {
        const font = libraryFont(t.fontFamily ?? '');
        return font ? [[font.family, font] as const] : [];
    }));
    ensureFonts([...fonts.keys()]);
    // the stylesheets have to arrive before the browser knows which files to fetch
    await new Promise((r) => setTimeout(r, 4000));
    await Promise.all([...fonts.values()].flatMap((f) => f.weights.map((w) => document.fonts.load(`${w} 16px "${f.family}"`).catch(() => []))));
    done = true;
}
