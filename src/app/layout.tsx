import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://assaymarkets.vercel.app"),
  title: {
    default: "Assay — Prediction Market Pre-Trade Clearing & Forensics",
    template: "%s · Assay",
  },
  description:
    "Verify Polymarket–Kalshi spreads, walk live dual-venue L2 order books, deduct exact quadratic fees, audit whale copyability, and stress-test open Polymarket positions before capital enters. Built with the CoinStats API.",
  applicationName: "Assay",
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    url: "https://assaymarkets.vercel.app",
    siteName: "Assay",
    title: "Assay — Prediction Market Pre-Trade Clearing & Forensics",
    description:
      "Dual-venue Polymarket + Kalshi L2 order-book walks, exact quadratic fee math, settlement parity diffs, whale copyability forensics, and portfolio exit-liquidity audits powered by CoinStats API.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Assay — Verify the spread before capital enters (Built with CoinStats API)",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Assay — Verify the Spread Before Capital Enters",
    description:
      "Pre-trade clearing, dual-venue L2 CLOB auditing, whale copyability forensics, and portfolio exit-liquidity stress testing powered by 18 live CoinStats API endpoints.",
    images: ["/og-image.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F3F4F0" },
    { media: "(prefers-color-scheme: dark)", color: "#0A0D12" },
  ],
};

// Blocking inline script prevents any light/dark theme flash prior to React hydration
const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('assay-theme');var m=window.matchMedia('(prefers-color-scheme: dark)').matches;var t=(s==='dark'||s==='light')?s:(m?'dark':'light');document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Castoro&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
