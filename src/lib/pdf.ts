import "server-only";
import path from "node:path";
import { pathToFileURL } from "node:url";

type TextItem = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean };

export type ExtractedParagraph = { page: number; para: number; text: string; bbox: [number, number, number, number] };
export type ExtractedPdf = {
  pages: number;
  info: { title?: string; author?: string };
  paragraphs: ExtractedParagraph[];
  firstPagesText: string;
  titleGuess: string | null;
};

type Line = { text: string; x0: number; x1: number; y: number; h: number; size: number };

function median(nums: number[]): number {
  if (!nums.length) return 10;
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function joinLines(lines: Line[]): string {
  let out = "";
  for (const l of lines) {
    const t = l.text.trim();
    if (!t) continue;
    if (!out) out = t;
    else if (/[A-Za-z]-$/.test(out) && /^[a-z]/.test(t)) out = out.slice(0, -1) + t; // de-hyphenate
    else out += " " + t;
  }
  return out.replace(/\s+/g, " ").trim();
}

/** Group pdf.js text items into lines and then paragraphs, keeping bounding boxes. */
function paragraphsFromItems(items: TextItem[]): { text: string; bbox: [number, number, number, number]; size: number }[] {
  const lines: Line[] = [];
  let cur: Line | null = null;
  for (const it of items) {
    if (!it.str && !it.hasEOL) continue;
    const x = it.transform[4];
    const y = it.transform[5];
    const h = Math.abs(it.height || it.transform[3] || 10);
    if (cur && Math.abs(cur.y - y) <= Math.max(2, h * 0.5) && x >= cur.x0 - 2) {
      cur.text += (cur.text && !cur.text.endsWith(" ") && it.str && !it.str.startsWith(" ") && x - cur.x1 > h * 0.15 ? " " : "") + it.str;
      cur.x1 = Math.max(cur.x1, x + it.width);
      cur.h = Math.max(cur.h, h);
      cur.size = Math.max(cur.size, h);
    } else {
      if (cur && cur.text.trim()) lines.push(cur);
      cur = { text: it.str, x0: x, x1: x + it.width, y, h, size: h };
    }
    if (it.hasEOL && cur) {
      if (cur.text.trim()) lines.push(cur);
      cur = null;
    }
  }
  if (cur && cur.text.trim()) lines.push(cur);
  if (!lines.length) return [];

  const lh = median(lines.map((l) => l.h));
  const groups: Line[][] = [];
  let g: Line[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const prev = g[g.length - 1];
    if (prev) {
      const gap = prev.y - l.y; // PDF y grows upward
      const newColumn = gap < -lh * 2; // jumped back up the page
      const bigGap = gap > lh * 1.75;
      const sizeChange = Math.abs(l.size - prev.size) > lh * 0.35;
      const indent = l.x0 - prev.x0 > lh * 0.9 && /[.!?:"”)]$/.test(prev.text.trim());
      if (newColumn || bigGap || sizeChange || indent) {
        groups.push(g);
        g = [];
      }
    }
    g.push(l);
  }
  if (g.length) groups.push(g);

  const paras = groups.map((ls) => ({
    text: joinLines(ls),
    bbox: [
      Math.min(...ls.map((l) => l.x0)),
      Math.min(...ls.map((l) => l.y - l.h * 0.25)),
      Math.max(...ls.map((l) => l.x1)),
      Math.max(...ls.map((l) => l.y + l.h)),
    ] as [number, number, number, number],
    size: median(ls.map((l) => l.size)),
  }));

  // Merge very short fragments (headings, captions) into the following paragraph so
  // every stored passage is large enough to be meaningful as evidence.
  const merged: typeof paras = [];
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i];
    if (p.text.length < 60 && i + 1 < paras.length && paras[i + 1].bbox[3] <= p.bbox[3] + lh) {
      const n = paras[i + 1];
      paras[i + 1] = {
        text: `${p.text} ${n.text}`,
        bbox: [Math.min(p.bbox[0], n.bbox[0]), Math.min(p.bbox[1], n.bbox[1]), Math.max(p.bbox[2], n.bbox[2]), Math.max(p.bbox[3], n.bbox[3])],
        size: n.size,
      };
      continue;
    }
    merged.push(p);
  }
  return merged.filter((p) => p.text.length >= 25);
}

let pdfjsPromise: Promise<typeof import("pdfjs-dist/legacy/build/pdf.mjs")> | null = null;
function pdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
      m.GlobalWorkerOptions.workerSrc = pathToFileURL(
        path.join(process.cwd(), "node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"),
      ).href;
      return m;
    });
  }
  return pdfjsPromise;
}

export async function extractPdf(data: Uint8Array): Promise<ExtractedPdf> {
  const { getDocument } = await pdfjs();
  // pdf.js transfers (detaches) the buffer it is given, so hand it a copy.
  const task = getDocument({ data: data.slice(), useSystemFonts: false, verbosity: 0 });
  const doc = await task.promise;
  const meta = await doc.getMetadata().catch(() => null);
  const info = (meta?.info ?? {}) as { Title?: string; Author?: string };
  const paragraphs: ExtractedParagraph[] = [];
  let firstPagesText = "";
  let titleGuess: string | null = null;

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items = tc.items.filter((i) => "str" in i) as unknown as TextItem[];
    const paras = paragraphsFromItems(items);
    if (p === 1 && paras.length) {
      const biggest = [...paras].sort((a, b) => b.size - a.size)[0];
      if (biggest && biggest.text.length > 10 && biggest.text.length < 300) titleGuess = biggest.text;
    }
    paras.forEach((para, i) => {
      // Split extremely long paragraphs so each passage stays focused.
      const pieces = para.text.length > 2200 ? splitLong(para.text, 1400) : [para.text];
      for (const t of pieces) paragraphs.push({ page: p, para: i + 1, text: t, bbox: para.bbox });
    });
    if (p <= 2) firstPagesText += paras.map((x) => x.text).join("\n") + "\n";
    page.cleanup();
  }
  const pages = doc.numPages;
  await task.destroy();
  return { pages, info: { title: info.Title, author: info.Author }, paragraphs, firstPagesText, titleGuess };
}

function splitLong(text: string, target: number): string[] {
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [text];
  const out: string[] = [];
  let buf = "";
  for (const s of sentences) {
    if ((buf + s).length > target && buf) {
      out.push(buf.trim());
      buf = "";
    }
    buf += s;
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

export function findDoi(text: string): string | null {
  const m = text.match(/\b(10\.\d{4,9}\/[^\s"<>]+)/i);
  return m ? m[1].replace(/[.,;)\]]+$/, "") : null;
}
