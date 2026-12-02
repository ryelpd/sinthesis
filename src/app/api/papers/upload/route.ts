import { ingestUploadedPdf } from "@/lib/ingest";
import type { Paper } from "@/lib/types";

export const maxDuration = 300;

export async function POST(req: Request) {
  const form = await req.formData();
  const files = form.getAll("file").filter((f): f is File => f instanceof File);
  if (!files.length) return Response.json({ error: "Tidak ada file PDF." }, { status: 400 });
  const papers: Paper[] = [];
  const errors: string[] = [];
  for (const f of files) {
    if (f.size > 60 * 1024 * 1024) {
      errors.push(`${f.name}: lebih dari 60 MB`);
      continue;
    }
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") {
      errors.push(`${f.name}: bukan file PDF`);
      continue;
    }
    try {
      papers.push(await ingestUploadedPdf(bytes, f.name));
    } catch (e) {
      errors.push(`${f.name}: ${e instanceof Error ? e.message : "gagal diproses"}`);
    }
  }
  return Response.json({ papers, errors });
}
