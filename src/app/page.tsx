"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, GraduationCap, Library, Loader2, Plus, ScrollText, Trash2 } from "lucide-react";
import AppHeader from "@/components/AppHeader";
import { api } from "@/lib/client";
import type { DocMeta } from "@/lib/types";

const KINDS = [
  { id: "skripsi", label: "Skripsi (S1)", desc: "BAB I–V: Pendahuluan, Tinjauan Pustaka, Metode, Hasil & Pembahasan, Kesimpulan", icon: GraduationCap },
  { id: "tesis", label: "Tesis (S2)", desc: "Kajian pustaka sistematis, celah penelitian, kebaruan, implikasi teoretis", icon: ScrollText },
  { id: "review", label: "Tinjauan Literatur", desc: "Struktur tematik untuk literature review mandiri", icon: Library },
  { id: "artikel", label: "Artikel Jurnal", desc: "IMRaD: Abstrak, Pendahuluan, Metode, Hasil, Pembahasan", icon: FileText },
  { id: "kosong", label: "Dokumen kosong", desc: "Mulai dari halaman kosong", icon: FileText },
];

export default function Home() {
  const router = useRouter();
  const [docs, setDocs] = useState<DocMeta[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("skripsi");
  const [busy, setBusy] = useState(false);

  const load = () => api<{ docs: DocMeta[] }>("/api/docs").then((r) => setDocs(r.docs));
  useEffect(() => {
    load();
  }, []);

  async function create() {
    setBusy(true);
    const { id } = await api<{ id: string }>("/api/docs", { json: { title, kind } });
    router.push(`/doc/${id}`);
  }

  async function remove(d: DocMeta) {
    if (!confirm(`Hapus dokumen "${d.title}"? Tindakan ini tidak dapat dibatalkan.`)) return;
    await api(`/api/docs/${d.id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Dokumen Anda</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              Lingkungan penulisan untuk karya setingkat skripsi dan tesis. AI menulis dari makalah yang Anda kurasi, dan setiap kalimat bersitasi tertaut ke halaman dan
              paragraf tepat di PDF sumber.
            </p>
          </div>
          <button className="btn-primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Dokumen baru
          </button>
        </div>

        {docs === null ? (
          <Loader2 className="size-5 animate-spin text-muted" />
        ) : docs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-10 text-center">
            <p className="mb-3 text-muted">Belum ada dokumen. Mulai skripsi atau tesis pertama Anda.</p>
            <button className="btn-primary" onClick={() => setCreating(true)}>
              <Plus className="size-4" /> Buat dokumen
            </button>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {docs.map((d) => (
              <li key={d.id} className="group relative rounded-xl border border-border bg-surface p-4 transition-shadow hover:shadow-md">
                <Link href={`/doc/${d.id}`} className="block">
                  <div className="mb-1 text-xs font-medium uppercase tracking-wide text-accent">{KINDS.find((k) => k.id === d.kind)?.label ?? d.kind}</div>
                  <div className="font-semibold leading-snug">{d.title}</div>
                  <div className="mt-3 text-xs text-muted">
                    {d.words.toLocaleString("id-ID")} kata · {d.style.toUpperCase()} · {new Date(d.updatedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                  </div>
                </Link>
                <button className="btn-ghost absolute right-2 top-2 opacity-0 group-hover:opacity-100" onClick={() => remove(d)} title="Hapus">
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <section className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Kutipan yang dapat dilacak", "Klik sitasi mana pun untuk membuka PDF sumber tepat di halaman & paragraf yang dikutip. 2.600+ gaya sitasi."],
            ["Asisten riset", "Tanya jawab di seluruh pustaka: bandingkan metode, temukan sumber klaim, dan cari makalah yang membahas konsep tertentu."],
            ["Penulisan berbasis sumber", "Pelengkapan otomatis hanya menarik dari PDF dan koleksi Zotero/Mendeley Anda. Atur sumber per bagian."],
            ["Penemuan & integritas", "Cari 250 juta+ makalah, cek kemiripan per kalimat, dan terjemahkan teks akademik tanpa berpindah tab."],
          ].map(([t, d]) => (
            <div key={t} className="rounded-xl border border-border bg-surface p-4">
              <div className="mb-1 text-sm font-semibold">{t}</div>
              <p className="text-xs leading-relaxed text-muted">{d}</p>
            </div>
          ))}
        </section>
      </main>

      {creating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setCreating(false)}>
          <div className="w-full max-w-xl rounded-xl bg-surface p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-3 text-lg font-semibold">Dokumen baru</h2>
            <input
              autoFocus
              className="input mb-3"
              placeholder="Judul, mis. Pengaruh Pembelajaran Daring terhadap Motivasi Belajar Siswa SMA"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              {KINDS.map((k) => (
                <button
                  key={k.id}
                  className={`flex gap-2.5 rounded-lg border p-3 text-left ${kind === k.id ? "border-accent bg-accent-soft" : "border-border hover:bg-surface-2"}`}
                  onClick={() => setKind(k.id)}
                >
                  <k.icon className="mt-0.5 size-4 shrink-0 text-accent" />
                  <span>
                    <span className="block text-sm font-medium">{k.label}</span>
                    <span className="block text-xs text-muted">{k.desc}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button className="btn" onClick={() => setCreating(false)}>
                Batal
              </button>
              <button className="btn-primary" disabled={busy} onClick={create}>
                {busy && <Loader2 className="size-4 animate-spin" />} Buat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
