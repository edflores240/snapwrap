/**
 * Keeps guests on the booth. In kiosk mode, once a booth page has been shown, the window may only go to booth pages;
 * the operator lifts it with the PIN, and showing a booth page again puts it back. Before any booth has been shown
 * nothing is locked, so the operator can sign in and open one.
 */
export interface BoothLock {
    readonly locked: boolean;
    allows(url: string): boolean;
    pageLoaded(url: string): void;
    unlock(): void;
}

export function createBoothLock(isBooth: (url: string) => boolean, kiosk: boolean): BoothLock {
    let locked = false;
    return {
        get locked() { return locked; },
        allows: (url) => !locked || isBooth(url),
        pageLoaded(url) { locked = kiosk && isBooth(url); },
        unlock() { locked = false; },
    };
}
