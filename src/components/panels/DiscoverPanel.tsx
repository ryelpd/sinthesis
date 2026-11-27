"use client";
import { useState } from "react";
import { Check, ExternalLink, Loader2, Plus, Quote, Search, Sparkles, Unlock } from "lucide-react";
import { api } from "@/lib/client";
import type { Paper } from "@/lib/types";
import { Stagger, StaggerItem } from "../motion";

type Work = {
  id: string;
  title: string;
  authors: string;
  year: number | null;
  venue: string | null;
  doi: string | null;
  citedBy: number;
  isOa: boolean;
  oaUrl: string | null;
  pdfUrl: string | null;
  abstract: string | null;
  inLibrary: boolean;
};

export default function DiscoverPanel({ onAdded, onCite }: { onAdded: () => void; onCite?: (p: Paper) => void }) {
  const [q, setQ] = useState("");
  const [semantic, setSemantic] = useState(true);
  const [oaOnly, setOaOnly] = useState(false);
  const [fromYear, setFromYear] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<{ results: Work[]; total: number; queries: string[] } | null>(null);
  const [added, setAdded] = useState<Record<string, "busy" | "done">>({});
  const [open, setOpen] = useState<string | null>(null);

  async function run(p = 1) {
    if (!q.trim()) return;
    setLoading(true);
    setError(null);
    setPage(p);
    try {
      const params = new URLSearchParams({ q, semantic: semantic ? "1" : "0", oa: oaOnly ? "1" : "0", page: String(p) });
      if (fromYear) params.set("from", fromYear);
      setRes(await api(`/api/search?${params}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  async function add(w: Work, cite: boolean) {
    setAdded((a) => ({ ...a, [w.id]: "busy" }));
    try {
      const { paper } = await api<{ paper: Paper }>("/api/papers", { json: { openalexId: w.id } });
      setAdded((a) => ({ ...a, [w.id]: "done" }));
      onAdded();
      if (cite) onCite?.(paper);
    } catch (e) {
      setAdded((a) => {
        const c = { ...a };
        delete c[w.id];
        return c;
      });
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="flex h-full flex-col">
      <form
        className="space-y-2 border-b border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(1);
        }}
      >
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted" />
          <input
            className="input pl-8"
            placeholder={semantic ? "Jelaskan topik Anda, mis. pengaruh media sosial terhadap prestasi belajar…" : "Kata kunci…"}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={semantic} onChange={(e) => setSemantic(e.target.checked)} />
            <Sparkles className="size-3.5" /> Semantik (AI)
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={oaOnly} onChange={(e) => setOaOnly(e.target.checked)} />
            <Unlock className="size-3.5" /> Akses Terbuka
          </label>
          <label className="flex items-center gap-1.5">
            Sejak
            <input className="w-16 rounded border border-border bg-surface px-1 py-0.5" placeholder="2019" value={fromYear} onChange={(e) => setFromYear(e.target.value.replace(/\D/g, ""))} />
          </label>
          <button className="btn-primary ml-auto" disabled={loading || !q.trim()}>
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Cari
          </button>
        </div>
      </form>

      <div className="flex-1 overflow-auto">
        {error && <div className="m-3 rounded-md bg-danger-soft p-2 text-xs text-danger">{error}</div>}
        {!res && !loading && (
          <div className="p-6 text-center text-sm text-muted">
            Cari di 250 juta+ karya ilmiah (indeks OpenAlex). Mode semantik menerjemahkan deskripsi Anda menjadi beberapa kueri akademik, sehingga makalah relevan tetap
            muncul walau Anda tidak tahu kata kunci yang tepat. Makalah Akses Terbuka otomatis diunduh dan diindeks teks lengkapnya.
          </div>
        )}
        {res && (
          <div className="px-3 pt-2 text-xs text-muted">
            ±{res.total.toLocaleString("id-ID")} hasil
            {res.queries.length > 1 && <> · kueri: {res.queries.map((x) => `“${x}”`).join(", ")}</>}
          </div>
        )}
        <Stagger key={res?.queries.join("|") ?? "none"} className="divide-y divide-border">
          {res?.results.map((w) => {
            const state = w.inLibrary ? "done" : added[w.id];
            return (
              <StaggerItem key={w.id} className="p-3 transition-colors hover:bg-surface-2/60">
                <button className="text-left text-sm font-medium leading-snug hover:text-accent" onClick={() => setOpen(open === w.id ? null : w.id)}>
                  {w.title}
                </button>
                <div className="mt-0.5 text-xs text-muted">
                  {w.authors || "—"} · {w.year ?? "t.t."}
                  {w.venue ? ` · ${w.venue}` : ""} · dikutip {w.citedBy.toLocaleString("id-ID")}×
                </div>
                {open === w.id && <p className="mt-1.5 font-serif text-xs leading-relaxed text-text/90">{w.abstract ?? "Abstrak tidak tersedia."}</p>}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {w.isOa && (
                    <span className="chip border-accent/40 text-accent">
                      <Unlock className="size-3" /> Akses Terbuka{w.pdfUrl ? " · PDF" : ""}
                    </span>
                  )}
                  <span className="ml-auto flex gap-1">
                    {(w.oaUrl || w.doi) && (
                      <a className="btn-ghost px-1.5 text-xs" href={w.oaUrl ?? `https://doi.org/${w.doi}`} target="_blank" rel="noreferrer" title="Buka">
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                    <button className="btn px-2 py-1 text-xs" disabled={!!state} onClick={() => add(w, false)}>
                      {state === "busy" ? <Loader2 className="size-3.5 animate-spin" /> : state === "done" ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
                      {state === "done" ? "Di pustaka" : "Pustaka"}
                    </button>
                    {onCite && (
                      <button className="btn px-2 py-1 text-xs" disabled={state === "busy"} onClick={() => add(w, true)}>
                        <Quote className="size-3.5" /> Kutip
                      </button>
                    )}
                  </span>
                </div>
              </StaggerItem>
            );
          })}
        </Stagger>
        {res && res.results.length > 0 && (
          <div className="flex justify-center gap-2 p-3">
            <button className="btn" disabled={page <= 1 || loading} onClick={() => run(page - 1)}>
              Sebelumnya
            </button>
            <button className="btn" disabled={loading} onClick={() => run(page + 1)}>
              Berikutnya
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
