"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import type { Node as PMNode } from "@tiptap/pm/model";
import {
  ArrowLeft,
  Bold,
  BookMarked,
  Download,
  FileCheck2,
  Heading1,
  Heading2,
  Italic,
  Languages,
  List,
  ListOrdered,
  Loader2,
  MessageSquareText,
  PenLine,
  Printer,
  Quote,
  Redo2,
  Search,
  Sparkles,
  Undo2,
  X,
  Columns2,
  RectangleVertical,
} from "lucide-react";
import { Citation, Ghost, SectionHeading, headings, leafText, sectionAt, segmentsToContent, type CitationAttrs, type SectionInfo } from "./editor/extensions";
import LibraryPanel from "./panels/LibraryPanel";
import ChatPanel from "./panels/ChatPanel";
import DiscoverPanel from "./panels/DiscoverPanel";
import PlagiarismPanel from "./panels/PlagiarismPanel";
import CitationPanel from "./panels/CitationPanel";
import SourceViewer from "./SourceViewer";
import { AnimatePresence, Switch, motion, popIn, sheetIn, spring } from "./motion";
import { api, locLabel, openSource, shortCite } from "@/lib/client";
import type { DocFull, Paper, Segment, SourceRef } from "@/lib/types";

type Tab = "pustaka" | "asisten" | "cari" | "kemiripan" | "sitasi";
type Action = { mode: string; label: string; from: number; to: number; text: string; loading: boolean; segments?: Segment[]; error?: string };

const ACTIONS: { mode: string; label: string }[] = [
  { mode: "support", label: "Cari sumber pendukung" },
  { mode: "parafrase", label: "Parafrase" },
  { mode: "perpanjang", label: "Kembangkan (bersumber)" },
  { mode: "persingkat", label: "Persingkat" },
  { mode: "formalkan", label: "Formalkan" },
  { mode: "argumen", label: "Argumen tandingan" },
  { mode: "terjemah-en", label: "→ English" },
  { mode: "terjemah-id", label: "→ Indonesia" },
];

const rid = () => Math.random().toString(36).slice(2, 10);

/** Maps a textblock's visible text (with citation labels) back to document positions. */
function findTextRange(doc: PMNode, needle: string): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null;
  doc.descendants((node, pos) => {
    if (found) return false;
    if (!node.isTextblock) return true;
    let text = "";
    const map: number[] = [];
    node.forEach((child, offset) => {
      const p = pos + 1 + offset;
      if (child.isText) {
        for (let i = 0; i < child.text!.length; i++) map.push(p + i);
        text += child.text;
      } else {
        const l = leafText(child);
        for (let i = 0; i < l.length; i++) map.push(p);
        text += l;
      }
    });
    const idx = text.indexOf(needle);
    if (idx >= 0) {
      const last = map[idx + needle.length - 1];
      const lastNode = doc.nodeAt(last);
      found = { from: map[idx], to: last + (lastNode && !lastNode.isText ? lastNode.nodeSize : 1) };
    }
    return false;
  });
  return found;
}

