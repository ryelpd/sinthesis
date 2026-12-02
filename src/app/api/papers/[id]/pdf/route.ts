import fs from "node:fs";
import { getPaperPdfPath } from "@/lib/db";
import { attachPdf } from "@/lib/ingest";

export const maxDuration = 300;

/** Attach a PDF to a reference that so far only has metadata/abstract. */
export async function POST(req: Request, ctx: RouteContext<"/api/papers/[id]/pdf">) {
  const { id } = await ctx.params;
  const f = (await req.formData()).get("file");
  if (!(f instanceof File)) return Response.json({ error: "Tidak ada file" }, { status: 400 });
  const bytes = new Uint8Array(await f.arrayBuffer());
  if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") return Response.json({ error: "Bukan file PDF" }, { status: 400 });
  try {
    return Response.json({ paper: await attachPdf(id, bytes) });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function GET(_req: Request, ctx: RouteContext<"/api/papers/[id]/pdf">) {
  const { id } = await ctx.params;
  const p = getPaperPdfPath(id);
  if (!p || !fs.existsSync(p)) return new Response("PDF tidak tersedia", { status: 404 });
  return new Response(fs.readFileSync(p), {
    headers: { "Content-Type": "application/pdf", "Cache-Control": "private, max-age=3600" },
  });
}
