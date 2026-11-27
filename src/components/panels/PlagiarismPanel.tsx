"use client";
import { useState } from "react";
import { AlertTriangle, ExternalLink, FileSearch, Loader2, Quote, ShieldCheck, Wand2 } from "lucide-react";
import { api, openSource } from "@/lib/client";
import { AnimatedNumber, ScoreRing, Stagger, StaggerItem, motion } from "../motion";

type Match = {
  kind: "library" | "online";
  title: string;
  authors: string;
  year: number | null;
  location: string;
  paperId?: string;
  chunkId?: string;
  url?: string | null;
  snippet: string;
  similarity: number;
};
type Sentence = {
  index: number;
  text: string;
  match: Match | null;
  ai?: { category: string; explanation: string; suggestion: string };
  uncited?: string;
};
type Result = {
  score: number;
  sentences: Sentence[];
  stats: { sentences: number; flagged: number; uncited: number; onlineChecked: number };
  onlineError: string | null;
  aiError: string | null;
};

const CAT: Record<string, { label: string; cls: string }> = {
  salinan_langsung: { label: "Salinan langsung", cls: "bg-danger-soft text-danger" },
  parafrase_dekat: { label: "Parafrase terlalu dekat", cls: "bg-warn-soft text-warn" },
  frasa_umum: { label: "Frasa umum", cls: "bg-surface-2 text-muted" },
  sudah_dikutip: { label: "Sudah dikutip", cls: "bg-accent-soft text-accent" },
};

/** aiChecked is false when the AI review failed, so uncited claims were not looked for. */
export type CheckSummary = { score: number; flagged: number; uncited: number; aiChecked: boolean };

