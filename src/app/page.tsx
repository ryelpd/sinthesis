"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  BookMarked,
  Check,
  FileCheck2,
  FilePlus2,
  FileText,
  GraduationCap,
  Languages,
  Library,
  Loader2,
  Newspaper,
  Quote,
  ScrollText,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { AnimatePresence, AnimatedNumber, FadeIn, Modal, Stagger, StaggerItem, ease, motion, spring } from "@/components/motion";
import { NEW_DOC_EVENT } from "@/components/Sidebar";
import { api } from "@/lib/client";
import { readRecord, statusOf, type CheckRecord } from "@/lib/checks";
import type { DocMeta, Paper } from "@/lib/types";

const KINDS = [
  { id: "skripsi", label: "Skripsi", tag: "S1", desc: "BAB I–V: Pendahuluan, Tinjauan Pustaka, Metode, Hasil & Pembahasan, Kesimpulan", icon: GraduationCap },
  { id: "tesis", label: "Tesis", tag: "S2", desc: "Kajian pustaka sistematis, celah penelitian, kebaruan, implikasi teoretis", icon: ScrollText },
  { id: "review", label: "Tinjauan Literatur", desc: "Struktur tematik untuk literature review mandiri", icon: Library },
  { id: "artikel", label: "Artikel Jurnal", desc: "IMRaD: Abstrak, Pendahuluan, Metode, Hasil, Pembahasan", icon: FileText },
  { id: "kosong", label: "Kosong", desc: "Mulai dari halaman kosong tanpa struktur bab", icon: FilePlus2 },
];
const kindOf = (id: string) => KINDS.find((k) => k.id === id) ?? KINDS[4];

const SHORTCUTS = [
  { href: "/pustaka", icon: Upload, title: "Unggah PDF & impor Zotero", desc: "Bangun pustaka yang menjadi satu-satunya dasar tulisan AI." },
  { href: "/jurnal", icon: Newspaper, title: "Jelajahi jurnal terbuka", desc: "Artikel Akses Terbuka terbaru, langsung bisa dibaca dan dikutip." },
  { href: "/cek", icon: FileCheck2, title: "Cek kemiripan", desc: "Uji tiap dokumen sebelum dikumpulkan atau dipublikasikan." },
  { href: "/terjemah", icon: Languages, title: "Terjemah akademik", desc: "Abstrak ke bahasa Inggris dengan glosarium istilah Anda." },
];

function greeting() {
  const h = new Date().getHours();
  return h < 11 ? "Selamat pagi" : h < 15 ? "Selamat siang" : h < 19 ? "Selamat sore" : "Selamat malam";
}

const rtf = new Intl.RelativeTimeFormat("id", { numeric: "auto" });
function ago(t: number) {
  const s = (t - Date.now()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [u, n] of units) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), u);
  return "baru saja";
}

