'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';
import { backgroundImageCss } from '@/lib/template-render';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';

import { 
    ChevronLeft, 
    Settings, 
    Trash2, 
    Copy,
    Plus,
    Download,
    Printer,
    X,
    Mail,
    MessageCircle,
    Phone,
    Link as LinkIcon,
    RefreshCw,
    ExternalLink,
    LayoutGrid,
    Columns,
    StretchHorizontal,
    Tally4,
    Eye,
    Lock,
    QrCode
} from 'lucide-react';
import TemplateDesigner, { TemplateConfig } from '@/components/templates/TemplateDesigner';
import GuestCameraAdmin from '@/components/admin/GuestCameraAdmin';
import ColorSchemeBar from '@/components/admin/ColorSchemeBar';
import { applyColorScheme, resolveEventTheme, type ColorScheme } from '@/lib/event-theme';
import ImageViewer, { viewerButton, viewerButtonPrimary } from '@/components/ui/ImageViewer';
import { applyReplacements, externalizeDataUrls, hasDataUrls, uploadDataUrls } from '@/lib/config-assets';
import PrintStudio from '@/components/PrintStudio';
import { readPrintSetup } from '@/lib/print-sheet';
import { downloadImage } from '@/lib/download-file';
import GalleryPreview from '@/components/admin/GalleryPreview';
import Segmented from '@/components/admin/Segmented';
import { MOTION_OPTIONS, PATTERN_OPTIONS } from '@/lib/gallery-effects';
import { GALLERY_THEME_KEYS, THEME_PALETTES, resolveGalleryColors } from '@/lib/gallery-themes';
import ShareSheet from '@/components/admin/ShareSheet';
import { daysUntil, fetchCover, formatDay, soonLabel } from '@/lib/admin-events';
import Select from '@/components/ui/Select';

interface Event {
    id: string;
    name: string;
    slug: string;
    date: string;
    description: string;
    is_active: boolean;
    visibility?: 'public' | 'private';
    config: any;
    created_at: string;
}

const TemplatePreview = ({ template }: { template: TemplateConfig }) => {
    const isPortrait = template.width < template.height;
    return (
        <div 
            className="sw-keep relative w-full h-full rounded-lg shadow-inner overflow-hidden border border-white/10" 
            style={{ 
                backgroundColor: template.background,
                backgroundImage: template.backgroundImage ? `url(${template.backgroundImage})` : 'none',
                ...backgroundImageCss(template, template.width, template.height),
                aspectRatio: `${template.width} / ${template.height}`,
                maxWidth: '100%',
                maxHeight: '100%',
            }}
        >
            {template.slots.map((slot) => (
                <div 
                    key={slot.id}
                    className="absolute bg-neutral-200/40 border border-white/20 rounded-sm"
                    style={{
                        left: `${slot.x}%`,
                        top: `${slot.y}%`,
                        width: `${slot.width}%`,
                        height: `${slot.height}%`,
                        transform: `rotate(${slot.rotation}deg)`,
                    }}
                />
            ))}
            {template.textElements.map((txt) => (
                <div 
                    key={txt.id}
                    className="absolute text-[2px] font-bold leading-none pointer-events-none truncate text-center"
                    style={{
                        left: `${txt.x}%`,
                        top: `${txt.y}%`,
                        color: txt.color,
                        transform: `translate(-50%, -50%) rotate(${txt.rotation}deg)`,
                        fontSize: `${txt.fontSize / 15}px`,
                        opacity: txt.opacity,
                    }}
                >
                    {txt.text}
                </div>
            ))}
        </div>
    );
};

