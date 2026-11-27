"use client";
import AppHeader from "@/components/AppHeader";
import PlagiarismPanel from "@/components/panels/PlagiarismPanel";
import SourceViewer from "@/components/SourceViewer";
import { FadeIn } from "@/components/motion";

export default function CekPage() {
  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-10">
        <FadeIn className="eyebrow mb-2">Integritas akademik</FadeIn>
        <FadeIn delay={0.05}>
          <h1 className="mb-2 text-3xl font-medium tracking-[-0.03em]">Cek kemiripan & integritas sitasi</h1>
        </FadeIn>
        <FadeIn delay={0.1}>
        <p className="mb-5 text-sm leading-relaxed text-text-2">
          Tempel bab atau paragraf. Setiap kalimat dibandingkan dengan seluruh pustaka Anda dan indeks ilmiah terbuka, lalu AI menilai jenis kemiripan, menyarankan
          parafrase, dan menandai klaim yang perlu sitasi.
        </p>
        </FadeIn>
        <FadeIn delay={0.15} className="card overflow-hidden">
          <PlagiarismPanel standalone />
        </FadeIn>
      </main>
      <SourceViewer />
    </div>
  );
}
