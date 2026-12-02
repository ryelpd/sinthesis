// Shared types between server and client.

export type CSLName = { family?: string; given?: string; literal?: string };

/** CSL-JSON item (subset we rely on; extra fields are passed through). */
export type CSLItem = {
  id: string;
  type: string;
  title?: string;
  author?: CSLName[];
  issued?: { "date-parts"?: (number | string)[][]; literal?: string };
  "container-title"?: string;
  volume?: string;
  issue?: string;
  page?: string;
  DOI?: string;
  URL?: string;
  publisher?: string;
  abstract?: string;
  [k: string]: unknown;
};

export type Paper = {
  id: string;
  title: string;
  authors: string; // display string
  year: number | null;
  venue: string | null;
  doi: string | null;
  url: string | null;
  abstract: string | null;
  csl: CSLItem;
  hasPdf: boolean;
  oaUrl: string | null;
  source: string;
  status: "ready" | "processing" | "error";
  chunkCount: number;
  createdAt: number;
};

/** A paragraph-level passage of a source, with its exact location in the PDF. */
export type Chunk = {
  id: string;
  paperId: string;
  page: number; // 1-based; 0 = abstract / metadata only
  para: number; // 1-based paragraph index on that page
  text: string;
  bbox: [number, number, number, number] | null; // PDF user-space x0,y0,x1,y1
  loc: string | null; // custom location label for non-PDF full text, e.g. "Methods ¶3"
};

/** A citation produced by the AI, pointing at an exact passage. */
export type SourceRef = {
  chunkId: string;
  paperId: string;
  page: number;
  para: number;
  citedText: string;
  title: string;
  loc?: string | null;
};

export type Segment = { text: string; refs: SourceRef[] };

export type DocMeta = {
  id: string;
  title: string;
  kind: string;
  style: string;
  locale: string;
  /** Page layout: 1 column, or 2-column journal format (abstract full width, body in two columns). */
  columns: 1 | 2;
  updatedAt: number;
  words: number;
  excerpt?: string; // first body paragraph, only in list responses
  citations?: number;
};

export type DocFull = DocMeta & {
  content: unknown; // TipTap JSON
  sectionSources: Record<string, string[]>;
};
