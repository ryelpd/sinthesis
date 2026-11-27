import { deleteDoc, getDoc, updateDoc } from "@/lib/db";

export async function GET(_req: Request, ctx: RouteContext<"/api/docs/[id]">) {
  const { id } = await ctx.params;
  const doc = getDoc(id);
  return doc ? Response.json({ doc }) : Response.json({ error: "Tidak ditemukan" }, { status: 404 });
}

export async function PUT(req: Request, ctx: RouteContext<"/api/docs/[id]">) {
  const { id } = await ctx.params;
  if (!getDoc(id)) return Response.json({ error: "Tidak ditemukan" }, { status: 404 });
  updateDoc(id, await req.json());
  return Response.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/docs/[id]">) {
  const { id } = await ctx.params;
  deleteDoc(id);
  return Response.json({ ok: true });
}
