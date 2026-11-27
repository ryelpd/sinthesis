import { getChunks } from "@/lib/db";

export async function GET(_req: Request, ctx: RouteContext<"/api/papers/[id]/chunks">) {
  const { id } = await ctx.params;
  return Response.json({ chunks: getChunks(id) });
}
