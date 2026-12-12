// Read-time fixes for templates saved by older versions of the editor.
// The editor decides what an element is from its id prefix (stk_/txt_/shp_, anything else = photo slot),
// but several built-in presets shipped text lines with ids like "sub1" / "date1" / "strip".
// Those were treated as photo slots, so they could not be edited. Give them a txt_ id.

interface HasId { id: string }

export function normalizeTemplate<T extends { slots?: HasId[]; textElements?: HasId[]; stickers?: HasId[]; shapes?: HasId[] }>(t: T): T {
    const texts = t.textElements;
    if (!texts || texts.every((x) => x.id.startsWith('txt_'))) return t;
    const taken = new Set<string>([
        ...(t.slots ?? []).map((x) => x.id),
        ...(t.stickers ?? []).map((x) => x.id),
        ...(t.shapes ?? []).map((x) => x.id),
        ...texts.map((x) => x.id),
    ]);
    const next = texts.map((x) => {
        if (x.id.startsWith('txt_')) return x;
        let id = `txt_${x.id}`;
        for (let n = 2; taken.has(id); n++) id = `txt_${x.id}_${n}`;
        taken.add(id);
        return { ...x, id };
    });
    return { ...t, textElements: next };
}
