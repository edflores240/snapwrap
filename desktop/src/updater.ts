/**
 * Updating the app from inside the app. The pieces that decide things live here, with the outside world (GitHub, the
 * automatic installer, the browser) passed in, so they can be tested without any of them.
 *
 * Windows can install an update by itself (an "auto" adapter). Everywhere else the app finds the new version and opens
 * the right installer download, because macOS only allows silent updates for apps signed with an Apple Developer ID.
 */

export type UpdateState =
    | { kind: 'idle' }
    | { kind: 'available'; version: string; auto: boolean }
    | { kind: 'downloading'; version: string; percent: number }
    | { kind: 'ready'; version: string }
    | { kind: 'error' };

const PLAIN_VERSION = /^\d+\.\d+\.\d+$/;

/** True only when both are plain x.y.z versions and `latest` is higher. Anything else is "no update". */
export function isNewer(latest: string, current: string): boolean {
    if (!PLAIN_VERSION.test(latest) || !PLAIN_VERSION.test(current)) return false;
    const a = latest.split('.').map(Number);
    const b = current.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
    return false;
}

/** desktop-v0.5.2 -> 0.5.2 */
export function releaseVersion(tag: string): string | null {
    const m = /^desktop-v(\d+\.\d+\.\d+)$/.exec(tag);
    return m ? m[1] : null;
}

export interface ReleaseAsset { name: string; browser_download_url: string }

/** The installer for this computer among a release's files */
export function pickInstaller(assets: ReleaseAsset[], platform: string, arch: string): string | null {
    const want = platform === 'win32' ? /^SnapWrapBooth-Setup-\d+\.\d+\.\d+\.exe$/
        : platform === 'darwin' ? new RegExp(`^SnapWrapBooth-\\d+\\.\\d+\\.\\d+-${arch === 'arm64' ? 'arm64' : 'x64'}\\.dmg$`)
        : null;
    if (!want) return null;
    return assets.find((a) => want.test(a.name))?.browser_download_url ?? null;
}

/** Only a file from our own repository's releases may be sent to the browser */
export function isInstallerUrl(url: string, repo: string): boolean {
    let u: URL;
    try { u = new URL(url); } catch { return false; }
    return u.protocol === 'https:' && u.hostname === 'github.com' && !u.username && !u.password && u.pathname.startsWith(`/${repo}/releases/download/`);
}

/** Installs by itself (Windows) */
export interface AutoAdapter {
    /** The version on offer, or null when this is the newest */
    check(): Promise<string | null>;
    download(progress: (percent: number) => void): Promise<void>;
    install(): void;
}
/** Only finds out what is newest */
export interface ManualSource {
    latest(): Promise<{ version: string; url: string | null } | null>;
}

export interface Updater {
    state(): UpdateState;
    check(): Promise<UpdateState>;
    download(): Promise<void>;
    restart(): void;
}

export function createUpdater(deps: {
    currentVersion: string;
    auto: AutoAdapter | null;
    manual: ManualSource;
    repo: string;
    openExternal(url: string): void;
    onChange(state: UpdateState): void;
}): Updater {
    let state: UpdateState = { kind: 'idle' };
    let installerUrl: string | null = null;
    const set = (next: UpdateState) => {
        if (JSON.stringify(next) === JSON.stringify(state)) return;
        state = next;
        deps.onChange(state);
    };

    return {
        state: () => state,

        async check() {
            // Never disturb a download or an update that is waiting for a restart
            if (state.kind === 'downloading' || state.kind === 'ready') return state;
            try {
                if (deps.auto) {
                    const version = await deps.auto.check();
                    set(version && isNewer(version, deps.currentVersion) ? { kind: 'available', version, auto: true } : { kind: 'idle' });
                } else {
                    const latest = await deps.manual.latest();
                    installerUrl = latest?.url ?? null;
                    set(latest && isNewer(latest.version, deps.currentVersion) ? { kind: 'available', version: latest.version, auto: false } : { kind: 'idle' });
                }
            } catch {
                // No internet, or GitHub did not answer: say nothing, try again later
                if (state.kind !== 'error') set({ kind: 'idle' });
            }
            return state;
        },

        async download() {
            if (state.kind !== 'available') return;
            if (!deps.auto) {
                deps.openExternal(installerUrl && isInstallerUrl(installerUrl, deps.repo) ? installerUrl : `https://github.com/${deps.repo}/releases/latest`);
                return;
            }
            const version = state.version;
            set({ kind: 'downloading', version, percent: 0 });
            try {
                await deps.auto.download((percent) => { if (state.kind === 'downloading') set({ kind: 'downloading', version, percent: Math.round(percent) }); });
                set({ kind: 'ready', version });
            } catch {
                set({ kind: 'error' });
            }
        },

        restart() {
            if (state.kind === 'ready' && deps.auto) deps.auto.install();
        },
    };
}
