import { extractPdf } from "@/lib/pdf";

/** Extracts plain text from an uploaded PDF or text file (used by the translator). */
export async function POST(req: Request) {
  const form = await req.formData();
  const f = form.get("file");
  if (!(f instanceof File)) return Response.json({ error: "Tidak ada file" }, { status: 400 });
  const bytes = new Uint8Array(await f.arrayBuffer());
  if (String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-") {
    const ex = await extractPdf(bytes);
    const text: string[] = [];
    let page = 0;
    for (const p of ex.paragraphs) {
      if (p.page !== page) page = p.page;
      text.push(p.text);
    }
    return Response.json({ text: text.join("\n\n") });
  }
  return Response.json({ text: new TextDecoder().decode(bytes) });
}
