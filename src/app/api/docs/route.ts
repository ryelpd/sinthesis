import { nanoid } from "nanoid";
import { createDoc, listDocs } from "@/lib/db";
import { templateFor } from "@/lib/templates";

export async function GET() {
  return Response.json({ docs: listDocs() });
}

export async function POST(req: Request) {
  const { title, kind, columns } = (await req.json()) as { title?: string; kind?: string; columns?: number };
  const id = nanoid(10);
  const k = kind || "skripsi";
  createDoc({ id, title: title?.trim() || "Dokumen tanpa judul", kind: k, content: templateFor(k), columns: columns === 2 ? 2 : 1 });
  return Response.json({ id });
}
