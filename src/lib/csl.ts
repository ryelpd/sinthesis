import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./db";
import type { CSLItem } from "./types";

// citeproc ships CommonJS without types.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const CSL = require("citeproc");

const CDN = "https://cdn.jsdelivr.net/gh/citation-style-language";
const CACHE = path.join(DATA_DIR, "csl");

export const POPULAR_STYLES: { id: string; title: string }[] = [
  { id: "apa", title: "APA 7th edition" },
  { id: "chicago-author-date", title: "Chicago 17th (author-date)" },
  { id: "chicago-note-bibliography", title: "Chicago 17th (notes & bibliography)" },
  { id: "harvard-cite-them-right", title: "Harvard (Cite Them Right)" },
  { id: "ieee", title: "IEEE" },
  { id: "vancouver", title: "Vancouver" },
  { id: "modern-language-association", title: "MLA 9th edition" },
  { id: "american-medical-association", title: "AMA 11th edition" },
  { id: "nature", title: "Nature" },
  { id: "elsevier-harvard", title: "Elsevier – Harvard" },
  { id: "springer-basic-author-date", title: "Springer – Basic (author-date)" },
  { id: "turabian-author-date", title: "Turabian (author-date)" },
];

async function cached(file: string, url: string): Promise<string> {
  const p = path.join(CACHE, file);
  if (fs.existsSync(p)) return fs.readFileSync(p, "utf8");
  let text = "";
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`Gagal mengambil ${url} (${res.status})`);
      text = await res.text();
      break;
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  return text;
}

export type StyleEntry = { id: string; title: string; dependent: boolean };

function humanize(id: string): string {
  return id
    .split("-")
    .map((w) => (w.length <= 3 && /^(of|and|the|for|de|in|on|des|und)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

let styleIndex: StyleEntry[] | null = null;
export async function listStyles(): Promise<StyleEntry[]> {
  if (styleIndex) return styleIndex;
  const raw = await cached("index.json", "https://data.jsdelivr.com/v1/package/gh/citation-style-language/styles@master/flat");
  const files = (JSON.parse(raw).files as { name: string }[]).map((f) => f.name);
  const popular = new Map(POPULAR_STYLES.map((s) => [s.id, s.title]));
  const entries: StyleEntry[] = [];
  for (const f of files) {
    const m = f.match(/^\/(dependent\/)?([^/]+)\.csl$/);
    if (!m) continue;
    entries.push({ id: (m[1] ? "dependent/" : "") + m[2], title: popular.get(m[2]) ?? humanize(m[2]), dependent: !!m[1] });
  }
  styleIndex = entries;
  return entries;
}

async function loadStyle(id: string): Promise<string> {
  const safe = id.replace(/[^a-z0-9/_-]/gi, "");
  let xml = await cached(`styles/${safe}.csl`, `${CDN}/styles@master/${safe}.csl`);
  const parent = xml.match(/<link[^>]+href="https?:\/\/www\.zotero\.org\/styles\/([^"]+)"[^>]+rel="independent-parent"/);
  if (parent) xml = await cached(`styles/${parent[1]}.csl`, `${CDN}/styles@master/${parent[1]}.csl`);
  return xml;
}

async function loadLocale(lang: string): Promise<string> {
  const safe = lang.replace(/[^a-zA-Z-]/g, "") || "en-US";
  return cached(`locales/${safe}.xml`, `${CDN}/locales@master/locales-${safe}.xml`);
}

export type CiteResult = { clusters: string[]; bibliography: string[]; isNote: boolean; isNumeric: boolean };

/**
 * Formats citation clusters (in document order) and the bibliography.
 * Each cluster is a list of item ids cited together at one place.
 */
export async function formatCitations(styleId: string, lang: string, items: CSLItem[], clusters: string[][]): Promise<CiteResult> {
  const styleXml = await loadStyle(styleId || "apa");
  const locales: Record<string, string> = { "en-US": await loadLocale("en-US") };
  if (lang && lang !== "en-US") {
    try {
      locales[lang] = await loadLocale(lang);
    } catch {
      /* fall back to en-US */
    }
  }
  const byId = new Map(items.map((i) => [i.id, i]));
  const sys = {
    retrieveLocale: (l: string) => locales[l] ?? locales["en-US"],
    retrieveItem: (id: string) => byId.get(id),
  };
  const engine = new CSL.Engine(sys, styleXml, locales[lang] ? lang : "en-US", true);
  const isNote = engine.cslXml?.dataObj?.attrs?.class === "note" || /class="note"/.test(styleXml);
  const isNumeric = /citation-format="numeric"/.test(styleXml);

  // Registry order = first appearance, which numeric styles (IEEE, Vancouver) need.
  const order: string[] = [];
  for (const c of clusters) for (const id of c) if (byId.has(id) && !order.includes(id)) order.push(id);
  engine.updateItems(order);

  engine.setOutputFormat("text");
  const out: string[] = clusters.map((c) => {
    const valid = c.filter((id) => byId.has(id));
    if (!valid.length) return "[?]";
    try {
      return String(engine.makeCitationCluster(valid.map((id) => ({ id }))));
    } catch {
      return "[?]";
    }
  });

  engine.setOutputFormat("html");
  let bibliography: string[] = [];
  if (order.length) {
    const bib = engine.makeBibliography();
    if (bib) bibliography = (bib[1] as string[]).map((s) => s.trim());
  }
  return { clusters: out, bibliography, isNote, isNumeric };
}
