"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpenCheck, FileText, GraduationCap, Languages, Library, Loader2, MessageSquareText, Plus, ScrollText, Trash2 } from "lucide-react";
import AppHeader from "@/components/AppHeader";
import { AnimatePresence, FadeIn, Modal, Stagger, StaggerItem, motion, spring } from "@/components/motion";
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
      <section className="hero-glow border-b border-border">
        <div className="mx-auto max-w-6xl px-4 pb-10 pt-12">
          <FadeIn className="eyebrow mb-3">Penulisan skripsi & tesis berbasis sumber</FadeIn>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <FadeIn delay={0.05}>
                <h1 className="text-[2.4rem] font-medium leading-[1.1] tracking-[-0.03em] sm:text-5xl">Dokumen Anda</h1>
              </FadeIn>
              <FadeIn delay={0.1}>
                <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-text-2">
                  AI menulis dari makalah yang Anda kurasi, dan setiap kalimat bersitasi tertaut ke halaman dan paragraf tepat di PDF sumber.
                </p>
              </FadeIn>
            </div>
            <FadeIn delay={0.15}>
              <motion.button className="btn-primary rounded-xl px-5 py-2.5 text-[15px]" onClick={() => setCreating(true)} whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
                <Plus className="size-4" /> Dokumen baru
              </motion.button>
            </FadeIn>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-4 py-8">
        <AnimatePresence mode="wait">
          {docs === null ? (
            <motion.ul key="skeleton" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" exit={{ opacity: 0 }}>
              {[0, 1, 2].map((i) => (
                <li key={i} className="card h-[118px] p-4">
                  <div className="shimmer mb-2 h-3 w-20 rounded" />
                  <div className="shimmer mb-1.5 h-4 w-4/5 rounded" />
                  <div className="shimmer h-4 w-3/5 rounded" />
                </li>
              ))}
            </motion.ul>
          ) : docs.length === 0 ? (
            <FadeIn key="empty" className="rounded-2xl border border-dashed border-border-strong bg-surface p-12 text-center">
              <motion.div
                className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent"
                initial={{ scale: 0.6, rotate: -12 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={spring}
              >
                <GraduationCap className="size-6" />
              </motion.div>
              <p className="mb-4 text-text-2">Belum ada dokumen. Mulai skripsi atau tesis pertama Anda.</p>
              <button className="btn-primary" onClick={() => setCreating(true)}>
                <Plus className="size-4" /> Buat dokumen
              </button>
            </FadeIn>
          ) : (
            <Stagger key="list" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {docs.map((d) => (
                <StaggerItem key={d.id} layout className="group relative">
                  <motion.div className="card h-full p-4 transition-colors hover:border-accent/40" whileHover={{ y: -3 }} transition={spring}>
                    <Link href={`/doc/${d.id}`} className="block">
                      <div className="eyebrow mb-1.5">{KINDS.find((k) => k.id === d.kind)?.label ?? d.kind}</div>
                      <div className="font-semibold leading-snug tracking-tight">{d.title}</div>
                      <div className="mt-4 flex items-center justify-between text-xs text-muted">
                        <span>
                          {d.words.toLocaleString("id-ID")} kata · {d.style.toUpperCase()} ·{" "}
                          {new Date(d.updatedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
                        </span>
                        <ArrowRight className="size-4 -translate-x-1 text-accent opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
                      </div>
                    </Link>
                  </motion.div>
                  <button className="btn-ghost absolute right-2 top-2 opacity-0 transition-opacity hover:text-danger group-hover:opacity-100" onClick={() => remove(d)} title="Hapus">
                    <Trash2 className="size-4" />
                  </button>
                </StaggerItem>
              ))}
            </Stagger>
          )}
        </AnimatePresence>

        <Stagger as="section" inView className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, t, d }) => (
            <StaggerItem as="div" key={t} className="card p-5">
              <div className="mb-3 flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <Icon className="size-[18px]" />
              </div>
              <div className="mb-1 text-sm font-semibold tracking-tight">{t}</div>
              <p className="text-[13px] leading-relaxed text-muted">{d}</p>
            </StaggerItem>
          ))}
        </Stagger>
      </main>

      <Modal open={creating} onClose={() => setCreating(false)} className="pop w-full max-w-xl p-6">
        <h2 className="mb-1 text-xl font-medium tracking-tight">Dokumen baru</h2>
        <p className="mb-4 text-sm text-muted">Pilih templat; Anda bisa mengubah struktur kapan saja.</p>
        <input
          autoFocus
          className="input mb-4 py-2"
          placeholder="Judul, mis. Pengaruh Pembelajaran Daring terhadap Motivasi Belajar Siswa SMA"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          {KINDS.map((k) => (
            <button
              key={k.id}
              className={`relative flex gap-2.5 rounded-xl border p-3 text-left transition-colors ${kind === k.id ? "border-accent" : "border-border hover:bg-surface-2"}`}
              onClick={() => setKind(k.id)}
            >
              {kind === k.id && <motion.span layoutId="kind-pick" className="absolute inset-0 rounded-[11px] bg-accent-soft" transition={spring} />}
              <k.icon className="relative mt-0.5 size-4 shrink-0 text-accent" />
              <span className="relative">
                <span className="block text-sm font-medium">{k.label}</span>
                <span className="block text-xs text-muted">{k.desc}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn" onClick={() => setCreating(false)}>
            Batal
          </button>
          <button className="btn-primary" disabled={busy} onClick={create}>
            {busy && <Loader2 className="size-4 animate-spin" />} Buat dokumen
          </button>
        </div>
      </Modal>
    </div>
  );
}

const FEATURES = [
  { icon: BookOpenCheck, t: "Kutipan yang dapat dilacak", d: "Klik sitasi mana pun untuk membuka PDF sumber tepat di halaman & paragraf yang dikutip. 2.600+ gaya sitasi." },
  { icon: MessageSquareText, t: "Asisten riset", d: "Tanya jawab di seluruh pustaka: bandingkan metode, temukan sumber klaim, dan cari makalah yang membahas konsep tertentu." },
  { icon: Library, t: "Penulisan berbasis sumber", d: "Pelengkapan otomatis hanya menarik dari PDF dan koleksi Zotero/Mendeley Anda. Atur sumber per bagian." },
  { icon: Languages, t: "Penemuan & integritas", d: "Cari 250 juta+ makalah, cek kemiripan per kalimat, dan terjemahkan teks akademik tanpa berpindah tab." },
];
