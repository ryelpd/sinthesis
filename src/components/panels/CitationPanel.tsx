"use client";
import { useEffect, useState } from "react";
import { Check, Copy, Search } from "lucide-react";
import { api } from "@/lib/client";

type Style = { id: string; title: string; dependent: boolean };

export default function CitationPanel({
  style,
  locale,
  onChange,
  bibliography,
}: {
  style: string;
  locale: string;
  onChange: (s: { style?: string; locale?: string }) => void;
  bibliography: string[];
}) {
  const [q, setQ] = useState("");
  const [styles, setStyles] = useState<Style[]>([]);
  const [total, setTotal] = useState<{ total: number; independent: number } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const r = await api<{ styles: Style[]; total: number; independent: number }>(`/api/styles?q=${encodeURIComponent(q)}`);
        setStyles(r.styles);
        setTotal({ total: r.total, independent: r.independent });
      } catch {
        /* keep previous list */
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  function copy() {
    const div = document.createElement("div");
    div.innerHTML = bibliography.join("\n");
    navigator.clipboard.writeText(div.innerText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-border p-3">
        <div className="text-xs text-muted">
          Gaya aktif: <b className="text-text">{style}</b>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted" />
          <input
            className="input pl-8"
            placeholder={total ? `Cari di ${total.independent.toLocaleString("id-ID")} gaya (+${(total.total - total.independent).toLocaleString("id-ID")} gaya jurnal)…` : "Cari gaya sitasi…"}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-muted">
          Bahasa istilah sitasi
          <select className="rounded border border-border bg-surface px-1 py-0.5" value={locale} onChange={(e) => onChange({ locale: e.target.value })}>
            <option value="id-ID">Indonesia (dkk., t.t., hlm.)</option>
            <option value="en-US">English (et al., n.d., p.)</option>
            <option value="en-GB">English (UK)</option>
          </select>
        </label>
      </div>
      <div className="max-h-[45%] overflow-auto border-b border-border">
        <ul>
          {styles.map((s) => (
            <li key={s.id}>
              <button
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface-2 ${s.id === style ? "font-semibold text-accent" : ""}`}
                onClick={() => onChange({ style: s.id })}
              >
                {s.id === style ? <Check className="size-3.5" /> : <span className="w-3.5" />}
                <span className="flex-1 truncate">{s.title}</span>
                {s.dependent && <span className="chip text-[10px]">jurnal</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex-1 overflow-auto p-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Pratinjau daftar pustaka</h3>
          {bibliography.length > 0 && (
            <button className="btn-ghost text-xs" onClick={copy}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Salin
            </button>
          )}
        </div>
        {bibliography.length ? (
          <div className="font-serif text-sm">
            {bibliography.map((b, i) => (
              <div key={i} className="bib-entry" dangerouslySetInnerHTML={{ __html: b }} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">Belum ada sitasi di dokumen.</p>
        )}
      </div>
    </div>
  );
}
