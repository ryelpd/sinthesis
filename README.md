# Sinthesis

Lingkungan penulisan skripsi dan tesis berbasis sumber (bahasa Indonesia). AI menulis dari makalah yang Anda kurasi, dan setiap kalimat bersitasi tertaut ke halaman dan paragraf tepat di sumbernya.

## Menjalankan

```bash
npm install
cp .env.example .env.local   # isi ANTHROPIC_API_KEY (wajib) dan OPENALEX_API_KEY (disarankan)
npm run dev                  # buka http://localhost:3000
```

Data (SQLite, PDF yang diunggah, cache gaya sitasi) disimpan di folder `data/`.

## Fitur

| Fitur | Cara kerja |
| --- | --- |
| **Editor tesis** | TipTap dengan templat Skripsi (BAB I–V), Tesis, Tinjauan Literatur, Artikel; kerangka, ekspor Word, cetak/PDF. |
| **Kutipan yang dapat dilacak** | PDF diekstrak per paragraf beserta kotak koordinatnya. AI mengutip lewat blok `search_result` Claude, sehingga setiap kutipan menunjuk ke satu paragraf. Klik sitasi → PDF terbuka di halaman itu dengan paragraf disorot. |
| **2.600+ gaya sitasi** | citeproc-js + repositori CSL resmi (2.681 gaya mandiri + 7.877 gaya jurnal), istilah Indonesia (dkk., t.t., hlm.). Penomoran IEEE/Vancouver mengikuti urutan kemunculan. |
| **Penulisan berbasis sumber** | Pelengkapan otomatis (Tab untuk menerima, Ctrl/⌘+J untuk meminta) hanya memakai pustaka Anda; mode "Hanya dari pustaka" menolak menulis tanpa bukti. Sumber dapat dibatasi per bagian/bab. |
| **Asisten riset** | Obrolan yang mencari sendiri di seluruh pustaka (tool `search_library`) dan menjawab dengan sitasi ke halaman/paragraf. |
| **Impor pustaka** | Unggah PDF (DOI dideteksi & metadata dilengkapi), BibTeX/RIS/CSL-JSON (ekspor Zotero, Mendeley, EndNote), atau Zotero Web API. |
| **Penemuan riset** | Pencarian OpenAlex (250 juta+ karya) dengan mode semantik (AI mengubah deskripsi menjadi kueri). Makalah Akses Terbuka otomatis diunduh dari repositori, atau teks lengkapnya diambil dari Europe PMC. |
| **Cek kemiripan** | Setiap kalimat dibandingkan (trigram kata) dengan semua paragraf pustaka dan abstrak di OpenAlex; AI menggolongkan kemiripan, menyarankan parafrase, dan menandai klaim tanpa sitasi. |
| **Penerjemah akademik** | Terjemahan streaming 20 bahasa, ranah (akademik/teknik/kesehatan/hukum), formalitas, glosarium wajib, alternatif per kalimat, file PDF/TXT. |

## Catatan

- **Sumber makalah:** aplikasi ini hanya mengambil teks lengkap dari sumber Akses Terbuka yang sah (repositori OA, Europe PMC, arXiv). Situs penerbit yang memblokir unduhan otomatis tidak dilewati; gunakan tombol **OA** lalu **Lampirkan PDF**.
- **Cek kemiripan** adalah alat bantu, bukan pengganti Turnitin resmi kampus: pembanding daring hanya mencakup judul dan abstrak.
- Model AI: `claude-opus-5-5` dengan refusal fallback sisi server.
