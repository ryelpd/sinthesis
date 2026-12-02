import { deletePaper, getPaper } from "@/lib/db";
import { updateMeta } from "@/lib/ingest";
import type { CSLItem } from "@/lib/types";

export async function GET(_req: Request, ctx: RouteContext<"/api/papers/[id]">) {
  const { id } = await ctx.params;
  const paper = getPaper(id);
  return paper ? Response.json({ paper }) : Response.json({ error: "Tidak ditemukan" }, { status: 404 });
}

export async function PATCH(req: Request, ctx: RouteContext<"/api/papers/[id]">) {
  const { id } = await ctx.params;
  const paper = getPaper(id);
  if (!paper) return Response.json({ error: "Tidak ditemukan" }, { status: 404 });
  const { csl, abstract } = (await req.json()) as { csl: Partial<CSLItem>; abstract?: string };
  updateMeta(id, { ...paper.csl, ...csl, id }, abstract);
  return Response.json({ paper: getPaper(id) });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/papers/[id]">) {
  const { id } = await ctx.params;
  deletePaper(id);
  return Response.json({ ok: true });
}
