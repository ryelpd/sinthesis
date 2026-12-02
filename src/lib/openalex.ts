import "server-only";
import type { CSLItem, CSLName } from "./types";

const BASE = "https://api.openalex.org";

export type OAWork = {
  id: string; // short OpenAlex id, e.g. W2741809807
  title: string;
  authors: string;
  year: number | null;
  date: string | null; // publication date, YYYY-MM-DD
  venue: string | null;
  doi: string | null;
  citedBy: number;
  isOa: boolean;
  oaUrl: string | null;
  pdfUrl: string | null;
  pdfUrls: string[]; // all candidate OA PDF URLs, repositories first
  pmcid: string | null;
  abstract: string | null;
  type: string | null;
  csl: CSLItem;
};

function withKey(url: string): string {
  const key = process.env.OPENALEX_API_KEY;
  if (!key) return url;
  return url + (url.includes("?") ? "&" : "?") + "api_key=" + encodeURIComponent(key);
}

async function get<T>(url: string): Promise<T> {
  const res = await fetch(withKey(url), {
    headers: { "User-Agent": "Sinthesis/0.1 (academic writing assistant)" },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`OpenAlex ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

function invertedToText(inv: Record<string, number[]> | null | undefined): string | null {
  if (!inv) return null;
  const words: string[] = [];
  for (const [w, positions] of Object.entries(inv)) for (const p of positions) words[p] = w;
  const t = words.filter(Boolean).join(" ").trim();
  return t || null;
}

function splitName(display: string): CSLName {
  const parts = display.trim().split(/\s+/);
  if (parts.length === 1) return { literal: display };
  return { family: parts[parts.length - 1], given: parts.slice(0, -1).join(" ") };
}

const TYPE_MAP: Record<string, string> = {
  article: "article-journal",
  "book-chapter": "chapter",
  book: "book",
  dissertation: "thesis",
  preprint: "article",
  review: "article-journal",
  dataset: "dataset",
  report: "report",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function workToOA(w: any): OAWork {
  const id = String(w.id || "").replace("https://openalex.org/", "");
  const doi = w.doi ? String(w.doi).replace(/^https?:\/\/doi\.org\//, "") : null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const authorNames: string[] = (w.authorships ?? []).map((a: any) => a.author?.display_name).filter(Boolean);
  const venue = w.primary_location?.source?.display_name ?? null;
  const abstract = invertedToText(w.abstract_inverted_index);
  const pdfUrl = w.best_oa_location?.pdf_url ?? null;
  const candidates: string[] = [];
  const pmcDigits = w.ids?.pmcid ? String(w.ids.pmcid).match(/(\d+)\/?$/)?.[1] : null;
  if (pmcDigits) candidates.push(`https://europepmc.org/articles/PMC${pmcDigits}?pdf=render`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const locs: any[] = [w.best_oa_location, ...(w.locations ?? [])].filter(Boolean);
  const repoFirst = [...locs].sort((a, b) => Number(b?.source?.type === "repository") - Number(a?.source?.type === "repository"));
  for (const l of repoFirst) if (l?.pdf_url) candidates.push(String(l.pdf_url));
  for (const l of repoFirst) {
    const land = String(l?.landing_page_url ?? "");
    const ax = land.match(/arxiv\.org\/abs\/([^?#]+)/);
    if (ax) candidates.push(`https://arxiv.org/pdf/${ax[1]}`);
  }
  const pdfUrls = [...new Set(candidates)];
  const oaUrl = w.open_access?.oa_url ?? w.best_oa_location?.landing_page_url ?? null;
  const csl: CSLItem = {
    id,
    type: TYPE_MAP[w.type] ?? "article-journal",
    title: w.display_name ?? w.title ?? "Tanpa judul",
    author: authorNames.map(splitName),
    issued: w.publication_year ? { "date-parts": [[w.publication_year]] } : undefined,
    "container-title": venue ?? undefined,
    volume: w.biblio?.volume ?? undefined,
    issue: w.biblio?.issue ?? undefined,
    page: w.biblio?.first_page ? [w.biblio.first_page, w.biblio.last_page].filter(Boolean).join("-") : undefined,
    DOI: doi ?? undefined,
    URL: doi ? `https://doi.org/${doi}` : (w.primary_location?.landing_page_url ?? undefined),
    publisher: w.primary_location?.source?.host_organization_name ?? undefined,
  };
  const names = authorNames.length > 3 ? `${authorNames.slice(0, 3).join(", ")}, dkk.` : authorNames.join(", ");
  return {
    id,
    title: csl.title as string,
    authors: names,
    year: w.publication_year ?? null,
    date: w.publication_date ?? null,
    venue,
    doi,
    citedBy: w.cited_by_count ?? 0,
    isOa: !!w.open_access?.is_oa,
    oaUrl,
    pdfUrl: pdfUrl ?? pdfUrls[0] ?? null,
    pdfUrls,
    pmcid: pmcDigits ? `PMC${pmcDigits}` : null,
    abstract,
    type: w.type ?? null,
    csl,
  };
}

const SELECT =
  "id,display_name,doi,publication_year,publication_date,authorships,primary_location,best_oa_location,locations,ids,open_access,cited_by_count,abstract_inverted_index,type,biblio";

export async function searchWorks(
  q: string,
  opts: { page?: number; perPage?: number; oaOnly?: boolean; fromYear?: number } = {},
): Promise<{ total: number; results: OAWork[] }> {
  const filters: string[] = [];
  if (opts.oaOnly) filters.push("is_oa:true");
  if (opts.fromYear) filters.push(`from_publication_date:${opts.fromYear}-01-01`);
  const params = new URLSearchParams({
    search: q,
    per_page: String(opts.perPage ?? 15),
    page: String(opts.page ?? 1),
    select: SELECT,
  });
  if (filters.length) params.set("filter", filters.join(","));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = await get<{ meta: { count: number }; results: any[] }>(`${BASE}/works?${params}`);
  return { total: data.meta.count, results: data.results.map(workToOA) };
}

/**
 * Newest Open Access journal articles (with abstracts), optionally narrowed by a topic
 * keyword and to works with an author at an Indonesian institution.
 */
export async function latestOaWorks(
  opts: { topic?: string; indonesia?: boolean; page?: number; perPage?: number; days?: number } = {},
): Promise<{ total: number; results: OAWork[] }> {
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const today = new Date();
  const from = new Date(today.getTime() - (opts.days ?? 60) * 86400000);
  const filters = ["is_oa:true", "has_abstract:true", "type:article", `from_publication_date:${day(from)}`, `to_publication_date:${day(today)}`];
  if (opts.indonesia) filters.push("authorships.institutions.country_code:ID");
  const params = new URLSearchParams({
    filter: filters.join(","),
    sort: "publication_date:desc",
    per_page: String(opts.perPage ?? 12),
    page: String(opts.page ?? 1),
    select: SELECT,
  });
  if (opts.topic) params.set("search", opts.topic);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = await get<{ meta: { count: number }; results: any[] }>(`${BASE}/works?${params}`);
  return { total: data.meta.count, results: data.results.map(workToOA) };
}

export async function getWork(idOrDoi: string): Promise<OAWork> {
  const key = idOrDoi.startsWith("10.") ? `doi:${idOrDoi}` : idOrDoi;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = await get<any>(`${BASE}/works/${encodeURIComponent(key)}?select=${SELECT}`);
  return workToOA(w);
}

/** Downloads an Open Access PDF. Returns null if the response is not a real PDF. */
export async function downloadOaPdf(url: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (Sinthesis OA fetcher)", Accept: "application/pdf,*/*" },
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) return null;
    const len = Number(res.headers.get("content-length") || 0);
    if (len > 60 * 1024 * 1024) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > 60 * 1024 * 1024) return null;
    const magic = String.fromCharCode(...buf.slice(0, 5));
    return magic === "%PDF-" ? buf : null;
  } catch {
    return null;
  }
}

function stripXml(s: string): string {
  return s
    .replace(/<xref[^>]*>[\s\S]*?<\/xref>/g, (m) => m.replace(/<[^>]+>/g, ""))
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Open Access full text from Europe PMC's official REST API (JATS XML), split into
 * paragraphs labelled by section, e.g. "Methods ¶3".
 */
export async function fetchPmcFullText(pmcid: string): Promise<{ loc: string; text: string }[]> {
  const res = await fetch(`https://www.ebi.ac.uk/europepmc/webservices/rest/${encodeURIComponent(pmcid)}/fullTextXML`, {
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) return [];
  const xml = await res.text();
  const body = xml.match(/<body[\s\S]*?<\/body>/)?.[0] ?? "";
  const out: { loc: string; text: string }[] = [];
  const re = /<sec[^>]*>|<\/sec>|<title>([\s\S]*?)<\/title>|<p[^>]*>([\s\S]*?)<\/p>/g;
  const stack: string[] = [];
  const counters = new Map<string, number>();
  let m: RegExpExecArray | null;
  let pendingTitle = false;
  while ((m = re.exec(body))) {
    if (m[0].startsWith("<sec")) {
      stack.push("");
      pendingTitle = true;
    } else if (m[0] === "</sec>") {
      stack.pop();
    } else if (m[1] !== undefined) {
      if (pendingTitle && stack.length) stack[stack.length - 1] = stripXml(m[1]);
      pendingTitle = false;
    } else if (m[2] !== undefined) {
      pendingTitle = false;
      const text = stripXml(m[2]);
      if (text.length < 40) continue;
      const section = stack.filter(Boolean).slice(-1)[0] || "Teks utama";
      const n = (counters.get(section) ?? 0) + 1;
      counters.set(section, n);
      out.push({ loc: `${section} ¶${n}`, text });
    }
  }
  return out;
}
