import type { Metadata, Viewport } from 'next';
import { AuthProvider } from '@ghar-ka-khana/web-kit';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ghar Ka Khana Partner — Home Chef Dashboard',
  description:
    'Deliver fresh home-cooked food from your home kitchen to customers within 2 KM. Manage orders, menu, and earnings in one dashboard.',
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
