import { getChunk, getPaper } from "@/lib/db";

export async function GET(_req: Request, ctx: RouteContext<"/api/chunks/[id]">) {
  const { id } = await ctx.params;
  const chunk = getChunk(id);
  if (!chunk) return Response.json({ error: "Tidak ditemukan" }, { status: 404 });
  return Response.json({ chunk, paper: getPaper(chunk.paperId) });
}
