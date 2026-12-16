'use client';

import { useSyncExternalStore } from 'react';
import { printTracker } from '@/lib/print-sheet';
import type { PrintStatus } from '@/lib/print-status';

const idle: PrintStatus = { sending: 0, watching: 0, queued: null, error: null, finished: false };

/** The live state of the printer (desktop app); always idle in a browser */
export function usePrintStatus(): PrintStatus {
    return useSyncExternalStore(printTracker.subscribe, printTracker.get, () => idle);
}
