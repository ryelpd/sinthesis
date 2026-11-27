import type { NextRequest } from "next/server";
import { listPapers } from "@/lib/db";
import { getWork, latestOaWorks, searchWorks, type OAWork } from "@/lib/openalex";

/**
 * Journal browser backed only by legal Open Access sources (OpenAlex index, with
 * full text from repositories, Europe PMC and arXiv when papers are added).
 *
 *   ?q=<DOI | doi.org/arxiv/openalex URL | title>  → resolve one work, or search by title
 *   ?feed=1&topic=..&id=1&page=N                    → newest OA articles
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const inLib = new Set(
    listPapers()
      .map((p) => p.doi?.toLowerCase())
      .filter(Boolean),
  );
  const mark = (w: OAWork) => ({ ...w, inLibrary: !!(w.doi && inLib.has(w.doi.toLowerCase())) });

  try {
    if (sp.get("feed")) {
      const { total, results } = await latestOaWorks({
        topic: sp.get("topic")?.trim() || undefined,
        indonesia: sp.get("id") === "1",
        page: Number(sp.get("page") || 1),
      });
      return Response.json({ total, results: results.map(mark) });
    }

    const q = sp.get("q")?.trim() ?? "";
    if (!q) return Response.json({ error: "Masukkan DOI, URL, atau judul." }, { status: 400 });

    const key = identify(q);
    if (key) {
      try {
        return Response.json({ match: mark(await getWork(key)), results: [] });
      } catch {
        return Response.json({ error: `Karya dengan pengenal "${q}" tidak ditemukan di indeks terbuka.` }, { status: 404 });
      }
    }
    const { total, results } = await searchWorks(q, { perPage: 12 });
    return Response.json({ match: null, total, results: results.map(mark) });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}

/** Extracts a DOI, arXiv id or OpenAlex id from free input; null means "treat as a title". */
function identify(input: string): string | null {
  const s = decodeURIComponent(input.trim());
  const doi = s.match(/10\.\d{4,9}\/[^\s"<>]+/);
  if (doi) return doi[0].replace(/[.,;)\]]+$/, "");
  const arxiv = s.match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})|^(?:arxiv:)?(\d{4}\.\d{4,5})(?:v\d+)?$/i);
  if (arxiv) return `10.48550/arXiv.${arxiv[1] ?? arxiv[2]}`;
  const oa = s.match(/(?:openalex\.org\/(?:works\/)?)?\b(W\d{5,})\b/i);
  if (oa) return oa[1].toUpperCase();
  return null;
}
