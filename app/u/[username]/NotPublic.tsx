import Link from 'next/link';

export default function NotPublic() {
    return (
        <main className="grid min-h-dvh place-items-center bg-neutral-950 px-6 text-center text-white">
            <div>
                <p className="text-lg font-semibold">This page is not public right now.</p>
                <p className="mt-2 text-sm text-white/60">If it is yours, public pages are part of SnapWrap Pro.</p>
                <Link href="/" className="mt-6 inline-block text-sm underline">SnapWrap</Link>
            </div>
        </main>
    );
}
