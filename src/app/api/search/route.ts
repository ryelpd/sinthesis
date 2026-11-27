import type { NextRequest } from "next/server";
import { json } from "@/lib/ai";
import { listPapers } from "@/lib/db";
import { searchWorks, type OAWork } from "@/lib/openalex";

/**
 * Discovery search over OpenAlex (250M+ scholarly works).
 * "Semantic" mode lets Claude turn a natural-language description into several
 * keyword queries, so relevant papers surface even without the exact keywords.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  const semantic = req.nextUrl.searchParams.get("semantic") === "1";
  const oaOnly = req.nextUrl.searchParams.get("oa") === "1";
  const page = Number(req.nextUrl.searchParams.get("page") || 1);
  const fromYear = Number(req.nextUrl.searchParams.get("from") || 0) || undefined;
  if (!q) return Response.json({ results: [], total: 0, queries: [] });

  try {
    let queries = [q];
    if (semantic) {
      try {
        const out = await json<{ queries: string[] }>(
          "You turn a researcher's description (often Indonesian) into 3 concise English keyword queries for a scholarly search engine (OpenAlex). Use precise technical vocabulary and synonyms the literature would use. Each query 2-6 words.",
          q,
          {
            type: "object",
            properties: { queries: { type: "array", items: { type: "string" } } },
            required: ["queries"],
            additionalProperties: false,
          },
        );
        queries = [...new Set([...(out.queries ?? []).slice(0, 3), q])];
      } catch {
        /* fall back to the literal query */
      }
    }
    const lists = await Promise.all(
      queries.map((qq) => searchWorks(qq, { page, perPage: semantic ? 10 : 20, oaOnly, fromYear }).catch(() => ({ total: 0, results: [] as OAWork[] }))),
    );
    // Reciprocal-rank fusion across the query variants.
    const scores = new Map<string, { w: OAWork; s: number }>();
    lists.forEach((l) =>
      l.results.forEach((w, rank) => {
        const cur = scores.get(w.id) ?? { w, s: 0 };
        cur.s += 1 / (10 + rank);
        scores.set(w.id, cur);
      }),
    );
    const inLib = new Set(listPapers().map((p) => p.doi?.toLowerCase()).filter(Boolean));
    const results = [...scores.values()]
      .sort((a, b) => b.s - a.s)
      .map(({ w }) => ({ ...w, inLibrary: !!(w.doi && inLib.has(w.doi.toLowerCase())) }));
    const total = Math.max(...lists.map((l) => l.total), 0);
    return Response.json({ results, total, queries });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
