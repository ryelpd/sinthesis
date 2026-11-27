import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlock, MessageCreateParamsNonStreaming, BetaSearchResultBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { getChunk, getPaper, listPapers, searchChunks } from "./db";
import type { Chunk, Paper, Segment, SourceRef } from "./types";

export const MODEL = "claude-opus-5-5";
// Server-side refusal fallback: if a safety classifier declines, the API retries on a fallback model.
export const BETAS: Anthropic.Beta.AnthropicBeta[] = ["server-side-fallback-2026-07-01"];

let _client: Anthropic | null = null;
export function client(): Anthropic {
  if (!_client) _client = new Anthropic();
  return _client;
}

export class AIError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

export function aiErrorResponse(e: unknown): Response {
  if (e instanceof AIError) return Response.json({ error: e.message }, { status: e.status });
  if (e instanceof Anthropic.AuthenticationError)
    return Response.json({ error: "Kunci API Anthropic tidak valid atau belum diatur (ANTHROPIC_API_KEY di .env.local)." }, { status: 401 });
  if (e instanceof Anthropic.RateLimitError) return Response.json({ error: "Batas permintaan AI tercapai. Coba lagi sebentar lagi." }, { status: 429 });
  if (e instanceof Anthropic.BadRequestError) return Response.json({ error: `Permintaan AI ditolak: ${e.message}` }, { status: 400 });
  if (e instanceof Anthropic.APIError) return Response.json({ error: `Kesalahan layanan AI (${e.status}).` }, { status: 502 });
  const msg = e instanceof Error ? e.message : String(e);
  if (/api key|apiKey|authentication/i.test(msg))
    return Response.json({ error: "ANTHROPIC_API_KEY belum diatur di .env.local." }, { status: 401 });
  return Response.json({ error: msg }, { status: 500 });
}

/** Non-streaming request with fallback + refusal handling. */
export async function create(params: Omit<MessageCreateParamsNonStreaming, "model" | "betas">) {
  const res = await client().beta.messages.create({
    model: MODEL,
    betas: BETAS,
    fallbacks: "default",
    ...params,
  });
  if (res.stop_reason === "refusal") throw new AIError("Permintaan ini tidak dapat diproses oleh AI.", 422);
  return res;
}

export async function json<T>(system: string, user: string, schema: Record<string, unknown>, effort: "low" | "medium" = "low"): Promise<T> {
  const res = await create({
    max_tokens: 16000,
    system,
    output_config: { effort, format: { type: "json_schema", schema } },
    messages: [{ role: "user", content: user }],
  });
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new AIError("Respons AI tidak dapat dibaca.");
  }
}

// ---------------- retrieval ----------------

const STOP = new Set(
  (
    "yang dan di ke dari ini itu dengan untuk pada adalah dalam tidak akan juga atau oleh sebagai karena dapat lebih telah sudah serta bahwa " +
    "the a an of and or to in on for with by is are was were be been this that these those as at from it its into than then their there which " +
    "can may also not such using use used we our they them has have had more most other some"
  ).split(" "),
);

export function localTerms(text: string, max = 12): string[] {
  const freq = new Map<string, number>();
  for (const w of text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []) {
    if (STOP.has(w)) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, max)
    .map(([w]) => w);
}

export function ftsQuery(terms: string[]): string {
  const clean = terms
    .map((t) => t.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim())
    .filter((t) => t.length >= 3 && !STOP.has(t));
  const uniq = [...new Set(clean)].slice(0, 24);
  return uniq.map((t) => (t.includes(" ") || t.includes("-") ? `"${t.replace(/-/g, " ")}"` : `${t}*`)).join(" OR ");
}

const termCache = new Map<string, { terms: string[]; at: number }>();

/** Cross-lingual keyword expansion so Indonesian prose can retrieve English papers (and vice versa). */
export async function expandTerms(text: string, cacheKey?: string): Promise<string[]> {
  if (cacheKey) {
    const hit = termCache.get(cacheKey);
    if (hit && Date.now() - hit.at < 10 * 60_000) return hit.terms;
  }
  const out = await json<{ terms: string[] }>(
    "You generate search keywords for a full-text academic search engine (BM25). Return 8-16 short keywords or 2-3 word phrases that capture the concepts in the text, in BOTH English and Indonesian, including common synonyms and technical terms. No explanations.",
    text.slice(-2500),
    {
      type: "object",
      properties: { terms: { type: "array", items: { type: "string" } } },
      required: ["terms"],
      additionalProperties: false,
    },
  );
  const terms = (out.terms ?? []).slice(0, 16);
  if (cacheKey) termCache.set(cacheKey, { terms, at: Date.now() });
  return terms;
}

