# Panaceamed — Apple Ecosystem UI/UX & Liquid Glass Standard (v1)

> **Otoritas Dokumen:** Disetujui oleh **Vika (UI/UX & Frontend Lead)**.
> **Berlaku Universal untuk Semua AI Coding Assistant:** Claude Code, Google Gemini CLI, Gemini Code Assist, OpenAI Codex, Antigravity, GitHub Copilot, dan kontributor manusia.
>
> Dokumen ini mengadaptasi prinsip **Apple Human Interface Guidelines (iOS, iPadOS, macOS)** dan **Restrained Liquid Glass** ke dalam arsitektur nyata Panaceamed (React 18, TypeScript, Vite, Tailwind CSS v4, Framer Motion, HashRouter) tanpa melanggar guardrail keselamatan klinis maupun CI repo.

---

## 1. Aturan Portabilitas Multi-AI

1. Ikuti standar ini menggunakan tool apa pun yang tersedia di lingkungan AI saat ini; jangan bergantung pada fitur proprietary satu vendor AI.
2. Hormati stack repo yang sudah ada (**React 18 + Vite + TypeScript + Tailwind v4 + Framer Motion + HashRouter + SVG inline**). **Dilarang** menginstall framework/library baru (Next.js, Mantine, library ikon tambahan) tanpa alasan teknis yang jelas.
3. Jangan menulis ulang pekerjaan yang sudah selesai dan terverifikasi; bangun di atas token dan komponen bersama yang ada.

---

## 2. Arah Desain Utama: Apple-Inspired Calm & Restrained Liquid Glass

- **Filosofi:** Apple HIG + Restrained Liquid Glass + Soft Minimalism + Swiss Visual Hierarchy + Content-First Design.
- **Karakter Visual:** Tenang, bersih, modern, ringan, terstruktur, berwibawa secara medis (*calm & authoritative*) — **bukan** template SaaS generik, **bukan** efek neon/pelangi, **bukan** gimmick teatrikal.
- **Identitas Merek Panacea:** Pertahankan aksen hijau zamrud Panacea (`--accent-brand` / `#00BF63` / `#047857`) secara hemat untuk aksi utama, status aktif, dan penanda klinis — bukan membanjiri seluruh kanvas.

### Batasan Liquid Glass agar Selaras dengan CI Panacea
- **Gunakan frosted translucent glass (`.pmd-surface-glass` — `backdrop-filter: saturate(180%) blur(20px)`) HANYA pada lapisan fungsional mengambang:**
  - Modal scrim & dialog (`AdaptiveDialog`)
  - Sticky table header (`AdaptiveDataView`)
  - Mobile sticky bottom action bar (`AdaptiveFormAction`)
  - Floating tooltip & toast (`AdaptiveTooltip`, `AdaptiveToast`)
- **Gunakan permukaan solid yang tenang (`.pmd-surface-card`, `.pmd-surface-grouped`) untuk:**
  - Kartu data klinis, formulir, dokumen legal, dan daftar padat informasi.
  - Shared shell utama — **wajib mematuhi** [`scripts/qa/ruthless-simplicity.test.mjs`](../../../scripts/qa/ruthless-simplicity.test.mjs) (`panacea-ruthless-simple-v50.css`).
- **Wajib fallback:** Semua elemen kaca wajib mendukung `@media (prefers-reduced-transparency: reduce)` dan kontras teks minimal WCAG AA/AAA di Light & Dark Mode. Jangan menumpuk permukaan kaca di atas kaca lain.

---

## 3. Sistem Warna Semantik & Token CSS (`src/index.css`)

Dilarang melakukan hardcode warna di dalam komponen baru atau menambah kelas `.dark .bg-white` hack. Gunakan token semantik di [`src/index.css`](../../../src/index.css):

