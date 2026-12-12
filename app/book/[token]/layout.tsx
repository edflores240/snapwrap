import type { Metadata } from 'next';

// A private link: keep it out of search results and don't leak it through the Referer header
export const metadata: Metadata = {
    title: 'Your booking',
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
};

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
