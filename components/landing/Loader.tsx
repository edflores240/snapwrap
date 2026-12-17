'use client';

import Logo from '@/components/ui/Logo';

// The page is in the HTML already (for search engines); this only covers it until the pictures have arrived.
// The CSS fallback lifts it even if the script never runs.
const CSS = `
.sw-loader{animation:sw-loader-out .4s ease 15s forwards}
@keyframes sw-loader-out{to{opacity:0;visibility:hidden}}
@media (prefers-reduced-motion:no-preference){.sw-loader img{animation:sw-loader-breathe 1.6s ease-in-out infinite}}
@keyframes sw-loader-breathe{50%{transform:scale(1.08)}}
`;

export default function Loader({ progress, done }: { progress: number; done: boolean }) {
    const percent = Math.round(progress * 100);
    return (
        <div role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-hidden={done}
            className={`sw-loader fixed inset-0 z-[60] flex flex-col items-center justify-center gap-7 bg-[#0B0B0C] transition-[opacity,visibility] duration-500 ease-out ${done ? 'invisible opacity-0' : ''}`}>
            <style>{CSS}</style>
            <noscript><style>{'.sw-loader{display:none}'}</style></noscript>
            <Logo size={64} priority />
            <div className="h-px w-48 overflow-hidden bg-white/15">
                <div className="h-full origin-left bg-[#D4FF3A] transition-transform duration-300 ease-out" style={{ transform: `scaleX(${progress})` }} />
            </div>
            <p className="text-xs tabular-nums tracking-[0.3em] text-[#F4F2EC]/50">{percent}%</p>
        </div>
    );
}
