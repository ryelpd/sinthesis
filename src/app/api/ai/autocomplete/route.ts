import { aiErrorResponse, create, retrieve, segmentsFromContent, toSearchResults } from "@/lib/ai";

type Body = {
  before: string;
  after?: string;
  docTitle?: string;
  sectionTitle?: string;
  paperIds?: string[]; // sources selected for this section; empty = whole library
  strict?: boolean; // only write when the library supports the continuation
  cacheKey?: string;
};

const SYSTEM = `Anda adalah mesin pelengkapan otomatis di Sinthesis, lingkungan penulisan skripsi dan tesis.
Tugas: lanjutkan teks penulis tepat di posisi <KURSOR>.

Aturan:
- Tulis 1-2 kalimat (maksimal sekitar 50 kata) yang menyambung langsung dari teks sebelum kursor. Jangan mengulang teks yang sudah ada, jangan membuka paragraf baru kecuali kalimat sebelumnya sudah selesai dan topiknya berganti.
- Gunakan bahasa dokumen (biasanya Bahasa Indonesia baku) dengan register akademik formal dan istilah teknis yang tepat.
- Setiap klaim faktual, angka, atau temuan harus berasal dari hasil pencarian pustaka pengguna yang disediakan dan harus dikutip dari hasil tersebut. Jangan pernah memakai pengetahuan umum atau data pelatihan untuk klaim faktual.
- Jangan menulis label sitasi sendiri seperti "(Penulis, 2020)" atau "[1]"; sistem menambahkan sitasi secara otomatis dari kutipan Anda.
- Keluarkan HANYA teks lanjutan, tanpa pengantar, tanpa tanda kutip pembungkus.`;

export async function POST(req: Request) {
  try {
    const b = (await req.json()) as Body;
    const before = (b.before ?? "").slice(-3500);
    if (before.trim().length < 15) return Response.json({ segments: [] });
    const query = `${b.sectionTitle ?? ""}\n${before.slice(-700)}`;
    const chunks = await retrieve(query, { paperIds: b.paperIds?.length ? b.paperIds : undefined, limit: 8, cacheKey: b.cacheKey });
    if (b.strict && !chunks.length) return Response.json({ segments: [], reason: "Tidak ada sumber relevan di pustaka untuk bagian ini." });

    const strictRule = b.strict
      ? "Jika hasil pencarian tidak mendukung lanjutan yang bermakna, keluarkan tepat satu karakter: ∅"
      : "Jika hasil pencarian tidak relevan, Anda boleh menulis kalimat penghubung atau argumentatif tanpa klaim faktual dan tanpa sitasi.";

    const res = await create({
      max_tokens: 4000,
      system: SYSTEM,
      output_config: { effort: "low" },
      messages: [
        {
          role: "user",
          content: [
            ...toSearchResults(chunks),
            {
              type: "text",
              text: `Judul dokumen: ${b.docTitle ?? "-"}\nBagian saat ini: ${b.sectionTitle ?? "-"}\n${strictRule}\n\n<dokumen>\n${before}<KURSOR>${(b.after ?? "").slice(0, 400)}\n</dokumen>`,
            },
          ],
        },
      ],
    });
    let segments = segmentsFromContent(res.content);
    const joined = segments.map((s) => s.text).join("").trim();
    if (!joined || joined === "∅") segments = [];
    return Response.json({ segments });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
