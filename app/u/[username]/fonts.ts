import { Bricolage_Grotesque, Cormorant_Garamond, Fraunces, Instrument_Serif, Inter, Sora, Space_Grotesk, Space_Mono, Syne } from 'next/font/google';
import type { FontKey } from '@/lib/themes';

// preload: false, so a visitor only downloads the fonts of the theme on screen
const bricolage = Bricolage_Grotesque({ subsets: ['latin'], preload: false });
const instrument = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], preload: false });
const fraunces = Fraunces({ subsets: ['latin'], style: ['normal', 'italic'], preload: false });
const mono = Space_Mono({ subsets: ['latin'], weight: ['400', '700'], preload: false });
const cormorant = Cormorant_Garamond({ subsets: ['latin'], weight: ['500', '600'], style: ['normal', 'italic'], preload: false });
const sora = Sora({ subsets: ['latin'], preload: false });
const grotesk = Space_Grotesk({ subsets: ['latin'], preload: false });
const syne = Syne({ subsets: ['latin'], preload: false });
const inter = Inter({ subsets: ['latin'] });

export const BODY_FONT = inter.style.fontFamily;

export const DISPLAY_FONTS: Record<FontKey, string> = {
    bricolage: bricolage.style.fontFamily,
    instrument: instrument.style.fontFamily,
    fraunces: fraunces.style.fontFamily,
    mono: mono.style.fontFamily,
    cormorant: cormorant.style.fontFamily,
    sora: sora.style.fontFamily,
    grotesk: grotesk.style.fontFamily,
    syne: syne.style.fontFamily,
    inter: inter.style.fontFamily,
};