- **Permukaan:** `--surface-canvas`, `--surface-primary`, `--surface-secondary`, `--surface-tertiary`, `--surface-glass` (kelas siap pakai: `.pmd-surface-canvas`, `.pmd-surface-card`, `.pmd-surface-grouped`, `.pmd-surface-glass`).
- **Teks:** `--text-primary`, `--text-secondary`, `--text-tertiary`.
- **Pemisah (Hairline):** `--separator`, `--separator-strong` (garis tipis 1px halus, hindari border tebal atau border gradasi pelangi).
- **Aksen:** `--accent-brand`, `--accent-brand-solid`, `--accent-brand-hover`, `--accent-brand-soft`, `--accent-brand-ink`.
- **Radius Konsentris & Elevasi:** `--radius-card` (`20px`), `--radius-inner` (`12px`), `--radius-sheet` (`28px`), `--shadow-card`, `--shadow-card-hover`, `--shadow-sheet`.
- **Pagar CSS Warisan (WAJIB):**
  1. **Dilarang** membuat file `*-vNN.css|js` baru dan **dilarang** menaikkan jumlah `!important` ([`scripts/uji/lapisan-tambal-dilarang.mts`](../../../scripts/uji/lapisan-tambal-dilarang.mts)).
  2. Pasang `data-pmd-unclamped="true"` dan `data-pmd-liquid="off"` pada permukaan bersih modern agar bebas dari pemotongan `...` dan popup `INTERPRETATION` (`v43`/`v45`).
  3. Pasang `data-pmd-native="true"` pada tombol semantik (`.pmd-btn-primary`, `.pmd-btn-secondary`, tab aktif/non-aktif) agar tidak dibajak oleh CSS global `v46`/`v48`.
  4. Untuk checklist di dalam `<li>`, letakkan `flex` pada `<div>` di dalam `<li>` (`<li className="list-none"><div className="flex items-start gap-2.5">...</div></li>`).
  5. Setiap kontainer yang memaksa latar gelap (`bg-[#0...]` / `bg-black`) dan `text-white` **wajib** menyertakan kelas `dark` ([`scripts/uji/permukaan-gelap-menandai-diri.mts`](../../../scripts/uji/permukaan-gelap-menandai-diri.mts)).

---

## 4. Tipografi Optical & Angka Klinis

- **Font Stack:** `-apple-system, BlinkMacSystemFont, 'SF Pro Display' / 'SF Pro Text', 'Inter', system-ui, sans-serif` (satu sistem tipografi bersih, tanpa font dekoratif bersaing).
- **Skala & Tracking (Size-Specific):**
  - Display / Heading besar (`.pmd-type-display`): `letter-spacing: -0.03em`, `line-height: 1.08`, `font-optical-sizing: auto`.
  - Judul kartu / section (`.pmd-type-title`): `letter-spacing: -0.02em`, `line-height: 1.2`.
  - Body (`.pmd-type-body`): `letter-spacing: 0`, `line-height: 1.55`.
  - Eyebrow (`.pmd-type-eyebrow`): `11px`, uppercase, `letter-spacing: 0.12em`.
- **Angka Medis, Harga, & Tanggal:** Wajib memakai `.pmd-num` (`font-variant-numeric: tabular-nums`) agar angka tidak bergeser.

---

## 5. Pengalaman Lintas-Platform (iOS · iPadOS · macOS) — Adaptive Dual-Projection

Wajib memadukan **Mobile-First CSS** (Tailwind v4) dengan **Adaptive Dual-Projection Components** di [`src/shared/adaptive/`](../../../src/shared/adaptive/index.ts) (lihat juga [`ADAPTIVE_RESPONSIVE_DESIGN_SYSTEM.md`](../ADAPTIVE_RESPONSIVE_DESIGN_SYSTEM.md)):

| Platform | Breakpoint | Pola Wajib |
| :--- | :--- | :--- |
| **iPhone / Mobile** | `< 768px` (uji di `375px`, `390×844`, `430px`) | 1 fokus per layar, stacked cards, bottom sheet (`AdaptiveDialog`), sticky bottom action bar (`AdaptiveFormAction`), pill tab horizontal (`AdaptiveTabs`), touch target ≥ `44px`, hormati `env(safe-area-inset-*)`, 0 horizontal overflow. |
| **iPad / Tablet** | `768px – 1023px` | Layout adaptif 2 kolom / split-view seimbang, kontrol ramah sentuhan, dukung portrait & landscape. |
| **Mac / Desktop** | `≥ 1024px` (uji di `1280px`, `1440px`, `1728px`) | Tabel sticky header (`AdaptiveDataView`), dual-pane master-detail (`AdaptiveSplitView`), modal terpusat (`AdaptiveDialog`), paginasi angka (`AdaptivePagination`), hover & keyboard shortcuts (`Cmd+K`, `Cmd+S`, `Esc`). |

