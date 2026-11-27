"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Marked } from "marked";
import { CornerDownLeft, FilePlus2, Loader2, MessageSquareText, Trash2 } from "lucide-react";
import { locLabel, openSource, readSSE } from "@/lib/client";
import type { Segment, SourceRef } from "@/lib/types";
import { AnimatePresence, Stagger, StaggerItem, motion, spring } from "../motion";

type Msg = { role: "user" | "assistant"; content: string; blocks?: Segment[]; error?: string };

const marked = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    html: (t) => t.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
  },
});

function renderAnswer(blocks: Segment[]): { html: string; refs: SourceRef[] } {
  const refs: SourceRef[] = [];
  let md = "";
  for (const b of blocks) {
    md += b.text;
    if (b.refs.length) {
      const nums = b.refs.map((r) => {
        let i = refs.findIndex((x) => x.chunkId === r.chunkId);
        if (i < 0) i = refs.push(r) - 1;
        return i;
      });
      md += nums.map((n) => `⟦${n}⟧`).join("");
    }
  }
  let html = marked.parse(md) as string;
  html = html.replace(/⟦(\d+)⟧/g, (_m, n) => {
    const r = refs[Number(n)];
    return `<button type="button" data-ref="${n}" class="cite-node mx-0.5" title="${(r?.title ?? "").replace(/"/g, "&quot;")} — ${r ? locLabel(r) : ""}">${Number(n) + 1}</button>`;
  });
  return { html, refs };
}

const SUGGESTIONS = [
  "Bandingkan metode penelitian yang digunakan di pustaka saya dalam bentuk tabel.",
  "Apa temuan utama setiap makalah dan di mana mereka saling bertentangan?",
  "Sumber mana yang membahas keterbatasan atau celah penelitian?",
  "Jelaskan bagian metode dari makalah yang paling relevan dengan topik saya.",
];

