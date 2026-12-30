import type { Metadata } from "next";
import { Bricolage_Grotesque, DM_Sans, IBM_Plex_Mono, Unbounded } from "next/font/google";
import "./globals.css";
import { ArchiveProvider } from "@/context/ArchiveContext";
import { AppShell } from "@/components/AppShell";

const unbounded = Unbounded({
  subsets: ["latin"],
  weight: ["700", "800", "900"],
  variable: "--font-unbounded",
  display: "swap",
});

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-bricolage",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-dm-sans",
  display: "swap",
});

const ibmMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "pop-culture",
  description: "pop-culture",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${unbounded.variable} ${bricolage.variable} ${dmSans.variable} ${ibmMono.variable}`}
    >
      <body className="min-h-screen bg-[#eae1c9] text-[#342821] antialiased">
        <ArchiveProvider>
          <AppShell>{children}</AppShell>
        </ArchiveProvider>
      </body>
    </html>
  );
}