const ConfirmModal = ({ 
    isOpen, 
    onClose, 
    onConfirm, 
    title, 
    message, 
    confirmText = "Delete", 
    themeColor = "#171717" 
}: { 
    isOpen: boolean, 
    onClose: () => void, 
    onConfirm: () => void, 
    title: string, 
    message: string, 
    confirmText?: string, 
    themeColor?: string 
}) => {
    return (
        <AnimatePresence>
            {isOpen && (
                <div className="fixed inset-0 z-[1000] flex items-center justify-center p-6">
                    <motion.div 
                        initial={{ opacity: 0 }} 
                        animate={{ opacity: 1 }} 
                        exit={{ opacity: 0 }}
                        onClick={onClose}
                        className="absolute inset-0 bg-neutral-900/40 backdrop-blur-sm"
                    />
                    <motion.div 
                        initial={{ opacity: 0, scale: 0.95, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 20 }}
                        className="relative w-full max-w-sm bg-white rounded-3xl shadow-2xl overflow-hidden border border-neutral-100"
                    >
                        <div className="p-10 space-y-8">
                            <div className="space-y-3">
                                <h3 className="text-xl font-black text-neutral-900 uppercase tracking-tight">{title}</h3>
                                <p className="text-[11px] font-bold text-neutral-400 uppercase tracking-widest leading-relaxed">{message}</p>
                            </div>
                            <div className="flex gap-3 pt-4">
                                <Button 
                                    variant="ghost" 
                                    onClick={onClose}
                                    className="flex-1 h-12 rounded-full border border-neutral-100 text-[10px] font-black uppercase tracking-widest hover:bg-neutral-50 transition-all"
                                >
                                    Cancel
                                </Button>
                                <Button 
                                    onClick={() => { onConfirm(); onClose(); }}
                                    className="flex-1 h-12 rounded-full text-[10px] font-black uppercase tracking-widest shadow-lg transition-all"
                                    style={{ backgroundColor: themeColor, color: '#fff' }}
                                >
                                    {confirmText}
                                </Button>
                            </div>
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
};

export default function EventDetailPage() {
    const params = useParams();
    const router = useRouter();
    const [event, setEvent] = useState<Event | null>(null);
    const [loading, setLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [activeTab, setActiveTab] = useState<'overview' | 'templates' | 'booth' | 'gallery' | 'gallery-config' | 'guest'>('overview');

    // Booth customization state
    const [boothSettings, setBoothSettings] = useState({
        welcomeMessage: '',
        countdownSeconds: 3,
        autoSnap: true,
        themeColor: '#171717',
        gesturesEnabled: true,
        printMode: 'preview' as 'preview' | 'instant',
        /** Back to the welcome screen after this many seconds without a touch (0 = never) */
        idleResetSeconds: 60,
        /** Skip the edit/review screen and go straight to the QR code */
        skipReview: false,
        /** Open the print screen by itself once the photos are taken */
        autoPrint: false,
        /** One tap takes every shot in a row (short countdown between them) */
        burstMode: false,
        /** Copies each guest may print per session (0 = no limit) */
        maxPrintsPerSession: 0,
    });
    const [savingBooth, setSavingBooth] = useState(false);
    const [boothPhotos, setBoothPhotos] = useState<any[]>([]);
    const [photoCount, setPhotoCount] = useState<number | null>(null);
    const [photosLoaded, setPhotosLoaded] = useState(false);
    const [loadingPhotos, setLoadingPhotos] = useState(false);
    const [photoPage, setPhotoPage] = useState(0);
    const [hasMorePhotos, setHasMorePhotos] = useState(true);
    const PAGE_SIZE = 24;

    // Gallery customization state
    const [gallerySettings, setGallerySettings] = useState({
        themeStyle: 'modern',
        layoutType: 'carousel',
        title: '',
        subtitle: '',
        handwrittenNote: 'All yours!',
        primaryColor: THEME_PALETTES.modern.primary,
        secondaryColor: THEME_PALETTES.modern.secondary,
        // Display options: 'theme' / unset keeps the theme's own look
        headingFont: 'theme',
        textAlign: 'center',
        photoSize: 'theme',
        spacing: 'normal',
        corners: 'theme',
        frame: 'theme',
        scrollSpeed: 'normal',
        bgPattern: 'none',
        patternStrength: 'subtle',
        bgMotion: 'none',
        entrance: 'theme',
        hover: 'theme',
        showDate: true,
        showNote: true,
        showRefresh: true,
        ctaLabel: '',
        ctaUrl: '',
    });
    const setGallery = (patch: Partial<typeof gallerySettings>) => setGallerySettings(prev => ({ ...prev, ...patch }));

    // Template CRUD state
    const [templates, setTemplates] = useState<TemplateConfig[]>([]);
    const [showEditor, setShowEditor] = useState(false);
    const [editingTemplate, setEditingTemplate] = useState<TemplateConfig | null>(null);

    /** Saves a copy right next to the original, then opens it in the designer */
    const handleDuplicateTemplate = async (tpl: TemplateConfig) => {
        if (!event) return;
        const copy: TemplateConfig = {
            ...JSON.parse(JSON.stringify(tpl)),
            id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            name: `${tpl.name} (copy)`,
        };
        const at = templates.findIndex(t => t.id === tpl.id);
        const updated = [...templates.slice(0, at + 1), copy, ...templates.slice(at + 1)];
        setTemplates(updated);
        const config = { ...(event.config || {}), templates: updated };
        setEvent({ ...event, config });
        setEditingTemplate(copy);
        setShowEditor(true);
        const { error } = await supabase.from('events').update({ config }).eq('id', event.id);
        if (error) console.error('Failed to save the duplicated template:', error.message);
    };

    // Custom Confirm State
    const [confirmModal, setConfirmModal] = useState({
        isOpen: false,
        title: '',
        message: '',
        onConfirm: () => {},
    });

    // Fullscreen Preview state
    const [previewIndex, setPreviewIndex] = useState<number | null>(null);

    // Download state
    const [downloadingId, setDownloadingId] = useState<string | null>(null);

    // Share state
    const [copied, setCopied] = useState(false);
    const [showShareMenu, setShowShareMenu] = useState(false);
    const [showQr, setShowQr] = useState(false);
    const [coverUrl, setCoverUrl] = useState<string | null>(null);

    // Bulk actions
    const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
    const [showPrintDesigner, setShowPrintDesigner] = useState(false);
    const [singlePrint, setSinglePrint] = useState<{ id: string; url: string } | null>(null);
    // The studio starts on the first design's paper, showing each guest photo whole
    const studioSetup = { ...readPrintSetup(templates[0]?.print), fit: 'fit' as const };
    const [isConfirmingBulkDelete, setIsConfirmingBulkDelete] = useState(false);

    useEffect(() => {
        if (params.id) fetchEvent();
    }, [params.id]);

    useEffect(() => {
        if (event?.id) fetchCover(event.id).then(c => setCoverUrl(c.url));
    }, [event?.id, photoCount]);

    // Lazy-load photos when gallery tab is first opened
    useEffect(() => {
        if (activeTab === 'gallery' && !photosLoaded && params.id) {
            fetchPhotos(0, true);
        }
    }, [activeTab]);

    // One colour scheme for every page of the event
    const eventTheme = resolveEventTheme(event?.config);
    const applyScheme = async (scheme: ColorScheme) => {
        if (!event) return;
        const config = applyColorScheme(event.config, scheme);
        const { error } = await supabase.from('events').update({ config }).eq('id', event.id);
        if (error) { console.error('Saving the colour scheme failed:', error.message); throw error; }
        setEvent({ ...event, config });
        // Keep the editors' own copies in step, so saving them later doesn't put the old colours back
        setGallerySettings(prev => ({ ...prev, primaryColor: scheme.primary, secondaryColor: scheme.secondary }));
        setBoothSettings(prev => ({ ...prev, themeColor: scheme.primary }));
    };

    // Older events keep template images inside the event row (megabytes); move them to storage once
    const [optimizing, setOptimizing] = useState(false);
    const eventRef = useRef<Event | null>(null);
    eventRef.current = event;
    const optimizeConfig = async (ev: Event) => {
        setOptimizing(true);
        try {
            const map = await uploadDataUrls(ev.config, ev.slug);
            if (map.size === 0) return;
            // Apply to the newest settings, in case something was saved while the images uploaded
            const latest = eventRef.current ?? ev;
            const config = applyReplacements(latest.config, map);
            const { error } = await supabase.from('events').update({ config }).eq('id', ev.id);
            if (error) throw error;
            setEvent(prev => (prev ? { ...prev, config } : prev));
            if (config?.templates) setTemplates(config.templates);
        } catch (err) {
            console.error('Optimizing the event settings failed:', (err as Error).message);
        } finally {
            setOptimizing(false);
        }
    };

    const fetchEvent = async () => {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) { router.push('/admin/login'); return; }

            const [{ data, error }, { count }] = await Promise.all([
                supabase
                    .from('events')
                    .select('*')
                    .eq('id', params.id as string)
                    .eq('user_id', user.id)
                    .single(),
                supabase
                    .from('photos')
                    .select('*', { count: 'exact', head: true })
                    .eq('event_id', params.id as string),
            ]);

            if (error) throw error;

            setEvent(data);
            setPhotoCount(count ?? 0);
            if (hasDataUrls(data.config)) void optimizeConfig(data);
            if (data.config?.templates) setTemplates(data.config.templates);
            if (data.config?.boothSettings) setBoothSettings(prev => ({ ...prev, ...data.config.boothSettings }));
            if (data.config?.colorScheme) {
                const cs = data.config.colorScheme;
                setBoothSettings(prev => ({ ...prev, themeColor: cs.primary }));
            }
            if (data.config?.publicPage) {
                const saved = { ...data.config.publicPage };
                // Old events stored black/white as a placeholder; show the colours the page really renders
                const colors = data.config?.colorScheme
                    ? { primary: data.config.colorScheme.primary, secondary: data.config.colorScheme.secondary }
                    : resolveGalleryColors(saved.themeStyle || 'modern', saved.primaryColor, saved.secondaryColor);
                setGallerySettings(prev => ({ ...prev, ...saved, primaryColor: colors.primary, secondaryColor: colors.secondary }));
            }

        } catch (error) {
            console.error('Error fetching event:', error);
            router.push('/admin/events');
        } finally {
            setLoading(false);
        }
    };

    const fetchPhotos = async (page: number, reset = false) => {
        if (!params.id) return;
        setLoadingPhotos(true);
        try {
            const boothQuery = () => supabase
                .from('photos')
                .select('id, created_at, image_url, thumb_url, is_published')
                .eq('event_id', params.id as string)
                .order('created_at', { ascending: false })
                .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

            // Guest camera photos have their own tab; before that migration the column doesn't exist
            let { data, error } = await boothQuery().is('guest_session_id', null);
            if (error && (error.code === '42703' || error.code === 'PGRST204')) ({ data, error } = await boothQuery());
            if (error) throw error;

            setBoothPhotos(prev => reset ? (data ?? []) : [...prev, ...(data ?? [])]);
            setHasMorePhotos((data?.length ?? 0) === PAGE_SIZE);
            setPhotoPage(page);
            setPhotosLoaded(true);
        } catch (err: any) {
            console.error('Error fetching photos:', err?.message, '| code:', err?.code, '| details:', err?.details, '| hint:', err?.hint);
        } finally {
            setLoadingPhotos(false);
        }
    };

    const handleToggleVisibility = async () => {
        if (!event) return;
        const next = event.visibility === 'private' ? 'public' : 'private';
        const { error } = await supabase.from('events').update({ visibility: next }).eq('id', event.id);
        if (error) {
            alert(error.code === '42703' ? 'Run the latest database migration to enable event privacy.' : error.message);
            return;
        }
        setEvent({ ...event, visibility: next });
    };

    const handleSaveBoothSettings = async () => {
        if (!event) return;
        setSavingBooth(true);
        try {
            const config = { 
                ...(event.config || {}), 
                boothSettings,
                publicPage: gallerySettings 
            };
            const { data: { user } } = await supabase.auth.getUser();
            const { data, error } = await supabase.from('events').update({ config }).eq('id', event.id).eq('user_id', user?.id ?? '').select('id');
            if (error) throw error;
            if (!data?.length) throw new Error('You may have been signed out. Sign in again and retry.');
            setEvent({ ...event, config });
        } catch (err) {
            console.error(err);
            alert(`Booth settings were not saved. ${(err as Error).message ?? ''}`.trim());
        } finally {
            setSavingBooth(false);
        }
    };

    const handleTogglePublish = async (id: string, current: boolean) => {
        try {
            const { error } = await supabase
                .from('photos')
                .update({ is_published: !current })
                .eq('id', id);
            if (error) throw error;
            setBoothPhotos(prev => prev.map(p => p.id === id ? { ...p, is_published: !current } : p));
        } catch (err) {
            console.error(err);
        }
    };
    const getContrastColor = (hex: string) => {
        if (!hex || hex.length < 7) return '#ffffff';
        try {
            const r = parseInt(hex.slice(1, 3), 16);
            const g = parseInt(hex.slice(3, 5), 16);
            const b = parseInt(hex.slice(5, 7), 16);
            const brightness = (r * 299 + g * 587 + b * 114) / 1000;
            return brightness > 180 ? '#171717' : '#ffffff';
        } catch (e) {
            return '#ffffff';
        }
    };

    /** Print one photo from the viewer: open it in the print studio instead of sending it straight to the printer */
    const openPrintStudio = (photo: { id: string; url: string }) => {
        setSinglePrint(photo);
        setPreviewIndex(null);
        setShowPrintDesigner(true);
    };

    const handleDownload = async (url: string, id: string) => {
        setDownloadingId(id);
        try { await downloadImage(url, `snapwrap-${id}.jpg`); } finally { setDownloadingId(null); }
    };

    const handleShareAction = (type: 'copy' | 'gmail' | 'messenger' | 'whatsapp') => {
        if (!event) return;
        const url = `${window.location.origin}/gallery/${event.slug}`;
        const text = `See the photos from ${event.name}: ${url}`;
        
        switch (type) {
            case 'copy':
                navigator.clipboard.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
                break;
            case 'gmail':
                window.open(`https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=&su=${encodeURIComponent(event.name + ' photos')}&body=${encodeURIComponent(text)}`, '_blank');
                break;
            case 'messenger':
                window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, '_blank');
                break;
            case 'whatsapp':
                window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
                break;
        }
    };

    const togglePhotoSelection = (id: string) => {
        setSelectedPhotos(prev => 
            prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
        );
        setIsConfirmingBulkDelete(false);
    };

    const handleBulkPrint = () => {
        setSinglePrint(null);
        setShowPrintDesigner(true);
    };

    const handleBulkDelete = async () => {
        if (selectedPhotos.length === 0) return;
        
        if (!isConfirmingBulkDelete) {
            setIsConfirmingBulkDelete(true);
            return;
        }

        try {
            const { error } = await supabase
                .from('photos')
                .delete()
                .in('id', selectedPhotos);

            if (error) throw error;

            setBoothPhotos(prev => prev.filter(p => !selectedPhotos.includes(p.id)));
            setSelectedPhotos([]);
            setIsConfirmingBulkDelete(false);
        } catch (err) {
            console.error('Error deleting photos:', err);
            alert('Failed to delete photos.');
            setIsConfirmingBulkDelete(false);
        }
    };

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center h-[60vh] gap-4">
                <div className="w-6 h-6 border-2 border-neutral-200 border-t-[#2A2724] rounded-full animate-spin" />
                <p className="text-neutral-400 font-medium animate-pulse">Loading event...</p>
            </div>
        );
    }

    if (!event) return null;

    const tabs = [
        { id: 'overview', label: 'Overview' },
        { id: 'gallery', label: 'Photos' },
        { id: 'guest', label: 'Guest camera' },
        { id: 'templates', label: 'Designs' },
        { id: 'gallery-config', label: 'Gallery page' },
        { id: 'booth', label: 'Booth' },
    ] as const;

    const guestOn = !!event.config?.guestCamera?.enabled;
    const badge = !event.is_active ? 'Archived' : soonLabel(daysUntil(event.date)) ?? 'Live';
    const tiles = [
        { tab: 'gallery', title: photoCount === null ? 'Photos' : `${photoCount} photo${photoCount === 1 ? '' : 's'}`, hint: 'View, print and download' },
        { tab: 'templates', title: 'Designs', hint: templates.length ? `${templates.length} in this event` : 'Add your first one' },
        { tab: 'guest', title: 'Guest camera', hint: guestOn ? 'On' : 'Off' },
        { tab: 'gallery-config', title: 'Gallery page', hint: 'Layout and look' },
        { tab: 'booth', title: 'Booth', hint: 'Countdown, camera and prints' },
    ] as const;

    return (
        <div className="max-w-7xl mx-auto space-y-4 md:space-y-6">
            <style dangerouslySetInnerHTML={{ __html: `
                .custom-scrollbar::-webkit-scrollbar {
                    width: 6px;
                    height: 6px;
                }
                .custom-scrollbar::-webkit-scrollbar-track {
                    background: transparent;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: ${boothSettings.themeColor}99;
                    border-radius: 10px;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: ${boothSettings.themeColor};
                }
            `}} />
            <header className="relative -mx-4 -mt-5 md:mx-0 md:mt-0 md:rounded-3xl overflow-hidden text-white h-56 md:h-64 flex flex-col justify-between p-4 md:p-6"
                style={{ background: `linear-gradient(150deg, ${boothSettings.themeColor}, #111114)` }}>
                {coverUrl && <img src={coverUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/40" />
                <div className="relative flex items-center justify-between gap-3">
                    <Link href="/admin/events" aria-label="Back to events" className="w-11 h-11 grid place-items-center rounded-full bg-black/45 backdrop-blur-sm">
                        <ChevronLeft size={20} />
                    </Link>
                    <button type="button" onClick={handleToggleVisibility}
                        title={event.visibility === 'private' ? 'Only you. Click to make public' : 'Public. Click to make it only you'}
                        className="min-h-11 inline-flex items-center gap-2 rounded-full bg-black/45 backdrop-blur-sm px-4 text-sm font-semibold">
                        {event.visibility === 'private' ? <Lock size={15} /> : <Eye size={15} />}
                        {event.visibility === 'private' ? 'Only me' : 'Public'}
                    </button>
                </div>
                <div className="relative min-w-0">
                    <span className="inline-block rounded-full bg-[var(--sw-accent)] text-[var(--sw-accent-ink)] px-3 py-1 text-xs font-bold">{badge}</span>
                    <h1 className="mt-2 text-2xl md:text-4xl font-semibold tracking-tight leading-tight [overflow-wrap:anywhere] line-clamp-2">{event.name}</h1>
                    <p className="mt-1 text-sm text-white/80 truncate">{formatDay(event.date, true)} · {event.slug}</p>
                </div>
            </header>

            <div className="grid grid-cols-2 gap-2 md:max-w-md">
                <a href={`/e/${event.slug}`} target="_blank" rel="noreferrer" className="min-h-12 rounded-xl bg-[var(--sw-primary)] text-[var(--sw-primary-ink)] text-sm font-bold flex items-center justify-center gap-2">
                    Launch booth <ExternalLink size={15} />
                </a>
                <button onClick={() => setShowQr(true)} className="min-h-12 rounded-xl border border-[var(--sw-line2)] bg-[var(--sw-surface)] text-sm font-bold flex items-center justify-center gap-2">
                    <QrCode size={16} /> Share QR
                </button>
            </div>

            <nav className="flex gap-2 overflow-x-auto overscroll-x-contain whitespace-nowrap -mx-4 px-4 md:mx-0 md:px-0 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Event sections">
                {tabs.map(tab => (
                    <button key={tab.id} aria-current={activeTab === tab.id ? 'page' : undefined}
                        onClick={e => { setActiveTab(tab.id); e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' }); }}
                        className={`shrink-0 min-h-10 rounded-full border px-4 text-sm font-semibold ${activeTab === tab.id ? 'bg-[var(--sw-primary)] text-[var(--sw-primary-ink)] border-transparent' : 'bg-[var(--sw-surface)] border-[var(--sw-line)]'}`}>
                        {tab.label}
                    </button>
                ))}
            </nav>

            {optimizing && (
                <div className="rounded-2xl border border-[#ECE8DF] bg-white px-5 py-3 text-xs font-bold text-neutral-500 flex items-center gap-3">
                    <RefreshCw size={14} className="animate-spin" /> Making this event faster: moving template images to storage. This only happens once.
                </div>
            )}

            {/* Content Area */}
            <main className="min-h-[400px] ev-body">
                <AnimatePresence mode="wait">
                    {activeTab === 'overview' && (
                        <motion.div key="overview" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-3">
                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 md:gap-3">
                                {tiles.map(tile => (
                                    <button key={tile.tab} onClick={() => setActiveTab(tile.tab)}
                                        className="min-h-[84px] text-left rounded-2xl bg-[var(--sw-surface)] border border-[var(--sw-line)] p-4 last:col-span-2 md:last:col-span-1">
                                        <span className="block text-[15px] font-semibold tracking-tight">{tile.title}</span>
                                        <span className="block mt-0.5 text-sm text-[var(--sw-muted)]">{tile.hint}</span>
                                    </button>
                                ))}
                            </div>
                            <ColorSchemeBar scheme={{ preset: eventTheme.preset, primary: eventTheme.primary, secondary: eventTheme.secondary }} onApply={applyScheme} />
                        </motion.div>
                    )}

                    {activeTab === 'gallery' && (
                        <motion.div 
                            key="gallery"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="space-y-10"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <h2 className="sr-only">Photos</h2>
                                    <button
                                        onClick={() => {
                                            setIsRefreshing(true);
                                            fetchPhotos(0, true).finally(() => setIsRefreshing(false));
                                        }}
                                        disabled={isRefreshing || loadingPhotos}
                                        className="flex min-h-10 items-center gap-2 px-4 rounded-full border border-[#ECE8DF] hover:border-[#2A2724] transition-all text-neutral-500 hover:text-[#2A2724] disabled:opacity-50 group"
                                        title="Refresh Gallery"
                                    >
                                        <RefreshCw size={12} className={isRefreshing ? 'animate-spin' : 'group-hover:rotate-180 transition-transform duration-500'} />
                                        <span className="text-sm font-semibold">Reload</span>
                                    </button>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button onClick={() => setShowShareMenu(true)} className="flex min-h-10 items-center gap-2 px-4 rounded-full border border-[#ECE8DF] text-sm font-semibold">
                                        <LinkIcon size={14} /> Send link
                                    </button>
                                    <Link 
                                        href={`/e/${event.slug}/gallery`} 
                                        target="_blank"
                                        className="flex min-h-10 items-center gap-2 px-4 rounded-full bg-[#2A2724] text-white hover:bg-[#3D3935] transition-all shadow-sm active:scale-95 border border-[#2A2724]"
                                    >
                                        <ExternalLink size={12} />
                                        <span className="text-sm font-semibold">View gallery</span>
                                    </Link>
                                </div>
                            </div>

                            <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 md:gap-4">
                                {loadingPhotos && boothPhotos.length === 0 && (
                                    Array.from({ length: 12 }).map((_, i) => (
                                        <div key={i} className="aspect-[3/4.5] bg-neutral-100 rounded-lg animate-pulse" />
                                    ))
                                )}
                                {boothPhotos.map((photo, i) => (
                                    <motion.div 
                                        key={photo.id}
                                        initial={{ opacity: 0, y: 20 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: Math.min(i * 0.05, 0.3) }}
                                        whileHover={{ 
                                            y: -5,
                                            boxShadow: `0 20px 40px -10px ${boothSettings.themeColor}33`,
                                            borderColor: boothSettings.themeColor
                                        }}
                                        className="group relative aspect-[3/4.5] bg-[#FAF8F5] rounded-lg overflow-hidden border border-[#ECE8DF] transition-all duration-500"
                                    >
                                        {/* Selection Indicator */}
                                        <button 
                                            onClick={(e) => { e.stopPropagation(); togglePhotoSelection(photo.id); }}
                                            className="absolute top-0 left-0 z-20 w-12 h-12 p-2"
                                            aria-label={selectedPhotos.includes(photo.id) ? 'Deselect photo' : 'Select photo'}
                                            aria-pressed={selectedPhotos.includes(photo.id)}
                                        >
                                            <span className="w-6 h-6 rounded-full border-2 transition-all flex items-center justify-center"
                                                style={{
                                                    backgroundColor: selectedPhotos.includes(photo.id) ? boothSettings.themeColor : 'rgba(0,0,0,0.25)',
                                                    borderColor: selectedPhotos.includes(photo.id) ? boothSettings.themeColor : 'rgba(255,255,255,0.85)',
                                                }}>
                                                {selectedPhotos.includes(photo.id) && <span className="w-2 h-2 bg-white rounded-full" />}
                                            </span>
                                        </button>
                                        {!photo.is_published && <span className="absolute top-2 right-2 z-10 rounded-full bg-black/65 text-white text-xs font-semibold px-2 py-0.5">Not public</span>}

                                        <div 
                                            className={`relative w-full h-full transition-opacity duration-500 ${!photo.is_published ? 'opacity-60' : 'opacity-100'} ${selectedPhotos.includes(photo.id) ? 'scale-90 opacity-60' : ''}`}
                                        >
                                            <Image
                                                src={photo.thumb_url || photo.image_url}
                                                alt="Event photo"
                                                fill
                                                className="object-cover transition-transform duration-700 group-hover:scale-105"
                                                sizes="(max-width: 768px) 50vw, 20vw"
                                                quality={60}
                                                loading="lazy"
                                            />
                                        </div>
                                        
                                        {/* Minimal Hover Controls */}
                                        <div 
                                            className="absolute inset-0 bg-neutral-900/60 opacity-0 group-hover:opacity-100 transition-all duration-300 backdrop-blur-[2px] flex flex-col justify-between p-4 cursor-zoom-in"
                                            onClick={() => setPreviewIndex(i)}
                                            title="Click to preview"
                                        >
                                            <div className="flex justify-end">
                                                <button 
                                                    onClick={(e) => { e.stopPropagation(); handleTogglePublish(photo.id, photo.is_published); }}
                                                    className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                                                        photo.is_published 
                                                        ? 'bg-white/10 hover:bg-red-500 text-white' 
                                                        : 'bg-white/10 hover:bg-white text-neutral-900'
                                                    }`}
                                                    title={photo.is_published ? 'Unpublish' : 'Publish'}
                                                >
                                                    {photo.is_published ? <X size={14} /> : <Plus size={14} />}
                                                </button>
                                            </div>
                                            
                                            <div className="space-y-2 translate-y-4 group-hover:translate-y-0 transition-transform duration-300">
                                                <div className="flex gap-2">
                                                {/* Removed single print button as per user request */}
                                                </div>
                                                <button 
                                                    onClick={(e) => { e.stopPropagation(); handleDownload(photo.image_url, photo.id); }}
                                                    disabled={downloadingId === photo.id}
                                                    className="w-full bg-white text-neutral-900 py-3 rounded-md text-[8px] font-black uppercase tracking-[0.1em] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                                                    title="Download"
                                                >
                                                    {downloadingId === photo.id ? (
                                                        <div className="w-3 h-3 border border-neutral-300 border-t-neutral-900 rounded-full animate-spin" />
                                                    ) : (
                                                        <Download size={12} />
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                    </motion.div>
                                ))}
                            </div>

                            {hasMorePhotos && (
                                <div className="flex justify-center pt-4">
                                    <button
                                        onClick={() => fetchPhotos(photoPage + 1)}
                                        disabled={loadingPhotos}
                                        className="px-8 py-3 rounded-full border border-[#ECE8DF] hover:border-[#2A2724] text-[10px] font-black uppercase tracking-widest text-neutral-500 hover:text-[#2A2724] transition-all disabled:opacity-40 flex items-center gap-2"
                                    >
                                        {loadingPhotos ? <RefreshCw size={12} className="animate-spin" /> : null}
                                        {loadingPhotos ? 'Loading...' : 'Load More'}
                                    </button>
                                </div>
                            )}
                        </motion.div>
                    )}

                    {activeTab === 'booth' && (
                        <motion.div 
                            key="booth"
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -20 }}
                            className="max-w-2xl mx-auto"
                        >
                            <Card className="p-5 md:p-12 border-[#ECE8DF] bg-white space-y-8 md:space-y-12 shadow-sm">
                                <div className="space-y-2">
                                    <h3 className={`text-xl font-semibold text-[#2A2724] sw-heading`}>Booth settings</h3>
                                    <p className="text-sm text-neutral-500">How the booth behaves for your guests</p>
                                </div>
 
                                <div className="space-y-12">
                                    <div className="space-y-3">
                                        <label className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Welcome Message</label>
                                        <input
                                            type="text"
                                            value={boothSettings.welcomeMessage}
                                            onChange={(e) => setBoothSettings({ ...boothSettings, welcomeMessage: e.target.value })}
                                            className="w-full bg-[#FAF8F5] border border-[#ECE8DF] rounded-lg px-6 py-5 text-sm focus:outline-none focus:border-[#2A2724] transition-all font-medium text-[#2A2724]"
                                            placeholder="Welcome to the booth"
                                        />
                                    </div>                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-10">
                                        <div className="space-y-3">
                                            <label className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Countdown Delay</label>
                                            <div className="grid grid-cols-3 gap-2">
                                                {[3, 5, 7].map(s => (
                                                    <button 
                                                        key={s}
                                                        onClick={() => setBoothSettings({ ...boothSettings, countdownSeconds: s })}
                                                        className="py-3 rounded text-[10px] font-black transition-all border"
                                                        style={{ 
                                                            backgroundColor: boothSettings.countdownSeconds === s ? boothSettings.themeColor : '#fff',
                                                            color: boothSettings.countdownSeconds === s ? '#fff' : '#a3a3a3',
                                                            borderColor: boothSettings.countdownSeconds === s ? boothSettings.themeColor : '#f5f5f5'
                                                        }}
                                                    >
                                                        {s}S
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
 
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Color</label>
                                            <div className="flex items-center gap-4 p-3 bg-[#FAF8F5] rounded-lg border border-[#ECE8DF]">
                                                <span className="w-10 h-10 rounded-md border border-black/10" style={{ background: boothSettings.themeColor }} />
                                                <p className="text-[11px] text-neutral-500 leading-relaxed">Follows the event&apos;s color scheme. Change it in the <b>Color scheme</b> panel at the top of the page.</p>
                                            </div>
                                        </div>
                                    </div>
 
                                    <div className="space-y-4">
                                        <label className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Guest flow</label>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {([
                                                ['burstMode', 'Burst mode', 'One tap takes every photo in a row, with a short countdown between shots'],
                                                ['skipReview', 'Skip the review screen', 'Go straight to the QR code once the photos are taken'],
                                                ['autoPrint', 'Print automatically', 'Open the print screen by itself a moment after the QR code appears'],
                                            ] as const).map(([key, title, hint]) => {
                                                const on = !!boothSettings[key];
                                                return (
                                                    <button
                                                        key={key}
                                                        onClick={() => setBoothSettings({ ...boothSettings, [key]: !on })}
                                                        className="p-4 rounded-xl border-2 text-left transition-all flex gap-3"
                                                        style={{ borderColor: on ? boothSettings.themeColor : '#ECE8DF', background: on ? `${boothSettings.themeColor}0d` : '#fff' }}
                                                    >
                                                        <span className="mt-0.5 w-4 h-4 rounded border-2 flex-shrink-0" style={{ borderColor: on ? boothSettings.themeColor : '#d4d4d4', background: on ? boothSettings.themeColor : 'transparent' }} />
                                                        <span>
                                                            <span className="block text-[11px] font-black text-[#2A2724]">{title}</span>
                                                            <span className="block text-[10px] text-neutral-500 mt-1 leading-snug">{hint}</span>
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                                            <label className="block space-y-2">
                                                <span className="text-[11px] font-bold text-[#2A2724]">Reset to the welcome screen after</span>
                                                <Select
                                                    value={boothSettings.idleResetSeconds ?? 60}
                                                    onChange={(e) => setBoothSettings({ ...boothSettings, idleResetSeconds: Number(e.target.value) })}
                                                    className="w-full bg-[#FAF8F5] border border-[#ECE8DF] rounded-lg px-4 py-3 text-sm text-[#2A2724]"
                                                >
                                                    {[[30, '30 seconds idle'], [60, '1 minute idle'], [120, '2 minutes idle'], [300, '5 minutes idle'], [0, 'Never']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                                </Select>
                                            </label>
                                            <label className="block space-y-2">
                                                <span className="text-[11px] font-bold text-[#2A2724]">Prints per guest</span>
                                                <Select
                                                    value={boothSettings.maxPrintsPerSession ?? 0}
                                                    onChange={(e) => setBoothSettings({ ...boothSettings, maxPrintsPerSession: Number(e.target.value) })}
                                                    className="w-full bg-[#FAF8F5] border border-[#ECE8DF] rounded-lg px-4 py-3 text-sm text-[#2A2724]"
                                                >
                                                    {[[0, 'No limit'], [1, '1 copy'], [2, '2 copies'], [3, '3 copies'], [4, '4 copies']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                                </Select>
                                            </label>
                                        </div>
                                        <p className="text-[11px] text-neutral-500 leading-relaxed">Operator panel: press and hold &quot;Powered by SnapWrap&quot; at the bottom of the booth for 2 seconds to see uploads, the camera and the printer setup, retry stuck uploads or reset the booth.</p>
                                    </div>

                                    <div className="space-y-4">
                                        <label className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Printing</label>
                                        <div className="grid grid-cols-2 gap-3">
                                            {([
                                                ['preview', 'Preview, then print', 'Guests see the sheet and tap Print'],
                                                ['instant', 'Print instantly', 'Goes to the printer as soon as they tap Print Souvenir'],
                                            ] as const).map(([mode, title, hint]) => {
                                                const on = (boothSettings.printMode ?? 'preview') === mode;
                                                return (
                                                    <button
                                                        key={mode}
                                                        onClick={() => setBoothSettings({ ...boothSettings, printMode: mode })}
                                                        className="p-4 rounded-xl border-2 text-left transition-all"
                                                        style={{ borderColor: on ? boothSettings.themeColor : '#ECE8DF', background: on ? `${boothSettings.themeColor}0d` : '#fff' }}
                                                    >
                                                        <p className="text-[11px] font-black text-[#2A2724]">{title}</p>
                                                        <p className="text-[10px] text-neutral-500 mt-1 leading-snug">{hint}</p>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <p className="text-[11px] text-neutral-500 leading-relaxed">The paper size, fill and copies per sheet are set on each template (Template editor → Layout → Print paper).</p>
                                        <details className="rounded-xl border border-[#ECE8DF] bg-[#FAF8F5] p-4 text-[12px] text-neutral-600 leading-relaxed">
                                            <summary className="cursor-pointer font-bold text-[#2A2724]">Set up the printer once (recommended)</summary>
                                            <ol className="list-decimal pl-5 mt-3 space-y-1.5">
                                                <li>Use <b>Google Chrome</b> on the booth computer. Safari and Firefox don&apos;t remember print settings.</li>
                                                <li>Print one test photo. In the print dialog pick your printer, the same paper size as the template, <b>Margins: None</b>, <b>Scale: Default</b>, and turn on <b>Background graphics</b>. Chrome keeps these for the next print.</li>
                                                <li>To skip the print dialog completely, quit Chrome and start it from Terminal with kiosk printing. It then prints straight to your default printer:
                                                    <code className="block mt-2 p-2 rounded bg-white border border-[#ECE8DF] text-[11px] break-all select-all">open -a &quot;Google Chrome&quot; --args --kiosk-printing</code>
                                                    On Windows, add <code>--kiosk-printing</code> to the end of the Chrome shortcut&apos;s target.
                                                </li>
                                                <li>Set the printer&apos;s default paper size in the computer&apos;s printer settings to the same size, so nothing needs changing at the event.</li>
                                            </ol>
                                        </details>
                                    </div>

                                    <div className="sticky bottom-[calc(var(--sw-tabbar)+0.5rem)] lg:bottom-4 z-20 pt-4 flex justify-end [&>button]:w-full md:[&>button]:w-auto">
                                        <Button 
                                            variant="ghost"
                                            onClick={handleSaveBoothSettings} 
                                            disabled={savingBooth}
                                            className="px-12 h-12 font-semibold text-sm rounded-full shadow-lg transition-all"
                                            style={{ 
                                                backgroundColor: boothSettings.themeColor,
                                                color: getContrastColor(boothSettings.themeColor),
                                                boxShadow: `0 10px 20px -10px ${boothSettings.themeColor}40`
                                            }}
                                        >
                                            {savingBooth ? 'Saving...' : 'Save settings'}
                                        </Button>
                                    </div>
                                </div>
                            </Card>
                        </motion.div>
                    )}

                    {activeTab === 'gallery-config' && (
                        <motion.div 
                            key="gallery-config"
                            initial={{ opacity: 0, x: 20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -20 }}
                            className="grid grid-cols-1 xl:grid-cols-[minmax(0,540px)_minmax(0,1fr)] gap-8 items-start"
                        >
                            <Card className="p-5 md:p-10 border-[#ECE8DF] bg-white space-y-8 md:space-y-10 shadow-sm">
                                <div className="space-y-2">
                                    <h3 className={`text-xl font-semibold text-[#2A2724] sw-heading`}>Gallery page</h3>
                                    <p className="text-sm text-neutral-500">How guests see the photos</p>
                                    <button type="button" onClick={() => document.getElementById('gallery-preview')?.scrollIntoView({ behavior: 'smooth' })} className="xl:hidden min-h-11 px-4 rounded-full border border-[#ECE8DF] text-sm font-semibold">See the preview</button>
                                </div>
 
                                <div className="space-y-12">
                                    <div className="space-y-8">
                                        <div className="space-y-3">
                                            <label className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Design Style</label>
                                            <div className="grid grid-cols-2 gap-4">
                                                {GALLERY_THEME_KEYS.map(t => (
                                                    <button 
                                                        key={t}
                                                        onClick={() => setGallerySettings({ ...gallerySettings, themeStyle: t })}
                                                        className={`p-4 rounded-xl border-2 transition-all text-left group ${
                                                            gallerySettings.themeStyle === t 
                                                            ? 'border-[#2A2724] bg-[#2A2724] text-white shadow-sm scale-[1.02]' 
                                                            : 'border-[#ECE8DF] hover:border-neutral-200 bg-[#FAF8F5]'
                                                        }`}
                                                    >
                                                        <p className="text-[10px] font-black uppercase tracking-widest mb-1">{t}</p>
                                                        <div className={`h-1 w-8 rounded-full ${t === 'dark' || gallerySettings.themeStyle === t ? 'bg-white/20' : 'bg-neutral-200'}`} />
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="space-y-3">
                                            <label className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Gallery Architecture</label>
                                            <div className="grid grid-cols-4 gap-4">
                                                {[
                                                    { id: 'carousel', label: 'Carousel', icon: StretchHorizontal },
                                                    { id: 'grid', label: 'Modern Grid', icon: LayoutGrid },
                                                    { id: 'sidebar', label: 'Sidebar Split', icon: Columns },
                                                    { id: 'mosaic', label: 'Mosaic Flow', icon: Tally4 }
                                                ].map(l => (
                                                    <button 
                                                        key={l.id}
                                                        onClick={() => setGallerySettings({ ...gallerySettings, layoutType: l.id })}
                                                        className={`flex flex-col items-center gap-3 p-4 rounded-xl border-2 transition-all group ${
                                                            gallerySettings.layoutType === l.id 
                                                            ? 'border-[#2A2724] bg-[#2A2724] text-white shadow-sm' 
                                                            : 'border-[#ECE8DF] hover:border-neutral-200 bg-[#FAF8F5]'
                                                        }`}
                                                    >
                                                        <l.icon size={18} />
                                                        <span className="text-[8px] font-black uppercase tracking-widest">{l.label}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="space-y-2">
                                            <label className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Colors</label>
                                            <div className="flex items-center gap-4 p-3 bg-[#FAF8F5] rounded-lg border border-[#ECE8DF]">
                                                <span className="flex rounded-md overflow-hidden border border-black/10 h-10 w-16 shrink-0">
                                                    <span className="flex-1" style={{ background: gallerySettings.secondaryColor }} />
                                                    <span className="flex-1" style={{ background: gallerySettings.primaryColor }} />
                                                </span>
                                                <p className="text-[11px] text-neutral-500 leading-relaxed">Shared with every page. Change them in the <b>Color scheme</b> panel at the top of the page.</p>
                                            </div>
                                        </div>
 
                                        <div className="space-y-3">
                                            <label className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Headline Title</label>
                                            <input
                                                type="text"
                                                value={gallerySettings.title}
                                                onChange={(e) => setGallerySettings({ ...gallerySettings, title: e.target.value })}
                                                className="w-full bg-[#FAF8F5] border border-[#ECE8DF] rounded-lg px-6 py-5 text-sm focus:outline-none focus:border-[#2A2724] transition-all font-medium text-[#2A2724]"
                                                placeholder={event.name}
                                            />
                                        </div>
 
                                        <div className="space-y-3">
                                            <label className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Subtext Description</label>
                                            <textarea
                                                value={gallerySettings.subtitle}
                                                onChange={(e) => setGallerySettings({ ...gallerySettings, subtitle: e.target.value })}
                                                className="w-full bg-[#FAF8F5] border border-[#ECE8DF] rounded-lg px-6 py-5 text-sm focus:outline-none focus:border-[#2A2724] transition-all font-medium text-[#2A2724] h-32"
                                                placeholder="Capturing moments, creating memories."
                                            />
                                        </div>
 
                                        <div className="space-y-3">
                                            <label className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Handwritten Note</label>
                                            <input
                                                type="text"
                                                value={gallerySettings.handwrittenNote}
                                                onChange={(e) => setGallerySettings({ ...gallerySettings, handwrittenNote: e.target.value })}
                                                className="w-full bg-[#FAF8F5] border border-[#ECE8DF] rounded-lg px-6 py-5 text-sm focus:outline-none focus:border-[#2A2724] transition-all font-medium text-[#2A2724]"
                                                placeholder="All yours!"
                                            />
                                        </div>
                                    </div>
 
                                    <details className="pt-6 border-t border-[#ECE8DF] group">
                                        <summary className="min-h-11 flex items-center justify-between cursor-pointer list-none text-base font-semibold text-[#2A2724]">More style options <span className="text-sm font-medium text-neutral-500 group-open:hidden">Fonts, spacing, patterns</span></summary>
                                        <div className="space-y-8 pt-6">

                                        <Segmented label="Headline Font" value={gallerySettings.headingFont}
                                            onChange={(v) => setGallery({ headingFont: v })}
                                            options={[
                                                { value: 'theme', label: 'Theme' }, { value: 'playfair', label: 'Playfair' }, { value: 'inter', label: 'Clean' },
                                                { value: 'anton', label: 'Bold' }, { value: 'bodoni', label: 'Fashion' }, { value: 'caveat', label: 'Script' },
                                            ]} />

                                        <Segmented label="Header Alignment" value={gallerySettings.textAlign}
                                            onChange={(v) => setGallery({ textAlign: v })}
                                            options={[{ value: 'center', label: 'Center' }, { value: 'left', label: 'Left' }]} />

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                                            <Segmented label="Photo Size" value={gallerySettings.photoSize}
                                                onChange={(v) => setGallery({ photoSize: v })}
                                                options={[{ value: 'theme', label: 'Auto' }, { value: 'small', label: 'S' }, { value: 'medium', label: 'M' }, { value: 'large', label: 'L' }]} />
                                            <Segmented label="Spacing" value={gallerySettings.spacing}
                                                onChange={(v) => setGallery({ spacing: v })}
                                                options={[{ value: 'tight', label: 'Tight' }, { value: 'normal', label: 'Normal' }, { value: 'loose', label: 'Loose' }]} />
                                            <Segmented label="Corners" value={gallerySettings.corners}
                                                onChange={(v) => setGallery({ corners: v })}
                                                options={[{ value: 'theme', label: 'Theme' }, { value: 'sharp', label: 'Sharp' }, { value: 'soft', label: 'Soft' }, { value: 'round', label: 'Round' }]} />
                                            <Segmented label="Photo Frame" value={gallerySettings.frame}
                                                onChange={(v) => setGallery({ frame: v })}
                                                options={[{ value: 'theme', label: 'Theme' }, { value: 'none', label: 'None' }, { value: 'thin', label: 'Thin' }, { value: 'thick', label: 'Polaroid' }]} />
                                        </div>

                                        {gallerySettings.layoutType === 'carousel' && (
                                            <Segmented label="Carousel Speed" value={gallerySettings.scrollSpeed}
                                                onChange={(v) => setGallery({ scrollSpeed: v })}
                                                options={[{ value: 'slow', label: 'Slow' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }]} />
                                        )}

                                        <div className="space-y-6 pt-6 border-t border-[#ECE8DF]">
                                            <p className="text-[10px] font-black text-[#2A2724] uppercase tracking-[0.2em]">Patterns &amp; Animation</p>

                                            <Segmented label="Background Pattern" value={gallerySettings.bgPattern}
                                                onChange={(v) => setGallery({ bgPattern: v })}
                                                options={PATTERN_OPTIONS.map(o => ({ value: o.value, label: o.label }))} />

                                            {gallerySettings.bgPattern !== 'none' && (
                                                <Segmented label="Pattern Strength" value={gallerySettings.patternStrength}
                                                    onChange={(v) => setGallery({ patternStrength: v })}
                                                    options={[{ value: 'subtle', label: 'Subtle' }, { value: 'medium', label: 'Medium' }, { value: 'bold', label: 'Bold' }]} />
                                            )}

                                            <Segmented label="Background Motion" value={gallerySettings.bgMotion}
                                                onChange={(v) => setGallery({ bgMotion: v })}
                                                options={MOTION_OPTIONS.map(o => ({ value: o.value, label: o.label }))} />
                                            {gallerySettings.bgMotion === 'drift' && gallerySettings.bgPattern === 'none' && (
                                                <p className="text-[9px] font-bold text-amber-600 uppercase tracking-widest">Drift moves the pattern — pick a pattern above</p>
                                            )}

                                            <Segmented label="Photo Entrance" value={gallerySettings.entrance}
                                                onChange={(v) => setGallery({ entrance: v })}
                                                options={[
                                                    { value: 'theme', label: 'Theme' }, { value: 'fade', label: 'Fade' }, { value: 'rise', label: 'Rise' },
                                                    { value: 'pop', label: 'Pop' }, { value: 'slide', label: 'Slide' }, { value: 'flip', label: 'Flip' }, { value: 'none', label: 'None' },
                                                ]} />

                                            <Segmented label="Hover Effect" value={gallerySettings.hover}
                                                onChange={(v) => setGallery({ hover: v })}
                                                options={[{ value: 'theme', label: 'Zoom' }, { value: 'lift', label: 'Lift' }, { value: 'tilt', label: 'Tilt' }, { value: 'none', label: 'None' }]} />
                                        </div>

                                        <div className="space-y-3">
                                            <label className="text-[8px] font-bold text-neutral-400 uppercase tracking-widest">Show on page</label>
                                            <div className="flex flex-wrap gap-3">
                                                {([['showDate', 'Event date'], ['showNote', 'Handwritten note'], ['showRefresh', 'Refresh button']] as const).map(([key, label]) => (
                                                    <label key={key} className="flex items-center gap-2 px-4 py-3 bg-[#FAF8F5] border border-[#ECE8DF] rounded-xl cursor-pointer text-[10px] font-black uppercase tracking-widest text-[#2A2724]">
                                                        <input
                                                            type="checkbox"
                                                            checked={gallerySettings[key]}
                                                            onChange={(e) => setGallery({ [key]: e.target.checked })}
                                                            className="accent-[#2A2724]"
                                                        />
                                                        {label}
                                                    </label>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="space-y-3">
                                            <label className="text-[8px] font-bold text-neutral-400 uppercase tracking-widest">Call-to-action button (optional)</label>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <input
                                                    type="text"
                                                    value={gallerySettings.ctaLabel}
                                                    onChange={(e) => setGallery({ ctaLabel: e.target.value })}
                                                    className="w-full bg-[#FAF8F5] border border-[#ECE8DF] rounded-lg px-5 py-4 text-sm focus:outline-none focus:border-[#2A2724] transition-all font-medium text-[#2A2724]"
                                                    placeholder="Book us for your event"
                                                />
                                                <input
                                                    type="text"
                                                    value={gallerySettings.ctaUrl}
                                                    onChange={(e) => setGallery({ ctaUrl: e.target.value })}
                                                    className="w-full bg-[#FAF8F5] border border-[#ECE8DF] rounded-lg px-5 py-4 text-sm focus:outline-none focus:border-[#2A2724] transition-all font-medium text-[#2A2724]"
                                                    placeholder="yourwebsite.com or mailto:you@email.com"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                    </details>


                                    <div className="sticky bottom-[calc(var(--sw-tabbar)+0.5rem)] lg:bottom-4 z-20 pt-4 flex justify-end [&>button]:w-full md:[&>button]:w-auto">
                                        <Button 
                                            variant="ghost"
                                            onClick={handleSaveBoothSettings} 
                                            disabled={savingBooth}
                                            className="px-12 h-12 font-semibold text-sm rounded-full shadow-lg transition-all"
                                            style={{ 
                                                backgroundColor: boothSettings.themeColor,
                                                color: getContrastColor(boothSettings.themeColor),
                                                boxShadow: `0 10px 20px -10px ${boothSettings.themeColor}40`
                                            }}
                                        >
                                            {savingBooth ? 'Saving...' : 'Save settings'}
                                        </Button>
                                    </div>
                                </div>
                            </Card>
                            <div id="gallery-preview" className="scroll-mt-4"><GalleryPreview slug={event.slug} settings={gallerySettings} /></div>
                        </motion.div>
                    )}
                    {activeTab === 'guest' && (
                        <motion.div
                            key="guest"
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -10 }}
                        >
                            <GuestCameraAdmin
                                event={{ id: event.id, name: event.name, slug: event.slug, config: event.config }}
                                accent={boothSettings.themeColor}
                                printSetup={studioSetup}
                                onConfigSaved={(config) => setEvent(prev => (prev ? { ...prev, config } : prev))}
                            />
                        </motion.div>
                    )}

                    {activeTab === 'templates' && (
                        <motion.div 
                            key="templates"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="space-y-10"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <h2 className="text-xl font-semibold text-[#2A2724] sw-heading">Designs</h2>
                                <button 
                                    onClick={() => { setEditingTemplate(null); setShowEditor(true); }} 
                                    className="group relative h-11 flex items-center gap-4 pl-5 pr-7 bg-[#2A2724] rounded-full overflow-hidden transition-all hover:scale-[1.02] active:scale-[0.98] border border-[#2A2724]"
                                >
                                    {/* Animated Background Overlay */}
                                    <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500" 
                                        style={{ background: `linear-gradient(45deg, ${boothSettings.themeColor}44, transparent)` }} 
                                    />
                                    
                                    <div className="relative z-10 w-5 h-5 rounded-full bg-white flex items-center justify-center text-[#2A2724] group-hover:rotate-90 transition-transform duration-500">
                                        <Plus size={12} />
                                    </div>
                                    <span className="relative z-10 text-sm font-semibold text-white">Add design</span>
                                </button>
                            </div>
 
                            {templates.length === 0 && (
                                <div className="rounded-2xl border border-dashed border-[#ECE8DF] p-8 text-center">
                                    <p className="text-base font-semibold text-[#2A2724]">No designs yet</p>
                                    <p className="mt-1 text-sm text-neutral-500">A design is the strip or card your booth prints. Add one to get started.</p>
                                </div>
                            )}
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-8">
                                {templates.map((tpl) => {
                                    const isPortrait = tpl.width < tpl.height;
                                    const orientationLabel = tpl.width === tpl.height ? 'Square' : isPortrait ? 'Portrait' : 'Landscape';
                                    
                                    return (
                                        <Card key={tpl.id} className="group relative overflow-hidden border-[#ECE8DF] bg-white hover:border-[#2A2724] transition-all duration-700 shadow-sm">
                                            <div className="aspect-[3/4] bg-[#FAF8F5] flex items-center justify-center p-8 transition-all duration-700 group-hover:bg-[#FAF8F5]/50 relative overflow-hidden">
                                                {/* Subtle Background Pattern */}
                                                <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: 'radial-gradient(#000 1px, transparent 1px)', backgroundSize: '20px 20px' }} />
                                                
                                                <div className="w-full h-full flex items-center justify-center p-4">
                                                    <TemplatePreview template={tpl} />
                                                </div>
 
                                                <div className="absolute top-4 right-4 flex flex-col gap-2 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 [@media(hover:none)]:translate-x-0 transition-all duration-500 translate-x-4 group-hover:translate-x-0">
                                                    <div className="px-2 py-1 bg-[#2A2724] text-white text-[7px] font-black uppercase tracking-widest rounded shadow-xl">
                                                        {orientationLabel}
                                                    </div>
                                                    <div className="px-2 py-1 bg-white border border-[#ECE8DF] text-[#2A2724] text-[7px] font-black uppercase tracking-widest rounded shadow-xl">
                                                        {tpl.width}×{tpl.height}
                                                    </div>
                                                </div>
                                            </div>
 
                                            <div className="p-4 md:p-6 space-y-4">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="space-y-1">
                                                        <h4 className="text-[10px] font-black text-[#2A2724] uppercase tracking-widest">{tpl.name}</h4>
                                                        <p className="text-[8px] font-bold text-neutral-400 uppercase tracking-tighter">
                                                            {tpl.slots.length} Photo Slots • {tpl.layout.rows}x{tpl.layout.cols} Matrix
                                                        </p>
                                                    </div>
                                                    <div className="flex gap-1">
                                                        <button
                                                            onClick={() => handleDuplicateTemplate(tpl)}
                                                            title="Duplicate"
                                                            className="w-11 h-11 grid place-items-center bg-[#FAF8F5] hover:bg-[#2A2724] hover:text-white rounded-full transition-all duration-300 border border-[#ECE8DF]"
                                                        >
                                                            <Copy size={14} />
                                                        </button>
                                                        <button 
                                                            onClick={() => { setEditingTemplate(tpl); setShowEditor(true); }} 
                                                            className="w-11 h-11 grid place-items-center bg-[#FAF8F5] hover:bg-[#2A2724] hover:text-white rounded-full transition-all duration-300 border border-[#ECE8DF]"
                                                        >
                                                            <Settings size={14} />
                                                        </button>
                                                        <button 
                                                            onClick={() => { 
                                                                setConfirmModal({
                                                                    isOpen: true,
                                                                    title: 'Delete template',
                                                                    message: `Are you sure you want to permanently remove "${tpl.name}"? This action cannot be reversed.`,
                                                                    onConfirm: async () => {
                                                                        const before = templates;
                                                                        const updated = templates.filter(t => t.id !== tpl.id);
                                                                        setTemplates(updated);
                                                                        const config = { ...(event.config || {}), templates: updated };
                                                                        const { error } = await supabase.from('events').update({ config }).eq('id', event.id);
                                                                        if (error) {
                                                                            setTemplates(before);
                                                                            alert(`The layout could not be removed: ${error.message}`);
                                                                            return;
                                                                        }
                                                                        setEvent({ ...event, config });
                                                                    }
                                                                });
                                                            }}
                                                            className="p-2.5 bg-neutral-50 hover:bg-red-500 hover:text-white rounded-full transition-all duration-300"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        </Card>
                                    );
                                })}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </main>

            {/* Template Editor Fullscreen Overlay */}
            <AnimatePresence>
                {showEditor && (
                    <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] bg-white overflow-y-auto"
                    >
                        <div className="max-w-7xl mx-auto p-8 md:p-16 space-y-16">
                            <div className="flex justify-between items-center border-b border-neutral-100 pb-12">
                                <div className="space-y-2">
                                    <h2 className="text-2xl md:text-4xl font-semibold tracking-tight sw-heading">Designs</h2>
                                    <p className="text-sm text-neutral-500">What the booth prints</p>
                                </div>
                                <button 
                                    onClick={() => setShowEditor(false)} 
                                    className="px-8 h-12 rounded-full text-[10px] font-black uppercase tracking-widest hover:scale-105 transition-transform text-white"
                                    style={{ 
                                        backgroundColor: boothSettings.themeColor,
                                        color: getContrastColor(boothSettings.themeColor)
                                    }}
                                >
                                    Close Designer
                                </button>
                            </div>
                            <div className="sw-keep contents">
                            <TemplateDesigner 
                                initialTemplate={editingTemplate}
                                onClose={() => setShowEditor(false)}
                                onSave={async (rawTpl) => {
                                    // The designer stays open until the save lands, so nothing is lost if it fails
                                    // Images go to storage so the event row stays small
                                    const { value: tpl } = await externalizeDataUrls(rawTpl, event.slug);
                                    // Merge into the latest saved config, not the copy loaded when the page opened,
                                    // so settings changed elsewhere (or in another tab) are not overwritten
                                    const { data: fresh } = await supabase.from('events').select('config').eq('id', event.id).single();
                                    const baseConfig = (fresh?.config ?? event.config ?? {}) as Record<string, any>;
                                    const baseTemplates: TemplateConfig[] = Array.isArray(baseConfig.templates) ? baseConfig.templates : templates;
                                    let updated: TemplateConfig[];
                                    if (baseTemplates.some(t => t.id === tpl.id)) {
                                        updated = baseTemplates.map(t => t.id === tpl.id ? tpl : t);
                                    } else {
                                        updated = [...baseTemplates, tpl];
                                    }
                                    const config = { ...baseConfig, templates: updated };
                                    const { error } = await supabase.from('events').update({ config }).eq('id', event.id);
                                    if (error) {
                                        console.error('Saving the template failed:', error.message);
                                        alert(`The template was not saved: ${error.message}. Your changes are still open — try saving again.`);
                                        return;
                                    }
                                    setTemplates(updated);
                                    setEvent({ ...event, config });
                                    setShowEditor(false);
                                }}
                            />
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Image preview: swipe, arrows or keys to move between photos */}
            <ImageViewer
                items={boothPhotos.map(p => ({ id: p.id, src: p.image_url, thumb: p.thumb_url }))}
                index={previewIndex}
                onIndexChange={setPreviewIndex}
                onClose={() => setPreviewIndex(null)}
                onNearEnd={hasMorePhotos && !loadingPhotos ? () => fetchPhotos(photoPage + 1) : undefined}
                actions={(item) => (
                    <>
                        <button onClick={() => openPrintStudio({ id: item.id, url: item.src })} className={viewerButton}><Printer size={16} /> Print</button>
                        <button onClick={() => handleDownload(item.src, 'preview')} disabled={downloadingId === 'preview'} className={viewerButtonPrimary}>
                            {downloadingId === 'preview' ? <div className="w-4 h-4 border-2 border-black/20 border-t-black rounded-full animate-spin" /> : <Download size={16} />}
                            {downloadingId === 'preview' ? 'Downloading…' : 'Download original'}
                        </button>
                    </>
                )}
            />
            {/* Bulk Actions Bar */}
            <AnimatePresence>
                {selectedPhotos.length > 0 && (
                    <motion.div 
                        initial={{ y: 100, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 100, opacity: 0 }}
                        style={{ x: '-50%' }}
                        className="fixed bottom-[calc(var(--sw-tabbar)+0.75rem)] lg:bottom-10 left-1/2 z-[250] w-[calc(100%-1.5rem)] max-w-lg bg-white border border-neutral-200 rounded-2xl shadow-2xl p-3"
                    >
                        <div className="flex items-center justify-between gap-2 mb-2">
                            <span className="text-sm font-bold text-neutral-900">{selectedPhotos.length} selected</span>
                            <button onClick={() => setSelectedPhotos([])} className="min-h-10 px-3 text-sm font-semibold text-neutral-500 hover:text-neutral-900">
                                Clear
                            </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <button onClick={handleBulkPrint} className="min-h-12 rounded-xl text-sm font-bold flex items-center justify-center gap-2"
                                style={{ backgroundColor: boothSettings.themeColor, color: getContrastColor(boothSettings.themeColor) }}>
                                <Printer size={16} /> Print
                            </button>
                            <button
                                onClick={handleBulkDelete}
                                onMouseLeave={() => setIsConfirmingBulkDelete(false)}
                                className={`min-h-12 rounded-xl text-sm font-bold flex items-center justify-center gap-2 ${
                                    isConfirmingBulkDelete ? 'bg-red-600 text-white' : 'bg-red-500/10 text-red-500'
                                }`}
                            >
                                <Trash2 size={15} />
                                {isConfirmingBulkDelete ? 'Tap again to delete' : 'Delete'}
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Share Menu Modal */}
            <AnimatePresence>
                {showShareMenu && (
                    <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setShowShareMenu(false)}
                        className="fixed inset-0 z-[300] bg-neutral-900/40 backdrop-blur-sm flex items-center justify-center p-6"
                    >
                        <motion.div 
                            initial={{ scale: 0.95, y: 10 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.95, y: 10 }}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-white rounded-3xl p-10 max-w-sm w-full shadow-2xl space-y-10"
                        >
                            <div className="space-y-2">
                                <h3 className="text-xl font-black text-neutral-900 uppercase tracking-tight">Send the gallery link</h3>
                                <p className="text-sm text-neutral-500">Choose how to send it</p>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                {[
                                    { id: 'copy', label: 'Clipboard', icon: LinkIcon, color: '#171717' },
                                    { id: 'gmail', label: 'Gmail', icon: Mail, color: '#EA4335' },
                                    { id: 'messenger', label: 'Messenger', icon: MessageCircle, color: '#0084FF' },
                                    { id: 'whatsapp', label: 'WhatsApp', icon: Phone, color: '#25D366' },
                                ].map((option) => (
                                    <button
                                        key={option.id}
                                        onClick={() => { handleShareAction(option.id as any); if(option.id !== 'copy') setShowShareMenu(false); }}
                                        className="flex flex-col items-center justify-center gap-4 p-6 rounded-2xl bg-neutral-50 hover:bg-neutral-100 transition-all border border-neutral-100 group"
                                    >
                                        <option.icon size={24} style={{ color: option.id === 'copy' ? boothSettings.themeColor : option.color }} className="transition-transform group-hover:scale-110" />
                                        <span className="text-[10px] font-black text-neutral-900 uppercase tracking-widest">{option.id === 'copy' && copied ? 'Copied!' : option.label}</span>
                                    </button>
                                ))}
                            </div>

                            <button 
                                onClick={() => setShowShareMenu(false)}
                                className="w-full py-4 text-[10px] font-black text-neutral-400 uppercase tracking-[0.3em] hover:text-neutral-900 transition-colors"
                            >
                                Cancel
                            </button>
                        </motion.div>
                    </motion.div>
                )}
                {showPrintDesigner && (
                    <div className="sw-keep contents"><PrintStudio 
                        selectedPhotos={singlePrint ? [singlePrint] : boothPhotos.filter(p => selectedPhotos.includes(p.id)).map(p => ({
                            id: p.id,
                            url: p.image_url
                        }))}
                        allPhotos={boothPhotos.map(p => ({
                            id: p.id,
                            url: p.image_url
                        }))}
                        setup={studioSetup}
                        onClose={() => { setShowPrintDesigner(false); setSinglePrint(null); }}
                        themeColor={boothSettings.themeColor}
                    /></div>
                )}
            </AnimatePresence>

            {showQr && <ShareSheet event={{ ...event, guestCamera: event.config?.guestCamera }} onClose={() => setShowQr(false)} />}

            <ConfirmModal 
                isOpen={confirmModal.isOpen}
                onClose={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                onConfirm={confirmModal.onConfirm}
                title={confirmModal.title}
                message={confirmModal.message}
                themeColor={boothSettings.themeColor}
            />
        </div>
    );
}
