import type { Metadata } from "next";
import { DM_Sans, Newsreader, DM_Mono } from "next/font/google";
import "./globals.css";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  weight: ["500", "600"],
});

const dmMono = DM_Mono({
  variable: "--font-dm-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Scribe — Your scanning workspace",
  description:
    "Turn pages into clean, searchable text. Scribe is a web-first document scanning workspace with on-device OCR.",
  openGraph: {
    title: "Scribe — Your scanning workspace",
    description: "Turn pages into clean, searchable text.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Scribe — Your scanning workspace",
    description: "Turn pages into clean, searchable text.",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${dmSans.variable} ${dmMono.variable} h-full antialiased`}>
      <head>
        <link
          rel="manifest"
          href="/manifest.json"
          crossOrigin="use-credentials"
        />
        <meta name="theme-color" content="#eef2ec" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Scribe" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <script
          id="pwa-registration"
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                navigator.serviceWorker.register('/sw.js', { scope: '/' })
                  .then(() => console.log('[Scribe] SW registered'))
                  .catch((err) => console.warn('[Scribe] SW registration failed:', err));
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
