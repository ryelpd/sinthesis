"use client";
import { Extension, Node, mergeAttributes, type Editor } from "@tiptap/core";
import Heading from "@tiptap/extension-heading";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { Segment, SourceRef } from "@/lib/types";

const rid = () => Math.random().toString(36).slice(2, 10);

// ---------------- Heading with a stable section id ----------------

export const SectionHeading = Heading.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      sid: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-sid"),
        renderHTML: (a: { sid?: string | null }) => (a.sid ? { "data-sid": a.sid } : {}),
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("section-ids"),
        appendTransaction: (trs, _old, state) => {
          if (!trs.some((t) => t.docChanged)) return null;
          const seen = new Set<string>();
          const tr = state.tr;
          let changed = false;
          state.doc.descendants((node, pos) => {
            if (node.type.name !== "heading") return;
            const sid = node.attrs.sid as string | null;
            if (!sid || seen.has(sid)) {
              const n = rid();
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, sid: n });
              seen.add(n);
              changed = true;
            } else seen.add(sid);
          });
          if (!changed) return null;
          tr.setMeta("addToHistory", false);
          return tr;
        },
      }),
    ];
  },
});

// ---------------- Citation (inline, atomic) ----------------

export type CitationAttrs = { cid: string; ids: string[]; refs: SourceRef[]; label: string; note: boolean };

export const Citation = Node.create({
  name: "citation",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      cid: { default: null },
      ids: { default: [] },
      refs: { default: [] },
      label: { default: "[…]" },
      note: { default: false },
    };
  },
  parseHTML() {
    return [
      {
        tag: "span[data-citation]",
        getAttrs: (el) => {
          try {
            return JSON.parse((el as HTMLElement).getAttribute("data-citation") || "{}");
          } catch {
            return false;
          }
        },
      },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    const a = node.attrs as CitationAttrs;
    return [
      "span",
      mergeAttributes(HTMLAttributes, { "data-citation": JSON.stringify({ cid: a.cid, ids: a.ids, refs: a.refs }), class: "cite-node" }),
      a.label,
    ];
  },
  renderText({ node }) {
    return (node.attrs as CitationAttrs).label;
  },
  addNodeView() {
    return ({ node, getPos }) => {
      const dom = document.createElement("span");
      // ProseMirror resets white-space on non-editable nodes; keep labels on one line.
      dom.style.whiteSpace = "nowrap";
      // inline-block so justified paragraphs don't stretch the spaces inside the label.
      dom.style.display = "inline-block";
      dom.style.lineHeight = "1.4";
      const paint = (n: PMNode) => {
        const a = n.attrs as CitationAttrs;
        dom.className = `cite-node${a.note ? " cite-note" : ""}`;
        dom.textContent = a.label;
        const where = a.refs?.length ? a.refs.map((r) => r.loc ?? (r.page > 0 ? `hal. ${r.page} ¶${r.para}` : "abstrak")).join("; ") : "";
        dom.title = where ? `Klik untuk verifikasi di sumber (${where})` : "Klik untuk melihat sumber";
      };
      paint(node);
      dom.addEventListener("mousedown", (e) => e.preventDefault());
      dom.addEventListener("click", (e) => {
        e.preventDefault();
        const rect = dom.getBoundingClientRect();
        const pos = typeof getPos === "function" ? getPos() : null;
        window.dispatchEvent(new CustomEvent("sinthesis:citation-click", { detail: { attrs: node.attrs, pos, rect } }));
      });
      return {
        dom,
        update: (n) => {
          if (n.type.name !== "citation") return false;
          node = n;
          paint(n);
          return true;
        },
        ignoreMutation: () => true,
      };
    };
  },
});

/** Builds TipTap content for AI segments: text followed by a citation node pointing at exact passages. */
export function segmentsToContent(segments: Segment[], leadingSpace: boolean) {
  const content: Record<string, unknown>[] = [];
  segments.forEach((s, i) => {
    let text = s.text;
    if (i === 0) {
      text = text.replace(/^\s+/, "");
      if (leadingSpace && text && !/^[.,;:!?)]/.test(text)) text = " " + text;
    }
    if (!s.refs.length) {
      if (text) content.push({ type: "text", text });
      return;
    }
    const m = text.match(/^([\s\S]*?)(\s*[.,;:!?]*\s*)$/);
    const body = m ? m[1] : text;
    const tail = m ? m[2] : "";
    if (body) content.push({ type: "text", text: body.endsWith(" ") ? body : body + " " });
    content.push({
      type: "citation",
      attrs: { cid: rid(), ids: [...new Set(s.refs.map((r) => r.paperId))], refs: s.refs, label: "[…]", note: false },
    });
    if (tail) content.push({ type: "text", text: tail });
  });
  return content.filter((c) => c.type !== "text" || (c.text as string).length > 0);
}

// ---------------- Ghost-text autocomplete ----------------

type GhostState = { pos: number; segments: Segment[] | null; loading: boolean };
export const ghostKey = new PluginKey<GhostState>("ghost");

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    ghost: {
      setGhostLoading: (pos: number) => ReturnType;
      setGhost: (pos: number, segments: Segment[]) => ReturnType;
      clearGhost: () => ReturnType;
      acceptGhost: () => ReturnType;
    };
  }
}

