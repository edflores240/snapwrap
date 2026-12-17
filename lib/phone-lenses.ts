// Which rear lenses a phone offers. Browsers disagree: iPhones list each lens as its own camera,
// Android usually shows one camera with a zoom range that reaches the other lenses.

export interface Lens { key: string; label: string; deviceId?: string; zoom?: number }
export interface ZoomRange { min: number; max: number }

/** Buttons for the rear camera. Empty when there is nothing to choose between. */
export function lensesFor(devices: Pick<MediaDeviceInfo, 'kind' | 'label' | 'deviceId'>[], zoom: ZoomRange | undefined): Lens[] {
    const cameras = devices.filter((d) => d.kind === 'videoinput');
    // iPhone names. "Dual" and "Triple" cameras are combinations of these, so they are left out.
    const ultra = cameras.find((d) => /back ultra wide/i.test(d.label));
    const wide = cameras.find((d) => /^back camera$/i.test(d.label));
    const tele = cameras.find((d) => /back telephoto/i.test(d.label));
    if (wide && (ultra || tele)) {
        return ([[ultra, '0.5×'], [wide, '1×'], [tele, 'Tele']] as const)
            .flatMap(([d, label]) => (d ? [{ key: label, label, deviceId: d.deviceId }] : []));
    }
    if (!zoom) return [];
    const steps = [zoom.min < 1 ? zoom.min : null, 1, zoom.max >= 2 ? 2 : null].filter((z): z is number => z !== null && z >= zoom.min && z <= zoom.max);
    if (steps.length < 2) return [];
    return steps.map((z) => ({ key: `${z}`, label: `${Math.round(z * 10) / 10}×`, zoom: z }));
}

/** The button to light up for the camera that is running */
export function activeLens(lenses: Lens[], now: { deviceId?: string; zoom?: number }): string | undefined {
    return (lenses.find((l) => l.deviceId !== undefined && l.deviceId === now.deviceId)
        ?? lenses.find((l) => l.zoom !== undefined && l.zoom === (now.zoom ?? 1)))?.key;
}
