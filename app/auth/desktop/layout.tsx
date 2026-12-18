import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Signing in to SnapWrap Booth', robots: { index: false, follow: false } };

export default function DesktopSignInLayout({ children }: { children: React.ReactNode }) {
    return children;
}