export default function Home() {
  const router = useRouter();
  const [docs, setDocs] = useState<DocMeta[] | null>(null);
  const [paperCount, setPaperCount] = useState<number | null>(null);
  const [records, setRecords] = useState<Record<string, CheckRecord | null>>({});
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("skripsi");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [columns, setColumns] = useState<1 | 2>(2);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [hello, setHello] = useState("Selamat datang");
  const titleRef = useRef<HTMLInputElement>(null);

  // The rail's "+" button (or a link to /#mulai) opens the "new document" dialog.
  useEffect(() => {
    const open = () => {
      if (window.location.hash === "#mulai") history.replaceState(null, "", window.location.pathname);
      setPicking(true);
    };
    const onHash = () => window.location.hash === "#mulai" && open();
    onHash();
    window.addEventListener("hashchange", onHash);
    window.addEventListener(NEW_DOC_EVENT, open);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener(NEW_DOC_EVENT, open);
    };
  }, []);

  const load = () =>
    api<{ docs: DocMeta[] }>("/api/docs").then((r) => {
      setDocs(r.docs);
      setRecords(Object.fromEntries(r.docs.map((d) => [d.id, readRecord(d.id)])));
    });
  useEffect(() => {
    load();
    api<{ papers: Paper[] }>("/api/papers").then((r) => setPaperCount(r.papers.length));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- greeting depends on the viewer's clock, so set it after hydration
    setHello(greeting());
  }, []);

  async function create() {
    setBusy(true);
    const { id } = await api<{ id: string }>("/api/docs", { json: { title, kind, columns: kind === "artikel" ? columns : 1 } });
    router.push(`/doc/${id}`);
  }

  async function remove(d: DocMeta) {
    if (!confirm(`Hapus dokumen "${d.title}"? Tindakan ini tidak dapat dibatalkan.`)) return;
    await api(`/api/docs/${d.id}`, { method: "DELETE" });
    load();
  }

  const totalWords = docs?.reduce((n, d) => n + d.words, 0) ?? 0;
  const ready = docs?.filter((d) => statusOf(d, records[d.id] ?? null).label === "Siap publikasi").length ?? 0;
  const shown = useMemo(
    () =>
      (docs ?? []).filter(
        (d) => (filter === "all" || d.kind === filter) && (!query || `${d.title} ${d.excerpt ?? ""}`.toLowerCase().includes(query.toLowerCase())),
      ),
    [docs, filter, query],
  );
  const kindsInUse = KINDS.filter((k) => docs?.some((d) => d.kind === k.id));

  const steps = [
    { done: (docs?.length ?? 0) > 0, label: "Buat dokumen skripsi/tesis", href: "#mulai" },
    { done: (paperCount ?? 0) >= 5, label: "Kumpulkan minimal 5 sumber di pustaka", href: "/pustaka" },
    { done: (docs ?? []).some((d) => (d.citations ?? 0) > 0), label: "Sisipkan sitasi yang dapat dilacak", href: docs?.[0] ? `/doc/${docs[0].id}` : "#mulai" },
    { done: (docs ?? []).some((d) => d.words >= 1000), label: "Tulis 1.000 kata pertama", href: docs?.[0] ? `/doc/${docs[0].id}` : "#mulai" },
    { done: Object.values(records).some(Boolean), label: "Cek kemiripan sebelum dikumpulkan", href: "/cek" },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div className="min-h-screen">

      {/* ---------------- Hero ---------------- */}
      <section className="relative overflow-hidden border-b border-border">
        <div className="hero-grid pointer-events-none absolute inset-0" />

        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-12 lg:grid-cols-[1.15fr_0.85fr]">
          <div id="mulai">
            <FadeIn className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface/80 px-3 py-1 text-xs text-text-2 backdrop-blur">
              <span className="relative flex size-2">
                <span className="absolute inset-0 animate-ping rounded-full bg-success opacity-60" />
                <span className="relative size-2 rounded-full bg-success" />
              </span>
              {hello} — setiap klaim tertaut ke halaman & paragraf sumbernya
            </FadeIn>
            <FadeIn delay={0.05}>
              <h1 className="text-[2.6rem] font-medium leading-[1.05] tracking-[-0.035em] sm:text-[3.4rem]">
                Tulis skripsi yang{" "}
                <span className="text-accent">bisa dibuktikan</span>, kalimat demi kalimat.
              </h1>
            </FadeIn>
            <FadeIn delay={0.1}>
              <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-text-2">
                AI menulis hanya dari makalah yang Anda kurasi. Klik sitasi mana pun untuk melihat paragraf aslinya di PDF.
              </p>
            </FadeIn>

            {/* Quick-start composer */}
            <FadeIn delay={0.16} className="pop mt-7 p-2">
              <div className="flex items-center gap-2">
                <Sparkles className="ml-2 size-5 shrink-0 text-accent" />
                <input
                  ref={titleRef}
                  className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] outline-none placeholder:text-ghost"
                  placeholder="Judul penelitian Anda, mis. Pengaruh Pembelajaran Daring terhadap Motivasi Belajar"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && setPicking(true)}
                />
                <motion.button className="btn-primary rounded-xl px-4 py-2.5" whileTap={{ scale: 0.96 }} onClick={() => setPicking(true)}>
                  <ArrowRight className="size-4" />
                  <span className="hidden sm:inline">Mulai menulis</span>
                </motion.button>
              </div>
            </FadeIn>
          </div>

          <CitationDemo />
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-4 py-10">
        {/* ---------------- Stats ---------------- */}
        <Stagger as="section" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { icon: FileText, label: "Dokumen", value: docs?.length },
            { icon: ScrollText, label: "Kata ditulis", value: docs ? totalWords : undefined },
            { icon: BookMarked, label: "Sumber di pustaka", value: paperCount ?? undefined },
            { icon: FileCheck2, label: "Siap dikumpulkan", value: docs ? ready : undefined },
          ].map((s) => (
            <StaggerItem as="div" key={s.label} className="card flex items-center gap-3 p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <s.icon className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-2xl font-semibold tabular-nums tracking-tight">
                  {s.value === undefined ? <span className="shimmer inline-block h-6 w-10 rounded" /> : <AnimatedNumber value={s.value} decimals={0} />}
                </span>
                <span className="block truncate text-xs text-muted">{s.label}</span>
              </span>
            </StaggerItem>
          ))}
        </Stagger>

        <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_300px]">
          {/* ---------------- Documents ---------------- */}
          <section className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <h2 className="mr-auto text-xl font-medium tracking-tight">Lanjutkan menulis</h2>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ghost" />
                <input className="input w-52 py-1.5 pl-8" placeholder="Cari dokumen…" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
            </div>
            {kindsInUse.length > 1 && (
              <div className="mb-4 flex flex-wrap gap-1">
                {[{ id: "all", label: "Semua" }, ...kindsInUse].map((k) => (
                  <button
                    key={k.id}
                    onClick={() => setFilter(k.id)}
                    className={`relative rounded-full px-3 py-1 text-xs transition-colors ${filter === k.id ? "font-medium text-accent-ink" : "text-muted hover:text-text"}`}
                  >
                    {filter === k.id && <motion.span layoutId="doc-filter" className="absolute inset-0 rounded-full bg-accent" transition={spring} />}
                    <span className="relative">{k.label}</span>
                  </button>
                ))}
              </div>
            )}

            {docs === null ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="card h-44 p-4">
                    <div className="shimmer mb-3 h-3 w-20 rounded" />
                    <div className="shimmer mb-2 h-4 w-4/5 rounded" />
                    <div className="shimmer h-12 rounded" />
                  </div>
                ))}
              </div>
            ) : docs.length === 0 ? (
              <FadeIn className="rounded-2xl border border-dashed border-border-strong bg-surface p-10 text-center">
                <motion.div
                  className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent"
                  initial={{ scale: 0.6, rotate: -12 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={spring}
                >
                  <GraduationCap className="size-6" />
                </motion.div>
                <p className="text-text-2">Belum ada dokumen. Ketik judul penelitian Anda di atas untuk mulai.</p>
              </FadeIn>
            ) : (
              <motion.ul layout className="grid gap-3 sm:grid-cols-2">
                <AnimatePresence mode="popLayout">
                  {shown.map((d, i) => (
                    <DocCard key={d.id} d={d} rec={records[d.id] ?? null} featured={i === 0 && filter === "all" && !query} onRemove={() => remove(d)} />
                  ))}
                </AnimatePresence>
                {!shown.length && <li className="col-span-full py-8 text-center text-sm text-muted">Tidak ada dokumen yang cocok.</li>}
              </motion.ul>
            )}
          </section>

          {/* ---------------- Sidebar: progress + shortcuts ---------------- */}
          <aside className="space-y-4">
            <FadeIn delay={0.1} className="card p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold tracking-tight">Menuju naskah siap sidang</h3>
                <span className="text-xs tabular-nums text-muted">
                  {doneCount}/{steps.length}
                </span>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2">
                <motion.div
                  className="h-full rounded-full bg-accent"
                  initial={{ width: 0 }}
                  animate={{ width: `${(doneCount / steps.length) * 100}%` }}
                  transition={{ duration: 0.9, ease }}
                />
              </div>
              <ul className="mt-4 space-y-1">
                {steps.map((s) => (
                  <li key={s.label}>
                    <Link href={s.href} className="group flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-sm transition-colors hover:bg-surface-2">
                      <span
                        className={`flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          s.done ? "border-success bg-success text-white" : "border-border-strong text-transparent group-hover:border-accent"
                        }`}
                      >
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                      <span className={s.done ? "text-muted line-through decoration-border-strong" : "text-text-2"}>{s.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </FadeIn>

            <Stagger as="div" className="grid gap-2">
              {SHORTCUTS.map((s) => (
                <StaggerItem as="div" key={s.href}>
                  <Link href={s.href} className="group card flex items-start gap-3 p-3.5 transition-colors hover:border-accent/40">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-text-2 transition-colors group-hover:bg-accent group-hover:text-accent-ink">
                      <s.icon className="size-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1 text-sm font-medium">
                        {s.title}
                        <ArrowUpRight className="size-3.5 text-ghost transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent" />
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted">{s.desc}</span>
                    </span>
                  </Link>
                </StaggerItem>
              ))}
            </Stagger>
          </aside>
        </div>
      </main>

      {/* ---------------- New document dialog ---------------- */}
      <Modal open={picking} onClose={() => !busy && setPicking(false)} className="pop w-full max-w-xl p-6">
        <div className="mb-1 flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <FilePlus2 className="size-4" />
          </span>
          <h2 className="text-xl font-medium tracking-tight">Dokumen baru</h2>
        </div>
        <p className="mb-4 text-sm text-muted">Pilih templat; Anda bisa mengubah struktur kapan saja.</p>
        <input
          autoFocus
          className="input mb-4 py-2"
          placeholder="Judul, mis. Pengaruh Pembelajaran Daring terhadap Motivasi Belajar Siswa SMA"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !busy && create()}
        />
        <div role="radiogroup" aria-label="Jenis dokumen" className="grid gap-2 sm:grid-cols-2">
          {KINDS.map((k, i) => (
            <motion.button
              key={k.id}
              role="radio"
              aria-checked={kind === k.id}
              onClick={() => setKind(k.id)}
              onDoubleClick={() => !busy && create()}
              className={`relative flex gap-3 rounded-xl border p-3 text-left transition-colors ${
                kind === k.id ? "border-accent" : "border-border hover:bg-surface-2"
              } ${k.id === "kosong" ? "sm:col-span-2" : ""}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.04 * i, duration: 0.25, ease }}
            >
              {kind === k.id && <motion.span layoutId="kind-pick" className="absolute inset-0 rounded-[11px] bg-accent-soft" transition={spring} />}
              <span
                className={`relative flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                  kind === k.id ? "bg-accent text-white" : "bg-surface-2 text-text-2"
                }`}
              >
                <k.icon className="size-4" />
              </span>
              <span className="relative min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  {k.label}
                  {k.tag && <span className="rounded bg-surface px-1.5 py-px text-[10px] font-medium text-muted ring-1 ring-border">{k.tag}</span>}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">{k.desc}</span>
              </span>
              {kind === k.id && (
                <motion.span
                  className="absolute right-2.5 top-2.5 flex size-4 items-center justify-center rounded-full bg-accent text-white"
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={spring}
                >
                  <Check className="size-3" strokeWidth={3} />
                </motion.span>
              )}
            </motion.button>
          ))}
        </div>
        <AnimatePresence initial={false}>
          {kind === "artikel" && (
            <motion.div
              key="layout"
              className="overflow-hidden"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25, ease }}
            >
              <div className="pt-4">
                <div className="eyebrow mb-2">Format jurnal</div>
                <ColumnPicker value={columns} onChange={setColumns} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn" disabled={busy} onClick={() => setPicking(false)}>
            Batal
          </button>
          <motion.button className="btn-primary" whileTap={{ scale: 0.96 }} disabled={busy} onClick={create}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />} Buat dokumen
          </motion.button>
        </div>
      </Modal>
    </div>
  );
}

function DocCard({ d, rec, featured, onRemove }: { d: DocMeta; rec: CheckRecord | null; featured: boolean; onRemove: () => void }) {
  const k = kindOf(d.kind);
  const st = statusOf(d, rec);
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.3, ease }}
      className={`group relative ${featured ? "sm:col-span-2" : ""}`}
    >
      <motion.div whileHover={{ y: -3 }} transition={spring} className="card relative h-full overflow-hidden transition-colors hover:border-accent/40">
        <Link href={`/doc/${d.id}`} className={`flex h-full ${featured ? "flex-col sm:flex-row" : "flex-col"}`}>
          {/* Paper-page thumbnail */}
          <div className={`relative shrink-0 overflow-hidden bg-surface-2 ${featured ? "h-36 sm:h-auto sm:w-56" : "h-24"}`}>
            <div className="absolute inset-x-6 top-4 bottom-0 rounded-t-md border border-border bg-surface px-3 pt-3 shadow-sm transition-transform duration-300 group-hover:-translate-y-1">
              <div className="mx-auto mb-2 h-1.5 w-2/3 rounded bg-text/70" />
              {[90, 100, 80, 95, 70, 85].slice(0, featured ? 6 : 3).map((w, i) => (
                <div key={i} className="mb-1.5 h-1 rounded bg-border-strong" style={{ width: `${w}%` }} />
              ))}
              {(d.citations ?? 0) > 0 && <div className="mt-1 inline-block h-1.5 w-8 rounded bg-accent/50" />}
            </div>
          </div>
          <div className="flex min-w-0 flex-1 flex-col p-4">
            <div className="mb-1.5 flex items-center gap-1.5">
              <span className="eyebrow inline-flex items-center gap-1">
                <k.icon className="size-3" /> {k.label}
              </span>
              {featured && <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">Terakhir diedit</span>}
            </div>
            <div className={`font-semibold leading-snug tracking-tight ${featured ? "text-lg" : ""}`}>{d.title}</div>
            {d.excerpt ? (
              <p className={`mt-1.5 font-serif text-[13px] leading-relaxed text-muted ${featured ? "line-clamp-3" : "line-clamp-2"}`}>{d.excerpt}</p>
            ) : (
              <p className="mt-1.5 text-[13px] italic text-ghost">Belum ada isi.</p>
            )}
            <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-3 text-[11px] text-muted">
              <span>{d.words.toLocaleString("id-ID")} kata</span>
              <span>·</span>
              <span className="inline-flex items-center gap-0.5">
                <Quote className="size-3" /> {d.citations ?? 0}
              </span>
              <span>·</span>
              <span>{d.style.toUpperCase()}</span>
              <span>·</span>
              <span>{ago(d.updatedAt)}</span>
              <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${st.cls}`}>
                <st.icon className="size-3" /> {st.label}
              </span>
            </div>
          </div>
        </Link>
      </motion.div>
      <button
        className="btn-ghost absolute right-2 top-2 z-10 bg-surface/80 opacity-0 backdrop-blur transition-opacity hover:text-danger group-hover:opacity-100"
        onClick={onRemove}
        title="Hapus"
      >
        <Trash2 className="size-4" />
      </button>
    </motion.li>
  );
}

/** Looping illustration of a traceable citation: sentence → citation → highlighted source paragraph. */
function CitationDemo() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % 3), 2600);
    return () => clearInterval(t);
  }, []);
  return (
    <FadeIn delay={0.2} className="relative hidden h-[340px] lg:block">
      <motion.div
        className="pop absolute left-0 top-6 w-[88%] p-5"
        animate={{ y: [0, -6, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
      >
        <div className="mb-3 flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-[#ee6a5f]" />
          <span className="size-2.5 rounded-full bg-[#f5bd4f]" />
          <span className="size-2.5 rounded-full bg-[#61c454]" />
          <span className="ml-2 text-[11px] text-muted">BAB II · Tinjauan Pustaka</span>
        </div>
        <p className="font-serif text-[15px] leading-relaxed text-text-2">
          Pembelajaran daring meningkatkan kemandirian belajar, namun motivasi intrinsik siswa cenderung menurun tanpa interaksi sinkron{" "}
          <motion.span
            className="cite-node inline-block"
            animate={step >= 1 ? { backgroundColor: "var(--hl)", scale: [1, 1.08, 1] } : { backgroundColor: "var(--cite-soft)", scale: 1 }}
            transition={{ duration: 0.4 }}
          >
            (Hidayat dkk., 2023)
          </motion.span>
          .
        </p>
        <AnimatePresence>
          {step === 0 && (
            <motion.div
              key="ghost"
              className="mt-2 font-serif text-[15px] leading-relaxed text-ghost"
              initial={{ opacity: 0, filter: "blur(3px)" }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0 }}
            >
              Temuan serupa dilaporkan pada jenjang SMA… <span className="ghost-hint">Tab ↹ terima</span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      <AnimatePresence>
        {step >= 1 && (
          <motion.div
            key="source"
            className="pop absolute bottom-2 right-0 w-[78%] p-4"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={spring}
          >
            <div className="mb-2 flex items-center gap-2 text-[11px]">
              <FileText className="size-3.5 text-accent" />
              <span className="font-medium text-text">Hidayat dkk. (2023).pdf</span>
              <span className="ml-auto rounded bg-accent-soft px-1.5 py-0.5 font-medium text-accent">hal. 7 · ¶3</span>
            </div>
            <div className="space-y-1.5">
              <div className="h-1.5 w-full rounded bg-border" />
              <motion.div
                className="rounded px-1.5 py-1 font-serif text-xs leading-relaxed text-text-2"
                animate={{ backgroundColor: step === 2 ? "var(--hl)" : "rgba(0,0,0,0)" }}
                transition={{ duration: 0.5 }}
              >
                “…kemandirian meningkat, tetapi motivasi intrinsik turun signifikan pada kelas tanpa sesi sinkron.”
              </motion.div>
              <div className="h-1.5 w-4/5 rounded bg-border" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </FadeIn>
  );
}

const LAYOUTS: { value: 1 | 2; label: string; desc: string }[] = [
  { value: 1, label: "1 kolom", desc: "Satu kolom penuh, cocok untuk naskah submit" },
  { value: 2, label: "2 kolom", desc: "Abstrak selebar halaman, isi dua kolom seperti terbitan" },
];

/** 1- vs 2-column journal layout choice, each with a miniature page preview. */
function ColumnPicker({ value, onChange }: { value: 1 | 2; onChange: (v: 1 | 2) => void }) {
  return (
    <div role="radiogroup" aria-label="Format jurnal" className="grid grid-cols-2 gap-2">
      {LAYOUTS.map((l) => {
        const on = value === l.value;
        return (
          <button
            key={l.value}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(l.value)}
            className={`relative flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${on ? "border-accent" : "border-border hover:bg-surface-2"}`}
          >
            {on && <motion.span layoutId="layout-pick" className="absolute inset-0 rounded-[11px] bg-accent-soft" transition={spring} />}
            <PageThumb columns={l.value} active={on} />
            <span className="relative min-w-0">
              <span className="block text-sm font-medium">{l.label}</span>
              <span className="mt-0.5 block text-[11px] leading-snug text-muted">{l.desc}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function PageThumb({ columns, active }: { columns: 1 | 2; active: boolean }) {
  const line = active ? "bg-accent/45" : "bg-border-strong";
  const lines = (n: number, key: string) =>
    Array.from({ length: n }, (_, i) => <span key={`${key}${i}`} className={`block h-[2px] rounded-full ${line}`} style={{ width: i === n - 1 ? "65%" : "100%" }} />);
  return (
    <span className={`relative flex h-[52px] w-[40px] shrink-0 flex-col gap-[3px] rounded-[4px] border bg-surface p-[5px] transition-colors ${active ? "border-accent/50" : "border-border"}`}>
      <span className={`mx-auto mb-[2px] block h-[3px] w-3/4 rounded-full ${active ? "bg-accent" : "bg-muted/60"}`} />
      {lines(2, "a")}
      {columns === 1 ? (
        <span className="mt-[2px] flex flex-col gap-[3px]">{lines(5, "b")}</span>
      ) : (
        <span className="mt-[2px] grid grid-cols-2 gap-x-[3px]">
          <span className="flex flex-col gap-[3px]">{lines(5, "l")}</span>
          <span className="flex flex-col gap-[3px]">{lines(5, "r")}</span>
        </span>
      )}
    </span>
  );
}
