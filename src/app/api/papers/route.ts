import { listPapers } from "@/lib/db";
import { ingestOpenAlex } from "@/lib/ingest";
import { getWork } from "@/lib/openalex";

export async function GET() {
  return Response.json({ papers: listPapers() });
}

/** Add a paper from the discovery index (OpenAlex id or DOI). */
export async function POST(req: Request) {
  try {
    const { openalexId, doi } = (await req.json()) as { openalexId?: string; doi?: string };
    const key = openalexId || doi;
    if (!key) return Response.json({ error: "openalexId atau doi diperlukan" }, { status: 400 });
    const work = await getWork(key.trim());
    const paper = await ingestOpenAlex(work);
    return Response.json({ paper });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
