"use client";
import { useCallback, useEffect, useState } from "react";
import { BookOpen, Check, ExternalLink, FileText, Loader2, Lock, Plus, Search, Unlock, X } from "lucide-react";
import AppHeader from "@/components/AppHeader";
import SourceViewer from "@/components/SourceViewer";
import { AnimatePresence, FadeIn, Stagger, StaggerItem, motion, spring } from "@/components/motion";
import { api, openSource } from "@/lib/client";
import type { Paper } from "@/lib/types";

type Work = {
  id: string;
  title: string;
  authors: string;
  year: number | null;
  date: string | null;
  venue: string | null;
  doi: string | null;
  citedBy: number;
  isOa: boolean;
  oaUrl: string | null;
  pdfUrl: string | null;
  abstract: string | null;
  inLibrary: boolean;
};

const TOPICS = [
  { id: "", label: "semua" },
  { id: "pendidikan", label: "didik" },
  { id: "kesehatan", label: "sehat" },
  { id: "teknik", label: "teknik" },
  { id: "ekonomi", label: "ekon" },
  { id: "hukum", label: "hukum" },
  { id: "pertanian", label: "tani" },
  { id: "komputer", label: "komp" },
];

const clean = (s: string | null) => (s ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

export default function JurnalPage() {
  const [input, setInput] = useState("");
  const [topic, setTopic] = useState("");
  const [indonesia, setIndonesia] = useState(true);
  const [feed, setFeed] = useState<{ results: Work[]; total: number; page: number } | null>(null);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [lookup, setLookup] = useState<{ q: string; match: Work | null; results: Work[]; total?: number } | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [added, setAdded] = useState<Record<string, "adding" | "fetching" | Paper>>({});

  const loadFeed = useCallback(async (page: number, t: string, id: boolean) => {
    setFeedLoading(true);
    setFeedError(null);
    try {
      const r = await api<{ results: Work[]; total: number }>(`/api/jurnal?feed=1&page=${page}&id=${id ? 1 : 0}&topic=${encodeURIComponent(t)}`);
      setFeed((f) => ({ results: page === 1 || !f ? r.results : [...f.results, ...r.results], total: r.total, page }));
    } catch (e) {
      setFeedError(e instanceof Error ? e.message : String(e));
    } finally {
      setFeedLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- (re)load the feed when the filters change
    loadFeed(1, topic, indonesia);
  }, [topic, indonesia, loadFeed]);

  async function open() {
    const q = input.trim();
    if (!q) return;
    setLookupLoading(true);
    setLookupError(null);
    try {
      const r = await api<{ match: Work | null; results: Work[]; total?: number }>(`/api/jurnal?q=${encodeURIComponent(q)}`);
      setLookup({ q, ...r });
    } catch (e) {
      setLookup(null);
      setLookupError(e instanceof Error ? e.message : String(e));
    } finally {
      setLookupLoading(false);
    }
  }

  async function addToLibrary(w: Work, thenOpen = false) {
    setAdded((a) => ({ ...a, [w.id]: "adding" }));
    try {
      let { paper } = await api<{ paper: Paper }>("/api/papers", { json: { openalexId: w.id } });
      if (thenOpen) {
        // The OA PDF downloads in the background; wait for it (up to ~45 s) so the viewer opens on the full text.
        setAdded((a) => ({ ...a, [w.id]: "fetching" }));
        for (let i = 0; i < 30 && paper.status === "processing"; i++) {
          await new Promise((r) => setTimeout(r, 1500));
          paper = (await api<{ paper: Paper }>(`/api/papers/${paper.id}`)).paper;
        }
      }
      setAdded((a) => ({ ...a, [w.id]: paper }));
      if (thenOpen) openSource({ paperId: paper.id });
    } catch {
      setAdded((a) => {
        const n = { ...a };
        delete n[w.id];
        return n;
      });
    }
  }

  const actions = (w: Work, big = false) => {
    const state = added[w.id];
    const busy = state === "adding" || state === "fetching";
    const inLib = w.inLibrary || (state && !busy);
    const size = big ? "" : "px-2 py-1 text-xs";
    return (
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {w.isOa && (w.pdfUrl || w.oaUrl) ? (
          <button
            className={`btn-primary ${size}`}
            disabled={busy}
            onClick={() => (state && typeof state === "object" ? openSource({ paperId: state.id }) : addToLibrary(w, true))}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <BookOpen className="size-3.5" />}
            {state === "fetching" ? "Mengunduh PDF…" : "Baca di Sinthesis"}
          </button>
        ) : (
          <span className={`inline-flex items-center gap-1 rounded-lg bg-surface-2 text-muted ${big ? "px-3 py-1.5 text-sm" : "px-2 py-1 text-xs"}`}>
            <Lock className="size-3.5" /> Bukan akses terbuka
          </span>
        )}
        <button className={`btn ${size}`} disabled={!!inLib || busy} onClick={() => addToLibrary(w)}>
          {inLib ? <Check className="size-3.5 text-success" /> : <Plus className="size-3.5" />} {inLib ? "Di pustaka" : "Pustaka"}
        </button>
        {(w.pdfUrl || w.oaUrl) && (
          <a className={`btn-ghost ${size}`} href={w.pdfUrl ?? w.oaUrl ?? undefined} target="_blank" rel="noreferrer">
            <Unlock className="size-3.5" /> PDF asli
          </a>
        )}
        {w.doi && (
          <a className={`btn-ghost ${size}`} href={`https://doi.org/${w.doi}`} target="_blank" rel="noreferrer">
            <ExternalLink className="size-3.5" /> DOI
          </a>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 lg:grid-cols-[300px_1fr]">
        {/* Left: lookup card, topic circles, source note */}
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <FadeIn className="relative rounded-[28px] bg-surface-2 p-5 pb-8">
            <div className="flex items-start gap-4">
              <motion.div
                className="shrink-0 select-none rounded-2xl bg-accent px-3 py-2.5 font-mono text-[22px] font-bold leading-[1.05] text-accent-ink shadow-sm"
                initial={{ rotate: -6, scale: 0.9 }}
                animate={{ rotate: 0, scale: 1 }}
                transition={spring}
              >
                <span className="block border-b-2 border-white/60 pb-0.5">sin</span>
                <span className="block pt-0.5">thesis</span>
              </motion.div>
              <textarea
                className="h-24 w-full resize-none rounded-2xl border-2 border-border-strong bg-surface p-2.5 text-center font-mono text-sm text-text outline-none transition-colors placeholder:text-ghost focus:border-accent"
                placeholder="masukkan DOI, URL, atau judul"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    open();
                  }
                }}
              />
            </div>
            <motion.button
              className="absolute -bottom-6 right-6 flex size-[72px] items-center justify-center rounded-full bg-accent font-mono text-base font-semibold text-accent-ink shadow-lg ring-4 ring-bg disabled:opacity-60"
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.94 }}
              transition={spring}
              disabled={lookupLoading || !input.trim()}
              onClick={open}
            >
              {lookupLoading ? <Loader2 className="size-5 animate-spin" /> : "buka"}
            </motion.button>
          </FadeIn>

          <FadeIn delay={0.08}>
            <p className="mt-10 text-center font-mono text-sm text-muted">sains terbuka untuk semua</p>
          </FadeIn>

          <Stagger as="div" className="mx-auto mt-5 grid max-w-[260px] grid-cols-4 justify-items-center gap-3">
            {TOPICS.map((t) => (
              <StaggerItem as="div" key={t.id || "all"}>
                <button
                  title={t.id ? `Topik: ${t.id}` : "Semua topik"}
                  onClick={() => setTopic(t.id)}
                  className={`flex size-12 items-center justify-center rounded-full border font-mono text-[11px] transition-colors ${
                    topic === t.id ? "border-accent bg-accent font-semibold text-accent-ink" : "border-border-strong bg-surface text-text-2 hover:border-accent hover:text-accent"
                  }`}
                >
                  {t.label}
                </button>
              </StaggerItem>
            ))}
          </Stagger>
          <div className="mt-4 flex justify-center">
            <button
              onClick={() => setIndonesia((v) => !v)}
              className={`rounded-full border px-3 py-1 font-mono text-xs transition-colors ${
                indonesia ? "border-accent bg-accent-soft text-accent" : "border-border-strong text-muted hover:text-text"
              }`}
            >
              {indonesia ? "● jurnal Indonesia" : "○ seluruh dunia"}
            </button>
          </div>

          <FadeIn delay={0.15} className="mx-auto mt-6 max-w-[280px] rounded-2xl border border-dashed border-border-strong p-4">
            <div className="font-mono text-sm font-semibold text-accent">Hanya Akses Terbuka</div>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Data dari indeks OpenAlex (250 juta+ karya). Teks lengkap hanya diambil dari sumber sah: repositori kampus, Europe PMC, arXiv, dan jurnal OA. Untuk makalah
              berbayar, gunakan akses perpustakaan kampus lalu unggah PDF Anda di Pustaka.
            </p>
          </FadeIn>
        </aside>

        {/* Right: lookup result + newest OA articles */}
        <section className="min-w-0">
          <AnimatePresence mode="popLayout">
            {lookupError && (
              <motion.div key="err" {...fade} className="mb-6 flex items-start gap-2 rounded-2xl bg-warn-soft p-4 text-sm text-warn">
                <span className="flex-1">{lookupError}</span>
                <button onClick={() => setLookupError(null)}>
                  <X className="size-4" />
                </button>
              </motion.div>
            )}
            {lookup && (
              <motion.div key={`lookup-${lookup.q}`} {...fade} className="mb-8">
                {lookup.match ? (
                  <div className="card relative p-6 sm:p-8">
                    <button className="btn-ghost absolute right-3 top-3" onClick={() => setLookup(null)} title="Tutup">
                      <X className="size-4" />
                    </button>
                    <div className="eyebrow mb-2">{lookup.match.isOa ? "Akses terbuka" : "Metadata"}</div>
                    <h2 className="pr-8 font-mono text-xl font-semibold leading-snug tracking-tight">{lookup.match.title}</h2>
                    <div className="mt-2 text-sm text-text-2">{lookup.match.authors}</div>
                    <div className="mt-0.5 text-xs text-muted">
                      {[lookup.match.venue, lookup.match.year, lookup.match.doi && `doi:${lookup.match.doi}`, `${lookup.match.citedBy} sitasi`].filter(Boolean).join(" · ")}
                    </div>
                    {lookup.match.abstract && <p className="mt-4 font-serif text-[0.95rem] leading-relaxed text-text-2">{clean(lookup.match.abstract)}</p>}
                    {!lookup.match.isOa && (
                      <p className="mt-4 rounded-xl bg-surface-2 p-3 text-xs leading-relaxed text-muted">
                        Teks lengkap karya ini tidak tersedia secara akses terbuka. Coba cari versi penulis di repositori kampusnya, minta salinan langsung ke penulis, atau
                        gunakan langganan perpustakaan kampus Anda, lalu unggah PDF-nya ke Pustaka.
                      </p>
                    )}
                    {actions(lookup.match, true)}
                  </div>
                ) : (
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h2 className="font-mono text-sm font-semibold">
                        hasil untuk “{lookup.q}” <span className="font-normal text-muted">· ±{(lookup.total ?? 0).toLocaleString("id-ID")}</span>
                      </h2>
                      <button className="btn-ghost text-xs" onClick={() => setLookup(null)}>
                        <X className="size-3.5" /> Tutup
                      </button>
                    </div>
                    <Feed works={lookup.results} actions={actions} />
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="mb-1 flex items-baseline justify-between gap-3 border-b border-border pb-3">
            <h2 className="font-mono text-lg font-semibold tracking-tight">
              terbaru<span className="text-accent">.</span> akses terbuka
            </h2>
            <span className="font-mono text-xs text-muted">
              {feed ? `${feed.total.toLocaleString("id-ID")} artikel · 60 hari terakhir` : ""}
            </span>
          </div>

          {feedError && <div className="my-4 rounded-xl bg-danger-soft p-3 text-sm text-danger">{feedError}</div>}
          {!feed && feedLoading && (
            <div className="space-y-5 py-5">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="grid grid-cols-[64px_1fr] gap-5">
                  <div className="shimmer h-12 rounded-lg" />
                  <div className="space-y-2">
                    <div className="shimmer h-4 w-4/5 rounded" />
                    <div className="shimmer h-3 w-2/5 rounded" />
                    <div className="shimmer h-12 rounded" />
                  </div>
                </div>
              ))}
            </div>
          )}
          {feed && (
            <motion.div key={`${topic}-${indonesia}`} initial={{ opacity: feedLoading ? 0.5 : 0 }} animate={{ opacity: feedLoading && feed.page === 1 ? 0.5 : 1 }}>
              {feed.results.length ? (
                <Feed works={feed.results} actions={actions} />
              ) : (
                <p className="py-10 text-center font-mono text-sm text-muted">Belum ada artikel untuk filter ini.</p>
              )}
              {feed.results.length < feed.total && (
                <div className="flex justify-center py-6">
                  <button className="btn font-mono" disabled={feedLoading} onClick={() => loadFeed(feed.page + 1, topic, indonesia)}>
                    {feedLoading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} muat lebih banyak
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </section>
      </main>
      <SourceViewer />
    </div>
  );
}

const fade = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.25 } };

function Feed({ works, actions }: { works: Work[]; actions: (w: Work) => React.ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Stagger className="divide-y divide-border">
      {works.map((w) => {
        const d = w.date ? new Date(`${w.date}T00:00:00`) : null;
        const abs = clean(w.abstract);
        return (
          <StaggerItem key={w.id} className="grid grid-cols-[56px_1fr] gap-4 py-5 sm:grid-cols-[64px_1fr] sm:gap-5">
            <div className="pt-0.5 text-center font-mono">
              <div className="text-2xl font-semibold leading-none tabular-nums">{d ? String(d.getDate()).padStart(2, "0") : "—"}</div>
              <div className="mx-auto mt-1.5 w-fit border-b border-dotted border-muted pb-0.5 text-xs text-muted">
                {d ? d.toLocaleString("id-ID", { month: "short" }) : (w.year ?? "")}
              </div>
              {d && <div className="mt-1 text-[10px] text-ghost">{d.getFullYear()}</div>}
            </div>
            <div className="min-w-0">
              <button className="text-left font-mono text-[15px] font-semibold leading-snug tracking-tight transition-colors hover:text-accent" onClick={() => setOpen(open === w.id ? null : w.id)}>
                {w.title}
              </button>
              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                {w.isOa && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-success-soft px-1 font-medium text-success">
                    <Unlock className="size-3" /> OA
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <FileText className="size-3" /> {w.venue ?? "Sumber tidak diketahui"}
                </span>
                {w.authors && <span>· {w.authors}</span>}
              </div>
              {abs && (
                <motion.p layout="position" className={`mt-2 text-sm leading-relaxed text-text-2 ${open === w.id ? "" : "line-clamp-3"}`}>
                  {abs}
                </motion.p>
              )}
              {actions(w)}
            </div>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}
