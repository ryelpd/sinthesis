import type { NextRequest } from "next/server";
import { listStyles, POPULAR_STYLES } from "@/lib/csl";

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").toLowerCase().trim();
  try {
    const all = await listStyles();
    const independent = all.filter((s) => !s.dependent).length;
    if (!q) return Response.json({ styles: POPULAR_STYLES.map((s) => ({ ...s, dependent: false })), total: all.length, independent });
    const words = q.split(/\s+/);
    const hits = all
      .filter((s) => words.every((w) => s.id.toLowerCase().includes(w) || s.title.toLowerCase().includes(w)))
      .sort((a, b) => Number(a.dependent) - Number(b.dependent) || a.id.length - b.id.length)
      .slice(0, 60);
    return Response.json({ styles: hits, total: all.length, independent });
  } catch (e) {
    return Response.json(
      { styles: POPULAR_STYLES, total: POPULAR_STYLES.length, independent: POPULAR_STYLES.length, error: e instanceof Error ? e.message : "" },
      { status: 200 },
    );
  }
}
