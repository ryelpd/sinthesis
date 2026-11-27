import { aiErrorResponse, create, retrieve, segmentsFromContent, toSearchResults } from "@/lib/ai";

/** Finds passages in the library that support (or contradict) a claim the writer selected. */
export async function POST(req: Request) {
  try {
    const { text, paperIds } = (await req.json()) as { text: string; paperIds?: string[] };
    if (!text?.trim()) return Response.json({ segments: [] });
    const chunks = await retrieve(text, { paperIds: paperIds?.length ? paperIds : undefined, limit: 10 });
    if (!chunks.length) return Response.json({ segments: [], empty: true });
    const res = await create({
      max_tokens: 6000,
      system:
        "Anda membantu mahasiswa memverifikasi klaim dalam skripsi/tesis terhadap pustaka mereka. Untuk setiap sumber yang relevan, tulis satu kalimat singkat yang menyatakan apakah sumber itu MENDUKUNG, MEMBANTAH, atau HANYA TERKAIT dengan klaim, lalu kutip bagian sumber yang tepat. Abaikan sumber yang tidak relevan. Jika tidak ada yang relevan, katakan demikian. Gunakan Bahasa Indonesia.",
      output_config: { effort: "low" },
      messages: [{ role: "user", content: [...toSearchResults(chunks), { type: "text", text: `Klaim: "${text}"` }] }],
    });
    return Response.json({ segments: segmentsFromContent(res.content) });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
