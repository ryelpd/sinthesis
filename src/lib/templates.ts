import { nanoid } from "nanoid";

type Node = { type: string; attrs?: Record<string, unknown>; content?: Node[]; text?: string };

const h = (level: number, text: string): Node => ({ type: "heading", attrs: { level, sid: nanoid(8) }, content: [{ type: "text", text }] });
const p = (): Node => ({ type: "paragraph" });

const SKRIPSI: [number, string][] = [
  [1, "BAB I PENDAHULUAN"],
  [2, "1.1 Latar Belakang"],
  [2, "1.2 Rumusan Masalah"],
  [2, "1.3 Tujuan Penelitian"],
  [2, "1.4 Manfaat Penelitian"],
  [2, "1.5 Batasan Masalah"],
  [1, "BAB II TINJAUAN PUSTAKA"],
  [2, "2.1 Landasan Teori"],
  [2, "2.2 Penelitian Terdahulu"],
  [2, "2.3 Kerangka Pemikiran"],
  [2, "2.4 Hipotesis"],
  [1, "BAB III METODE PENELITIAN"],
  [2, "3.1 Desain Penelitian"],
  [2, "3.2 Populasi dan Sampel"],
  [2, "3.3 Teknik Pengumpulan Data"],
  [2, "3.4 Teknik Analisis Data"],
  [1, "BAB IV HASIL DAN PEMBAHASAN"],
  [2, "4.1 Hasil Penelitian"],
  [2, "4.2 Pembahasan"],
  [1, "BAB V KESIMPULAN DAN SARAN"],
  [2, "5.1 Kesimpulan"],
  [2, "5.2 Saran"],
];

const TESIS: [number, string][] = [
  [1, "BAB I PENDAHULUAN"],
  [2, "1.1 Latar Belakang"],
  [2, "1.2 Identifikasi dan Rumusan Masalah"],
  [2, "1.3 Tujuan dan Kontribusi Penelitian"],
  [2, "1.4 Kebaruan (Novelty) Penelitian"],
  [1, "BAB II KAJIAN PUSTAKA"],
  [2, "2.1 Kajian Teoretis"],
  [2, "2.2 Tinjauan Literatur Sistematis"],
  [2, "2.3 Celah Penelitian (Research Gap)"],
  [2, "2.4 Kerangka Konseptual dan Hipotesis"],
  [1, "BAB III METODOLOGI PENELITIAN"],
  [2, "3.1 Paradigma dan Desain Penelitian"],
  [2, "3.2 Data dan Sampel"],
  [2, "3.3 Instrumen dan Validitas"],
  [2, "3.4 Analisis Data"],
  [1, "BAB IV HASIL PENELITIAN"],
  [1, "BAB V PEMBAHASAN"],
  [2, "5.1 Interpretasi Temuan"],
  [2, "5.2 Implikasi Teoretis dan Praktis"],
  [2, "5.3 Keterbatasan Penelitian"],
  [1, "BAB VI KESIMPULAN DAN REKOMENDASI"],
];

const ARTIKEL: [number, string][] = [
  [1, "Abstrak"],
  [1, "Pendahuluan"],
  [1, "Tinjauan Pustaka"],
  [1, "Metode"],
  [1, "Hasil"],
  [1, "Pembahasan"],
  [1, "Kesimpulan"],
];

const REVIEW: [number, string][] = [
  [1, "Pendahuluan"],
  [1, "Metode Penelusuran Literatur"],
  [1, "Tema 1"],
  [1, "Tema 2"],
  [1, "Tema 3"],
  [1, "Sintesis dan Celah Penelitian"],
  [1, "Kesimpulan"],
];

export function templateFor(kind: string): Node {
  const outline = kind === "tesis" ? TESIS : kind === "artikel" ? ARTIKEL : kind === "review" ? REVIEW : kind === "kosong" ? [] : SKRIPSI;
  const content: Node[] = [];
  for (const [lvl, text] of outline) content.push(h(lvl, text), p());
  if (!content.length) content.push(p());
  return { type: "doc", content };
}
