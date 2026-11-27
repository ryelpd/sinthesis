import { ingestReference } from "@/lib/ingest";
import type { CSLItem, Paper } from "@/lib/types";

/* eslint-disable @typescript-eslint/no-require-imports */
const { Cite } = require("@citation-js/core");
require("@citation-js/plugin-bibtex");
require("@citation-js/plugin-ris");
require("@citation-js/plugin-csl");
/* eslint-enable @typescript-eslint/no-require-imports */

type Body =
  | { kind: "text"; text: string } // BibTeX, RIS or CSL-JSON (exports from Zotero, Mendeley, EndNote, ...)
  | { kind: "zotero"; userId: string; apiKey: string; collection?: string; group?: boolean };

function parseText(text: string): CSLItem[] {
  const cite = new Cite(text.trim());
  return cite.data as CSLItem[];
}

async function fetchZotero(b: Extract<Body, { kind: "zotero" }>): Promise<CSLItem[]> {
  const scope = b.group ? `groups/${encodeURIComponent(b.userId)}` : `users/${encodeURIComponent(b.userId)}`;
  const coll = b.collection ? `/collections/${encodeURIComponent(b.collection)}` : "";
  const items: CSLItem[] = [];
  for (let start = 0; start < 2000; start += 100) {
    const url = `https://api.zotero.org/${scope}${coll}/items/top?format=csljson&limit=100&start=${start}&itemType=-attachment%20||%20note`;
    const res = await fetch(url, {
      headers: { "Zotero-API-Key": b.apiKey, "Zotero-API-Version": "3" },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`Zotero API ${res.status}: ${(await res.text()).slice(0, 160)}`);
    const data = (await res.json()) as { items?: CSLItem[] } | CSLItem[];
    const batch = Array.isArray(data) ? data : (data.items ?? []);
    items.push(...batch);
    if (batch.length < 100) break;
  }
  return items;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Body;
    const items = body.kind === "zotero" ? await fetchZotero(body) : parseText(body.text);
    const papers: Paper[] = [];
    for (const it of items) {
      if (!it.title) continue;
      papers.push(ingestReference({ ...it, id: "" }, body.kind === "zotero" ? "zotero" : "import", it.abstract as string | undefined));
    }
    return Response.json({ papers, count: papers.length });
  } catch (e) {
    return Response.json({ error: `Gagal mengimpor: ${e instanceof Error ? e.message : String(e)}` }, { status: 400 });
  }
}
