"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import Workspace from "@/components/Workspace";
import { api } from "@/lib/client";
import type { DocFull } from "@/lib/types";

export default function DocPage() {
  const { id } = useParams<{ id: string }>();
  const [doc, setDoc] = useState<DocFull | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ doc: DocFull }>(`/api/docs/${id}`)
      .then((r) => setDoc(r.doc))
      .catch((e) => setError(e.message));
  }, [id]);

  if (error)
    return (
      <div className="p-10 text-center">
        <p className="mb-3 text-muted">{error}</p>
        <Link className="btn" href="/">
          Kembali
        </Link>
      </div>
    );
  if (!doc)
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted" />
      </div>
    );
  return <Workspace initial={doc} />;
}