export default function ChatPanel({
  storageKey,
  paperIds,
  scopeLabel,
  onInsert,
}: {
  storageKey: string;
  paperIds?: string[];
  scopeLabel: string;
  onInsert?: (segments: Segment[]) => void;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setMsgs(JSON.parse(raw));
    } catch {
      /* storage unavailable */
    }
  }, [storageKey]);
  useEffect(() => {
    if (busy) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(msgs.slice(-40)));
    } catch {
      /* storage unavailable */
    }
  }, [msgs, busy, storageKey]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, status]);

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    const history: Msg[] = [...msgs, { role: "user", content: q }];
    setMsgs([...history, { role: "assistant", content: "", blocks: [] }]);
    setInput("");
    setBusy(true);
    setStatus("Menghubungkan…");
    const blocks: Segment[] = [];
    const update = (patch: Partial<Msg>) =>
      setMsgs((m) => {
        const copy = [...m];
        copy[copy.length - 1] = { ...copy[copy.length - 1], ...patch };
        return copy;
      });
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.map((m) => ({ role: m.role, content: m.content })), paperIds }),
      });
      if (!res.ok) {
        const e = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(e.error || `Gagal (${res.status})`);
      }
      await readSSE(res, (ev) => {
        if (ev.t === "status") setStatus(ev.text as string);
        else if (ev.t === "block") blocks.push({ text: "", refs: [] });
        else if (ev.t === "text") {
          if (!blocks.length) blocks.push({ text: "", refs: [] });
          blocks[blocks.length - 1].text += ev.text as string;
          setStatus(null);
          update({ blocks: blocks.map((b) => ({ ...b, refs: [...b.refs] })), content: blocks.map((b) => b.text).join("") });
        } else if (ev.t === "cite") {
          const b = blocks[blocks.length - 1];
          const ref = ev.ref as SourceRef;
          if (b && !b.refs.some((r) => r.chunkId === ref.chunkId)) b.refs.push(ref);
          update({ blocks: blocks.map((x) => ({ ...x, refs: [...x.refs] })) });
        } else if (ev.t === "error") update({ error: ev.error as string });
      });
    } catch (e) {
      update({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
      setStatus(null);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-3 py-2 text-xs text-muted">
        <span>
          Membaca: <b className="text-text">{scopeLabel}</b>
        </span>
        {!!msgs.length && (
          <button className="btn-ghost text-xs" onClick={() => setMsgs([])} disabled={busy}>
            <Trash2 className="size-3.5" /> Bersihkan
          </button>
        )}
      </div>
      <div className="flex-1 space-y-4 overflow-auto p-3">
        {!msgs.length && (
          <div className="space-y-3 pt-4 text-center">
            <motion.div
              className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-accent-soft text-accent"
              initial={{ scale: 0.7, rotate: -10 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={spring}
            >
              <MessageSquareText className="size-5" />
            </motion.div>
            <p className="text-sm text-muted">Ajukan pertanyaan di seluruh pustaka Anda. Setiap jawaban disertai sitasi ke halaman dan paragraf sumber.</p>
            <Stagger as="div" className="space-y-1.5 text-left">
              {SUGGESTIONS.map((s) => (
                <StaggerItem as="div" key={s}>
                  <button
                    className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-left text-xs transition-colors hover:border-accent/40 hover:bg-accent-soft hover:text-accent"
                    onClick={() => send(s)}
                  >
                    {s}
                  </button>
                </StaggerItem>
              ))}
            </Stagger>
          </div>
        )}
        {msgs.map((m, i) => (
          <Message key={i} m={m} last={i === msgs.length - 1} busy={busy} onInsert={onInsert} />
        ))}
        <AnimatePresence>
          {status && (
            <motion.div key="status" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-2 text-xs text-muted">
              <Loader2 className="size-3.5 animate-spin text-accent" /> {status}
            </motion.div>
          )}
        </AnimatePresence>
        <div ref={endRef} />
      </div>
      <form
        className="border-t border-border p-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <div className="relative">
          <textarea
            className="input h-20 resize-none pr-10"
            placeholder="Tanyakan tentang pustaka Anda…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
          />
          <button type="submit" className="btn-primary absolute bottom-2 right-2 px-2" disabled={busy || !input.trim()} aria-label="Kirim">
            <CornerDownLeft className="size-4" />
          </button>
        </div>
      </form>
    </div>
  );
}

function Message({ m, last, busy, onInsert }: { m: Msg; last: boolean; busy: boolean; onInsert?: (s: Segment[]) => void }) {
  const rendered = useMemo(() => (m.role === "assistant" && m.blocks ? renderAnswer(m.blocks) : null), [m]);
  if (m.role === "user")
    return (
      <motion.div {...msgIn} className="ml-8 rounded-2xl rounded-br-md bg-accent px-3 py-2 text-sm text-accent-ink">
        {m.content}
      </motion.div>
    );
  return (
    <motion.div {...msgIn} className="text-sm">
      {rendered && (
        <div
          className="md leading-relaxed"
          dangerouslySetInnerHTML={{ __html: rendered.html }}
          onClick={(e) => {
            const btn = (e.target as HTMLElement).closest("button[data-ref]") as HTMLElement | null;
            if (!btn) return;
            const r = rendered.refs[Number(btn.dataset.ref)];
            if (r) openSource({ paperId: r.paperId, chunkId: r.chunkId, citedText: r.citedText });
          }}
        />
      )}
      {m.error && <div className="mt-1 rounded-md bg-danger-soft px-2 py-1.5 text-xs text-danger">{m.error}</div>}
      {rendered && rendered.refs.length > 0 && !(last && busy) && (
        <div className="mt-2 space-y-1 border-t border-border pt-2">
          {rendered.refs.map((r, i) => (
            <button
              key={r.chunkId}
              className="flex w-full gap-2 rounded px-1 py-0.5 text-left text-xs text-muted hover:bg-surface-2"
              onClick={() => openSource({ paperId: r.paperId, chunkId: r.chunkId, citedText: r.citedText })}
            >
              <span className="cite-node shrink-0">{i + 1}</span>
              <span className="truncate">
                {r.title} — {locLabel(r)}
              </span>
            </button>
          ))}
          {onInsert && (
            <button className="btn mt-1 text-xs" onClick={() => onInsert(m.blocks!)}>
              <FilePlus2 className="size-3.5" /> Sisipkan ke dokumen (dengan sitasi)
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
}

const msgIn = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.3 } };
