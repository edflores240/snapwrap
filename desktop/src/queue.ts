/**
 * What a printer still has to print, so the booth can show "Printing…" until the paper is out. The queue is read
 * before our job goes in and again afterwards: jobs that were already there (an old stuck job, someone else's print)
 * are not ours and never keep the badge on.
 */

/** `lpstat -o` prints one line per job that is not finished (macOS and Linux); the job id is the first word */
export function parseLpstatJobIds(text: string): string[] {
    return text.split(/\r?\n/).map((l) => l.trim().split(/\s+/)[0] ?? '').filter((id) => id.length > 0);
}

/** The ids printed by our PowerShell command, one per line; null when the answer is not a list of numbers */
export function parseWindowsJobIds(text: string): string[] | null {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    return lines.every((l) => /^\d+$/.test(l)) ? lines : null;
}

/** `lpstat -d`: "system default destination: NAME" */
export function parseLpstatDefault(text: string): string | null {
    const m = /^system default destination:\s*(.+)$/m.exec(text);
    return m ? m[1].trim() : null;
}

export function parseWindowsDefault(text: string): string | null {
    const name = text.trim();
    return name.length > 0 ? name : null;
}

/** Jobs in the queue now that were not there before our job went in */
export function countNewJobs(now: string[], before: string[]): number {
    const old = new Set(before);
    return now.filter((id) => !old.has(id)).length;
}

export interface QueueCommand { file: string; args: string[]; env: Record<string, string> }

/**
 * The command that lists a queue. A printer's name is only ever an argument or an environment variable, never part
 * of a script. Windows needs a name.
 */
export function queueCommand(platform: string, printer: string | null): QueueCommand | null {
    if (platform === 'win32') {
        if (!printer) return null;
        return {
            file: 'powershell.exe',
            args: ['-NoProfile', '-NonInteractive', '-Command', 'Get-PrintJob -PrinterName $env:SW_PRINTER -ErrorAction Stop | ForEach-Object { $_.Id }'],
            env: { SW_PRINTER: printer },
        };
    }
    return { file: 'lpstat', args: printer ? ['-o', printer] : ['-o'], env: {} };
}

/** The command that names the system's default printer */
export function defaultPrinterCommand(platform: string): QueueCommand {
    if (platform === 'win32') {
        return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-Command', '(Get-CimInstance Win32_Printer | Where-Object { $_.Default }).Name'], env: {} };
    }
    return { file: 'lpstat', args: ['-d'], env: {} };
}
