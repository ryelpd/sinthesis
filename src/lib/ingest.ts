import "server-only";
import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { PDF_DIR, findPaperByDoi, getPaper, insertPaper, replaceChunks, setPaperStatus, updatePaperMeta } from "./db";
import { extractPdf, findDoi } from "./pdf";
import { downloadOaPdf, fetchPmcFullText, getWork, type OAWork } from "./openalex";
import type { CSLItem, Paper } from "./types";

function abstractChunk(paperId: string, abstract: string | null | undefined) {
  if (!abstract || abstract.length < 40) return [];
  return [{ id: `${paperId}-abs`, page: 0, para: 1, text: abstract, bbox: null }];
}

/** Extracts and indexes a PDF for an existing paper record. */
export async function indexPdf(paperId: string, bytes: Uint8Array, abstract?: string | null) {
  const file = path.join(PDF_DIR, `${paperId}.pdf`);
  fs.writeFileSync(file, bytes);
  setPaperStatus(paperId, "processing", file);
  try {
    const ex = await extractPdf(bytes);
    const chunks = [
      ...abstractChunk(paperId, abstract),
      ...ex.paragraphs.map((p, i) => ({ id: `${paperId}-${i}`, page: p.page, para: p.para, text: p.text, bbox: p.bbox })),
    ];
    replaceChunks(paperId, chunks);
    setPaperStatus(paperId, "ready");
    return ex;
  } catch (e) {
    setPaperStatus(paperId, "error");
    throw e;
  }
}

/** Uploaded PDF: extract text, detect DOI, enrich metadata from OpenAlex when possible. */
export async function ingestUploadedPdf(bytes: Uint8Array, filename: string): Promise<Paper> {
  const id = nanoid(10);
  const ex = await extractPdf(bytes);
  const doi = findDoi(ex.firstPagesText);
  let csl: CSLItem = {
    id,
    type: "article-journal",
    title: ex.info.title && ex.info.title.length > 5 ? ex.info.title : (ex.titleGuess ?? filename.replace(/\.pdf$/i, "")),
    author: ex.info.author
      ? ex.info.author
          .split(/[,;&]| and | dan /)
          .map((a) => a.trim())
          .filter(Boolean)
          .map((a) => {
            const parts = a.split(/\s+/);
            return parts.length > 1 ? { family: parts[parts.length - 1], given: parts.slice(0, -1).join(" ") } : { literal: a };
          })
      : [],
    DOI: doi ?? undefined,
  };
  let abstract: string | null = null;
  let oaUrl: string | null = null;
  if (doi) {
    const existing = findPaperByDoi(doi);
    if (existing && !existing.hasPdf) {
      // Attach the PDF to the reference that is already in the library.
      await indexPdf(existing.id, bytes, existing.abstract);
      return getPaper(existing.id)!;
    }
    try {
      const w = await getWork(doi);
      csl = { ...w.csl, id };
      abstract = w.abstract;
      oaUrl = w.oaUrl;
    } catch {
      /* keep PDF-derived metadata */
    }
  }
  insertPaper({ id, csl, abstract, source: "upload", status: "processing", oaUrl });
  const file = path.join(PDF_DIR, `${id}.pdf`);
  fs.writeFileSync(file, bytes);
  const chunks = [
    ...abstractChunk(id, abstract),
    ...ex.paragraphs.map((p, i) => ({ id: `${id}-${i}`, page: p.page, para: p.para, text: p.text, bbox: p.bbox })),
  ];
  replaceChunks(id, chunks);
  setPaperStatus(id, "ready", file);
  return getPaper(id)!;
}

/** Adds a reference (CSL-JSON) without a PDF; its abstract becomes a searchable passage. */
export function ingestReference(csl: CSLItem, source: string, abstract?: string | null, oaUrl?: string | null): Paper {
  if (csl.DOI) {
    const existing = findPaperByDoi(csl.DOI);
    if (existing) return existing;
  }
  const id = nanoid(10);
  const abs = abstract ?? (typeof csl.abstract === "string" ? csl.abstract : null);
  insertPaper({ id, csl, abstract: abs, source, oaUrl });
  replaceChunks(id, abstractChunk(id, abs));
  return getPaper(id)!;
}

/** Adds an OpenAlex work; if it is Open Access, fetches and indexes the full text. */
export async function ingestOpenAlex(w: OAWork): Promise<Paper> {
  const paper = ingestReference(w.csl, "openalex", w.abstract, w.oaUrl);
  if (!paper.hasPdf && (w.pdfUrls.length || w.pmcid)) {
    setPaperStatus(paper.id, "processing");
    // Fetch in the background so the UI stays responsive. Repositories (PMC, arXiv, ...) are
    // tried first; publisher sites that block automated downloads are skipped, and the user
    // can attach the PDF manually from the Open Access link.
    void (async () => {
      let bytes: Uint8Array | null = null;
      for (const u of w.pdfUrls.filter((x) => !/europepmc\.org\/articles/.test(x)).slice(0, 5)) {
        bytes = await downloadOaPdf(u);
        if (bytes) break;
      }
      if (!bytes) {
        // No downloadable PDF: fall back to the PMC full text (section + paragraph locations).
        if (w.pmcid) {
          const paras = await fetchPmcFullText(w.pmcid).catch(() => []);
          if (paras.length)
            replaceChunks(paper.id, [
              ...abstractChunk(paper.id, w.abstract),
              ...paras.map((p, i) => ({ id: `${paper.id}-x${i}`, page: 0, para: i + 1, text: p.text, bbox: null, loc: p.loc })),
            ]);
        }
        return setPaperStatus(paper.id, "ready");
      }
      try {
        await indexPdf(paper.id, bytes, w.abstract);
      } catch {
        setPaperStatus(paper.id, "ready", "");
        replaceChunks(paper.id, abstractChunk(paper.id, w.abstract));
      }
    })();
  }
  return getPaper(paper.id)!;
}

/** Attaches a user-supplied PDF to an existing reference and indexes it. */
export async function attachPdf(id: string, bytes: Uint8Array) {
  const p = getPaper(id);
  if (!p) throw new Error("Sumber tidak ditemukan");
  await indexPdf(id, bytes, p.abstract);
  return getPaper(id)!;
}

export function updateMeta(id: string, csl: CSLItem, abstract?: string | null) {
  updatePaperMeta(id, csl, abstract);
}
