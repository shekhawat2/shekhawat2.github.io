import type { Metadata, Viewport } from "next";
import "./globals.css";

import Footer from "../components/Footer";
import Navbar from "../components/Navbar";
import GestureLayout from "../components/GestureLayout";
import ClientPageProvider from "../components/ClientPageProvider";
import ScrollReveal from "../components/ScrollReveal";
import MotionInteractions from "../components/MotionInteractions";
import { getAllPageTimestamps } from "@/lib/timestamps";

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Also supported but less commonly used
  // interactiveWidget: 'resizes-visual',
}

export const metadata: Metadata = {
  title: "RajNiyam — Rajasthan Accounts & Rules",
  description: "A considered reference for Rajasthan service rules, accounts guidance, rates and practical calculators.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const timestamps: Record<string, string> = getAllPageTimestamps();

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try { const root = document.documentElement; const media = matchMedia('(prefers-color-scheme: dark)'); const preference = () => { try { return localStorage.getItem('site-theme'); } catch { return null; } }; const apply = () => { const saved = preference(); root.classList.toggle('dark', saved ? saved === 'dark' : media.matches); }; apply(); media.addEventListener('change', () => { if (!preference()) apply(); }); } catch {}` }} />
        <link rel="preload" href="/anand.svg" as="image" />
        <link rel="preload" href="/shekhawat.svg" as="image" />
      </head>
      <body className="antialiased">
        <ClientPageProvider timestamps={timestamps}>
          <div className="flex flex-col min-h-screen">
            <Navbar />
            <div className="flex-1 overflow-x-hidden overflow-y-auto" style={{ paddingBottom: 'var(--site-footer-height, 56px)' }}>
              <div className="site-content w-full px-2">
                <div className="mx-auto w-full max-w-7xl">
                  <ScrollReveal />
                  <MotionInteractions />
                  <GestureLayout>{children}</GestureLayout>
                </div>
              </div>
            </div>
            <Footer />
          </div>
        </ClientPageProvider>
      </body>
    </html>
  );
}
