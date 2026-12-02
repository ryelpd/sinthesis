import { formatCitations } from "@/lib/csl";
import { getPaper } from "@/lib/db";
import type { CSLItem } from "@/lib/types";

/** Formats in-text citation clusters (document order) and the reference list. */
export async function POST(req: Request) {
  try {
    const { style, locale, clusters } = (await req.json()) as { style: string; locale: string; clusters: string[][] };
    const ids = [...new Set(clusters.flat())];
    const items: CSLItem[] = ids.map((id) => getPaper(id)?.csl).filter((x): x is CSLItem => !!x);
    const result = await formatCitations(style, locale, items, clusters);
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
