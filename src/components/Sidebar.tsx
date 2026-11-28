"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookMarked, FileCheck2, FileText, Languages, Newspaper, PenLine, Plus } from "lucide-react";
import { AnimatePresence, motion, spring } from "@/components/motion";

const NAV = [
  { href: "/", label: "Dokumen", icon: FileText },
  { href: "/pustaka", label: "Pustaka", icon: BookMarked },
  { href: "/cek", label: "Cek Kemiripan", icon: FileCheck2 },
  { href: "/jurnal", label: "Jurnal", icon: Newspaper },
  { href: "/terjemah", label: "Terjemah", icon: Languages },
];

/** Event the home page listens for to focus its "new document" composer. */
export const NEW_DOC_EVENT = "sinthesis:new-doc";

/**
 * Wraps every page with the left navigation rail. The document editor keeps the
 * full width (it has its own top bar with a back button), so the rail is hidden there.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const editor = path.startsWith("/doc/");
  if (editor) return <>{children}</>;
  return (
    <>
      <Sidebar path={path} />
      <div className="pl-[76px]">{children}</div>
    </>
  );
}

function Sidebar({ path }: { path: string }) {
  const router = useRouter();
  const newDoc = () => {
    if (path === "/") window.dispatchEvent(new Event(NEW_DOC_EVENT));
    else router.push("/#mulai");
  };

  return (
    <nav aria-label="Navigasi utama" className="no-print fixed inset-y-0 left-0 z-40 flex items-center">
      <motion.div
        className="rail relative flex w-[64px] flex-col items-center gap-2 rounded-r-[28px] py-4"
        initial={{ x: -72 }}
        animate={{ x: 0 }}
        transition={spring}
      >
        <Link href="/" aria-label="Sinthesis — beranda" className="mb-2">
          <motion.span
            className="flex size-10 items-center justify-center rounded-[14px] bg-accent text-white shadow-[0_4px_12px_-4px_rgba(50,61,214,0.55)]"
            whileHover={{ rotate: -8, scale: 1.06 }}
            transition={spring}
          >
            <PenLine className="size-5" />
          </motion.span>
        </Link>

        {NAV.map((n) => {
          const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
          return (
            <RailItem key={n.href} label={n.label}>
              <Link
                href={n.href}
                aria-label={n.label}
                aria-current={active ? "page" : undefined}
                className={`relative flex size-11 items-center justify-center rounded-[16px] transition-colors ${
                  active ? "text-accent" : "text-muted hover:bg-surface-2 hover:text-text"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="rail-active"
                    className="absolute inset-0 rounded-[16px] bg-accent-soft"
                    transition={spring}
                  />
                )}
                <motion.span className="relative" whileHover={{ scale: 1.12 }} whileTap={{ scale: 0.9 }}>
                  <n.icon className="size-5" />
                </motion.span>
              </Link>
            </RailItem>
          );
        })}

        <span className="my-1 h-px w-7 bg-border" />
        <RailItem label="Dokumen baru">
          <motion.button
            onClick={newDoc}
            aria-label="Dokumen baru"
            className="flex size-11 items-center justify-center rounded-[16px] border border-dashed border-border-strong text-muted transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent"
            whileHover={{ rotate: 90 }}
            whileTap={{ scale: 0.9 }}
            transition={spring}
          >
            <Plus className="size-5" />
          </motion.button>
        </RailItem>
      </motion.div>
    </nav>
  );
}

/** Rail button with a tooltip label that slides out to the right on hover/focus. */
function RailItem({ label, children }: { label: string; children: ReactNode }) {
  const [show, setShow] = useState(false);
  return (
    <div
      className="relative"
      onMouseEnter={() => setShow(true)}
      onMouseLeave={() => setShow(false)}
      onFocus={() => setShow(true)}
      onBlur={() => setShow(false)}
    >
      {children}
      <AnimatePresence>
        {show && (
          <motion.span
            role="tooltip"
            className="pointer-events-none absolute left-[calc(100%+14px)] top-1/2 z-50 whitespace-nowrap rounded-lg bg-[#101828] px-2.5 py-1 text-xs font-medium text-white shadow-lg"
            initial={{ opacity: 0, x: -6, y: "-50%" }}
            animate={{ opacity: 1, x: 0, y: "-50%" }}
            exit={{ opacity: 0, x: -4, y: "-50%" }}
            transition={{ duration: 0.15 }}
          >
            {label}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