export async function retrieve(
  text: string,
  opts: { paperIds?: string[]; limit?: number; expand?: boolean; cacheKey?: string } = {},
): Promise<Chunk[]> {
  const limit = opts.limit ?? 10;
  let terms = localTerms(text);
  let hits = searchChunks(ftsQuery(terms), { paperIds: opts.paperIds, limit: limit * 2 });
  if (opts.expand !== false && hits.length < limit) {
    try {
      terms = [...(await expandTerms(text, opts.cacheKey)), ...terms];
      const more = searchChunks(ftsQuery(terms), { paperIds: opts.paperIds, limit: limit * 2 });
      const seen = new Set(hits.map((h) => h.id));
      hits = [...hits, ...more.filter((m) => !seen.has(m.id))].sort((a, b) => a.score - b.score);
    } catch {
      /* fall back to local terms only */
    }
  }
  // Diversify: at most 3 passages per paper so one source cannot crowd out the rest.
  const perPaper = new Map<string, number>();
  const out: Chunk[] = [];
  for (const h of hits) {
    const n = perPaper.get(h.paperId) ?? 0;
    if (n >= 3) continue;
    perPaper.set(h.paperId, n + 1);
    out.push(h);
    if (out.length >= limit) break;
  }
  return out;
}

// ---------------- source blocks & citation mapping ----------------

function shortAuthors(p: Paper): string {
  const a = p.csl.author ?? [];
  const fam = (n: (typeof a)[number]) => n.family ?? n.literal ?? "";
  if (!a.length) return "Anonim";
  if (a.length === 1) return fam(a[0]);
  if (a.length === 2) return `${fam(a[0])} & ${fam(a[1])}`;
  return `${fam(a[0])} dkk.`;
}

export function locationLabel(page: number, para: number, loc?: string | null): string {
  if (loc) return loc;
  return page > 0 ? `hal. ${page}, paragraf ${para}` : "abstrak";
}

export function chunkTitle(c: Chunk, p: Paper | null): string {
  if (!p) return locationLabel(c.page, c.para, c.loc);
  return `${shortAuthors(p)} (${p.year ?? "t.t."}). ${p.title} — ${locationLabel(c.page, c.para, c.loc)}`;
}

export function toSearchResults(chunks: Chunk[]): BetaSearchResultBlockParam[] {
  const cache = new Map<string, Paper | null>();
  return chunks.map((c) => {
    if (!cache.has(c.paperId)) cache.set(c.paperId, getPaper(c.paperId));
    return {
      type: "search_result",
      source: `chunk:${c.id}`,
      title: chunkTitle(c, cache.get(c.paperId) ?? null),
      content: [{ type: "text", text: c.text }],
      citations: { enabled: true },
    };
  });
}

export function refFromSource(source: string, citedText: string): SourceRef | null {
  if (!source.startsWith("chunk:")) return null;
  const c = getChunk(source.slice(6));
  if (!c) return null;
  const p = getPaper(c.paperId);
  return { chunkId: c.id, paperId: c.paperId, page: c.page, para: c.para, citedText, title: p?.title ?? "", loc: c.loc };
}

export function segmentsFromContent(content: BetaContentBlock[]): Segment[] {
  const segs: Segment[] = [];
  for (const b of content) {
    if (b.type !== "text") continue;
    const refs: SourceRef[] = [];
    for (const c of b.citations ?? []) {
      if (c.type !== "search_result_location") continue;
      const r = refFromSource(c.source, c.cited_text);
      if (r && !refs.some((x) => x.chunkId === r.chunkId)) refs.push(r);
    }
    segs.push({ text: b.text, refs });
  }
  return segs;
}

export function libraryOverview(paperIds?: string[]): string {
  const papers = listPapers().filter((p) => !paperIds?.length || paperIds.includes(p.id));
  if (!papers.length) return "(Pustaka kosong.)";
  return papers
    .map((p) => `- [${p.id}] ${shortAuthors(p)} (${p.year ?? "t.t."}). ${p.title}${p.venue ? `. ${p.venue}` : ""}${p.hasPdf ? "" : " [hanya abstrak]"}`)
    .join("\n");
}
