import { aiErrorResponse, ftsQuery, json, localTerms, locationLabel } from "@/lib/ai";
import { getPaper, searchChunks } from "@/lib/db";
import { searchWorks } from "@/lib/openalex";

export const maxDuration = 300;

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
  similarity: number; // 0..1 share of the sentence's word 3-grams found in the source
};

type SentenceResult = {
  index: number;
  text: string;
  start: number;
  end: number;
  match: Match | null;
  ai?: { category: string; explanation: string; suggestion: string };
  uncited?: string;
};

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

function shingles(words: string[], n = 3): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + n <= words.length; i++) out.add(words.slice(i, i + n).join(" "));
  return out;
}

function containment(sentence: Set<string>, source: string): number {
  if (!sentence.size) return 0;
  const src = shingles(norm(source));
  let hit = 0;
  for (const s of sentence) if (src.has(s)) hit++;
  return hit / sentence.size;
}

function bestSnippet(sentenceWords: string[], source: string): string {
  const parts = source.match(/[^.!?]+[.!?]*/g) ?? [source];
  const set = new Set(sentenceWords);
  let best = parts[0];
  let score = -1;
  for (const p of parts) {
    const w = norm(p);
    const s = w.filter((x) => set.has(x)).length / Math.max(8, w.length);
    if (s > score) (score = s), (best = p);
  }
  return best.trim().slice(0, 400);
}

const ABBR = /(?:\b(?:dkk|et al|hlm|vol|no|dr|prof|mis|dll|dsb|yth|fig|eq|e\.g|i\.e|cf|vs|pp|p)\.)$/i;

