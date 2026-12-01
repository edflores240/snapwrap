import type { Metadata } from 'next';

// Personal photo links: keep them out of search results
export const metadata: Metadata = {
    title: 'Your photo',
    robots: { index: false, follow: false },
};

export default function DownloadLayout({ children }: { children: React.ReactNode }) {
    return children;
}
