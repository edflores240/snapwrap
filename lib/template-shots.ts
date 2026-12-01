/**
 * A template's slots show photos taken in the booth. By default slot N shows shot N, but a slot can
 * carry its own `photo` number: reorder the shots by renumbering, or give two slots the same number so one
 * shot fills both (strip layouts printed twice on one sheet).
 */
interface SlotLike { photo?: number }

/** Slot indexes grouped by shot, in shot order. Every group is filled by a single capture. */
export function shotGroups(slots: SlotLike[] | undefined): number[][] {
    const list = slots || [];
    const explicit = new Set(list.map(s => s.photo).filter((n): n is number => !!n && n > 0));
    let fresh = Math.max(list.length, ...explicit, 0);
    const byShot = new Map<number, number[]>();
    list.forEach((slot, i) => {
        // A slot without a number is its own shot. Its default (its position) can collide with a number
        // given to another slot after a reorder; it then gets a new number after all the others.
        const shot = slot.photo && slot.photo > 0 ? slot.photo : explicit.has(i + 1) ? ++fresh : i + 1;
        byShot.set(shot, [...(byShot.get(shot) || []), i]);
    });
    return [...byShot.entries()].sort((a, b) => a[0] - b[0]).map(([, group]) => group);
}

/** The group a slot belongs to */
export function groupOfSlot(groups: number[][], index: number): number[] {
    return groups.find(g => g.includes(index)) || [index];
}
