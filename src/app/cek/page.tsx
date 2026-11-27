"use client";
import AppHeader from "@/components/AppHeader";
import PlagiarismPanel from "@/components/panels/PlagiarismPanel";
import SourceViewer from "@/components/SourceViewer";

export default function CekPage() {
  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-6">
        <h1 className="mb-1 text-xl font-semibold">Cek kemiripan & integritas sitasi</h1>
        <p className="mb-4 text-sm text-muted">
          Tempel bab atau paragraf. Setiap kalimat dibandingkan dengan seluruh pustaka Anda dan indeks ilmiah terbuka, lalu AI menilai jenis kemiripan, menyarankan
          parafrase, dan menandai klaim yang perlu sitasi.
        </p>
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <PlagiarismPanel standalone />
        </div>
      </main>
      <SourceViewer />
    </div>
  );
}
