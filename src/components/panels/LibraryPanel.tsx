"use client";
import { useRef, useState } from "react";
import { BookOpen, Check, ExternalLink, FileUp, Import, Loader2, Paperclip, Pencil, Quote, Trash2, X } from "lucide-react";
import { api, openSource } from "@/lib/client";
import type { Paper } from "@/lib/types";
import { Stagger, StaggerItem } from "../motion";

type Props = {
  papers: Paper[];
  refresh: () => void;
  onCite?: (p: Paper) => void;
  section?: { sid: string | null; title: string } | null;
  selected?: string[] | null; // null = whole library is used for this section
  onSelectedChange?: (ids: string[] | null) => void;
};

export default function LibraryPanel({ papers, refresh, onCite, section, selected, onSelectedChange }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [showImport, setShowImport] = useState<null | "text" | "zotero">(null);
  const [importText, setImportText] = useState("");
  const [zot, setZot] = useState({ userId: "", apiKey: "", collection: "", group: false });
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<Paper | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const attachRef = useRef<HTMLInputElement>(null);
  const attachId = useRef<string | null>(null);

  function attachFor(id: string) {
    attachId.current = id;
    attachRef.current?.click();
  }

  async function attach(f: File | undefined) {
    const id = attachId.current;
    if (!f || !id) return;
    const fd = new FormData();
    fd.append("file", f);
    setBusy("Mengindeks PDF…");
    setMsg(null);
    try {
      const r = await fetch(`/api/papers/${id}/pdf`, { method: "POST", body: fd });
      const data = (await r.json()) as { error?: string };
      setMsg(data.error ? { kind: "err", text: data.error } : { kind: "ok", text: "PDF dilampirkan dan diindeks per paragraf." });
      refresh();
    } finally {
      setBusy(null);
      if (attachRef.current) attachRef.current.value = "";
    }
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const fd = new FormData();
    for (const f of Array.from(files)) fd.append("file", f);
    setBusy(`Memproses ${files.length} PDF…`);
    setMsg(null);
    try {
      const r = await fetch("/api/papers/upload", { method: "POST", body: fd });
      const data = (await r.json()) as { papers: Paper[]; errors: string[] };
      setMsg(
        data.errors?.length
          ? { kind: "err", text: data.errors.join("; ") }
          : { kind: "ok", text: `${data.papers.length} PDF ditambahkan dan diindeks per paragraf.` },
      );
      refresh();
    } catch (e) {
      setMsg({ kind: "err", text: String(e) });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function doImport() {
    setBusy("Mengimpor…");
    setMsg(null);
    try {
      const body =
        showImport === "zotero"
          ? { kind: "zotero", userId: zot.userId.trim(), apiKey: zot.apiKey.trim(), collection: zot.collection.trim() || undefined, group: zot.group }
          : { kind: "text", text: importText };
      const r = await api<{ count: number }>("/api/papers/import", { json: body });
      setMsg({ kind: "ok", text: `${r.count} referensi diimpor.` });
      setShowImport(null);
      setImportText("");
      refresh();
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  async function onFileImport(f: File | undefined) {
    if (!f) return;
    setImportText(await f.text());
  }

  async function remove(p: Paper) {
    if (!confirm(`Hapus "${p.title}" dari pustaka? Sitasi yang sudah ada di dokumen akan kehilangan sumbernya.`)) return;
    await api(`/api/papers/${p.id}`, { method: "DELETE" });
    refresh();
  }

  async function saveEdit() {
    if (!editing) return;
    await api(`/api/papers/${editing.id}`, { method: "PATCH", json: { csl: editing.csl, abstract: editing.abstract } });
    setEditing(null);
    refresh();
  }

  const shown = papers.filter((p) => !filter || `${p.title} ${p.authors} ${p.year}`.toLowerCase().includes(filter.toLowerCase()));
  const custom = selected !== null && selected !== undefined;

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-border p-3">
        <div className="flex flex-wrap gap-1.5">
          <button className="btn-primary" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            <FileUp className="size-4" /> Unggah PDF
          </button>
          <button className="btn" onClick={() => setShowImport(showImport === "text" ? null : "text")}>
            <Import className="size-4" /> BibTeX/RIS
          </button>
          <button className="btn" onClick={() => setShowImport(showImport === "zotero" ? null : "zotero")}>
            Zotero
          </button>
          <input ref={fileRef} type="file" accept="application/pdf" multiple hidden onChange={(e) => upload(e.target.files)} />
          <input ref={attachRef} type="file" accept="application/pdf" hidden onChange={(e) => attach(e.target.files?.[0])} />
        </div>

        {showImport === "text" && (
          <div className="space-y-2 rounded-md border border-border bg-surface-2 p-2.5">
            <p className="text-xs text-muted">
              Tempel atau pilih file ekspor dari <b>Zotero, Mendeley, EndNote</b>, atau Google Scholar (BibTeX .bib, RIS .ris, CSL-JSON).
              Di Mendeley: pilih dokumen → File → Export → BibTeX.
            </p>
            <input type="file" accept=".bib,.ris,.json,.txt" className="text-xs" onChange={(e) => onFileImport(e.target.files?.[0])} />
            <textarea
              className="input h-28 font-mono text-xs"
              placeholder="@article{...}"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
            <button className="btn-primary" disabled={!importText.trim() || !!busy} onClick={doImport}>
              Impor
            </button>
          </div>
        )}
        {showImport === "zotero" && (
          <div className="space-y-2 rounded-md border border-border bg-surface-2 p-2.5">
            <p className="text-xs text-muted">
              Buat kunci API (akses baca) di zotero.org/settings/keys. User ID tercantum di halaman yang sama. Kunci hanya dipakai untuk permintaan ini dan tidak
              disimpan.
            </p>
            <input className="input" placeholder="User ID (angka) atau Group ID" value={zot.userId} onChange={(e) => setZot({ ...zot, userId: e.target.value })} />
            <input className="input" type="password" placeholder="Kunci API Zotero" value={zot.apiKey} onChange={(e) => setZot({ ...zot, apiKey: e.target.value })} />
            <input
              className="input"
              placeholder="Kunci koleksi (opsional)"
              value={zot.collection}
              onChange={(e) => setZot({ ...zot, collection: e.target.value })}
            />
            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={zot.group} onChange={(e) => setZot({ ...zot, group: e.target.checked })} /> Pustaka grup
            </label>
            <button className="btn-primary" disabled={!zot.userId || !zot.apiKey || !!busy} onClick={doImport}>
              Impor dari Zotero
            </button>
          </div>
        )}

        {busy && (
          <div className="flex items-center gap-2 text-xs text-muted">
            <Loader2 className="size-3.5 animate-spin" /> {busy}
          </div>
        )}
        {msg && <div className={`rounded-md px-2 py-1.5 text-xs ${msg.kind === "ok" ? "bg-accent-soft text-accent" : "bg-danger-soft text-danger"}`}>{msg.text}</div>}

        {section !== undefined && onSelectedChange && (
          <div className="rounded-md border border-border p-2.5">
            <div className="text-xs font-medium text-muted">Sumber untuk bagian</div>
            <div className="mb-1.5 truncate text-sm font-semibold">{section?.title || "Dokumen (sebelum judul pertama)"}</div>
            <div className="flex gap-1.5 text-xs">
              <button className={`chip ${!custom ? "border-accent bg-accent-soft text-accent" : ""}`} onClick={() => onSelectedChange(null)}>
                Seluruh pustaka
              </button>
              <button
                className={`chip ${custom ? "border-accent bg-accent-soft text-accent" : ""}`}
                onClick={() => onSelectedChange(selected ?? [])}
                disabled={!section?.sid}
              >
                Pilih sumber khusus
              </button>
            </div>
            {custom && <div className="mt-1.5 text-xs text-muted">{selected!.length} sumber dipilih. AI hanya menulis dari sumber yang dicentang.</div>}
          </div>
        )}
        <input className="input" placeholder={`Cari di ${papers.length} sumber…`} value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>

      <div className="flex-1 overflow-auto">
        {!papers.length && (
          <div className="p-6 text-center text-sm text-muted">
            <BookOpen className="mx-auto mb-2 size-8 opacity-50" />
            Pustaka masih kosong. Unggah PDF, impor dari Zotero/Mendeley, atau tambahkan dari tab <b>Cari</b>.
          </div>
        )}
        <Stagger className="divide-y divide-border">
          {shown.map((p) => (
            <StaggerItem key={p.id} layout="position" className="group p-3 transition-colors hover:bg-surface-2/60">
              <div className="flex gap-2">
                {custom && (
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={selected!.includes(p.id)}
                    onChange={(e) => onSelectedChange?.(e.target.checked ? [...selected!, p.id] : selected!.filter((x) => x !== p.id))}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <button className="text-left text-sm font-medium leading-snug hover:text-accent" onClick={() => openSource({ paperId: p.id })}>
                    {p.title}
                  </button>
                  <div className="mt-0.5 truncate text-xs text-muted">
                    {p.authors || "Tanpa penulis"} · {p.year ?? "t.t."}
                    {p.venue ? ` · ${p.venue}` : ""}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    {p.status === "processing" ? (
                      <span className="chip">
                        <Loader2 className="size-3 animate-spin" /> mengindeks
                      </span>
                    ) : p.hasPdf ? (
                      <span className="chip border-accent/40 text-accent">PDF · {p.chunkCount} paragraf</span>
                    ) : (
                      <>
                        <span className="chip">{p.chunkCount > 1 ? `teks lengkap PMC · ${p.chunkCount} paragraf` : "hanya metadata/abstrak"}</span>
                        <button className="chip hover:border-accent hover:text-accent" title="Lampirkan PDF teks lengkap" onClick={() => attachFor(p.id)}>
                          <Paperclip className="size-3" /> Lampirkan PDF
                        </button>
                        {p.oaUrl && (
                          <a className="chip hover:border-accent hover:text-accent" href={p.oaUrl} target="_blank" rel="noreferrer" title="Unduh versi Akses Terbuka, lalu lampirkan">
                            <ExternalLink className="size-3" /> OA
                          </a>
                        )}
                      </>
                    )}
                    <span className="ml-auto flex gap-0.5 opacity-70 group-hover:opacity-100">
                      {onCite && (
                        <button className="btn-ghost px-1.5" title="Sisipkan sitasi di kursor" onClick={() => onCite(p)}>
                          <Quote className="size-3.5" />
                        </button>
                      )}
                      <button className="btn-ghost px-1.5" title="Ubah metadata" onClick={() => setEditing(structuredClone(p))}>
                        <Pencil className="size-3.5" />
                      </button>
                      <button className="btn-ghost px-1.5" title="Hapus" onClick={() => remove(p)}>
                        <Trash2 className="size-3.5" />
                      </button>
                    </span>
                  </div>
                </div>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setEditing(null)}>
          <div className="w-full max-w-lg space-y-2 rounded-lg bg-surface p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Metadata sumber</h3>
              <button className="btn-ghost" onClick={() => setEditing(null)}>
                <X className="size-4" />
              </button>
            </div>
            <label className="block text-xs text-muted">
              Judul
              <input className="input mt-0.5" value={editing.csl.title ?? ""} onChange={(e) => setEditing({ ...editing, csl: { ...editing.csl, title: e.target.value } })} />
            </label>
            <label className="block text-xs text-muted">
              Penulis (satu per baris, format: Nama Belakang, Nama Depan)
              <textarea
                className="input mt-0.5 h-20"
                value={(editing.csl.author ?? []).map((a) => (a.literal ? a.literal : `${a.family ?? ""}, ${a.given ?? ""}`)).join("\n")}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    csl: {
                      ...editing.csl,
                      author: e.target.value
                        .split("\n")
                        .filter((l) => l.trim())
                        .map((l) => {
                          const [family, given] = l.split(",").map((s) => s.trim());
                          return given !== undefined ? { family, given } : { literal: family };
                        }),
                    },
                  })
                }
              />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="block text-xs text-muted">
                Tahun
                <input
                  className="input mt-0.5"
                  value={String(editing.csl.issued?.["date-parts"]?.[0]?.[0] ?? "")}
                  onChange={(e) => setEditing({ ...editing, csl: { ...editing.csl, issued: { "date-parts": [[Number(e.target.value) || e.target.value]] } } })}
                />
              </label>
              <label className="col-span-2 block text-xs text-muted">
                DOI
                <input className="input mt-0.5" value={editing.csl.DOI ?? ""} onChange={(e) => setEditing({ ...editing, csl: { ...editing.csl, DOI: e.target.value } })} />
              </label>
            </div>
            <label className="block text-xs text-muted">
              Jurnal / Penerbit
              <input
                className="input mt-0.5"
                value={(editing.csl["container-title"] as string) ?? ""}
                onChange={(e) => setEditing({ ...editing, csl: { ...editing.csl, "container-title": e.target.value } })}
              />
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(["volume", "issue", "page"] as const).map((k) => (
                <label key={k} className="block text-xs text-muted">
                  {k === "volume" ? "Volume" : k === "issue" ? "Nomor" : "Halaman"}
                  <input className="input mt-0.5" value={(editing.csl[k] as string) ?? ""} onChange={(e) => setEditing({ ...editing, csl: { ...editing.csl, [k]: e.target.value } })} />
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button className="btn" onClick={() => setEditing(null)}>
                Batal
              </button>
              <button className="btn-primary" onClick={saveEdit}>
                <Check className="size-4" /> Simpan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