export default function PlagiarismPanel({
  getText,
  onReplace,
  onFindSources,
  standalone,
  docText,
  onResult,
}: {
  getText?: (scope: "doc" | "section") => string;
  onReplace?: (oldText: string, newText: string) => boolean;
  onFindSources?: (text: string) => void;
  standalone?: boolean;
  /** Standalone mode: check this saved document's text instead of pasted text. */
  docText?: string;
  onResult?: (summary: CheckSummary) => void;
}) {
  const [pasted, setPasted] = useState("");
  const [online, setOnline] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [replaced, setReplaced] = useState<Record<number, boolean>>({});

  async function run(text: string) {
    setLoading(true);
    setError(null);
    setRes(null);
    setReplaced({});
    try {
      const r = await api<Result>("/api/plagiarism", { json: { text, online, ai: true } });
      setRes(r);
      onResult?.({ score: r.score, flagged: r.stats.flagged, uncited: r.stats.uncited, aiChecked: !r.aiError });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  const flagged = res?.sentences.filter((s) => s.match && s.match.similarity >= 0.25) ?? [];
  const uncited = res?.sentences.filter((s) => s.uncited) ?? [];
  const color = !res ? "" : res.score < 15 ? "text-success" : res.score < 30 ? "text-warn" : "text-danger";
  const ringColor = !res ? "" : res.score < 15 ? "var(--success)" : res.score < 30 ? "var(--warn)" : "var(--danger)";

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-border p-3">
        {standalone && docText === undefined && (
          <textarea className="input h-48 font-serif" placeholder="Tempel teks yang ingin diperiksa…" value={pasted} onChange={(e) => setPasted(e.target.value)} />
        )}
        {standalone && docText !== undefined && (
          <div className="max-h-48 overflow-auto whitespace-pre-line rounded-lg border border-border bg-surface-2 p-3 font-serif text-sm leading-relaxed text-text-2">
            {docText.trim() || <span className="text-muted">Dokumen ini masih kosong.</span>}
          </div>
        )}
        <label className="flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} /> Bandingkan juga dengan indeks ilmiah daring (judul & abstrak 250 juta+
          karya)
        </label>
        <div className="flex flex-wrap gap-1.5">
          {standalone && docText !== undefined ? (
            <>
              <button className="btn-primary" disabled={loading || docText.trim().length < 40} onClick={() => run(docText)}>
                <FileSearch className="size-4" /> Periksa dokumen
              </button>
              {docText.trim().length < 40 && <span className="self-center text-xs text-muted">Tulis minimal satu paragraf sebelum diperiksa.</span>}
            </>
          ) : standalone ? (
            <button className="btn-primary" disabled={loading || pasted.trim().length < 40} onClick={() => run(pasted)}>
              <FileSearch className="size-4" /> Periksa teks
            </button>
          ) : (
            <>
              <button className="btn-primary" disabled={loading} onClick={() => run(getText?.("doc") ?? "")}>
                <FileSearch className="size-4" /> Periksa dokumen
              </button>
              <button className="btn" disabled={loading} onClick={() => run(getText?.("section") ?? "")}>
                Bagian ini saja
              </button>
            </>
          )}
        </div>
        <p className="text-[11px] leading-snug text-muted">
          Pemeriksa membandingkan setiap kalimat dengan semua paragraf di pustaka Anda dan indeks ilmiah terbuka (kecocokan trigram kata), lalu AI menilai jenis
          kemiripan dan menandai klaim tanpa sitasi. Hasil ini alat bantu, bukan pengganti Turnitin resmi kampus.
        </p>
      </div>

      <div className="flex-1 overflow-auto">
        {loading && (
          <div className="space-y-2 p-4">
            <div className="flex items-center gap-2 text-sm text-muted">
              <Loader2 className="size-4 animate-spin text-accent" /> Memeriksa kalimat demi kalimat…
            </div>
            <div className="shimmer h-16 rounded-xl" />
            <div className="shimmer h-10 rounded-lg" />
            <div className="shimmer h-10 rounded-lg" />
          </div>
        )}
        {error && <div className="m-3 rounded-md bg-danger-soft p-2 text-xs text-danger">{error}</div>}
        {res && (
          <motion.div className="space-y-4 p-3" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <div className="card flex items-center gap-4 p-3">
              <div className="relative flex items-center justify-center">
                <ScoreRing value={res.score} color={ringColor} />
                <div className={`absolute text-sm font-bold tabular-nums ${color}`}>
                  <AnimatedNumber value={res.score} suffix="%" />
                </div>
              </div>
              <div className="text-xs text-muted">
                <div className="font-medium text-text">Indeks kemiripan</div>
                {res.stats.sentences} kalimat · {res.stats.flagged} mirip sumber · {res.stats.uncited} klaim tanpa sitasi
                {online && <> · {res.stats.onlineChecked} dicek daring</>}
              </div>
            </div>
            {res.onlineError && <div className="rounded-md bg-warn-soft p-2 text-xs text-warn">Pemeriksaan daring sebagian gagal: {res.onlineError}</div>}
            {res.aiError && <div className="rounded-md bg-warn-soft p-2 text-xs text-warn">Analisis AI tidak tersedia: {res.aiError}</div>}

            {!flagged.length && !uncited.length && (
              <div className="flex items-center gap-2 rounded-lg bg-success-soft p-3 text-sm text-success">
                <ShieldCheck className="size-5" /> Tidak ditemukan kemiripan signifikan maupun klaim tanpa sitasi.
              </div>
            )}

            {flagged.length > 0 && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Kalimat mirip sumber</h3>
                <Stagger className="space-y-3">
                  {flagged.map((s) => (
                    <StaggerItem key={s.index} className="rounded-xl border border-border bg-surface p-2.5 text-sm">
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="chip font-semibold tabular-nums">{Math.round(s.match!.similarity * 100)}%</span>
                        {s.ai && CAT[s.ai.category] && <span className={`rounded-full px-2 py-0.5 text-xs ${CAT[s.ai.category].cls}`}>{CAT[s.ai.category].label}</span>}
                        <span className="chip">{s.match!.kind === "library" ? "Pustaka" : "Daring"}</span>
                      </div>
                      <p className="font-serif leading-relaxed">{s.text}</p>
                      <div className="mt-2 rounded-md bg-surface-2 p-2 text-xs">
                        <div className="mb-0.5 flex items-center gap-1 text-muted">
                          <span className="truncate">
                            {s.match!.authors} ({s.match!.year ?? "t.t."}). {s.match!.title} — {s.match!.location}
                          </span>
                          {s.match!.chunkId ? (
                            <button className="shrink-0 text-cite underline" onClick={() => openSource({ paperId: s.match!.paperId!, chunkId: s.match!.chunkId })}>
                              lihat
                            </button>
                          ) : s.match!.url ? (
                            <a className="shrink-0 text-cite" href={s.match!.url} target="_blank" rel="noreferrer">
                              <ExternalLink className="size-3" />
                            </a>
                          ) : null}
                        </div>
                        <div className="font-serif italic">“{s.match!.snippet}”</div>
                      </div>
                      {s.ai?.explanation && <p className="mt-1.5 text-xs text-muted">{s.ai.explanation}</p>}
                      {s.ai?.suggestion && (
                        <div className="mt-2 rounded-md border border-accent/30 bg-accent-soft/50 p-2 text-xs">
                          <div className="mb-0.5 flex items-center gap-1 font-medium text-accent">
                            <Wand2 className="size-3.5" /> Saran parafrase
                          </div>
                          <p className="font-serif text-sm">{s.ai.suggestion}</p>
                          {onReplace && (
                            <button
                              className="btn mt-1.5 text-xs"
                              disabled={replaced[s.index]}
                              onClick={() => {
                                const ok = onReplace(s.text, s.ai!.suggestion);
                                if (ok) setReplaced((r) => ({ ...r, [s.index]: true }));
                                else alert("Kalimat tidak ditemukan persis di dokumen (mungkin sudah diubah).");
                              }}
                            >
                              {replaced[s.index] ? "Sudah diganti" : "Ganti di dokumen"}
                            </button>
                          )}
                        </div>
                      )}
                    </StaggerItem>
                  ))}
                </Stagger>
              </section>
            )}

            {uncited.length > 0 && (
              <section>
                <h3 className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted">
                  <AlertTriangle className="size-3.5" /> Klaim yang perlu sitasi
                </h3>
                <Stagger className="space-y-2">
                  {uncited.map((s) => (
                    <StaggerItem key={s.index} className="rounded-xl border border-border bg-surface p-2.5 text-sm">
                      <p className="font-serif">{s.text}</p>
                      <p className="mt-1 text-xs text-muted">{s.uncited}</p>
                      {onFindSources && (
                        <button className="btn mt-1.5 text-xs" onClick={() => onFindSources(s.text)}>
                          <Quote className="size-3.5" /> Cari sumber pendukung
                        </button>
                      )}
                    </StaggerItem>
                  ))}
                </Stagger>
              </section>
            )}
          </motion.div>
        )}
      </div>
    </div>
  );
}
