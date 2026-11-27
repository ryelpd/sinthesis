"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookMarked, FileCheck2, FileText, Languages, PenLine } from "lucide-react";

const NAV = [
  { href: "/", label: "Dokumen", icon: FileText },
  { href: "/pustaka", label: "Pustaka", icon: BookMarked },
  { href: "/cek", label: "Cek Kemiripan", icon: FileCheck2 },
  { href: "/terjemah", label: "Terjemah", icon: Languages },
];

export default function AppHeader() {
  const path = usePathname();
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="flex size-7 items-center justify-center rounded-md bg-accent text-accent-ink">
            <PenLine className="size-4" />
          </span>
          Sinthesis
        </Link>
        <nav className="flex gap-1">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <Link key={href} href={href} className={`btn-ghost ${active ? "bg-surface-2 text-text" : ""}`}>
                <Icon className="size-4" />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
