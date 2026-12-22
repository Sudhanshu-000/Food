import type { Metadata, Viewport } from 'next';
import { AuthProvider } from '@ghar-ka-khana/web-kit';
import './globals.css';

export const metadata: Metadata = {
  title: 'Ghar Ka Khana — Ghar jaisa khana, 2 km ke andar',
  description:
    'Order fresh home-cooked meals from verified home chefs near you. Only within 2 KM — hot, hygienic and made with love.',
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
