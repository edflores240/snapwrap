import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';

/** A plain full-screen frame for a studio that brings its own editor: back, title and room for the rest */
export default function StudioFrame({ title, backHref, children }: { title: string; backHref: string; children: ReactNode }) {
    return (
        <div className="fixed inset-0 z-[70] flex flex-col bg-[var(--sw-bg)] text-[var(--sw-ink)]">
            <header className="flex items-center gap-2 border-b border-[var(--sw-line)] bg-[var(--sw-surface)] px-3 py-2 md:px-4">
                <Link href={backHref} aria-label="Back to the event" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[var(--sw-line)]"><ChevronLeft size={20} /></Link>
                <h1 className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-base md:text-lg">{title}</h1>
            </header>
            <div className="min-h-0 flex-1">{children}</div>
        </div>
    );
}
