import { BETAS, MODEL, aiErrorResponse, client, json } from "@/lib/ai";
import { LANGS } from "@/lib/langs";

export const maxDuration = 300;



type Body = {
  mode?: "translate" | "alternatives";
  text: string;
  source?: string; // "auto" or a code in LANGS
  target: string;
  formality?: "default" | "formal" | "informal";
  domain?: "akademik" | "umum" | "teknis" | "medis" | "hukum";
  glossary?: { from: string; to: string }[];
  context?: string;
};

function systemFor(b: Body) {
  const target = LANGS[b.target] ?? b.target;
  const source = !b.source || b.source === "auto" ? "the detected source language" : (LANGS[b.source] ?? b.source);
  const formality =
    b.formality === "formal" ? "Use a formal register." : b.formality === "informal" ? "Use an informal, conversational register." : "";
  const domain =
    b.domain === "akademik" || !b.domain
      ? "The text is academic writing (thesis/journal). Use precise, standard academic terminology of the target language (for Indonesian: Bahasa Indonesia baku sesuai KBBI/PUEBI)."
      : `The text belongs to the ${b.domain} domain; use that field's standard terminology.`;
  const glossary = b.glossary?.filter((g) => g.from.trim() && g.to.trim()) ?? [];
  return `You are a professional translator. Translate from ${source} into ${target}.
${domain} ${formality}
Rules: output ONLY the translation. Preserve paragraph breaks, lists, Markdown, numbers, units, equations, and in-text citations such as (Smith, 2020) or [3] exactly. Do not add notes or explanations. Keep proper nouns, software names and acronyms unless they have an established translation.${
    glossary.length ? `\nMandatory glossary (always use these renderings):\n${glossary.map((g) => `- "${g.from}" → "${g.to}"`).join("\n")}` : ""
  }`;
}

export async function POST(req: Request) {
  let b: Body;
  try {
    b = await req.json();
  } catch {
    return Response.json({ error: "Body tidak valid" }, { status: 400 });
  }
  if (!b.text?.trim()) return new Response("");

  if (b.mode === "alternatives") {
    try {
      const out = await json<{ alternatives: string[] }>(
        systemFor(b) + "\nNow provide 3 alternative translations of the given sentence that differ in wording or structure, each natural and faithful.",
        `${b.context ? `Context (do not translate):\n${b.context.slice(0, 1500)}\n\n` : ""}Sentence to translate:\n${b.text}`,
        {
          type: "object",
          properties: { alternatives: { type: "array", items: { type: "string" } } },
          required: ["alternatives"],
          additionalProperties: false,
        },
      );
      return Response.json({ alternatives: (out.alternatives ?? []).slice(0, 3) });
    } catch (e) {
      return aiErrorResponse(e);
    }
  }

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const s = client().beta.messages.stream({
          model: MODEL,
          betas: BETAS,
          fallbacks: "default",
          max_tokens: 64000,
          system: systemFor(b),
          output_config: { effort: "low" },
          messages: [{ role: "user", content: b.text.slice(0, 100000) }],
        });
        s.on("text", (t) => controller.enqueue(enc.encode(t)));
        const msg = await s.finalMessage();
        if (msg.stop_reason === "refusal") controller.enqueue(enc.encode("\n\n[Teks ini tidak dapat diterjemahkan oleh AI.]"));
      } catch (e) {
        const r = aiErrorResponse(e);
        const { error } = (await r.json()) as { error: string };
        controller.enqueue(enc.encode(`\n\n[Kesalahan: ${error}]`));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache, no-transform" } });
}
