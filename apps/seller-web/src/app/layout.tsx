import type { Metadata, Viewport } from 'next';
import { AuthProvider } from '@ghar-ka-khana/web-kit';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ghar Ka Khana Partner — Home Chef Dashboard',
  description:
    'Apne ghar ke kitchen se 2 KM ke andar customers tak fresh home-cooked khana pahunchayein. Orders, menu aur earnings ek dashboard mein.',
};

export const viewport: Viewport = {
  themeColor: '#ea580c',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
