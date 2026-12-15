'use client';

import { useState } from 'react';
import QRCodeSVG from 'react-qr-code';
import { Check, Copy, ExternalLink } from 'lucide-react';
import Sheet from './Sheet';
import { guestUrl } from '@/lib/guest-camera';
import type { AdminEvent } from '@/lib/admin-events';

/** QR codes and links a photographer hands to guests */
export default function ShareSheet({ event, onClose }: { event: AdminEvent; onClose: () => void }) {
    const camera = !!event.guestCamera?.enabled;
    const [kind, setKind] = useState<'camera' | 'gallery'>(camera ? 'camera' : 'gallery');
    const [copied, setCopied] = useState(false);
    const origin = window.location.origin;
    const url = kind === 'camera' ? guestUrl(origin, event.slug) : `${origin}/gallery/${event.slug}`;

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        } catch {
            prompt('Copy this link', url);
        }
    };

    return (
        <Sheet title={event.name} onClose={onClose}>
            {camera && (
                <div className="grid grid-cols-2 gap-1 p-1 mb-3 rounded-xl bg-[var(--sw-surface2)]">
                    {([['camera', 'Guest camera'], ['gallery', 'Gallery']] as const).map(([value, label]) => (
                        <button key={value} onClick={() => setKind(value)} aria-pressed={kind === value}
                            className={`min-h-10 rounded-lg text-sm font-semibold ${kind === value ? 'bg-[var(--sw-surface)] shadow-sm' : 'text-[var(--sw-muted)]'}`}>
                            {label}
                        </button>
                    ))}
                </div>
            )}
            {/* Scanners need dark on white, whatever the theme */}
            <div className="mx-auto w-full max-w-[240px] rounded-2xl bg-[#fff] p-4">
                <QRCodeSVG value={url} size={208} level="M" style={{ width: '100%', height: 'auto' }} />
            </div>
            <p className="mt-3 text-center text-sm text-[var(--sw-muted)]">
                {kind === 'camera' ? 'Guests scan this to take photos on their own phone.' : 'Guests scan this to see the photos.'}
            </p>
            <p className="mt-1 text-center text-xs text-[var(--sw-muted)] break-all">{url}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
                <button onClick={copy} className="min-h-12 rounded-xl bg-[var(--sw-primary)] text-[var(--sw-primary-ink)] text-sm font-semibold flex items-center justify-center gap-2">
                    {copied ? <Check size={17} /> : <Copy size={17} />} {copied ? 'Copied' : 'Copy link'}
                </button>
                <a href={url} target="_blank" rel="noreferrer" className="min-h-12 rounded-xl border border-[var(--sw-line2)] text-sm font-semibold flex items-center justify-center gap-2">
                    <ExternalLink size={17} /> Open
                </a>
            </div>
        </Sheet>
    );
}
