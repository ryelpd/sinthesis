import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { MotionProvider } from "@/components/motion";
import { AppShell } from "@/components/Sidebar";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const serif = Source_Serif_4({ variable: "--font-serif", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-jbmono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Sinthesis — Penulisan Skripsi & Tesis Berbasis Sumber",
  description: "Lingkungan penulisan karya ilmiah dengan kutipan yang dapat dilacak, asisten riset, penemuan makalah, cek kemiripan, dan penerjemah akademik.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className={`${inter.variable} ${serif.variable} ${mono.variable} antialiased`}>
        <MotionProvider>
          <AppShell>{children}</AppShell>
        </MotionProvider>
      </body>
    </html>
  );
}
