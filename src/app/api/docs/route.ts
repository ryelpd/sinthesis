import { nanoid } from "nanoid";
import { createDoc, listDocs } from "@/lib/db";
import { templateFor } from "@/lib/templates";

export async function GET() {
  return Response.json({ docs: listDocs() });
}

export async function POST(req: Request) {
  const { title, kind } = (await req.json()) as { title?: string; kind?: string };
  const id = nanoid(10);
  const k = kind || "skripsi";
  createDoc({ id, title: title?.trim() || "Dokumen tanpa judul", kind: k, content: templateFor(k) });
  return Response.json({ id });
}
