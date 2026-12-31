import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ArchiveProvider } from "@/context/ArchiveContext";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "pop-culture",
  description: "pop-culture",
  appleWebApp: {
    capable: true,
    title: "pop-culture",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#eae1c9",
  viewportFit: "cover",
};

const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@500;600;700;800&family=DM+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&family=Unbounded:wght@700;800;900&display=swap";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="stylesheet" href={GOOGLE_FONTS_URL} />
      </head>
      <body className="min-h-screen bg-[#eae1c9] text-[#342821] antialiased">
        <ArchiveProvider>
          <AppShell>{children}</AppShell>
        </ArchiveProvider>
      </body>
    </html>
  );
}
