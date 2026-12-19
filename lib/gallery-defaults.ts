import { THEME_PALETTES, resolveGalleryColors } from './gallery-themes';

/** The gallery page's settings before anything is customised ('theme' or unset keeps the theme's own look) */
export const DEFAULT_GALLERY_SETTINGS = {
    themeStyle: 'modern', layoutType: 'carousel', title: '', subtitle: '', handwrittenNote: 'All yours!',
    primaryColor: THEME_PALETTES.modern.primary, secondaryColor: THEME_PALETTES.modern.secondary,
    headingFont: 'theme', textAlign: 'center', photoSize: 'theme', spacing: 'normal', corners: 'theme', frame: 'theme', scrollSpeed: 'normal',
    bgPattern: 'none', patternStrength: 'subtle', bgMotion: 'none', entrance: 'theme', hover: 'theme',
    showDate: true, showNote: true, showRefresh: true, ctaLabel: '', ctaUrl: '',
};

/** The saved settings of an event laid over the defaults, with the colours the page really renders */
export function readGallerySettings(config: Record<string, any> | null | undefined) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const saved = config?.publicPage && typeof config.publicPage === 'object' ? { ...config.publicPage } : null;
    if (!saved) return { ...DEFAULT_GALLERY_SETTINGS };
    // Old events stored black/white as a placeholder; show the colours the page really renders
    const colors = config?.colorScheme
        ? { primary: config.colorScheme.primary, secondary: config.colorScheme.secondary }
        : resolveGalleryColors(saved.themeStyle || 'modern', saved.primaryColor, saved.secondaryColor);
    return { ...DEFAULT_GALLERY_SETTINGS, ...saved, primaryColor: colors.primary, secondaryColor: colors.secondary };
}