function cleanMarkdown(t: string) {
  return t
    .replace(/\*\*|__|`/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*\|?[-:\s|]+\|?\s*$/gm, "")
    .replace(/\|/g, " · ");
}

export default function Workspace({ initial }: { initial: DocFull }) {
  const [title, setTitle] = useState(initial.title);
  const [style, setStyle] = useState(initial.style);
  const [locale, setLocale] = useState(initial.locale);
  const [sectionSources, setSectionSources] = useState<Record<string, string[]>>(initial.sectionSources ?? {});
  const [papers, setPapers] = useState<Paper[]>([]);
  const [tab, setTab] = useState<Tab>("pustaka");
  const [section, setSection] = useState<SectionInfo>({ sid: null, title: "", chain: [] });
  const [outline, setOutline] = useState<{ sid: string; title: string; level: number; pos: number }[]>([]);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty">("saved");
  const [auto, setAuto] = useState(true);
  const [strict, setStrict] = useState(true);
  const [ghostNote, setGhostNote] = useState<string | null>(null);
  const [biblio, setBiblio] = useState<{ entries: string[]; notes: string[]; isNote: boolean }>({ entries: [], notes: [], isNote: false });
  const [action, setAction] = useState<Action | null>(null);
  const [pop, setPop] = useState<{ attrs: CitationAttrs; pos: number; rect: DOMRect } | null>(null);
  const [words, setWords] = useState(initial.words);
  const [columns, setColumns] = useState<1 | 2>(initial.columns ?? 1);
  const isJournal = initial.kind === "artikel";

  const editorRef = useRef<Editor | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const citeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const acTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const acAbort = useRef<AbortController | null>(null);
  const citeKey = useRef("");
  const settings = useRef({ auto, strict, style, locale, sectionSources, title });
  settings.current = { auto, strict, style, locale, sectionSources, title };

  const refreshPapers = useCallback(async () => {
    const { papers } = await api<{ papers: Paper[] }>("/api/papers");
    setPapers(papers);
  }, []);
  useEffect(() => {
    refreshPapers();
  }, [refreshPapers]);
  useEffect(() => {
    if (!papers.some((p) => p.status === "processing")) return;
    const t = setInterval(refreshPapers, 3000);
    return () => clearInterval(t);
  }, [papers, refreshPapers]);

  const paperById = useMemo(() => new Map(papers.map((p) => [p.id, p])), [papers]);

  // ---------- persistence ----------
  const save = useCallback(
    async (patch: Record<string, unknown>) => {
      setSaveState("saving");
      try {
        await api(`/api/docs/${initial.id}`, { method: "PUT", json: patch });
        setSaveState("saved");
      } catch {
        setSaveState("dirty");
      }
    },
    [initial.id],
  );
  const scheduleSave = useCallback(() => {
    setSaveState("dirty");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const ed = editorRef.current;
      if (!ed) return;
      const w = ed.storage.characterCount?.words?.() ?? 0;
      setWords(w);
      save({ content: ed.getJSON(), words: w });
    }, 900);
  }, [save]);

  // ---------- citations: number/format clusters in document order ----------
  const refreshCitations = useCallback(async (force = false) => {
    const ed = editorRef.current;
    if (!ed) return;
    const list: { cid: string; ids: string[] }[] = [];
    ed.state.doc.descendants((n) => {
      if (n.type.name === "citation") list.push({ cid: n.attrs.cid, ids: n.attrs.ids });
    });
    const { style, locale } = settings.current;
    const key = JSON.stringify([style, locale, list.map((l) => l.ids)]);
    if (!force && key === citeKey.current) return;
    citeKey.current = key;
    if (!list.length) {
      setBiblio({ entries: [], notes: [], isNote: false });
      return;
    }
    try {
      const r = await api<{ clusters: string[]; bibliography: string[]; isNote: boolean }>("/api/cite", {
        json: { style, locale, clusters: list.map((l) => l.ids) },
      });
      const labels = new Map(list.map((l, i) => [l.cid, r.isNote ? String(i + 1) : r.clusters[i]]));
      const tr = ed.state.tr;
      let changed = false;
      ed.state.doc.descendants((n, pos) => {
        if (n.type.name !== "citation") return;
        const label = labels.get(n.attrs.cid);
        if (label !== undefined && (label !== n.attrs.label || n.attrs.note !== r.isNote)) {
          tr.setNodeMarkup(pos, undefined, { ...n.attrs, label, note: r.isNote });
          changed = true;
        }
      });
      if (changed) {
        tr.setMeta("addToHistory", false).setMeta("citeLabels", true);
        ed.view.dispatch(tr);
      }
      setBiblio({ entries: r.bibliography, notes: r.isNote ? r.clusters : [], isNote: r.isNote });
    } catch {
      citeKey.current = "";
    }
  }, []);

  // ---------- autocomplete ----------
  const resolveSources = useCallback((chain: string[]) => {
    const map = settings.current.sectionSources;
    for (const sid of chain) if (map[sid]) return map[sid];
    return undefined;
  }, []);

  const requestSuggestion = useCallback(
    async (manual: boolean) => {
      const ed = editorRef.current;
      if (!ed) return;
      const { state } = ed;
      if (!state.selection.empty) return;
      const pos = state.selection.from;
      const doc = state.doc;
      const sec = sectionAt(doc, pos);
      const before = doc.textBetween(0, pos, "\n\n", leafText);
      const after = doc.textBetween(pos, Math.min(doc.content.size, pos + 600), "\n\n", leafText);
      if (before.trim().length < 15) {
        if (manual) setGhostNote("Tulis setidaknya satu kalimat terlebih dahulu.");
        return;
      }
      acAbort.current?.abort();
      const ctrl = new AbortController();
      acAbort.current = ctrl;
      ed.commands.setGhostLoading(pos);
      setGhostNote(null);
      try {
        const r = await api<{ segments: Segment[]; reason?: string }>("/api/ai/autocomplete", {
          json: {
            before,
            after,
            docTitle: settings.current.title,
            sectionTitle: sec.title,
            paperIds: resolveSources(sec.chain),
            strict: settings.current.strict,
            cacheKey: `${initial.id}:${sec.sid}`,
          },
          signal: ctrl.signal,
        });
        const cur = editorRef.current;
        if (!cur || ctrl.signal.aborted) return;
        if (cur.state.doc !== doc || cur.state.selection.from !== pos) return;
        if (r.segments.length) cur.commands.setGhost(pos, r.segments);
        else {
          cur.commands.clearGhost();
          if (manual || r.reason) setGhostNote(r.reason ?? "Tidak ada saran untuk posisi ini.");
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        editorRef.current?.commands.clearGhost();
        setGhostNote(e instanceof Error ? e.message : String(e));
      }
    },
    [initial.id, resolveSources],
  );
  const requestRef = useRef(requestSuggestion);
  requestRef.current = requestSuggestion;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: false, link: { openOnClick: false } }),
      SectionHeading.configure({ levels: [1, 2, 3] }),
      Citation,
      Ghost,
      CharacterCount,
      Placeholder.configure({
        placeholder: ({ node }) =>
          node.type.name === "heading" ? "Judul bagian" : "Mulai menulis… AI melanjutkan dari pustaka Anda (Ctrl/⌘+J untuk saran, Tab untuk menerima)",
      }),
    ],
    content: initial.content as object,
    editorProps: {
      handleKeyDown: (_view, e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
          e.preventDefault();
          requestRef.current(true);
          return true;
        }
        return false;
      },
    },
    onCreate: ({ editor }) => {
      editorRef.current = editor;
      setOutline(headings(editor.state.doc));
      refreshCitations(true);
    },
    onUpdate: ({ editor, transaction }) => {
      setOutline(headings(editor.state.doc));
      scheduleSave();
      if (citeTimer.current) clearTimeout(citeTimer.current);
      citeTimer.current = setTimeout(() => refreshCitations(), 500);
      if (transaction.getMeta("citeLabels")) return;
      // Typing invalidates any pending request.
      acAbort.current?.abort();
      if (acTimer.current) clearTimeout(acTimer.current);
      if (!settings.current.auto) return;
      const { $from, empty } = editor.state.selection;
      if (!empty || $from.parent.type.name !== "paragraph" || $from.parentOffset !== $from.parent.content.size || !$from.parent.textContent.trim()) return;
      acTimer.current = setTimeout(() => requestRef.current(false), 1600);
    },
    onSelectionUpdate: ({ editor }) => {
      const s = sectionAt(editor.state.doc, editor.state.selection.from);
      setSection((prev) => (prev.sid === s.sid && prev.title === s.title ? prev : s));
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  useEffect(() => {
    refreshCitations(true);
  }, [style, locale, refreshCitations]);

  useEffect(() => {
    const onClick = (e: Event) => {
      const d = (e as CustomEvent).detail as { attrs: CitationAttrs; pos: number; rect: DOMRect };
      setPop(d);
    };
    window.addEventListener("sinthesis:citation-click", onClick);
    return () => window.removeEventListener("sinthesis:citation-click", onClick);
  }, []);

  // ---------- insertion helpers ----------
  const needsLeadingSpace = (ed: Editor, pos: number) => {
    const ch = ed.state.doc.textBetween(Math.max(0, pos - 1), pos, "\n", "x");
    return !!ch && !/\s/.test(ch);
  };

  const insertCitation = useCallback((paperIds: string[], refs: SourceRef[] = [], at?: number) => {
    const ed = editorRef.current;
    if (!ed) return;
    const pos = at ?? ed.state.selection.to;
    if (ed.state.doc.resolve(pos).parent.type.name !== "paragraph") {
      setGhostNote("Letakkan kursor di dalam paragraf (bukan judul) untuk menyisipkan sitasi. Sumber tetap ditambahkan ke pustaka.");
      return;
    }
    const content: Record<string, unknown>[] = [];
    if (needsLeadingSpace(ed, pos)) content.push({ type: "text", text: " " });
    content.push({ type: "citation", attrs: { cid: rid(), ids: paperIds, refs, label: "[…]", note: false } });
    ed.chain().focus().insertContentAt(pos, content).run();
  }, []);

  const insertSegments = useCallback((segments: Segment[], asParagraphs = false) => {
    const ed = editorRef.current;
    if (!ed) return;
    if (!asParagraphs) {
      const pos = ed.state.selection.to;
      if (ed.state.doc.resolve(pos).parent.type.name !== "paragraph") {
        setGhostNote("Letakkan kursor di dalam paragraf untuk menyisipkan teks.");
        return;
      }
      ed.chain().focus().insertContentAt(pos, segmentsToContent(segments, needsLeadingSpace(ed, pos))).run();
      return;
    }
    // Split into paragraphs on blank lines, keeping citations attached to their text.
    const paras: Segment[][] = [[]];
    for (const s of segments) {
      const parts = cleanMarkdown(s.text).split(/\n+/);
      parts.forEach((p, i) => {
        if (i > 0) paras.push([]);
        const isLast = i === parts.length - 1;
        paras[paras.length - 1].push({ text: p, refs: isLast ? s.refs : [] });
      });
    }
    const nodes = paras
      .map((segs) => segs.filter((s) => s.text.trim() || s.refs.length))
      .filter((segs) => segs.length)
      .map((segs) => ({ type: "paragraph", content: segmentsToContent(segs, false) }));
    const $pos = ed.state.selection.$to;
    const after = $pos.depth > 0 ? $pos.after(1) : $pos.pos;
    ed.chain().focus().insertContentAt(after, nodes).run();
  }, []);

  // ---------- selection actions ----------
  async function runAction(mode: string, range?: { from: number; to: number; text: string }) {
    const ed = editorRef.current;
    if (!ed) return;
    const from = range?.from ?? ed.state.selection.from;
    const to = range?.to ?? ed.state.selection.to;
    const text = range?.text ?? ed.state.doc.textBetween(from, to, "\n\n", leafText);
    if (!text.trim()) return;
    const label = ACTIONS.find((a) => a.mode === mode)?.label ?? mode;
    setAction({ mode, label, from, to, text, loading: true });
    const sec = sectionAt(ed.state.doc, from);
    try {
      const r = await api<{ segments: Segment[]; empty?: boolean }>(mode === "support" ? "/api/ai/support" : "/api/ai/rewrite", {
        json: { text, mode, paperIds: resolveSources(sec.chain) },
      });
      setAction((a) => (a && a.from === from ? { ...a, loading: false, segments: r.segments, error: r.empty ? "Tidak ada sumber relevan di pustaka." : undefined } : a));
    } catch (e) {
      setAction((a) => (a && a.from === from ? { ...a, loading: false, error: e instanceof Error ? e.message : String(e) } : a));
    }
  }

  function applyAction(kind: "replace" | "after") {
    const ed = editorRef.current;
    if (!ed || !action?.segments) return;
    if (kind === "replace") {
      ed.chain().focus().insertContentAt({ from: action.from, to: action.to }, segmentsToContent(action.segments, false)).run();
    } else {
      ed.chain().focus().setTextSelection(action.to).run();
      insertSegments(action.segments, true);
    }
    setAction(null);
  }

  // ---------- section sources ----------
  const sectionSelected = section.sid ? (sectionSources[section.sid] ?? null) : null;
  function setSectionSelected(ids: string[] | null) {
    if (!section.sid) return;
    const next = { ...sectionSources };
    if (ids === null) delete next[section.sid];
    else next[section.sid] = ids;
    setSectionSources(next);
    save({ sectionSources: next });
  }
  const scopeIds = resolveSources(section.chain);
  const scopeLabel = scopeIds ? `${scopeIds.length} sumber pilihan bagian “${section.title}”` : `seluruh pustaka (${papers.length} sumber)`;

  // ---------- text access for the similarity checker ----------
  function getText(scope: "doc" | "section") {
    const ed = editorRef.current!;
    const doc = ed.state.doc;
    if (scope === "doc" || !section.sid) return doc.textBetween(0, doc.content.size, "\n\n", leafText);
    const hs = headings(doc);
    const i = hs.findIndex((h) => h.sid === section.sid);
    const start = hs[i]?.pos ?? 0;
    const lvl = hs[i]?.level ?? 1;
    const next = hs.slice(i + 1).find((h) => h.level <= lvl);
    return doc.textBetween(start, next ? next.pos : doc.content.size, "\n\n", leafText);
  }
  function replaceSentence(oldText: string, newText: string) {
    const ed = editorRef.current!;
    const r = findTextRange(ed.state.doc, oldText);
    if (!r) return false;
    // Keep any citation nodes that were inside the sentence.
    const cites: Record<string, unknown>[] = [];
    ed.state.doc.nodesBetween(r.from, r.to, (n) => {
      if (n.type.name === "citation") cites.push({ type: "citation", attrs: { ...n.attrs, cid: rid() } });
    });
    const m = newText.match(/^([\s\S]*?)([.!?]*)$/);
    const content: Record<string, unknown>[] = [{ type: "text", text: (m?.[1] ?? newText).trimEnd() + (cites.length ? " " : "") }, ...cites];
    if (m?.[2]) content.push({ type: "text", text: m[2] });
    ed.chain().focus().insertContentAt(r, content).run();
    return true;
  }
  function findSourcesFor(text: string) {
    const ed = editorRef.current!;
    const r = findTextRange(ed.state.doc, text);
    if (r) {
      ed.commands.setTextSelection(r);
      runAction("support", { ...r, text });
    } else runAction("support", { from: ed.state.selection.to, to: ed.state.selection.to, text });
  }

  // ---------- export ----------
  function exportDoc() {
    const ed = editorRef.current!;
    const body = ed.getHTML();
    const bib = biblio.entries.length ? `<h1>DAFTAR PUSTAKA</h1>${biblio.entries.map((b) => `<div style="margin-left:2em;text-indent:-2em;margin-bottom:8pt">${b}</div>`).join("")}` : "";
    const notes = biblio.isNote && biblio.notes.length ? `<h2>Catatan</h2><ol>${biblio.notes.map((n) => `<li>${n}</li>`).join("")}</ol>` : "";
    const head = `<p style="text-align:center;text-indent:0;font-size:14pt"><b>${title}</b></p>`;
    let html: string;
    if (columns === 2) {
      // Word section trick: section 1 (title + abstract) in one column, section 2 (body from the
      // second chapter heading, plus references) in two columns via mso-columns.
      const first = body.indexOf("<h1");
      const split = first < 0 ? -1 : body.indexOf("<h1", first + 3);
      const top = split < 0 ? body : body.slice(0, split);
      const rest = split < 0 ? "" : body.slice(split);
      html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${title}</title>
<style>@page Section1{size:21cm 29.7cm;margin:2.5cm 2cm}@page Section2{size:21cm 29.7cm;margin:2.5cm 2cm;mso-columns:2 even 1cm}div.Section1{page:Section1}div.Section2{page:Section2;column-count:2;column-gap:1cm}
body{font-family:'Times New Roman';font-size:10pt;line-height:1.15}h1{font-size:11pt;margin:12pt 0 6pt}h2{font-size:10pt}p{text-align:justify;text-indent:0.75cm;margin:0 0 6pt}.Section1 p{margin-left:1cm;margin-right:1cm;text-indent:0;font-style:italic}.Section1 h1{text-align:center}.cite-node{color:inherit;background:none}</style></head>
<body><div class=Section1>${head}${top}</div><br clear=all style="page-break-before:auto;mso-break-type:section-break"><div class=Section2>${rest}${notes}${bib}</div></body></html>`;
    } else {
      html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:'Times New Roman';font-size:12pt;line-height:2}h1{text-align:center;font-size:14pt}h2{font-size:12pt}p{text-align:justify;text-indent:1.25cm}.cite-node{color:inherit;background:none}</style></head>
<body>${head}${body}${notes}${bib}</body></html>`;
    }
    const blob = new Blob(["﻿", html], { type: "application/msword" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/[^\w\s-]/g, "").trim() || "dokumen"}.doc`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "pustaka", label: "Pustaka", icon: <BookMarked className="size-4" /> },
    { id: "asisten", label: "Asisten", icon: <MessageSquareText className="size-4" /> },
    { id: "cari", label: "Cari", icon: <Search className="size-4" /> },
    { id: "kemiripan", label: "Kemiripan", icon: <FileCheck2 className="size-4" /> },
    { id: "sitasi", label: "Sitasi", icon: <Quote className="size-4" /> },
  ];

  return (
    <div className="flex h-screen flex-col">
      {/* Top bar */}
      <header className="no-print flex items-center gap-2 border-b border-border bg-surface px-3 py-2">
        <Link href="/" className="btn-ghost" title="Kembali ke dokumen">
          <ArrowLeft className="size-4" />
        </Link>
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-ink">
          <PenLine className="size-3.5" />
        </span>
        <input
          className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-sm font-semibold tracking-tight outline-none transition-colors hover:bg-surface-2 focus:bg-surface-2"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => save({ title })}
        />
        <span className="hidden items-center gap-1.5 text-xs text-muted sm:flex">
          {words.toLocaleString("id-ID")} kata ·
          <span className="relative inline-flex size-1.5">
            {saveState === "saving" && <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60" />}
            <span className={`relative size-1.5 rounded-full ${saveState === "saved" ? "bg-success" : saveState === "saving" ? "bg-accent" : "bg-warn"}`} />
          </span>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={saveState} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }} transition={{ duration: 0.15 }}>
              {saveState === "saved" ? "Tersimpan" : saveState === "saving" ? "Menyimpan…" : "Belum tersimpan"}
            </motion.span>
          </AnimatePresence>
        </span>
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
        <Switch
          checked={auto}
          onChange={setAuto}
          title="Saran AI otomatis saat Anda berhenti mengetik di akhir paragraf"
          label={
            <>
              <Sparkles className="size-3.5" /> Otomatis
            </>
          }
        />
        <Switch checked={strict} onChange={setStrict} title="AI hanya menulis bila ada bukti di pustaka" label="Hanya dari pustaka" />
        <Link className="btn-ghost" href="/terjemah" target="_blank" title="Penerjemah akademik">
          <Languages className="size-4" />
        </Link>
        <button className="btn-ghost" onClick={() => window.print()} title="Cetak / simpan PDF">
          <Printer className="size-4" />
        </button>
        <button className="btn" onClick={exportDoc}>
          <Download className="size-4" /> Word
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Outline */}
        <aside className="no-print hidden w-56 shrink-0 overflow-auto border-r border-border bg-surface p-3 lg:block">
          <div className="mb-2 px-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Kerangka</div>
          <ul className="space-y-0.5">
            {outline.map((h) => (
              <li key={h.sid ?? h.pos}>
                <button
                  className={`relative w-full truncate rounded-md px-1.5 py-1 text-left text-xs transition-colors hover:bg-surface-2 ${h.level === 1 ? "font-semibold" : "pl-4 text-muted"} ${
                    section.sid === h.sid ? "text-accent hover:bg-transparent" : ""
                  }`}
                  onClick={() => {
                    editor?.chain().focus().setTextSelection(h.pos + 1).scrollIntoView().run();
                  }}
                >
                  {section.sid === h.sid && <motion.span layoutId="outline-active" className="absolute inset-0 rounded-md bg-accent-soft" transition={spring} />}
                  <span className="relative">
                    {h.title || "(tanpa judul)"}
                    {sectionSources[h.sid] && <span className="ml-1 text-[10px] text-accent">●</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* Editor */}
        <main className="relative min-w-0 flex-1 overflow-auto">
          <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b border-border bg-bg/80 px-4 py-1.5 backdrop-blur-md">
            <button className="btn-ghost" onClick={() => editor?.chain().focus().undo().run()} title="Urungkan">
              <Undo2 className="size-4" />
            </button>
            <button className="btn-ghost" onClick={() => editor?.chain().focus().redo().run()} title="Ulangi">
              <Redo2 className="size-4" />
            </button>
            <span className="mx-1 h-5 w-px bg-border" />
            <button className="btn-ghost" onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()} title="Judul bab">
              <Heading1 className="size-4" />
            </button>
            <button className="btn-ghost" onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} title="Subbab">
              <Heading2 className="size-4" />
            </button>
            <button className="btn-ghost" onClick={() => editor?.chain().focus().toggleBold().run()} title="Tebal">
              <Bold className="size-4" />
            </button>
            <button className="btn-ghost" onClick={() => editor?.chain().focus().toggleItalic().run()} title="Miring">
              <Italic className="size-4" />
            </button>
            <button className="btn-ghost" onClick={() => editor?.chain().focus().toggleBulletList().run()} title="Daftar">
              <List className="size-4" />
            </button>
            <button className="btn-ghost" onClick={() => editor?.chain().focus().toggleOrderedList().run()} title="Daftar bernomor">
              <ListOrdered className="size-4" />
            </button>
            <span className="mx-1 h-5 w-px bg-border" />
            {isJournal && (
              <>
                <div role="radiogroup" aria-label="Format jurnal" className="flex items-center rounded-lg bg-surface-2 p-0.5" title="Format jurnal">
                  {([
                    [1, "1 kolom", RectangleVertical],
                    [2, "2 kolom", Columns2],
                  ] as const).map(([v, label, Icon]) => (
                    <button
                      key={v}
                      role="radio"
                      aria-checked={columns === v}
                      onClick={() => {
                        if (columns === v) return;
                        setColumns(v);
                        save({ columns: v });
                      }}
                      className={`relative inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors ${columns === v ? "font-medium text-accent" : "text-muted hover:text-text"}`}
                    >
                      {columns === v && <motion.span layoutId="doc-cols" className="absolute inset-0 rounded-md bg-surface shadow-sm" transition={spring} />}
                      <Icon className="relative size-3.5" />
                      <span className="relative">{label}</span>
                    </button>
                  ))}
                </div>
                <span className="mx-1 h-5 w-px bg-border" />
              </>
            )}
            <motion.button
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 py-1 text-sm font-medium text-accent transition-colors hover:bg-accent hover:text-accent-ink"
              onClick={() => requestSuggestion(true)}
              title="Lanjutkan menulis dari pustaka (Ctrl/⌘+J)"
              whileTap={{ scale: 0.96 }}
            >
              <Sparkles className="size-4" /> Lanjutkan
            </motion.button>
            <AnimatePresence>
              {ghostNote && (
                <motion.span {...popIn} className="ml-2 flex items-center gap-1 rounded-md bg-warn-soft px-2 py-0.5 text-xs text-warn">
                  {ghostNote}
                  <button onClick={() => setGhostNote(null)}>
                    <X className="size-3" />
                  </button>
                </motion.span>
              )}
            </AnimatePresence>
          </div>

          <motion.div
            className={`print-page card mx-auto my-6 px-6 py-10 md:px-12 ${columns === 2 ? "doc-cols-2 max-w-[900px]" : "max-w-[820px] xl:px-[72px]"}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          >
            {editor && (
              <BubbleMenu editor={editor} shouldShow={({ state }) => !state.selection.empty && state.selection.to - state.selection.from > 3} options={{ placement: "top" }}>
                <motion.div {...popIn} className="pop no-print flex max-w-[560px] flex-wrap gap-0.5 p-1">
                  {ACTIONS.map((a) => (
                    <button
                      key={a.mode}
                      className={`btn-ghost px-2 py-1 text-xs ${a.mode === "support" ? "text-accent hover:bg-accent-soft hover:text-accent" : ""}`}
                      onClick={() => runAction(a.mode)}
                    >
                      {a.mode === "support" && <Quote className="size-3.5" />}
                      {a.label}
                    </button>
                  ))}
                </motion.div>
              </BubbleMenu>
            )}
            <div className="sinthesis-editor">
              <EditorContent editor={editor} />
            </div>

            {biblio.isNote && biblio.notes.length > 0 && (
              <section className="mt-6 border-t border-border pt-4 font-serif text-sm">
                <h2 className="mb-2 font-sans text-sm font-semibold">Catatan</h2>
                <ol className="list-decimal pl-6">
                  {biblio.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ol>
              </section>
            )}
            <section className="mt-10 border-t border-border pt-6">
              <h1 className="mb-4 text-center font-sans text-[1.3rem] font-bold">DAFTAR PUSTAKA</h1>
              {biblio.entries.length ? (
                <div className="bib-list font-serif">
                  {biblio.entries.map((b, i) => (
                    <div key={i} className="bib-entry" dangerouslySetInnerHTML={{ __html: b }} />
                  ))}
                </div>
              ) : (
                <p className="no-print text-center text-sm text-muted">Daftar pustaka dibuat otomatis dari sitasi di dokumen.</p>
              )}
            </section>
          </motion.div>

          <AnimatePresence>
          {action && (
            <motion.div {...sheetIn} key="action" className="pop no-print sticky bottom-4 z-20 mx-auto w-[min(760px,calc(100%-2rem))] p-3">
              <div className="mb-2 flex items-center gap-2">
                <Sparkles className="size-4 text-accent" />
                <span className="text-sm font-semibold">{action.label}</span>
                <span className="truncate text-xs text-muted">“{action.text.slice(0, 80)}{action.text.length > 80 ? "…" : ""}”</span>
                <button className="btn-ghost ml-auto" onClick={() => setAction(null)}>
                  <X className="size-4" />
                </button>
              </div>
              {action.loading && (
                <div className="space-y-2 py-2">
                  <div className="flex items-center gap-2 text-sm text-muted">
                    <Loader2 className="size-4 animate-spin text-accent" /> Membaca pustaka…
                  </div>
                  <div className="shimmer h-3 w-full rounded" />
                  <div className="shimmer h-3 w-4/5 rounded" />
                </div>
              )}
              {action.error && <div className="rounded-md bg-warn-soft p-2 text-xs text-warn">{action.error}</div>}
              {action.segments && (
                <div className="max-h-72 overflow-auto">
                  {action.mode === "support" ? (
                    <ul className="space-y-2">
                      {action.segments
                        .filter((s) => s.text.trim())
                        .map((s, i) => (
                          <li key={i} className="text-sm">
                            <span>{s.text}</span>
                            {s.refs.map((r) => (
                              <div key={r.chunkId} className="mt-1 flex items-start gap-2 rounded-md bg-surface-2 p-2 text-xs">
                                <div className="min-w-0 flex-1">
                                  <div className="font-medium">
                                    {shortCite(paperById.get(r.paperId))} — {locLabel(r)}
                                  </div>
                                  <div className="line-clamp-2 font-serif italic text-muted">“{r.citedText}”</div>
                                </div>
                                <button className="btn-ghost shrink-0 px-1.5 text-xs" onClick={() => openSource({ paperId: r.paperId, chunkId: r.chunkId, citedText: r.citedText })}>
                                  Lihat
                                </button>
                                <button
                                  className="btn shrink-0 px-2 py-1 text-xs"
                                  onClick={() => {
                                    insertCitation([r.paperId], [r], action.to);
                                    setAction(null);
                                  }}
                                >
                                  <Quote className="size-3" /> Kutip
                                </button>
                              </div>
                            ))}
                          </li>
                        ))}
                    </ul>
                  ) : (
                    <>
                      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="rounded-lg bg-surface-2 p-3 font-serif text-[0.95rem] leading-relaxed">
                        {action.segments.map((s, i) => (
                          <span key={i}>
                            {s.text}
                            {s.refs.length > 0 && (
                              <button
                                className="cite-node mx-0.5"
                                onClick={() => openSource({ paperId: s.refs[0].paperId, chunkId: s.refs[0].chunkId, citedText: s.refs[0].citedText })}
                              >
                                {s.refs.map((r) => `${shortCite(paperById.get(r.paperId))}, ${locLabel(r)}`).join("; ")}
                              </button>
                            )}
                          </span>
                        ))}
                      </motion.div>
                      <div className="mt-2 flex gap-2">
                        <button className="btn-primary" onClick={() => applyAction("replace")}>
                          Ganti teks terpilih
                        </button>
                        <button className="btn" onClick={() => applyAction("after")}>
                          Sisipkan di bawah
                        </button>
                        <button className="btn-ghost" onClick={() => runAction(action.mode, { from: action.from, to: action.to, text: action.text })}>
                          Coba lagi
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </motion.div>
          )}
          </AnimatePresence>
        </main>

        {/* Right panel */}
        <aside className="no-print flex w-[380px] shrink-0 flex-col border-l border-border bg-surface">
          <nav className="flex gap-0.5 border-b border-border p-1.5">
            {tabs.map((t) => (
              <button
                key={t.id}
                className={`relative flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] transition-colors ${
                  tab === t.id ? "font-semibold text-accent" : "text-muted hover:bg-surface-2 hover:text-text"
                }`}
                onClick={() => setTab(t.id)}
              >
                {tab === t.id && <motion.span layoutId="panel-tab" className="absolute inset-0 rounded-lg bg-accent-soft" transition={spring} />}
                <span className="relative">{t.icon}</span>
                <span className="relative">{t.label}</span>
              </button>
            ))}
          </nav>
          <div className="min-h-0 flex-1">
            <motion.div className={tab === "pustaka" ? "h-full" : "hidden"} initial={false} animate={tab === "pustaka" ? { opacity: 1, x: 0 } : { opacity: 0, x: 10 }} transition={{ duration: 0.25 }}>
              <LibraryPanel
                papers={papers}
                refresh={refreshPapers}
                onCite={(p) => insertCitation([p.id])}
                section={section}
                selected={sectionSelected}
                onSelectedChange={setSectionSelected}
              />
            </motion.div>
            <motion.div className={tab === "asisten" ? "h-full" : "hidden"} initial={false} animate={tab === "asisten" ? { opacity: 1, x: 0 } : { opacity: 0, x: 10 }} transition={{ duration: 0.25 }}>
              <ChatPanel storageKey={`sinthesis-chat:${initial.id}`} paperIds={scopeIds} scopeLabel={scopeLabel} onInsert={(s) => insertSegments(s, true)} />
            </motion.div>
            <motion.div className={tab === "cari" ? "h-full" : "hidden"} initial={false} animate={tab === "cari" ? { opacity: 1, x: 0 } : { opacity: 0, x: 10 }} transition={{ duration: 0.25 }}>
              <DiscoverPanel onAdded={refreshPapers} onCite={(p) => insertCitation([p.id])} />
            </motion.div>
            <motion.div className={tab === "kemiripan" ? "h-full" : "hidden"} initial={false} animate={tab === "kemiripan" ? { opacity: 1, x: 0 } : { opacity: 0, x: 10 }} transition={{ duration: 0.25 }}>
              <PlagiarismPanel getText={getText} onReplace={replaceSentence} onFindSources={findSourcesFor} />
            </motion.div>
            <motion.div className={tab === "sitasi" ? "h-full" : "hidden"} initial={false} animate={tab === "sitasi" ? { opacity: 1, x: 0 } : { opacity: 0, x: 10 }} transition={{ duration: 0.25 }}>
              <CitationPanel
                style={style}
                locale={locale}
                bibliography={biblio.entries}
                onChange={(s) => {
                  if (s.style) setStyle(s.style);
                  if (s.locale) setLocale(s.locale);
                  save(s);
                }}
              />
            </motion.div>
          </div>
        </aside>
      </div>

      <AnimatePresence>
      {pop && (
        <div key="pop" className="no-print fixed inset-0 z-40" onClick={() => setPop(null)}>
          <motion.div
            {...popIn}
            className="pop absolute w-96 origin-top-left p-3 text-sm"
            style={{ left: Math.min(pop.rect.left, window.innerWidth - 400), top: pop.rect.bottom + 6 }}
            onClick={(e) => e.stopPropagation()}
          >
            {pop.attrs.ids.map((id) => {
              const p = paperById.get(id);
              const refs = (pop.attrs.refs ?? []).filter((r) => r.paperId === id);
              return (
                <div key={id} className="mb-2">
                  <div className="font-medium leading-snug">{p?.title ?? "Sumber dihapus dari pustaka"}</div>
                  <div className="text-xs text-muted">
                    {p?.authors} · {p?.year ?? "t.t."}
                  </div>
                  {refs.map((r) => (
                    <button
                      key={r.chunkId}
                      className="mt-1.5 block w-full rounded-lg border border-transparent bg-surface-2 p-2 text-left text-xs transition-colors hover:border-accent/40 hover:bg-accent-soft"
                      onClick={() => {
                        openSource({ paperId: r.paperId, chunkId: r.chunkId, citedText: r.citedText });
                        setPop(null);
                      }}
                    >
                      <div className="mb-0.5 font-medium text-cite">Verifikasi · {locLabel(r)}</div>
                      <div className="line-clamp-3 font-serif italic">“{r.citedText}”</div>
                    </button>
                  ))}
                  {!refs.length && p && (
                    <button className="mt-1 text-xs text-cite underline" onClick={() => (openSource({ paperId: id }), setPop(null))}>
                      Buka sumber
                    </button>
                  )}
                </div>
              );
            })}
            <div className="flex justify-end border-t border-border pt-2">
              <button
                className="btn-ghost text-xs text-danger"
                onClick={() => {
                  const ed = editorRef.current;
                  if (ed && pop.pos != null) ed.chain().focus().deleteRange({ from: pop.pos, to: pop.pos + 1 }).run();
                  setPop(null);
                }}
              >
                Hapus sitasi
              </button>
            </div>
          </motion.div>
        </div>
      )}
      </AnimatePresence>
      <SourceViewer />
    </div>
  );
}
