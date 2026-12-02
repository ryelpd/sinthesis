import type Anthropic from "@anthropic-ai/sdk";
import { AIError, BETAS, MODEL, aiErrorResponse, client, libraryOverview, refFromSource, retrieve, toSearchResults } from "@/lib/ai";

export const maxDuration = 300;

type Msg = { role: "user" | "assistant"; content: string };

const TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  {
    name: "search_library",
    description:
      "Full-text search (BM25) over every paragraph of the user's library papers. Returns passages with exact page and paragraph locations. Call it several times with different phrasings (English and Indonesian, synonyms, method names) when needed. Optionally restrict to specific paper ids from the library list.",
    strict: true,
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Keywords or a short phrase to search for" },
        paper_ids: { type: "array", items: { type: "string" }, description: "Optional: restrict to these library paper ids" },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
];

function systemPrompt(paperIds?: string[]) {
  return `Anda adalah Asisten Riset Sinthesis untuk mahasiswa yang menulis skripsi atau tesis.
Anda menjawab pertanyaan tentang pustaka pengguna: memahami bagian metode, membandingkan temuan antar makalah, menemukan sumber sebuah klaim, atau mencari sumber yang membahas konsep tertentu.

Cara kerja:
- Hasil pencarian awal untuk pertanyaan sudah disertakan. Gunakan tool search_library bila perlu bukti tambahan; cari dengan beberapa kueri berbeda bila pertanyaannya luas atau lintas bahasa.
- Setiap pernyataan tentang isi sebuah sumber harus dikutip dari hasil pencarian. Jangan mengarang isi makalah dan jangan memakai pengetahuan umum seolah-olah berasal dari pustaka.
- Jika pustaka tidak memuat jawabannya, katakan terus terang dan sarankan jenis sumber yang perlu dicari (fitur Penemuan Riset).
- Jawab dalam bahasa pengguna (default Bahasa Indonesia). Gunakan Markdown ringan: paragraf pendek, daftar, dan tabel bila membandingkan beberapa makalah.

Pustaka pengguna${paperIds?.length ? " (dibatasi ke sumber terpilih)" : ""}:
${libraryOverview(paperIds)}`;
}

export async function POST(req: Request) {
  let body: { messages: Msg[]; paperIds?: string[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Body tidak valid" }, { status: 400 });
  }
  const history = (body.messages ?? []).filter((m) => m.content?.trim());
  const last = history[history.length - 1];
  if (!last || last.role !== "user") return Response.json({ error: "Pesan terakhir harus dari pengguna" }, { status: 400 });
  const scope = body.paperIds?.length ? body.paperIds : undefined;

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(enc.encode(`data: ${JSON.stringify(obj)}\n\n`));
      try {
        send({ t: "status", text: "Mencari di pustaka…" });
        const initial = await retrieve(last.content, { paperIds: scope, limit: 10 });
        const messages: Anthropic.Beta.BetaMessageParam[] = [
          ...history.slice(0, -1).map((m) => ({ role: m.role, content: m.content })),
          { role: "user", content: [...toSearchResults(initial), { type: "text", text: last.content }] },
        ];
        const system = systemPrompt(scope);

        for (let turn = 0; turn < 6; turn++) {
          send({ t: "status", text: turn === 0 ? "Membaca sumber…" : "Menganalisis hasil pencarian…" });
          const s = client().beta.messages.stream({
            model: MODEL,
            betas: BETAS,
            fallbacks: "default",
            max_tokens: 32000,
            system,
            output_config: { effort: "medium" },
            tools: TOOLS,
            messages,
          });
          for await (const ev of s) {
            if (ev.type === "content_block_start") {
              if (ev.content_block.type === "text") send({ t: "block" });
              else if (ev.content_block.type === "tool_use") send({ t: "status", text: "Mencari bukti tambahan di pustaka…" });
            } else if (ev.type === "content_block_delta") {
              if (ev.delta.type === "text_delta") send({ t: "text", text: ev.delta.text });
              else if (ev.delta.type === "citations_delta" && ev.delta.citation.type === "search_result_location") {
                const ref = refFromSource(ev.delta.citation.source, ev.delta.citation.cited_text);
                if (ref) send({ t: "cite", ref });
              }
            }
          }
          const msg = await s.finalMessage();
          if (msg.stop_reason === "refusal") throw new AIError("Pertanyaan ini tidak dapat diproses oleh AI.", 422);
          if (msg.stop_reason !== "tool_use") break;
          const toolUses = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
          if (msg.stop_reason === "tool_use" && !toolUses.length) break;
          messages.push({ role: "assistant", content: msg.content });
          const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
          for (const tu of toolUses) {
            const input = tu.input as { query?: unknown; paper_ids?: unknown };
            if (tu.name !== "search_library" || typeof input?.query !== "string" || !input.query.trim()) {
              results.push({ type: "tool_result", tool_use_id: tu.id, is_error: true, content: "INVALID_INPUT: query (string) is required" });
              continue;
            }
            const ids = Array.isArray(input.paper_ids) ? input.paper_ids.filter((x): x is string => typeof x === "string") : [];
            send({ t: "status", text: `Mencari: “${input.query}”` });
            const found = await retrieve(input.query, { paperIds: ids.length ? ids : scope, limit: 8, expand: false });
            results.push({
              type: "tool_result",
              tool_use_id: tu.id,
              content: found.length ? toSearchResults(found) : "Tidak ada passage yang cocok. Coba kata kunci lain (mis. dalam Bahasa Inggris).",
            });
          }
          messages.push({ role: "user", content: results });
        }
        send({ t: "done" });
      } catch (e) {
        const r = aiErrorResponse(e);
        const { error } = (await r.json()) as { error: string };
        send({ t: "error", error });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" } });
}
