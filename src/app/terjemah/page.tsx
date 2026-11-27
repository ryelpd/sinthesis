"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, BookA, Check, Copy, FileUp, Loader2, Plus, Trash2, X } from "lucide-react";
import AppHeader from "@/components/AppHeader";
import { api } from "@/lib/client";
import { LANGS } from "@/lib/langs";
import { AnimatePresence, FadeIn, motion, popIn } from "@/components/motion";

type Glossary = { from: string; to: string }[];

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function saveLocal(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}

export default function TerjemahPage() {
  const [source, setSource] = useState("auto");
  const [target, setTarget] = useState("en");
  const [formality, setFormality] = useState<"default" | "formal" | "informal">("formal");
  const [domain, setDomain] = useState<"akademik" | "umum" | "teknis" | "medis" | "hukum">("akademik");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [busy, setBusy] = useState(false);
  const [glossary, setGlossary] = useState<Glossary>([]);
  const [showGloss, setShowGloss] = useState(false);
  const [copied, setCopied] = useState(false);
  const [alt, setAlt] = useState<{ sentence: string; options: string[] | null; x: number; y: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Restore per-viewer preferences after mount (localStorage is unavailable during SSR).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGlossary(loadLocal<Glossary>("sinthesis-glossary", []));
    const p = loadLocal<{ target?: string; formality?: typeof formality }>("sinthesis-translate-prefs", {});
    if (p.target) setTarget(p.target);
    if (p.formality) setFormality(p.formality);
  }, []);
  useEffect(() => {
    saveLocal("sinthesis-glossary", glossary);
  }, [glossary]);
  useEffect(() => {
    saveLocal("sinthesis-translate-prefs", { target, formality });
  }, [target, formality]);

  async function translate(text: string) {
    abortRef.current?.abort();
    if (!text.trim()) {
      setOutput("");
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setOutput("");
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, source, target, formality, domain, glossary }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const e = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(e.error || `Gagal (${res.status})`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let acc = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        setOutput(acc);
      }
    } catch (e) {
      if (!ctrl.signal.aborted) setOutput(`[${e instanceof Error ? e.message : String(e)}]`);
    } finally {
      if (abortRef.current === ctrl) setBusy(false);
    }
  }

  // Translate as you type (debounced), like DeepL.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => translate(input), 900);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, source, target, formality, domain, glossary]);

  function swap() {
    if (source === "auto") return;
    setSource(target);
    setTarget(source);
    setInput(output);
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    setBusy(true);
    try {
      const r = await fetch("/api/extract-text", { method: "POST", body: fd });
      const { text } = (await r.json()) as { text: string };
      setInput(text);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function showAlternatives(e: React.MouseEvent<HTMLDivElement>) {
    const sel = window.getSelection()?.toString().trim();
    let sentence = sel;
    if (!sentence) {
      // Pick the sentence under the cursor.
      const range = document.caretRangeFromPoint?.(e.clientX, e.clientY);
      const node = range?.startContainer;
      if (!node || node.nodeType !== Node.TEXT_NODE) return;
      const text = node.textContent ?? "";
      const off = range!.startOffset;
      const start = Math.max(text.lastIndexOf(". ", off - 1) + 1, text.lastIndexOf("\n", off - 1) + 1, 0);
      let end = text.indexOf(". ", off);
      end = end < 0 ? text.length : end + 1;
      sentence = text.slice(start, end).trim();
    }
    if (!sentence || sentence.length < 3 || busy) return;
    setAlt({ sentence, options: null, x: e.clientX, y: e.clientY });
    try {
      const r = await api<{ alternatives: string[] }>("/api/translate", {
        json: { mode: "alternatives", text: sentence, context: input, source: target, target, formality, domain, glossary },
      });
      setAlt((a) => (a && a.sentence === sentence ? { ...a, options: r.alternatives } : a));
    } catch {
      setAlt(null);
    }
  }

  function pickAlternative(o: string) {
    if (!alt) return;
    setOutput((out) => out.replace(alt.sentence, o));
    setAlt(null);
  }

  const langOptions = Object.entries(LANGS);

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h1 className="mr-4 text-2xl font-medium tracking-[-0.03em]">Penerjemah akademik</h1>
          <select className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm outline-none transition-colors hover:border-border-strong focus:border-accent" value={domain} onChange={(e) => setDomain(e.target.value as typeof domain)}>
            <option value="akademik">Ranah: Akademik</option>
            <option value="umum">Ranah: Umum</option>
            <option value="teknis">Ranah: Teknik/Komputer</option>
            <option value="medis">Ranah: Kesehatan</option>
            <option value="hukum">Ranah: Hukum</option>
          </select>
          <select className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm outline-none transition-colors hover:border-border-strong focus:border-accent" value={formality} onChange={(e) => setFormality(e.target.value as typeof formality)}>
            <option value="formal">Formal</option>
            <option value="default">Otomatis</option>
            <option value="informal">Informal</option>
          </select>
          <button className={`btn ${showGloss ? "bg-surface-2" : ""}`} onClick={() => setShowGloss((s) => !s)}>
            <BookA className="size-4" /> Glosarium {glossary.length ? `(${glossary.length})` : ""}
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            <FileUp className="size-4" /> Terjemahkan file (.pdf/.txt)
          </button>
          <input ref={fileRef} type="file" accept=".pdf,.txt,.md" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </div>

        <AnimatePresence initial={false}>
        {showGloss && (
          <motion.div
            key="gloss"
            className="mb-3 overflow-hidden"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
          >
          <div className="card p-3">
            <p className="mb-2 text-xs text-muted">Istilah wajib: AI selalu menerjemahkan istilah sumber menjadi padanan yang Anda tentukan (mis. “machine learning” → “pembelajaran mesin”).</p>
            <div className="space-y-1.5">
              {glossary.map((g, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input className="input" value={g.from} placeholder="Istilah sumber" onChange={(e) => setGlossary(glossary.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} />
                  <span className="text-muted">→</span>
                  <input className="input" value={g.to} placeholder="Terjemahan" onChange={(e) => setGlossary(glossary.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} />
                  <button className="btn-ghost" onClick={() => setGlossary(glossary.filter((_, j) => j !== i))}>
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
              <button className="btn text-xs" onClick={() => setGlossary([...glossary, { from: "", to: "" }])}>
                <Plus className="size-3.5" /> Tambah istilah
              </button>
            </div>
          </div>
          </motion.div>
        )}
        </AnimatePresence>

        <FadeIn className="card grid overflow-hidden md:grid-cols-2">
          <div className="flex flex-col border-b border-border md:border-b-0 md:border-r">
            <div className="flex items-center gap-2 border-b border-border px-3 py-2">
              <select className="bg-transparent text-sm font-medium outline-none" value={source} onChange={(e) => setSource(e.target.value)}>
                <option value="auto">Deteksi bahasa</option>
                {langOptions.map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <button className="btn-ghost ml-auto" onClick={swap} disabled={source === "auto"} title="Tukar bahasa">
                <ArrowLeftRight className="size-4" />
              </button>
            </div>
            <div className="relative flex-1">
              <textarea
                className="h-[55vh] w-full resize-none bg-transparent p-4 font-serif text-[1.05rem] leading-relaxed outline-none"
                placeholder="Ketik atau tempel teks untuk diterjemahkan…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              {input && (
                <button className="btn-ghost absolute right-2 top-2" onClick={() => setInput("")} title="Hapus">
                  <X className="size-4" />
                </button>
              )}
            </div>
            <div className="border-t border-border px-3 py-1.5 text-right text-xs text-muted">{input.length.toLocaleString("id-ID")} karakter</div>
          </div>
          <div className="flex flex-col bg-surface-2/40">
            <div className="flex items-center gap-2 border-b border-border px-3 py-2">
              <select className="bg-transparent text-sm font-medium outline-none" value={target} onChange={(e) => setTarget(e.target.value)}>
                {langOptions.map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              {busy && <Loader2 className="size-4 animate-spin text-muted" />}
              <button
                className="btn-ghost ml-auto"
                disabled={!output}
                onClick={() => {
                  navigator.clipboard.writeText(output);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              </button>
            </div>
            <div className="h-[55vh] cursor-text overflow-auto whitespace-pre-wrap p-4 font-serif text-[1.05rem] leading-relaxed" onClick={showAlternatives}>
              {output || <span className="text-muted">Terjemahan</span>}
            </div>
            <div className="border-t border-border px-3 py-1.5 text-xs text-muted">Klik kalimat hasil terjemahan untuk melihat alternatif.</div>
          </div>
        </FadeIn>
      </main>

      <AnimatePresence>
      {alt && (
        <div key="alt" className="fixed inset-0 z-40" onClick={() => setAlt(null)}>
          <motion.div
            {...popIn}
            className="pop absolute w-96 p-2"
            style={{ left: Math.min(alt.x, window.innerWidth - 400), top: alt.y + 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 px-1 text-xs font-medium text-muted">Alternatif</div>
            {!alt.options ? (
              <div className="flex items-center gap-2 p-2 text-sm text-muted">
                <Loader2 className="size-4 animate-spin" /> Mencari alternatif…
              </div>
            ) : (
              alt.options.map((o) => (
                <button key={o} className="block w-full rounded px-2 py-1.5 text-left font-serif text-sm hover:bg-surface-2" onClick={() => pickAlternative(o)}>
                  {o}
                </button>
              ))
            )}
          </motion.div>
        </div>
      )}
      </AnimatePresence>
    </div>
  );
}
