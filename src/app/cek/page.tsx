"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ClipboardPaste, ExternalLink, FileText, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import AppHeader from "@/components/AppHeader";
import PlagiarismPanel, { type CheckSummary } from "@/components/panels/PlagiarismPanel";
import SourceViewer from "@/components/SourceViewer";
import { AnimatePresence, FadeIn, Stagger, StaggerItem, motion, spring } from "@/components/motion";
import { api, docToText } from "@/lib/client";
import type { DocFull, DocMeta } from "@/lib/types";

const KIND_LABEL: Record<string, string> = {
  skripsi: "Skripsi",
  tesis: "Tesis",
  review: "Tinjauan Literatur",
  artikel: "Artikel Jurnal",
  kosong: "Dokumen",
};

/** Last check result per document, kept in this browser so the list shows publish readiness. */
type CheckRecord = CheckSummary & { checkedAt: number; docUpdatedAt: number };
const recordKey = (id: string) => `sinthesis-check:${id}`;

function readRecord(id: string): CheckRecord | null {
  try {
    const raw = localStorage.getItem(recordKey(id));
    return raw ? (JSON.parse(raw) as CheckRecord) : null;
  } catch {
    return null;
  }
}

type Status = { label: string; cls: string; icon: typeof CheckCircle2 };

function statusOf(doc: DocMeta, rec: CheckRecord | null): Status {
  if (!rec) return { label: "Belum dicek", cls: "bg-surface-2 text-muted", icon: FileText };
  if (doc.updatedAt > rec.docUpdatedAt) return { label: "Diubah sejak dicek", cls: "bg-warn-soft text-warn", icon: RefreshCw };
  if (rec.score < 15 && rec.uncited === 0) {
    // Without the AI review, claims lacking citations were never checked.
    if (!rec.aiChecked) return { label: "Tanpa cek AI", cls: "bg-warn-soft text-warn", icon: ShieldAlert };
    return { label: "Siap publikasi", cls: "bg-success-soft text-success", icon: CheckCircle2 };
  }
  return { label: "Perlu revisi", cls: rec.score >= 30 ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn", icon: ShieldAlert };
}

export default function CekPage() {
  const [docs, setDocs] = useState<DocMeta[] | null>(null);
  const [records, setRecords] = useState<Record<string, CheckRecord | null>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [doc, setDoc] = useState<DocFull | null>(null);

  useEffect(() => {
    api<{ docs: DocMeta[] }>("/api/docs").then((r) => {
      setDocs(r.docs);
      setRecords(Object.fromEntries(r.docs.map((d) => [d.id, readRecord(d.id)])));
      setSelected((s) => s ?? r.docs[0]?.id ?? "paste");
    });
  }, []);

  useEffect(() => {
    if (!selected || selected === "paste") return;
    let cancelled = false;
    api<{ doc: DocFull }>(`/api/docs/${selected}`).then((r) => {
      if (!cancelled) setDoc(r.doc);
    });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  function saveResult(summary: CheckSummary) {
    if (!doc) return;
    const rec: CheckRecord = { ...summary, checkedAt: Date.now(), docUpdatedAt: doc.updatedAt };
    try {
      localStorage.setItem(recordKey(doc.id), JSON.stringify(rec));
    } catch {
      /* storage unavailable: the list just won't remember this result */
    }
    setRecords((r) => ({ ...r, [doc.id]: rec }));
  }

  const ready = docs?.filter((d) => statusOf(d, records[d.id] ?? null).label === "Siap publikasi").length ?? 0;
  const current = selected && selected !== "paste" && doc?.id === selected ? doc : null;

  const pickMarker = <motion.span layoutId="cek-doc" className="absolute inset-0 rounded-lg bg-accent-soft ring-1 ring-accent/30" transition={spring} />;

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-6xl px-4 py-10">
        <FadeIn className="eyebrow mb-2">Integritas akademik</FadeIn>
        <FadeIn delay={0.05}>
          <h1 className="mb-2 text-3xl font-medium tracking-[-0.03em]">Cek kemiripan sebelum publikasi</h1>
        </FadeIn>
        <FadeIn delay={0.1}>
          <p className="mb-6 max-w-3xl text-sm leading-relaxed text-text-2">
            Pilih dokumen yang sudah Anda tulis. Setiap kalimat dibandingkan dengan seluruh pustaka Anda dan indeks ilmiah terbuka, lalu AI menilai jenis kemiripan,
            menyarankan parafrase, dan menandai klaim yang perlu sitasi.
          </p>
        </FadeIn>

        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          {/* Document list */}
          <FadeIn delay={0.12} className="card self-start overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
              <h2 className="text-sm font-semibold tracking-tight">Dokumen Anda</h2>
              {docs && docs.length > 0 && (
                <span className="text-xs text-muted">
                  {ready}/{docs.length} siap publikasi
                </span>
              )}
            </div>
            {docs === null ? (
              <div className="space-y-2 p-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="shimmer h-14 rounded-lg" />
                ))}
              </div>
            ) : (
              <Stagger className="space-y-1 p-1.5">
                {docs.length === 0 && (
                  <li className="px-2 py-4 text-center text-sm text-muted">
                    Belum ada dokumen.{" "}
                    <Link href="/" className="text-accent underline">
                      Buat dokumen
                    </Link>
                  </li>
                )}
                {docs.map((d) => {
                  const rec = records[d.id] ?? null;
                  const st = statusOf(d, rec);
                  const active = selected === d.id;
                  return (
                    <StaggerItem key={d.id}>
                      <button
                        className={`relative w-full rounded-lg px-2.5 py-2 text-left transition-colors ${active ? "" : "hover:bg-surface-2"}`}
                        onClick={() => setSelected(d.id)}
                      >
                        {active && pickMarker}
                        <span className="relative block">
                          <span className={`block truncate text-sm font-medium ${active ? "text-accent" : ""}`}>{d.title}</span>
                          <span className="mt-0.5 block text-[11px] text-muted">
                            {KIND_LABEL[d.kind] ?? d.kind} · {d.words.toLocaleString("id-ID")} kata
                          </span>
                          <span className="mt-1.5 flex items-center gap-1.5">
                            <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${st.cls}`}>
                              <st.icon className="size-3" /> {st.label}
                            </span>
                            {rec && <span className="text-[10px] tabular-nums text-muted">{rec.score.toLocaleString("id-ID")}% mirip</span>}
                          </span>
                        </span>
                      </button>
                    </StaggerItem>
                  );
                })}
                <StaggerItem>
                  <button
                    className={`relative mt-1 flex w-full items-center gap-2 rounded-lg border border-dashed border-border-strong px-2.5 py-2 text-left text-sm transition-colors ${
                      selected === "paste" ? "" : "text-muted hover:bg-surface-2 hover:text-text"
                    }`}
                    onClick={() => setSelected("paste")}
                  >
                    {selected === "paste" && pickMarker}
                    <ClipboardPaste className={`relative size-4 ${selected === "paste" ? "text-accent" : ""}`} />
                    <span className={`relative ${selected === "paste" ? "font-medium text-accent" : ""}`}>Tempel teks lain</span>
                  </button>
                </StaggerItem>
              </Stagger>
            )}
          </FadeIn>

          {/* Checker */}
          <FadeIn delay={0.18} className="card min-w-0 overflow-hidden">
            <AnimatePresence mode="wait">
              {selected === "paste" ? (
                <motion.div key="paste" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                  <div className="border-b border-border px-3.5 py-2.5 text-sm font-semibold tracking-tight">Tempel teks</div>
                  <PlagiarismPanel standalone />
                </motion.div>
              ) : current ? (
                <motion.div key={current.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                  <div className="flex items-center gap-2 border-b border-border px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold tracking-tight">{current.title}</div>
                      <div className="text-[11px] text-muted">
                        Terakhir diubah {new Date(current.updatedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                        {records[current.id] &&
                          ` · dicek ${new Date(records[current.id]!.checkedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}`}
                      </div>
                    </div>
                    <Link href={`/doc/${current.id}`} className="btn shrink-0 text-xs">
                      <ExternalLink className="size-3.5" /> Revisi di editor
                    </Link>
                  </div>
                  <PlagiarismPanel standalone docText={docToText(current.content)} onResult={saveResult} />
                </motion.div>
              ) : (
                <motion.div key="loading" className="flex items-center gap-2 p-6 text-sm text-muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <Loader2 className="size-4 animate-spin text-accent" /> Memuat dokumen…
                </motion.div>
              )}
            </AnimatePresence>
          </FadeIn>
        </div>
      </main>
      <SourceViewer />
    </div>
  );
}
