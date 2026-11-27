"use client";
import { CheckCircle2, FileText, RefreshCw, ShieldAlert } from "lucide-react";
import type { CheckSummary } from "@/components/panels/PlagiarismPanel";
import type { DocMeta } from "./types";

/** Last check result per document, kept in this browser so the list shows publish readiness. */
export type CheckRecord = CheckSummary & { checkedAt: number; docUpdatedAt: number };
export const recordKey = (id: string) => `sinthesis-check:${id}`;

export function readRecord(id: string): CheckRecord | null {
  try {
    const raw = localStorage.getItem(recordKey(id));
    return raw ? (JSON.parse(raw) as CheckRecord) : null;
  } catch {
    return null;
  }
}

export type Status = { label: string; cls: string; icon: typeof CheckCircle2 };

export function statusOf(doc: DocMeta, rec: CheckRecord | null): Status {
  if (!rec) return { label: "Belum dicek", cls: "bg-surface-2 text-muted", icon: FileText };
  if (doc.updatedAt > rec.docUpdatedAt) return { label: "Diubah sejak dicek", cls: "bg-warn-soft text-warn", icon: RefreshCw };
  if (rec.score < 15 && rec.uncited === 0) {
    // Without the AI review, claims lacking citations were never checked.
    if (!rec.aiChecked) return { label: "Tanpa cek AI", cls: "bg-warn-soft text-warn", icon: ShieldAlert };
    return { label: "Siap publikasi", cls: "bg-success-soft text-success", icon: CheckCircle2 };
  }
  return { label: "Perlu revisi", cls: rec.score >= 30 ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn", icon: ShieldAlert };
}