/** Sentence splitter that keeps decimals (0.87), abbreviations (dkk., et al.) and initials intact. */
function splitSentences(text: string): { text: string; start: number; end: number }[] {
  const out: { text: string; start: number; end: number }[] = [];
  let start = 0;
  const push = (end: number) => {
    const raw = text.slice(start, end);
    const t = raw.trim();
    if (t) {
      const s = start + raw.indexOf(t);
      out.push({ text: t, start: s, end: s + t.length });
    }
    start = end;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\n") {
      push(i + 1);
      continue;
    }
    if (ch !== "." && ch !== "!" && ch !== "?") continue;
    const next = text[i + 1];
    if (next !== undefined && !/\s/.test(next)) continue; // 0.87, e.g., URLs
    const head = text.slice(start, i + 1);
    if (ch === "." && (ABBR.test(head) || /\b[A-Z]\.$/.test(head))) continue; // dkk., initials
    const after = text.slice(i + 1).trimStart();
    if (after && !/^[\p{Lu}\p{N}"“'(\[]/u.test(after)) continue; // next sentence should start with a capital
    push(i + 1);
  }
  push(text.length);
  return out;
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

export async function POST(req: Request) {
  try {
    const { text, online = true, ai = true } = (await req.json()) as { text: string; online?: boolean; ai?: boolean };
    if (!text || text.trim().length < 40) return Response.json({ error: "Teks terlalu pendek untuk diperiksa." }, { status: 400 });

    const sentences = splitSentences(text.slice(0, 60000));
    const results: SentenceResult[] = sentences.map((s, index) => ({ index, ...s, match: null }));
    const eligible = results.filter((r) => norm(r.text).length >= 8);

    // 1) Compare against every passage in the user's library.
    for (const r of eligible) {
      const words = norm(r.text);
      const sh = shingles(words);
      const cands = searchChunks(ftsQuery(localTerms(r.text, 8)), { limit: 6 });
      for (const c of cands) {
        const sim = containment(sh, c.text);
        if (sim > (r.match?.similarity ?? 0) && sim >= 0.15) {
          const p = getPaper(c.paperId);
          r.match = {
            kind: "library",
            title: p?.title ?? "",
            authors: p?.authors ?? "",
            year: p?.year ?? null,
            location: locationLabel(c.page, c.para, c.loc),
            paperId: c.paperId,
            chunkId: c.id,
            snippet: bestSnippet(words, c.text),
            similarity: sim,
          };
        }
      }
    }

    // 2) Compare against the open scholarly index (titles + abstracts of 250M+ works).
    let onlineChecked = 0;
    let onlineError: string | null = null;
    if (online) {
      const toCheck = eligible
        .filter((r) => !r.match || r.match.similarity < 0.5)
        .sort((a, b) => b.text.length - a.text.length)
        .slice(0, 20);
      await pool(toCheck, 4, async (r) => {
        try {
          const { results: works } = await searchWorks(r.text.slice(0, 220), { perPage: 4 });
          onlineChecked++;
          const words = norm(r.text);
          const sh = shingles(words);
          for (const w of works) {
            const src = `${w.title}. ${w.abstract ?? ""}`;
            const sim = containment(sh, src);
            if (sim > (r.match?.similarity ?? 0) && sim >= 0.15) {
              r.match = {
                kind: "online",
                title: w.title,
                authors: w.authors,
                year: w.year,
                location: "abstrak",
                url: w.doi ? `https://doi.org/${w.doi}` : w.oaUrl,
                snippet: bestSnippet(words, src),
                similarity: sim,
              };
            }
          }
        } catch (e) {
          onlineError = e instanceof Error ? e.message : String(e);
        }
      });
    }

    // Overall similarity: share of all word 3-grams in the text that were found in a source.
    let total = 0;
    let matched = 0;
    for (const r of results) {
      const n = Math.max(0, norm(r.text).length - 2);
      total += n;
      if (r.match) matched += n * r.match.similarity;
    }
    const score = total ? Math.round((matched / total) * 1000) / 10 : 0;

    // 3) AI review: classify matches, propose paraphrases, find claims that need a citation.
    let aiError: string | null = null;
    if (ai) {
      const flagged = results.filter((r) => r.match && r.match.similarity >= 0.25).slice(0, 15);
      const numbered = results
        .slice(0, 120)
        .map((r) => `[${r.index}] ${r.text}`)
        .join("\n");
      try {
        const out = await json<{
          flags: { index: number; category: string; explanation: string; suggestion: string }[];
          uncited: { index: number; reason: string }[];
        }>(
          "Anda adalah pemeriksa integritas akademik untuk skripsi/tesis di Indonesia. Analisis dengan teliti dan adil. Tulis penjelasan dalam Bahasa Indonesia. Saran parafrase harus dalam bahasa kalimat aslinya, mengubah struktur secara substansial, dan tetap mempertahankan makna.",
          `Teks mahasiswa (bernomor per kalimat):\n${numbered}\n\nKalimat yang mirip dengan sumber:\n${
            flagged
              .map(
                (r) =>
                  `- [${r.index}] kemiripan ${Math.round(r.match!.similarity * 100)}% dengan "${r.match!.title}" (${r.match!.authors}, ${r.match!.year ?? "t.t."}): "${r.match!.snippet}"`,
              )
              .join("\n") || "(tidak ada)"
          }\n\nTugas:\n1. Untuk setiap kalimat yang mirip, tentukan category: "salinan_langsung", "parafrase_dekat", "frasa_umum" (istilah/frasa baku yang wajar), atau "sudah_dikutip" (kalimat sudah memuat sitasi ke sumber itu). Beri explanation singkat dan suggestion parafrase (kosongkan suggestion untuk frasa_umum/sudah_dikutip).\n2. Pada seluruh teks, daftar kalimat yang membuat klaim faktual, statistik, atau mengutip temuan orang lain TANPA sitasi (uncited), dengan alasan singkat. Abaikan kalimat opini penulis, definisi umum, dan kalimat yang sudah bersitasi.`,
          {
            type: "object",
            properties: {
              flags: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    index: { type: "integer" },
                    category: { type: "string", enum: ["salinan_langsung", "parafrase_dekat", "frasa_umum", "sudah_dikutip"] },
                    explanation: { type: "string" },
                    suggestion: { type: "string" },
                  },
                  required: ["index", "category", "explanation", "suggestion"],
                  additionalProperties: false,
                },
              },
              uncited: {
                type: "array",
                items: {
                  type: "object",
                  properties: { index: { type: "integer" }, reason: { type: "string" } },
                  required: ["index", "reason"],
                  additionalProperties: false,
                },
              },
            },
            required: ["flags", "uncited"],
            additionalProperties: false,
          },
        );
        for (const f of out.flags ?? []) {
          const r = results[f.index];
          if (r) r.ai = { category: f.category, explanation: f.explanation, suggestion: f.suggestion };
        }
        for (const u of out.uncited ?? []) {
          const r = results[u.index];
          if (r) r.uncited = u.reason;
        }
      } catch (e) {
        const r = aiErrorResponse(e);
        aiError = ((await r.json()) as { error: string }).error;
      }
    }

    return Response.json({
      score,
      sentences: results,
      stats: {
        sentences: results.length,
        flagged: results.filter((r) => r.match && r.match.similarity >= 0.25).length,
        uncited: results.filter((r) => r.uncited).length,
        onlineChecked,
      },
      onlineError,
      aiError,
    });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