export function getGhost(editor: Editor): GhostState | undefined {
  return ghostKey.getState(editor.state);
}

export const Ghost = Extension.create({
  name: "ghost",
  addCommands() {
    return {
      setGhostLoading:
        (pos) =>
        ({ tr, dispatch }) => {
          if (dispatch) tr.setMeta(ghostKey, { pos, segments: null, loading: true }).setMeta("addToHistory", false);
          return true;
        },
      setGhost:
        (pos, segments) =>
        ({ tr, dispatch }) => {
          if (dispatch) tr.setMeta(ghostKey, { pos, segments, loading: false }).setMeta("addToHistory", false);
          return true;
        },
      clearGhost:
        () =>
        ({ tr, dispatch }) => {
          if (dispatch) tr.setMeta(ghostKey, { pos: -1, segments: null, loading: false }).setMeta("addToHistory", false);
          return true;
        },
      acceptGhost:
        () =>
        ({ state, chain }) => {
          const g = ghostKey.getState(state);
          if (!g?.segments?.length || g.pos < 0) return false;
          const before = state.doc.textBetween(Math.max(0, g.pos - 1), g.pos, "\n", "x");
          const lead = !!before && !/\s/.test(before);
          return chain()
            .command(({ tr }) => {
              tr.setMeta(ghostKey, { pos: -1, segments: null, loading: false });
              return true;
            })
            .insertContentAt(g.pos, segmentsToContent(g.segments, lead))
            .run();
        },
    };
  },
  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        const g = getGhost(editor);
        if (g?.segments?.length) return editor.commands.acceptGhost();
        return false;
      },
      Escape: ({ editor }) => {
        const g = getGhost(editor);
        if (g && (g.segments || g.loading)) return editor.commands.clearGhost();
        return false;
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin<GhostState>({
        key: ghostKey,
        state: {
          init: () => ({ pos: -1, segments: null, loading: false }),
          apply(tr, value) {
            const meta = tr.getMeta(ghostKey) as GhostState | undefined;
            if (meta) return meta;
            if (value.pos < 0) return value;
            // Background updates (citation labels, section ids) keep the suggestion in place.
            if (tr.getMeta("citeLabels") || (tr.getMeta("addToHistory") === false && !tr.selectionSet))
              return { ...value, pos: tr.mapping.map(value.pos) };
            // Any edit or cursor move invalidates the suggestion.
            if (tr.docChanged || tr.selectionSet) return { pos: -1, segments: null, loading: false };
            return value;
          },
        },
        props: {
          decorations(state) {
            const g = ghostKey.getState(state);
            if (!g || g.pos < 0 || g.pos > state.doc.content.size) return null;
            if (!g.loading && !g.segments?.length) return null;
            const widget = Decoration.widget(
              g.pos,
              () => {
                const span = document.createElement("span");
                span.className = "ghost-suggestion";
                if (g.loading) {
                  span.classList.add("ghost-loading");
                  return span;
                }
                const before = state.doc.textBetween(Math.max(0, g.pos - 1), g.pos, "\n", "x");
                const lead = !!before && !/\s/.test(before);
                g.segments!.forEach((s, i) => {
                  let t = s.text;
                  if (i === 0) {
                    t = t.replace(/^\s+/, "");
                    if (lead && !/^[.,;:!?)]/.test(t)) t = " " + t;
                  }
                  span.appendChild(document.createTextNode(t));
                  if (s.refs.length) {
                    const c = document.createElement("span");
                    c.className = "ghost-cite";
                    c.textContent = ` [${s.refs.map((r) => r.loc ?? (r.page > 0 ? `hal. ${r.page}` : "abstrak")).join("; ")}] `;
                    span.appendChild(c);
                  }
                });
                const hint = document.createElement("span");
                hint.className = "ghost-hint";
                hint.textContent = "Tab ↹ terima · Esc tolak";
                span.appendChild(hint);
                return span;
              },
              { side: 1, key: `ghost-${g.pos}-${g.loading}-${g.segments?.length ?? 0}` },
            );
            return DecorationSet.create(state.doc, [widget]);
          },
        },
      }),
    ];
  },
});

// ---------------- helpers ----------------

export type SectionInfo = { sid: string | null; title: string; chain: string[] };

/** The section (nearest heading) containing a position, plus the ids of enclosing headings. */
export function sectionAt(doc: PMNode, pos: number): SectionInfo {
  const stack: { level: number; sid: string; title: string }[] = [];
  doc.forEach((node, offset) => {
    if (offset > pos) return;
    if (node.type.name === "heading") {
      const level = node.attrs.level as number;
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      stack.push({ level, sid: node.attrs.sid as string, title: node.textContent });
    }
  });
  const top = stack[stack.length - 1];
  return { sid: top?.sid ?? null, title: top?.title ?? "", chain: stack.map((s) => s.sid).reverse() };
}

export function leafText(node: PMNode): string {
  return node.type.name === "citation" ? (node.attrs.label as string) : "";
}

export function headings(doc: PMNode): { sid: string; title: string; level: number; pos: number }[] {
  const out: { sid: string; title: string; level: number; pos: number }[] = [];
  doc.forEach((node, offset) => {
    if (node.type.name === "heading") out.push({ sid: node.attrs.sid, title: node.textContent, level: node.attrs.level, pos: offset });
  });
  return out;
}
