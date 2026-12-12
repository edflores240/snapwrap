/** What a new event starts with, kept on the account so every device agrees */
export interface EventDefaults {
    countdownSeconds: number;
    printMode: 'preview' | 'instant';
    burstMode: boolean;
    skipReview: boolean;
    autoPrint: boolean;
    idleResetSeconds: number;
    maxPrintsPerSession: number;
    visibility: 'public' | 'private';
}

export const BASE_EVENT_DEFAULTS: EventDefaults = {
    countdownSeconds: 3,
    printMode: 'preview',
    burstMode: false,
    skipReview: false,
    autoPrint: false,
    idleResetSeconds: 0,
    maxPrintsPerSession: 0,
    visibility: 'public',
};
