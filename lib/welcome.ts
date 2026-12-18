/** The booth's welcome screen look. Saved inside an event's booth settings, so there is nothing to migrate: events without these keys get the classic look. */

export const WELCOME_STYLES = ['classic', 'neon', 'confetti', 'elegant', 'film', 'brand'] as const;
export type WelcomeStyle = typeof WELCOME_STYLES[number];

export const WELCOME_STYLE_INFO: Record<WelcomeStyle, { name: string; hint: string }> = {
    classic: { name: 'Classic', hint: 'Clean, with a soft glow' },
    neon: { name: 'Neon', hint: 'Glowing grid, night-club feel' },
    confetti: { name: 'Confetti', hint: 'Party colours falling' },
    elegant: { name: 'Elegant', hint: 'Serif type, drifting light' },
    film: { name: 'Film strip', hint: 'Moving film reels' },
    brand: { name: 'Event colours', hint: 'Your colour scheme, front to back' },
};

export const DEFAULT_WELCOME_BUTTON = 'Take photos';
export const MAX_WELCOME_TITLE = 60;
export const MAX_WELCOME_BUTTON = 24;

export interface WelcomeLook {
    style: WelcomeStyle;
    /** Blank means: use the event's name */
    title: string;
    button: string;
    animate: boolean;
}

/** Reads the welcome fields out of the saved booth settings, whatever shape they are in */
export function welcomeLook(raw: unknown): WelcomeLook {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const style = WELCOME_STYLES.find((s) => s === r.welcomeStyle) ?? 'classic';
    const title = typeof r.welcomeTitle === 'string' ? r.welcomeTitle.trim().slice(0, MAX_WELCOME_TITLE) : '';
    const button = typeof r.welcomeButton === 'string' ? r.welcomeButton.trim().slice(0, MAX_WELCOME_BUTTON) : '';
    return { style, title, button: button || DEFAULT_WELCOME_BUTTON, animate: r.welcomeAnimate !== false };
}
