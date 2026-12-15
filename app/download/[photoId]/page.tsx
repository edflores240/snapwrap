'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import Logo from '@/components/ui/Logo';
import { downloadImage, saveBlob } from '@/lib/download-file';
import { loadFrames, makeGif } from '@/lib/animated-export';
import { Film } from 'lucide-react';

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
    } | null;
}

export default function DownloadPage() {
    const params = useParams();
    const [photo, setPhoto] = useState<PhotoData | null>(null);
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
                    .select('*, events(slug)')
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

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-950 text-white">
                <div className="text-center">
                    <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                    <p className="text-gray-400">Loading your photo...</p>
                </div>
            </div>
        );
    }

    if (!error && !photo && gaveUp) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-950 text-white">
                <div className="text-center max-w-md px-6">
                    <div className="text-6xl mb-4">🕓</div>
                    <h1 className="text-2xl font-bold mb-2">We can&apos;t find this photo yet</h1>
                    <p className="text-gray-400 mb-6">It may have been removed, or the booth hasn&apos;t been able to upload it. Try this link again later.</p>
                    <button onClick={() => { setGaveUp(false); setWaitingSince(null); setAttempt(a => a + 1); }} className="px-6 py-3 rounded-xl bg-white text-black font-bold">
                        Check again
                    </button>
                </div>
            </div>
        );
    }

    if (!error && !photo && waitingSince) {
        const longWait = Date.now() - waitingSince > 120_000;
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-950 text-white">
                <div className="text-center max-w-md px-6">
                    <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                    <h1 className="text-2xl font-bold mb-2">Preparing your photo…</h1>
                    <p className="text-gray-400">
                        {longWait
                            ? 'This is taking longer than usual. Keep this page open — it will update as soon as your photo arrives.'
                            : 'Hang tight, this page will update automatically.'}
                    </p>
                </div>
            </div>
        );
    }

    if (error || !photo) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-950 text-white">
                <div className="text-center max-w-md px-6">
                    <div className="text-6xl mb-4">😕</div>
                    <h1 className="text-2xl font-bold mb-2">Photo Not Found</h1>
                    <p className="text-gray-400">This photo may have been removed or the link is incorrect.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-950 text-white relative overflow-hidden">
            {/* Background */}
            <div className="fixed inset-0 bg-gradient-to-br from-indigo-950/40 via-gray-950 to-purple-950/30 pointer-events-none" />

            <div className="relative z-10 min-h-screen flex items-center justify-center px-4 py-12">
                <div className="max-w-lg w-full text-center">
                    {/* Header */}
                    <div className="mb-8">
                        <Logo size={56} className="mx-auto mb-4" priority />
                        <h1 className="text-4xl font-bold mb-2 bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 to-purple-400">
                            SnapWrap
                        </h1>
                        <p className="text-gray-400">Your photo is ready!</p>
                    </div>

                    {/* Photo preview */}
                    <div className="rounded-2xl overflow-hidden border-2 border-white/10 shadow-2xl mb-8" style={{
                        animation: 'slideUp 0.6s ease-out',
                    }}>
                        <img
                            src={photo.image_url}
                            alt="Your SnapWrap photo"
                            className="w-full h-auto"
                            style={{ maxHeight: '70vh', objectFit: 'contain' }}
                        />
                    </div>

                    {/* Download button */}
                    <button
                        onClick={handleDownload}
                        disabled={downloading}
                        className="w-full max-w-xs mx-auto px-8 py-4 text-lg font-bold rounded-2xl bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-xl shadow-indigo-500/30 hover:shadow-2xl hover:shadow-indigo-500/40 transition-all hover:scale-105 active:scale-95 disabled:opacity-50"
                    >
                        {downloading ? (
                            <span className="flex items-center justify-center gap-2">
                                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                Downloading...
                            </span>
                        ) : (
                            '📥 Save Photo'
                        )}
                    </button>

                    {frames && (
                        <div className="mt-8 max-w-xs mx-auto text-left">
                            <p className="text-sm font-semibold text-gray-200 mb-3">Your GIF</p>
                            <div className="flex items-center gap-4">
                                <div className="relative w-20 shrink-0 rounded-xl overflow-hidden border border-white/10 bg-black/40" style={{ aspectRatio: '3 / 4' }} aria-hidden>
                                    {frames.map((src, n) => (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img key={src} src={src} alt="" className="absolute inset-0 w-full h-full object-cover" style={{ opacity: n === shot ? 1 : 0 }} />
                                    ))}
                                </div>
                                <p className="text-sm text-gray-400 leading-snug">Your shots as a looping GIF.</p>
                            </div>
                            <button
                                onClick={handleMakeGif}
                                disabled={making}
                                className="mt-4 w-full min-h-12 px-5 rounded-2xl bg-white/10 border border-white/15 text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
                            >
                                {making ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Making your GIF…</> : <><Film size={18} /> Save GIF</>}
                            </button>
                            {makerError && <p role="alert" className="mt-3 text-sm text-red-400">{makerError}</p>}
                        </div>
                    )}

                    {/* Timestamp */}
                    <p className="text-sm text-gray-600 mt-6 mb-8">
                        Taken {new Date(photo.created_at).toLocaleDateString('en-US', {
                            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
                            hour: 'numeric', minute: '2-digit',
                        })}
                    </p>

                    {/* View Gallery Link */}
                    {photo.events?.slug && (
                        <div className="mb-6">
                            <Link
                                href={`/e/${photo.events.slug}/gallery`}
                                className="inline-block px-6 py-3 rounded-full border border-indigo-500/30 text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/10 hover:border-indigo-500/50 transition-all"
                            >
                                📸 View Full Event Gallery
                            </Link>
                        </div>
                    )}

                    {/* Branding */}
                    <div className="mt-12 text-xs text-gray-700">
                        Powered by <span className="font-semibold text-gray-500">SnapWrap</span>
                    </div>
                </div>
            </div>

            <style jsx>{`
                @keyframes slideUp {
                    from { opacity: 0; transform: translateY(20px); }
                    to { opacity: 1; transform: translateY(0); }
                }
            `}</style>
        </div>
    );
}
