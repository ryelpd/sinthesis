"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookMarked, FileCheck2, FileText, Languages, Newspaper, PenLine } from "lucide-react";
import { motion, spring } from "@/components/motion";

const NAV = [
  { href: "/", label: "Dokumen", icon: FileText },
  { href: "/pustaka", label: "Pustaka", icon: BookMarked },
  { href: "/cek", label: "Cek Kemiripan", icon: FileCheck2 },
  { href: "/jurnal", label: "Jurnal", icon: Newspaper },
  { href: "/terjemah", label: "Terjemah", icon: Languages },
];

export default function AppHeader() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-2.5">
        <Link href="/" className="group flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <motion.span
            className="flex size-7 items-center justify-center rounded-lg bg-accent text-accent-ink shadow-sm"
            whileHover={{ rotate: -8, scale: 1.06 }}
            transition={spring}
          >
            <PenLine className="size-4" />
          </motion.span>
          Sinthesis
        </Link>
        <nav className="flex gap-0.5">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors ${
                  active ? "font-medium text-accent" : "text-muted hover:text-text"
                }`}
              >
                {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-lg bg-accent-soft" transition={spring} />}
                <Icon className="relative size-4" />
                <span className="relative hidden sm:inline">{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
