"use client";
import type { Paper, Segment, SourceRef } from "./types";

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    method: init?.method ?? (init?.json !== undefined ? "POST" : "GET"),
    headers: init?.json !== undefined ? { "Content-Type": "application/json", ...(init?.headers ?? {}) } : init?.headers,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Permintaan gagal (${res.status})`);
  return data;
}

/** Reads a server-sent-events response body and calls onEvent for every JSON event. */
export async function readSSE(res: Response, onEvent: (e: Record<string, unknown>) => void) {
  if (!res.body) return;
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n\n")) >= 0) {
      const raw = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const line = raw.split("\n").find((l) => l.startsWith("data: "));
      if (line) {
        try {
          onEvent(JSON.parse(line.slice(6)));
        } catch {
          /* ignore malformed event */
        }
      }
    }
  }
}

export function locLabel(r: Pick<SourceRef, "page" | "para"> & { loc?: string | null }): string {
  if (r.loc) return r.loc;
  return r.page > 0 ? `hal. ${r.page}, ¶${r.para}` : "abstrak";
}

export function shortCite(p: Paper | undefined): string {
  if (!p) return "Sumber";
  const a = p.csl.author ?? [];
  const fam = (n: (typeof a)[number]) => n.family ?? n.literal ?? "";
  const who = !a.length ? "Anonim" : a.length === 1 ? fam(a[0]) : a.length === 2 ? `${fam(a[0])} & ${fam(a[1])}` : `${fam(a[0])} dkk.`;
  return `${who}, ${p.year ?? "t.t."}`;
}

export function segmentsText(segs: Segment[]): string {
  return segs.map((s) => s.text).join("");
}

/** Dispatches an app-wide request to open the source viewer at an exact passage. */
export function openSource(detail: { paperId: string; chunkId?: string; citedText?: string }) {
  window.dispatchEvent(new CustomEvent("sinthesis:open-source", { detail }));
}

type PMJson = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: PMJson[] };

/** Plain text of a saved TipTap document: blocks separated by blank lines, citations as their labels. */
export function docToText(content: unknown): string {
  const blocks: string[] = [];
  const inline = (n: PMJson): string => {
    if (n.type === "text") return n.text ?? "";
    if (n.type === "citation") return String(n.attrs?.label ?? "");
    if (n.type === "hardBreak") return "\n";
    return (n.content ?? []).map(inline).join("");
  };
  const walk = (n: PMJson) => {
    if (n.type === "paragraph" || n.type === "heading") {
      const t = inline(n).trim();
      if (t) blocks.push(t);
    } else (n.content ?? []).forEach(walk);
  };
  walk((content ?? {}) as PMJson);
  return blocks.join("\n\n");
}
