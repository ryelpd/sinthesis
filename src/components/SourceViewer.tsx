"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, FileText, X, ZoomIn, ZoomOut } from "lucide-react";
import { api, locLabel } from "@/lib/client";
import type { Chunk, Paper } from "@/lib/types";
import { AnimatePresence, motion, spring } from "./motion";

type Open = { paperId: string; chunkId?: string; citedText?: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let pdfjsLib: any = null;
async function loadPdfjs() {
  if (!pdfjsLib) {
    pdfjsLib = await import("pdfjs-dist");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }
  return pdfjsLib;
}

export default function SourceViewer() {
  const [open, setOpen] = useState<Open | null>(null);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [chunk, setChunk] = useState<Chunk | null>(null);
  const [page, setPage] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.25);
  const [error, setError] = useState<string | null>(null);
  const [passages, setPassages] = useState<Chunk[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hlRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const docRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const renderTask = useRef<any>(null);

  useEffect(() => {
    const onOpen = (e: Event) => {
      setError(null);
      setChunk(null);
      setNumPages(0);
      setPassages([]);
      docRef.current = null;
      setOpen((e as CustomEvent<Open>).detail);
    };
    window.addEventListener("sinthesis:open-source", onOpen);
    return () => window.removeEventListener("sinthesis:open-source", onOpen);
  }, []);

  // Load paper, the cited passage and the PDF document.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const { paper } = await api<{ paper: Paper }>(`/api/papers/${open.paperId}`);
        if (cancelled) return;
        setPaper(paper);
        let c: Chunk | null = null;
        if (open.chunkId) {
          c = (await api<{ chunk: Chunk }>(`/api/chunks/${open.chunkId}`).catch(() => null))?.chunk ?? null;
          if (!cancelled) setChunk(c);
        }
        if (!paper.hasPdf) {
          const { chunks } = await api<{ chunks: Chunk[] }>(`/api/papers/${paper.id}/chunks`);
          if (!cancelled) setPassages(chunks.filter((x) => x.loc));
        } else {
          const lib = await loadPdfjs();
          const doc = await lib.getDocument({ url: `/api/papers/${paper.id}/pdf` }).promise;
          if (cancelled) return;
          docRef.current = doc;
          setNumPages(doc.numPages);
          setPage(c && c.page > 0 ? c.page : 1);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Render the current page and the highlight rectangle.
  useEffect(() => {
    const doc = docRef.current;
    if (!doc || !canvasRef.current || !numPages) return;
    let cancelled = false;
    (async () => {
      const p = await doc.getPage(page);
      if (cancelled) return;
      const viewport = p.getViewport({ scale });
      const canvas = canvasRef.current!;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      renderTask.current?.cancel?.();
      const task = p.render({
        canvas,
        viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
      });
      renderTask.current = task;
      await task.promise.catch(() => {});
      const hl = hlRef.current;
      if (!hl) return;
      if (chunk && chunk.bbox && chunk.page === page) {
        const [x0, y0, x1, y1] = chunk.bbox;
        const [ax, ay] = viewport.convertToViewportPoint(x0, y0);
        const [bx, by] = viewport.convertToViewportPoint(x1, y1);
        const pad = 4;
        Object.assign(hl.style, {
          display: "block",
          left: `${Math.min(ax, bx) - pad}px`,
          top: `${Math.min(ay, by) - pad}px`,
          width: `${Math.abs(bx - ax) + pad * 2}px`,
          height: `${Math.abs(by - ay) + pad * 2}px`,
        });
        const top = Math.min(ay, by) - 80;
        scrollRef.current?.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      } else hl.style.display = "none";
    })();
    return () => {
      cancelled = true;
    };
  }, [page, scale, numPages, chunk]);

  const close = () => {
    setOpen(null);
    setPaper(null);
  };

  return (
    <AnimatePresence>
    {open && (
    <motion.div
      key="viewer"
      className="fixed inset-0 z-50 flex bg-[#101828]/40 backdrop-blur-[2px] no-print"
      onClick={close}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <motion.div
        className="ml-auto flex h-full w-full max-w-5xl flex-col bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        initial={{ x: "6%", opacity: 0.4 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: "8%", opacity: 0 }}
        transition={spring}
      >
        <div className="flex items-start gap-3 border-b border-border px-4 py-3">
          <FileText className="mt-0.5 size-5 shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{paper?.title ?? "Memuat…"}</div>
            <div className="truncate text-xs text-muted">
              {paper?.authors} {paper?.year ? `· ${paper.year}` : ""} {paper?.venue ? `· ${paper.venue}` : ""}
            </div>
          </div>
          {paper?.doi && (
            <a className="btn-ghost" href={`https://doi.org/${paper.doi}`} target="_blank" rel="noreferrer">
              DOI <ExternalLink className="size-3.5" />
            </a>
          )}
          <button className="btn-ghost" onClick={close} aria-label="Tutup">
            <X className="size-4" />
          </button>
        </div>

        {chunk && (
          <div className="border-b border-border bg-[var(--hl)]/30 px-4 py-2.5 text-sm">
            <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Bagian yang dikutip · {locLabel(chunk)}</div>
            <div className="line-clamp-4 font-serif">“{open.citedText || chunk.text}”</div>
          </div>
        )}

        {error && <div className="m-4 rounded-md bg-danger-soft p-3 text-sm text-danger">{error}</div>}

        {paper && !paper.hasPdf ? (
          <div className="flex-1 overflow-auto p-6">
            <div className="mx-auto max-w-2xl">
              <div className="mb-3 rounded-md bg-surface-2 p-3 text-sm text-muted">
                {passages.length
                  ? "Teks lengkap diindeks dari Europe PMC; lokasi kutipan ditunjukkan per bagian dan paragraf. Lampirkan PDF untuk nomor halaman."
                  : "PDF teks lengkap belum tersedia untuk sumber ini. Lampirkan PDF di panel Pustaka untuk mengaktifkan kutipan per halaman."}
                {paper.oaUrl && (
                  <>
                    {" "}
                    <a className="text-cite underline" href={paper.oaUrl} target="_blank" rel="noreferrer">
                      Buka versi Akses Terbuka
                    </a>
                  </>
                )}
              </div>
              <h3 className="mb-2 font-semibold">Abstrak</h3>
              <p className="mb-6 font-serif leading-relaxed">
                {paper.abstract ? (
                  <mark style={{ background: chunk && !chunk.loc ? "var(--hl)" : "transparent", color: "inherit" }}>{paper.abstract}</mark>
                ) : (
                  "Abstrak tidak tersedia."
                )}
              </p>
              {passages.length > 0 && (
                <>
                  <h3 className="mb-2 font-semibold">Teks lengkap (Europe PMC)</h3>
                  {passages.map((c, i) => {
                    const section = c.loc!.replace(/ ¶\d+$/, "");
                    const prev = i > 0 ? passages[i - 1].loc!.replace(/ ¶\d+$/, "") : null;
                    const hit = chunk?.id === c.id;
                    return (
                      <div key={c.id}>
                        {section !== prev && <h4 className="mb-1 mt-4 font-sans text-sm font-semibold text-muted">{section}</h4>}
                        <p
                          ref={hit ? (el) => el?.scrollIntoView({ block: "center" }) : undefined}
                          className="mb-3 rounded px-1 font-serif leading-relaxed"
                          style={hit ? { background: "var(--hl)", outline: "2px solid rgba(234,179,8,.9)" } : undefined}
                        >
                          {c.text}
                        </p>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 border-b border-border px-4 py-1.5 text-sm">
              <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                <ChevronLeft className="size-4" />
              </button>
              <span className="text-muted">
                Halaman{" "}
                <input
                  className="w-12 rounded border border-border bg-surface px-1 text-center"
                  value={page}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (n >= 1 && n <= numPages) setPage(n);
                  }}
                />{" "}
                / {numPages || "…"}
              </span>
              <button className="btn-ghost" disabled={page >= numPages} onClick={() => setPage((p) => p + 1)}>
                <ChevronRight className="size-4" />
              </button>
              <div className="ml-auto flex items-center gap-1">
                <button className="btn-ghost" onClick={() => setScale((s) => Math.max(0.6, s - 0.15))} aria-label="Perkecil">
                  <ZoomOut className="size-4" />
                </button>
                <span className="w-10 text-center text-xs text-muted">{Math.round(scale * 100)}%</span>
                <button className="btn-ghost" onClick={() => setScale((s) => Math.min(3, s + 0.15))} aria-label="Perbesar">
                  <ZoomIn className="size-4" />
                </button>
                {chunk && chunk.page > 0 && chunk.page !== page && (
                  <button className="btn" onClick={() => setPage(chunk.page)}>
                    Ke kutipan (hal. {chunk.page})
                  </button>
                )}
              </div>
            </div>
            <div ref={scrollRef} className="flex-1 overflow-auto bg-surface-2 p-4">
              <div className="relative mx-auto w-fit shadow-md">
                <canvas ref={canvasRef} className="block bg-white" />
                <div
                  ref={hlRef}
                  className="pointer-events-none absolute rounded-sm"
                  style={{ display: "none", background: "var(--hl)", outline: "2px solid rgba(234,179,8,.9)" }}
                />
              </div>
            </div>
          </>
        )}
      </motion.div>
    </motion.div>
    )}
    </AnimatePresence>
  );
}
