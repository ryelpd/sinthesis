import "server-only";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import type { Chunk, CSLItem, DocFull, DocMeta, Paper } from "./types";

export const DATA_DIR = path.join(process.cwd(), "data");
export const PDF_DIR = path.join(DATA_DIR, "pdfs");

const g = globalThis as unknown as { __sinthesisDb?: DatabaseSync; __sinthesisSchema?: number };
const SCHEMA = 3;

/** Additive migrations; safe to run repeatedly (also after hot reloads in dev). */
function migrate(db: DatabaseSync) {
  const cols = (db.prepare(`PRAGMA table_info(chunks)`).all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes("loc")) db.exec(`ALTER TABLE chunks ADD COLUMN loc TEXT`);
  const docCols = (db.prepare(`PRAGMA table_info(documents)`).all() as { name: string }[]).map((c) => c.name);
  if (docCols.length && !docCols.includes("columns")) db.exec(`ALTER TABLE documents ADD COLUMN columns INTEGER NOT NULL DEFAULT 1`);
  g.__sinthesisSchema = SCHEMA;
}

function open(): DatabaseSync {
  fs.mkdirSync(PDF_DIR, { recursive: true });
  const db = new DatabaseSync(path.join(DATA_DIR, "sinthesis.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS papers (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      authors TEXT NOT NULL DEFAULT '',
      year INTEGER,
      venue TEXT,
      doi TEXT,
      url TEXT,
      abstract TEXT,
      csl TEXT NOT NULL,
      pdf_path TEXT,
      oa_url TEXT,
      source TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ready',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS chunks (
      rowid INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT UNIQUE NOT NULL,
      paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
      page INTEGER NOT NULL,
      para INTEGER NOT NULL,
      text TEXT NOT NULL,
      bbox TEXT
    );
    CREATE INDEX IF NOT EXISTS chunks_paper ON chunks(paper_id);
    CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
      text, content='chunks', content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2'
    );
    CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN
      INSERT INTO chunks_fts(rowid, text) VALUES (new.rowid, new.text);
    END;
    CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON chunks BEGIN
      INSERT INTO chunks_fts(chunks_fts, rowid, text) VALUES ('delete', old.rowid, old.text);
    END;
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      kind TEXT NOT NULL,
      content TEXT NOT NULL,
      style TEXT NOT NULL DEFAULT 'apa',
      locale TEXT NOT NULL DEFAULT 'id-ID',
      section_sources TEXT NOT NULL DEFAULT '{}',
      words INTEGER NOT NULL DEFAULT 0,
      columns INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL
    );
  `);
  migrate(db);
  return db;
}

export function db(): DatabaseSync {
  if (!g.__sinthesisDb) g.__sinthesisDb = open();
  else if (g.__sinthesisSchema !== SCHEMA) migrate(g.__sinthesisDb);
  return g.__sinthesisDb;
}

type Row = Record<string, unknown>;

function rowToPaper(r: Row): Paper {
  return {
    id: r.id as string,
    title: r.title as string,
    authors: r.authors as string,
    year: (r.year as number | null) ?? null,
    venue: (r.venue as string | null) ?? null,
    doi: (r.doi as string | null) ?? null,
    url: (r.url as string | null) ?? null,
    abstract: (r.abstract as string | null) ?? null,
    csl: JSON.parse(r.csl as string) as CSLItem,
    hasPdf: !!r.pdf_path,
    oaUrl: (r.oa_url as string | null) ?? null,
    source: r.source as string,
    status: r.status as Paper["status"],
    chunkCount: Number(r.chunk_count ?? 0),
    createdAt: r.created_at as number,
  };
}

const PAPER_SELECT = `SELECT p.*, (SELECT COUNT(*) FROM chunks c WHERE c.paper_id = p.id) AS chunk_count FROM papers p`;

export function listPapers(): Paper[] {
  return (db().prepare(`${PAPER_SELECT} ORDER BY p.created_at DESC`).all() as Row[]).map(rowToPaper);
}

export function getPaper(id: string): Paper | null {
  const r = db().prepare(`${PAPER_SELECT} WHERE p.id = ?`).get(id) as Row | undefined;
  return r ? rowToPaper(r) : null;
}

export function getPaperPdfPath(id: string): string | null {
  const r = db().prepare(`SELECT pdf_path FROM papers WHERE id = ?`).get(id) as Row | undefined;
  return (r?.pdf_path as string | null) ?? null;
}

export function findPaperByDoi(doi: string): Paper | null {
  const r = db().prepare(`${PAPER_SELECT} WHERE lower(p.doi) = lower(?)`).get(doi) as Row | undefined;
  return r ? rowToPaper(r) : null;
}

export type NewPaper = {
  id: string;
  csl: CSLItem;
  abstract?: string | null;
  pdfPath?: string | null;
  oaUrl?: string | null;
  source: string;
  status?: Paper["status"];
};

export function displayAuthors(csl: CSLItem): string {
  const names = (csl.author ?? []).map((a) => a.literal ?? [a.given, a.family].filter(Boolean).join(" "));
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")}, dkk.`;
}