**Larangan Keras:** Jangan meregangkan kartu mobile menjadi blok raksasa di desktop, dan jangan memampatkan tabel desktop ke layar ponsel.

---

## 6. Interaksi, Motion, & Validasi Form Ketat

### A. 10 State Interaksi Wajib
Setiap komponen interaktif wajib memiliki state yang jelas dan konsisten: **Default, Hover, Focus-visible, Active, Pressed (`scale(0.98)`), Selected, Disabled, Loading, Error, Success**.
- Gunakan spring *critically-damped* (`framer-motion`: `type: 'spring', bounce: 0, duration: 0.3–0.36`) atau `--ease-apple: cubic-bezier(0.32, 0.72, 0, 1)`.
- Wajib menghormati `prefers-reduced-motion` (`useReducedMotion()` + CSS media query).
- Dilarang membuat tombol/ikon dekoratif yang terlihat interaktif tetapi tidak melakukan apa-apa.

### B. Validasi Form & Aturan Disable Button (WAJIB)
1. **Tombol Aksi Utama WAJIB `disabled`** selama ada satu saja field wajib yang kosong/tidak valid, persetujuan privasi belum dicentang, atau sedang submitting (anti double-submit).
2. **Sanitasi Input Real-Time (Anti Input Aneh):**
   - **Email:** validasi format ketat (`trim` + regex domain valid) dengan pesan kesalahan inline saat `onBlur`/mengetik.
   - **Nomor Telepon:** hanya angka (dan opsional `+` di karakter pertama), blokir huruf & simbol, cek panjang wajar (8–15 digit).
   - **Kode OTP / TOTP 6 Digit & Tahun:** wajib sanitasi `replace(/\D/g, '')` + `maxLength` ketat (`6` untuk OTP/TOTP, `4` untuk tahun) + `inputMode="numeric"`.
   - **Nomor STR / Kredensial Medis:** sanitasi karakter valid saja (`[0-9A-Za-z.-]`), minimal panjang valid dan mengandung angka.
   - **Empty ≠ Zero:** field klinis/numerik kosong tetap ditampilkan kosong, tidak pernah ditebak sebagai `0`.

---

## 7. Pagar Kepatuhan Panacea (Tidak Boleh Dilemahkan)

1. **Stop-Revamp Protocol ([`AUDIT_STATUS_REVAMP_UI.md`](../AUDIT_STATUS_REVAMP_UI.md)):**
   - 🟢 **Hijau (Lab & Referral Closure B1–B9):** Aman penuh untuk revamp UI adaptif.
   - 🟡 **Kuning (Shell, Calculators verified, Body Exposure controls):** Sentuh hanya elemen verified; jangan ubah cutoff klinis Prof. Mega.
   - 🔴 **Merah (Encounter signing / AI prescribing / follow-up A4–A8, multi-tenant RBAC E2–E4):** **STOP & TOLAK** revamp atau mock UI sampai kontrak API backend dirilis.
2. **Kepatuhan Medis & Navigasi:**
   - Jangan hapus atau ubah teks `<BatasKlaimKesehatan />` dan disclaimer klinis tanpa persetujuan Prof. Mega.
   - Jangan pakai `href="#id"` untuk scroll-anchor (app memakai `HashRouter` — gunakan `onClick` + `scrollIntoView`).
   - Jangan mengklaim fitur native iOS/macOS (mis. Dynamic Island API) jika hanya berjalan di web/PWA.

---

## 8. Efisiensi Token & Kebijakan Pengujian

- Baca hanya berkas yang relevan dengan tugas; jangan membaca seluruh repositori tanpa perlu.
- Setelah mengubah UI/CSS, jalankan pemeriksaan ringan yang relevan (`lapisan-tambal-dilarang`, `prosa-tak-dipaksa-satu-baris`, `permukaan-gelap-menandai-diri`, `kontras-kendali-terang`, `hashrouter-anchor-guard`, `ruthless-simplicity`, `tsc`).
- Jalankan E2E/Playwright hanya bila diminta atau menyentuh alur kritis. **Jangan pernah mengklaim tes lulus bila belum dijalankan.**
