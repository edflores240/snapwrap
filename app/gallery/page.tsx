import { redirect } from 'next/navigation';

// This used to list every photo from every account to anyone. Owners manage photos per event in the dashboard.
export default function GalleryPage() {
    redirect('/admin/events');
}
