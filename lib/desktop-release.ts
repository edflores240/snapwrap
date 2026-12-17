// The desktop installers are attached to GitHub releases by .github/workflows/desktop-build.yml.
// The download page reads the newest one, so publishing a release is all it takes to update the page.

const REPO = 'edflores240/snapwrap';
const FILES = `https://github.com/${REPO}/releases/download/`;

export interface Installer { url: string; size: number }
export interface DesktopRelease { version: string; published: string; windows?: Installer; macArm?: Installer; macIntel?: Installer }

interface GhAsset { name: string; size: number; browser_download_url: string }
interface GhRelease { tag_name: string; draft: boolean; prerelease: boolean; published_at: string; assets: GhAsset[] }

const newer = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The newest desktop release that has something to download, or null */
export function pickInstallers(releases: unknown): DesktopRelease | null {
    if (!Array.isArray(releases)) return null;
    const found = (releases as GhRelease[]).flatMap((r) => {
        const v = /^desktop-v(\d+)\.(\d+)\.(\d+)$/.exec(r.tag_name);
        if (!v || r.draft || r.prerelease) return [];
        const file = (ending: RegExp): Installer | undefined => {
            const a = r.assets.find((x) => ending.test(x.name) && x.browser_download_url.startsWith(FILES));
            return a && { url: a.browser_download_url, size: a.size };
        };
        const files = { windows: file(/\.exe$/i), macArm: file(/arm64\.dmg$/i), macIntel: file(/x64\.dmg$/i) };
        if (!files.windows && !files.macArm && !files.macIntel) return [];
        return [{ order: v.slice(1).map(Number), release: { version: v.slice(1).join('.'), published: r.published_at, ...files } }];
    });
    found.sort((a, b) => newer(b.order, a.order));
    return found[0]?.release ?? null;
}

/** Server only. Cached for ten minutes: GitHub limits how often this can be asked. */
export async function latestDesktopRelease(): Promise<DesktopRelease | null> {
    try {
        const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=20`, {
            headers: { Accept: 'application/vnd.github+json' },
            next: { revalidate: 600 },
        } as RequestInit);
        return res.ok ? pickInstallers(await res.json()) : null;
    } catch { return null; }
}
