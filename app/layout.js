import './globals.css';

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';

export const metadata = {
  title: 'Novelize — read any PDF or EPUB like a web novel',
  description: 'Turn PDFs and EPUBs into a comfortable web-novel reader. Themes, infinite scroll, translation, glossary terms and a peer-to-peer community library. Everything stays on your device.',
  manifest: `${base}/manifest.webmanifest`,
  icons: { icon: `${base}/icon.svg`, apple: `${base}/icon-192.png` },
  appleWebApp: { capable: true, title: 'Novelize', statusBarStyle: 'black-translucent' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#151a2e',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,200..800&family=Literata:opsz,wght@7..72,300..700&display=swap" />
      </head>
      <body className="ui-dark lib-view">{children}</body>
    </html>
  );
}
