"use client";
import { useCallback, useEffect, useState } from "react";
import AppHeader from "@/components/AppHeader";
import LibraryPanel from "@/components/panels/LibraryPanel";
import DiscoverPanel from "@/components/panels/DiscoverPanel";
import ChatPanel from "@/components/panels/ChatPanel";
import SourceViewer from "@/components/SourceViewer";
import { api } from "@/lib/client";
import type { Paper } from "@/lib/types";

export default function PustakaPage() {
  const [papers, setPapers] = useState<Paper[]>([]);
  const refresh = useCallback(() => api<{ papers: Paper[] }>("/api/papers").then((r) => setPapers(r.papers)), []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  useEffect(() => {
    if (!papers.some((p) => p.status === "processing")) return;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [papers, refresh]);

  return (
    <div className="flex h-screen flex-col">
      <AppHeader />
      <div className="mx-auto grid min-h-0 w-full max-w-6xl flex-1 gap-4 p-4 md:grid-cols-3">
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-surface">
          <h2 className="border-b border-border px-3 py-2 text-sm font-semibold">Pustaka saya ({papers.length})</h2>
          <div className="min-h-0 flex-1">
            <LibraryPanel papers={papers} refresh={refresh} />
          </div>
        </section>
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-surface">
          <h2 className="border-b border-border px-3 py-2 text-sm font-semibold">Penemuan riset</h2>
          <div className="min-h-0 flex-1">
            <DiscoverPanel onAdded={refresh} />
          </div>
        </section>
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-surface">
          <h2 className="border-b border-border px-3 py-2 text-sm font-semibold">Asisten riset</h2>
          <div className="min-h-0 flex-1">
            <ChatPanel storageKey="sinthesis-chat:library" scopeLabel={`seluruh pustaka (${papers.length} sumber)`} />
          </div>
        </section>
      </div>
      <SourceViewer />
    </div>
  );
}
