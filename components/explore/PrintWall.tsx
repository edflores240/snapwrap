import Image from 'next/image';
import styles from './explore.module.css';

const PRINTS: Record<number, [number, number]> = { 1: [520, 780], 2: [720, 480], 3: [380, 1035], 4: [520, 780], 5: [380, 1035], 6: [380, 1035] };

function Print({ n, className }: { n: number; className: string }) {
    const [width, height] = PRINTS[n];
    return <Image src={`/landing/real/print-${n}.webp`} alt="" width={width} height={height} unoptimized draggable={false} className={`h-auto select-none rounded-lg ${className}`} />;
}

/** Real prints drifting past: two columns beside the words on wide screens, one row under them on narrow ones */
export default function PrintWall() {
    return (
        <>
            {/* starts under the header, and the prints fade in as they pass it */}
            <div aria-hidden className="pointer-events-none absolute -bottom-6 right-[max(1.25rem,calc(50%-35rem))] top-20 hidden w-[26rem] rotate-3 grid-cols-2 gap-4 overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,#000_22%)] lg:grid">
                {[[[1, 3, 2], styles.up], [[4, 2, 5, 6], styles.down]].map(([list, motion], col) => (
                    <div key={col} className="h-0">
                        <div className={motion as string}>
                            {[...(list as number[]), ...(list as number[])].map((n, i) => <Print key={i} n={n} className="mb-4 w-full" />)}
                        </div>
                    </div>
                ))}
            </div>
            <div aria-hidden className="pointer-events-none mt-2 overflow-hidden pb-8 lg:hidden">
                <div className={`flex w-max ${styles.across}`}>
                    {[1, 2, 4, 3, 6, 1, 2, 4, 3, 6].map((n, i) => <Print key={i} n={n} className="mr-3 !h-44 !w-auto" />)}
                </div>
            </div>
        </>
    );
}
