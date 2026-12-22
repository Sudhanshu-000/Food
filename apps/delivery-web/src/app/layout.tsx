import type { Metadata, Viewport } from 'next';
import { AuthProvider } from '@ghar-ka-khana/web-kit';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ghar Ka Khana Partner — Delivery Partner Dashboard',
  description:
    'Accept nearby orders, navigate with Google Maps, collect COD payments, and verify delivery with the customer OTP.',
};

export const viewport: Viewport = {
  themeColor: '#ea580c',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-stone-50 text-stone-900 antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
