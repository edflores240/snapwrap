'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useEventPlan } from '@/components/plans/useEventPlan';
import { resolveEventTheme, eventFontFamilies, contrastOn } from '@/lib/event-theme';
import { downloadImage, saveBlob } from '@/lib/download-file';
import { loadFrames, makeGif } from '@/lib/animated-export';
import { Film, Download, Images, Check } from 'lucide-react';

interface PhotoData {
    id: string;
    storage_path: string;
    image_url: string;
    created_at: string;
    event_id: string;
    /** The individual shots of the session, when the booth saved them */
    frames?: string[] | null;
    events?: {
        slug: string;
        name?: string;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        config?: Record<string, any> | null;
    } | null;
}

export default function DownloadPage() {
    const params = useParams();
    const [photo, setPhoto] = useState<PhotoData | null>(null);
    const eventPlanNow = useEventPlan(photo?.event_id);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [downloading, setDownloading] = useState(false);
    // The booth hands out this link before the photo has finished uploading, so a missing row means "not synced yet"
    const [waitingSince, setWaitingSince] = useState<number | null>(null);
    // A deleted photo never arrives: stop asking after a while instead of polling forever
    const [gaveUp, setGaveUp] = useState(false);
    const [attempt, setAttempt] = useState(0);
    // The GIF is made on this phone from the session's shots
    const [making, setMaking] = useState(false);
    const [makerError, setMakerError] = useState<string | null>(null);
    const [shot, setShot] = useState(0);
    const frames = photo?.frames && photo.frames.length > 1 ? photo.frames : null;

    // Preview: the shots play in a loop, like the GIF will
    useEffect(() => {
        if (!frames) return;
        const t = setInterval(() => setShot(n => (n + 1) % frames.length), 700);
        return () => clearInterval(t);
    }, [frames]);

    const handleMakeGif = async () => {
        if (!photo || !frames || making) return;
        setMakerError(null);
        setMaking(true);
        try {
            const blob = await makeGif(await loadFrames(frames));
            await saveBlob(blob, `snapwrap-${photo.id.slice(0, 8)}.gif`, 'image/gif');
        } catch (err) {
            console.error('Could not make the GIF', err);
            setMakerError("Couldn't make the GIF on this phone. Try again.");
        } finally {
            setMaking(false);
        }
    };

    useEffect(() => {
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout>;
        const started = Date.now();
        let delay = 4000;

        const poll = async () => {
            try {
                const { data, error } = await supabase
                    .from('photos')
                    .select('*, events(slug, name, config)')
                    .eq('id', params.photoId)
                    .maybeSingle();

                if (cancelled) return;
                // 22P02 = malformed id, so it will never exist
                if (error?.code === '22P02') { setError(true); setLoading(false); return; }
                if (data) { setPhoto(data); setWaitingSince(null); setLoading(false); return; }
            } catch {
                // network blip on the guest's phone: keep trying
            }
            if (cancelled) return;
            setWaitingSince(prev => prev ?? Date.now());
            setLoading(false);
            if (Date.now() - started > 15 * 60_000) { setGaveUp(true); return; }
            // Check less often the longer it takes (a booth that's offline can take a while to catch up)
            timer = setTimeout(poll, delay);
            delay = Math.min(30_000, delay * 1.5);
        };

        poll();
        return () => { cancelled = true; clearTimeout(timer); };
    }, [params.photoId, attempt]);

    const handleDownload = async () => {
        if (!photo?.image_url) return;
        setDownloading(true);
        try { await downloadImage(photo.image_url, `snapwrap-${photo.id.slice(0, 8)}.jpg`); } finally { setDownloading(false); }
    };

    // The page wears the event's own colours and fonts; until the photo is known it stays neutral
    const theme = photo?.events?.config ? resolveEventTheme(photo.events.config) : null;
    const ink = theme?.primary ?? '#2A2724';
    const bg = theme?.secondary ?? '#FAF8F5';
    const onInk = contrastOn(ink);
    const fonts = photo?.events?.config ? eventFontFamilies(photo.events.config) : null;
    const titleFont = fonts ? `'${fonts.title}', Georgia, serif` : 'Georgia, serif';
    const bodyFont = fonts ? `'${fonts.body}', system-ui, sans-serif` : 'system-ui, sans-serif';
    const soft = `${ink}14`;

    const shell = (children: React.ReactNode) => (
        <div className="min-h-[100dvh] flex items-center justify-center px-5 py-10 text-center" style={{ background: bg, color: ink, fontFamily: bodyFont }}>
            {fonts && <link rel="stylesheet" href={fonts.stylesheet} />}
            <div className="max-w-md w-full">{children}</div>
        </div>
    );
    const spinner = <div className="w-10 h-10 rounded-full border-[3px] mx-auto mb-5 animate-spin" style={{ borderColor: `${ink}33`, borderTopColor: ink }} />;

    if (loading) return shell(<>{spinner}<p className="opacity-70">Loading your photo…</p></>);

    if (!error && !photo && gaveUp) {
        return shell(<>
            <h1 className="text-2xl font-semibold mb-2" style={{ fontFamily: titleFont }}>We can&apos;t find this photo yet</h1>
            <p className="opacity-70 mb-6">It may have been removed, or the booth hasn&apos;t been able to upload it. Try this link again later.</p>
            <button onClick={() => { setGaveUp(false); setWaitingSince(null); setAttempt(a => a + 1); }} className="min-h-12 px-6 rounded-full font-semibold" style={{ background: ink, color: onInk }}>
                Check again
            </button>
        </>);
    }

    if (!error && !photo && waitingSince) {
        const longWait = Date.now() - waitingSince > 120_000;
        return shell(<>
            {spinner}
            <h1 className="text-2xl font-semibold mb-2" style={{ fontFamily: titleFont }}>Preparing your photo…</h1>
            <p className="opacity-70">
                {longWait
                    ? 'This is taking longer than usual. Keep this page open — it will update as soon as your photo arrives.'
                    : 'Hang tight, this page will update automatically.'}
            </p>
        </>);
    }

    if (error || !photo) {
        return shell(<>
            <h1 className="text-2xl font-semibold mb-2" style={{ fontFamily: titleFont }}>Photo not found</h1>
            <p className="opacity-70">This photo may have been removed or the link is incorrect.</p>
        </>);
    }

    const eventName = photo.events?.name;
    const btn = 'w-full min-h-14 px-6 rounded-full font-semibold text-base flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98] disabled:opacity-60';

    return (
        <div className="min-h-[100dvh] px-5 pt-10 pb-12" style={{ background: bg, color: ink, fontFamily: bodyFont }}>
            {fonts && <link rel="stylesheet" href={fonts.stylesheet} />}
            <div className="max-w-md mx-auto">
                <header className="text-center mb-7">
                    <p className="text-xs font-semibold tracking-[0.18em] uppercase opacity-60 mb-2">Your photo is ready</p>
                    {eventName && <h1 className="text-3xl leading-tight" style={{ fontFamily: titleFont }}>{eventName}</h1>}
                </header>

                {/* The photo, framed like a print */}
                <div className="rounded-3xl p-3 mx-auto" style={{ background: '#ffffff', boxShadow: `0 24px 50px -24px ${ink}66, 0 0 0 1px ${soft}`, animation: 'slideUp 0.6s ease-out' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.image_url} alt="Your photo" className="w-full h-auto rounded-2xl block" style={{ maxHeight: '68vh', objectFit: 'contain', background: '#f4f4f4' }} />
                </div>

                <div className="mt-7 space-y-3">
                    <button onClick={handleDownload} disabled={downloading} className={btn} style={{ background: ink, color: onInk }}>
                        {downloading
                            ? <><span className="w-5 h-5 rounded-full border-2 animate-spin" style={{ borderColor: `${onInk}55`, borderTopColor: onInk }} /> Saving…</>
                            : <><Download size={20} /> Save photo</>}
                    </button>

                    {photo.events?.slug && (
                        <Link href={`/e/${photo.events.slug}/gallery`} className={btn} style={{ border: `1.5px solid ${ink}55`, color: ink }}>
                            <Images size={20} /> See all event photos
                        </Link>
                    )}
                </div>

                {/* GIF from the session's shots */}
                {frames && (
                    <section className="mt-9 rounded-3xl p-5" style={{ background: soft }}>
                        <div className="flex items-center gap-4">
                            <div className="relative w-24 shrink-0 rounded-2xl overflow-hidden bg-black/10" style={{ aspectRatio: '3 / 4' }} aria-hidden>
                                {frames.map((src, n) => (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img key={src} src={src} alt="" className="absolute inset-0 w-full h-full object-cover" style={{ opacity: n === shot ? 1 : 0 }} />
                                ))}
                            </div>
                            <div className="text-left">
                                <h2 className="text-xl leading-snug" style={{ fontFamily: titleFont }}>Your GIF</h2>
                                <p className="text-sm opacity-70 mt-1">Your shots on a loop, ready to share.</p>
                            </div>
                        </div>
                        <button onClick={handleMakeGif} disabled={making} className={`${btn} mt-5`} style={{ background: ink, color: onInk }}>
                            {making
                                ? <><span className="w-5 h-5 rounded-full border-2 animate-spin" style={{ borderColor: `${onInk}55`, borderTopColor: onInk }} /> Making your GIF…</>
                                : <><Film size={20} /> Save GIF</>}
                        </button>
                        {makerError && <p role="alert" className="mt-3 text-sm text-red-600">{makerError}</p>}
                    </section>
                )}

                <p className="text-center text-sm opacity-60 mt-8 flex items-center justify-center gap-1.5">
                    <Check size={14} />
                    Taken {new Date(photo.created_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} at {new Date(photo.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                </p>
                {eventPlanNow && !eventPlanNow.paid && <p className="text-center text-xs opacity-45 mt-6">Made with SnapWrap</p>}
            </div>

            <style jsx>{`
                @keyframes slideUp {
                    from { opacity: 0; transform: translateY(16px); }
                    to { opacity: 1; transform: translateY(0); }
                }
            `}</style>
        </div>
    );
}
