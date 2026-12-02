import { aiErrorResponse, create, retrieve, segmentsFromContent, toSearchResults } from "@/lib/ai";

const MODES: Record<string, string> = {
  parafrase: "Parafrasekan teks dengan struktur kalimat dan pilihan kata yang berbeda secara substansial, tanpa mengubah makna. Hindari mempertahankan frasa panjang dari teks asli.",
  perpanjang: "Kembangkan teks menjadi paragraf yang lebih lengkap (sekitar 2x panjang) dengan penjelasan, contoh, atau bukti dari sumber pustaka yang diberikan. Kutip sumber untuk setiap klaim faktual.",
  persingkat: "Ringkas teks menjadi sekitar setengah panjangnya tanpa kehilangan gagasan utama.",
  formalkan: "Ubah teks menjadi ragam bahasa akademik formal (Bahasa Indonesia baku sesuai PUEBI/EYD jika teks berbahasa Indonesia).",
  sederhanakan: "Sederhanakan teks agar lebih mudah dipahami, tetap akurat dan akademik.",
  "terjemah-en": "Terjemahkan teks ke Bahasa Inggris akademik yang natural.",
  "terjemah-id": "Terjemahkan teks ke Bahasa Indonesia akademik baku yang natural.",
  argumen: "Tulis satu paragraf yang menyajikan argumen tandingan atau keterbatasan dari klaim dalam teks, berdasarkan sumber pustaka. Kutip sumbernya.",
};

export async function POST(req: Request) {
  try {
    const { text, mode, paperIds } = (await req.json()) as { text: string; mode: string; paperIds?: string[] };
    const instr = MODES[mode];
    if (!instr || !text?.trim()) return Response.json({ error: "Mode atau teks tidak valid" }, { status: 400 });
    const grounded = mode === "perpanjang" || mode === "argumen";
    const chunks = grounded ? await retrieve(text, { paperIds: paperIds?.length ? paperIds : undefined, limit: 8 }) : [];
    const res = await create({
      max_tokens: 8000,
      system:
        "Anda adalah editor akademik untuk skripsi dan tesis. Keluarkan HANYA teks hasil, tanpa pengantar atau komentar. Jangan menulis label sitasi sendiri; jika Anda menggunakan sumber pustaka, kutip dari hasil pencarian dan sistem akan menambahkan sitasi. Jangan menambahkan klaim faktual yang tidak ada di teks asli atau di sumber yang diberikan.",
      output_config: { effort: "low" },
      messages: [
        {
          role: "user",
          content: [...toSearchResults(chunks), { type: "text", text: `Instruksi: ${instr}\n\n<teks>\n${text}\n</teks>` }],
        },
      ],
    });
    return Response.json({ segments: segmentsFromContent(res.content) });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
