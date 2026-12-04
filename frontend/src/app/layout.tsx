import type { Metadata, Viewport } from 'next';
import './globals.css';
import { LanguageProvider } from '@/context/LanguageContext';
import { PwaManager } from '@/components/PwaManager';

export const metadata: Metadata = {
  applicationName: 'MediCompare BD',
  title: 'MediCompare BD — Bangladesh Medicine Intelligence & Price Comparison',
  description: 'Explore verified medicine information, compare matching brands, and understand potential healthcare savings across Bangladesh. DGDA-aligned.',
  manifest: '/manifest.webmanifest',
  keywords: [
    'Bangladesh medicine price',
    'DGDA registered medicines',
    'Generic medicine comparison',
    'Square Pharmaceuticals',
    'Beximco Pharma',
    'Incepta',
    'Napa',
    'Nexum',
    'Paracetamol BDT price',
  ],
  authors: [{ name: 'MediCompare BD HealthTech' }],
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'MediCompare BD',
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
    shortcut: ['/icons/favicon-32x32.png'],
  },
  openGraph: {
    title: 'MediCompare BD — Compare Medicines. Understand Better. Save Smarter.',
    description: 'Verify active ingredients, discover equivalent generic brands, and calculate pharmaceutical cost savings across Bangladesh.',
    locale: 'en_BD',
    type: 'website',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#0D9488' },
    { media: '(prefers-color-scheme: dark)', color: '#0B1F33' },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full">
      <body className="flex min-h-full flex-col bg-brand-bg text-brand-text antialiased">
        <LanguageProvider>
          {children}
          <PwaManager />
        </LanguageProvider>
      </body>
    </html>
  );
}