export function cslYear(csl: CSLItem): number | null {
  const y = csl.issued?.["date-parts"]?.[0]?.[0];
  const n = typeof y === "string" ? parseInt(y, 10) : y;
  return n && Number.isFinite(n) ? n : null;
}

export function insertPaper(p: NewPaper) {
  const csl = { ...p.csl, id: p.id };
  db()
    .prepare(
      `INSERT INTO papers (id,title,authors,year,venue,doi,url,abstract,csl,pdf_path,oa_url,source,status,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      p.id,
      csl.title || "Tanpa judul",
      displayAuthors(csl),
      cslYear(csl),
      (csl["container-title"] as string) || null,
      csl.DOI || null,
      csl.URL || null,
      p.abstract ?? (csl.abstract as string) ?? null,
      JSON.stringify(csl),
      p.pdfPath ?? null,
      p.oaUrl ?? null,
      p.source,
      p.status ?? "ready",
      Date.now(),
    );
}

export function updatePaperMeta(id: string, csl: CSLItem, abstract?: string | null) {
  const full = { ...csl, id };
  db()
    .prepare(
      `UPDATE papers SET title=?, authors=?, year=?, venue=?, doi=?, url=?, abstract=COALESCE(?, abstract), csl=? WHERE id=?`,
    )
    .run(
      full.title || "Tanpa judul",
      displayAuthors(full),
      cslYear(full),
      (full["container-title"] as string) || null,
      full.DOI || null,
      full.URL || null,
      abstract ?? null,
      JSON.stringify(full),
      id,
    );
}

export function setPaperStatus(id: string, status: Paper["status"], pdfPath?: string) {
  if (pdfPath !== undefined) {
    db().prepare(`UPDATE papers SET status=?, pdf_path=? WHERE id=?`).run(status, pdfPath, id);
  } else {
    db().prepare(`UPDATE papers SET status=? WHERE id=?`).run(status, id);
  }
}

export function deletePaper(id: string) {
  const pdf = getPaperPdfPath(id);
  db().prepare(`DELETE FROM chunks WHERE paper_id=?`).run(id);
  db().prepare(`DELETE FROM papers WHERE id=?`).run(id);
  if (pdf) fs.rmSync(pdf, { force: true });
}

export function replaceChunks(paperId: string, chunks: (Omit<Chunk, "paperId" | "loc"> & { loc?: string | null })[]) {
  const d = db();
  d.exec("BEGIN");
  try {
    d.prepare(`DELETE FROM chunks WHERE paper_id=?`).run(paperId);
    const ins = d.prepare(`INSERT INTO chunks (id,paper_id,page,para,text,bbox,loc) VALUES (?,?,?,?,?,?,?)`);
    for (const c of chunks) ins.run(c.id, paperId, c.page, c.para, c.text, c.bbox ? JSON.stringify(c.bbox) : null, c.loc ?? null);
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

function rowToChunk(r: Row): Chunk {
  return {
    id: r.id as string,
    paperId: r.paper_id as string,
    page: r.page as number,
    para: r.para as number,
    text: r.text as string,
    bbox: r.bbox ? (JSON.parse(r.bbox as string) as Chunk["bbox"]) : null,
    loc: (r.loc as string | null) ?? null,
  };
}

export function getChunk(id: string): Chunk | null {
  const r = db().prepare(`SELECT * FROM chunks WHERE id=?`).get(id) as Row | undefined;
  return r ? rowToChunk(r) : null;
}

export function getChunks(paperId: string): Chunk[] {
  return (db().prepare(`SELECT * FROM chunks WHERE paper_id=? ORDER BY page, para`).all(paperId) as Row[]).map(rowToChunk);
}

/** BM25 full-text search over passages, optionally restricted to a set of papers. */
export function searchChunks(ftsQuery: string, opts: { paperIds?: string[]; limit?: number } = {}): (Chunk & { score: number })[] {
  if (!ftsQuery.trim()) return [];
  const limit = opts.limit ?? 12;
  const params: (string | number)[] = [ftsQuery];
  let filter = "";
  if (opts.paperIds && opts.paperIds.length) {
    filter = ` AND c.paper_id IN (${opts.paperIds.map(() => "?").join(",")})`;
    params.push(...opts.paperIds);
  }
  params.push(limit);
  try {
    const rows = db()
      .prepare(
        `SELECT c.*, bm25(chunks_fts) AS score FROM chunks_fts
         JOIN chunks c ON c.rowid = chunks_fts.rowid
         WHERE chunks_fts MATCH ?${filter}
         ORDER BY score LIMIT ?`,
      )
      .all(...params) as Row[];
    return rows.map((r) => ({ ...rowToChunk(r), score: r.score as number }));
  } catch {
    return [];
  }
}

// ---------- documents ----------

function rowToDocMeta(r: Row): DocMeta {
  return {
    id: r.id as string,
    title: r.title as string,
    kind: r.kind as string,
    style: r.style as string,
    locale: r.locale as string,
    columns: r.columns === 2 ? 2 : 1,
    updatedAt: r.updated_at as number,
    words: r.words as number,
  };
}

export function listDocs(): DocMeta[] {
  return (db().prepare(`SELECT id,title,kind,style,locale,columns,updated_at,words,content FROM documents ORDER BY updated_at DESC`).all() as Row[]).map((r) => {
    const { excerpt, citations } = summarize(r.content as string);
    return { ...rowToDocMeta(r), excerpt, citations };
  });
}

type PMJson = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: PMJson[] };

/** First body paragraph (for list previews) and the number of citations in a saved TipTap document. */
function summarize(json: string): { excerpt: string; citations: number } {
  let excerpt = "";
  let citations = 0;
  const text = (n: PMJson): string => (n.type === "text" ? (n.text ?? "") : (n.content ?? []).map(text).join(""));
  const walk = (n: PMJson) => {
    if (n.type === "citation") citations++;
    if (n.type === "paragraph" && !excerpt) excerpt = text(n).replace(/\s+/g, " ").trim();
    (n.content ?? []).forEach(walk);
  };
  try {
    walk(JSON.parse(json) as PMJson);
  } catch {
    /* unreadable content: no preview */
  }
  return { excerpt: excerpt.slice(0, 240), citations };
}

export function getDoc(id: string): DocFull | null {
  const r = db().prepare(`SELECT * FROM documents WHERE id=?`).get(id) as Row | undefined;
  if (!r) return null;
  return {
    ...rowToDocMeta(r),
    content: JSON.parse(r.content as string),
    sectionSources: JSON.parse(r.section_sources as string),
  };
}

export function createDoc(d: { id: string; title: string; kind: string; content: unknown; style?: string; locale?: string; columns?: 1 | 2 }) {
  db()
    .prepare(`INSERT INTO documents (id,title,kind,content,style,locale,columns,updated_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(d.id, d.title, d.kind, JSON.stringify(d.content), d.style ?? "apa", d.locale ?? "id-ID", d.columns ?? 1, Date.now());
}

export function updateDoc(
  id: string,
  patch: Partial<{ title: string; content: unknown; style: string; locale: string; sectionSources: Record<string, string[]>; words: number; columns: 1 | 2 }>,
) {
  const sets: string[] = [];
  const vals: (string | number)[] = [];
  if (patch.title !== undefined) (sets.push("title=?"), vals.push(patch.title));
  if (patch.content !== undefined) (sets.push("content=?"), vals.push(JSON.stringify(patch.content)));
  if (patch.style !== undefined) (sets.push("style=?"), vals.push(patch.style));
  if (patch.locale !== undefined) (sets.push("locale=?"), vals.push(patch.locale));
  if (patch.sectionSources !== undefined) (sets.push("section_sources=?"), vals.push(JSON.stringify(patch.sectionSources)));
  if (patch.words !== undefined) (sets.push("words=?"), vals.push(patch.words));
  if (patch.columns !== undefined) {
    sets.push("columns=?");
    vals.push(patch.columns === 2 ? 2 : 1);
  }
  sets.push("updated_at=?");
  vals.push(Date.now());
  db().prepare(`UPDATE documents SET ${sets.join(",")} WHERE id=?`).run(...vals, id);
}

export function deleteDoc(id: string) {
  db().prepare(`DELETE FROM documents WHERE id=?`).run(id);
}
