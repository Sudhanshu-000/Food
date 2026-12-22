import type { Metadata, Viewport } from 'next';
import { AuthProvider } from '@ghar-ka-khana/web-kit';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ghar Ka Khana — Admin master dashboard',
  description:
    'Admin control center for Ghar Ka Khana: Terms & Conditions per role, users, sellers, delivery partners, dishes, orders, coupons, payouts and platform settings.',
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
