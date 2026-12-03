# The Trial (`thetrial.okiwinarto.com`) — Dokumen Desain Sistem

**Tanggal:** 3 Desember 2026  
**Status:** Menunggu Persetujuan Pemilik Proyek  
**Target Domain:** `thetrial.okiwinarto.com` (Hostinger `hostinger_unlimited_v6`)

---

## 1. Intent & Why

### Latar Belakang Masalah
Menyeleksi dan mewawancarai 100 calon peserta magang Programmer IT secara manual—bahkan jika dibatasi 15 menit per orang—membutuhkan minimal **25 jam nonstop**. Proses manual ini rawan kelelahan penilai, standar evaluasi yang bergeser antar kandidat, dan tidak efisien sebelum mengetahui kemampuan teknis dasar mereka.

### Tujuan & Hasil yang Diinginkan
**The Trial** (`thetrial.okiwinarto.com`) adalah aplikasi web seleksi teknis kilat berdurasi **maksimal 15 menit** yang dirancang sebagai proyek pribadi yang dapat digunakan ulang (*reusable*) lintas *batch* seleksi. Aplikasi ini menyaring **100 peserta serentak** menjadi **Top 5–10 kandidat terbaik** secara objektif, otomatis, dan tahan kecurangan—sementara pengawas (Proctor) memantau kamera dan mikrofon seluruh peserta secara langsung melalui **live Zoom (open cam & open mic)**.

### Identitas Produk
- **Proyek Pribadi & Reusable:** Tidak menggunakan kop surat atau *branding* instansi yang di-*hardcode*. Setiap *batch* ujian memiliki **Judul** dan **Subjudul** yang dapat dikonfigurasi bebas oleh Admin/Proctor (contoh: *"Seleksi Magang Programmer IT — Batch 1"*).
- **Arah Visual (Pilihan Pemilik Proyek): Full Dark Arena**
  - Estetika *dark engineering* yang minimalis, tajam, dan fokus tinggi di seluruh halaman (Lobby, Arena Ujian, maupun Proctor Dashboard).
  - Palet permukaan obsidian/charcoal (`#090B0E`, `#11151B`, `#181E26`), border tipis presisi (`#242C37`), tipografi `Plus Jakarta Sans` untuk antarmuka dan `JetBrains Mono` untuk kode, SQL, token, serta timer.
  - Aksen status fungsional terbatas: emerald `#10B981` (lolos/clean), amber `#F59E0B` (peringatan/review), crimson `#EF4444` (pelanggaran/freeze), dan sky `#38BDF8` (fokus aktif). **Tanpa** gradien neon ungu-cyan, kartu bercahaya berlebihan, atau emoji dekoratif generik.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals (Harus Tercapai)
1. **Zero-Lag untuk 100 Peserta Serentak:** Seluruh eksekusi SQL dan debugging kode dijalankan di browser peserta agar CPU server Hostinger tetap ringan dan tidak terjadi antrean atau *timeout* selama jendela 15 menit.
2. **Keamanan Berlapis Tahan Copas & Tahan AI:** Token unik 1x pakai terikat ke 1 perangkat, *browser lockdown*, rendering kode anti-salin, variasi soal unik per peserta (*seeded parameterization*), *Keystroke Telemetry + Code Replay*, serta *Rapid Code Defense* 45 detik berbasis teks.
3. **Skoring Otomatis + Trust Score Ramah-Zoom:** Penilaian teknis objektif (0–100) di sisi server dan perhitungan *Integrity Trust Score* yang toleran terhadap notifikasi Zoom/OS singkat agar kandidat jujur tidak terdiskualifikasi secara keliru.
4. **Live Proctor Control Room & Instant Shortlist:** Pengawas dapat memulai timer serentak, memantau status dan peringatan integritas 100 peserta secara *real-time*, me-reset kunci perangkat bila browser peserta *crash*, membekukan (*freeze*) peserta yang curang di kamera Zoom, serta langsung mendapatkan peringkat Top 5–10 lengkap dengan pemutar *Code Replay* dan ekspor CSV/Print-PDF.
5. **Siap Pakai Lintas Batch:** Bank soal default (Web, SQL, Debugging) langsung tersedia (*pre-seeded*) dan dapat diedit atau dikloning untuk *batch* berikutnya melalui panel Admin.

### Non-Goals (Tidak Dibangun)
1. **Tidak Ada Perekaman Kamera/Mikrofon/Layar di Browser:** Pengawasan fisik dan audio ditangani sepenuhnya oleh live Zoom agar tidak terjadi bentrok perangkat mic/kamera di Windows/macOS dan tidak menambah kebisingan ruang Zoom.
2. **Tidak Ada Infrastruktur Eksekusi Eksternal:** Tidak memakai Docker *container runner*, Judge0, atau API eksekusi kode pihak ketiga.
3. **Tidak Ada WebSocket Persisten untuk 100 Klien:** Menghindari risiko batas proses/koneksi CloudLinux di *shared/unlimited hosting*.
4. **Tidak Ada Registrasi Mandiri Terbuka:** Peserta hanya dapat masuk menggunakan token yang diimpor/diterbitkan oleh Admin.
5. **Tidak Ada Multi-Tenant SaaS/Billing:** Sistem cukup memiliki 1 akun Admin Proctor tunggal.

### Anti-Goals (Kegagalan Fatal yang Harus Dicegah)
1. Server lambat, error 503, atau kehabisan koneksi MySQL saat 100 peserta masuk Lobby atau submit bersamaan di menit ke-15.
2. Diskualifikasi otomatis yang tidak adil akibat notifikasi Zoom atau peringatan baterai mencuri fokus jendela browser selama 1–2 detik.
3. Bocornya kunci jawaban, query SQL referensi, atau *hidden test case* ke dalam *bundle* klien maupun respons API.
4. Tampilan generik ala *template* AI yang penuh efek dekoratif mengganggu konsentrasi membaca kode.
5. Rahasia aplikasi (`SESSION_SECRET`, hash password admin, kredensial MySQL) masuk ke kode sumber atau repositori Git, atau pesan error HTTP membocorkan *stack trace*.

---

## 3. Constraints

- **Durasi Ujian:** Maksimal **15 menit (900 detik)** total untuk seluruh 3 babak, disinkronkan secara otoritatif oleh server dari Lobby ketika Proctor menekan tombol mulai.
- **Konkurensi:** 100 peserta aktif bersamaan + 1 Proctor Admin secara simultan.
- **Koeksistensi Zoom:** Peserta wajib menyalakan kamera dan mikrofon di Zoom selama 15 menit penuh; aplikasi web tidak pernah meminta izin `getUserMedia` atau `getDisplayMedia`.
- **Target Hosting:** Hostinger `hostinger_unlimited_v6` pada subdomain **`thetrial.okiwinarto.com`**, menjalankan Node.js 22 (`appType: "next"`) dan MySQL lokal pada `127.0.0.1:3306` *(wajib `127.0.0.1`, bukan `localhost`, untuk menghindari resolusi IPv6 `::1` yang bisa ditolak oleh hak akses user MySQL Hostinger)*.
- **Keamanan & Tata Kelola Kode:** `.gitignore` ketat (`.env*`, kunci, kredensial tidak pernah ter-commit), `.env.example` hanya berisi *placeholder*, audit dependensi bersih (`npm audit --omit=dev`), serta dokumentasi & *Semantic Versioning* (`README.md`, `CHANGELOG.md`, Git tag).

---

## 4. Approaches Considered & Chosen

### Pendekatan A (Dipilih) — Next.js 16 (App Router + TypeScript) Fullstack di Hostinger Node.js + MySQL Lokal + In-Browser Execution Engine
- **Arsitektur:** Satu proyek fullstack TypeScript menggunakan Next.js 16 (App Router), Tailwind CSS v4, Drizzle ORM + `mysql2` ke MySQL lokal (`127.0.0.1:3306`), serta mesin eksekusi di browser (`sql.js` WebAssembly untuk Babak SQL dan Web Worker sandbox untuk Babak Web Debugging).
- **Trade-off:** Satu bahasa (TypeScript) menjaga kontrak validasi, seeding varian soal, dan skoring antara browser dan server tetap sinkron 100%. Beban CPU eksekusi kode 100% ditanggung browser peserta, sementara server Node.js hanya menangani endpoint ringan dengan *connection pool* kecil dan *jittered batched sync* (~6–8 request/detik total untuk 100 user).
- **Alasan Dipilih:** Cocok langsung dengan paket Hostinger Node.js yang sudah dimiliki pengguna (seperti `okiwinarto.com`), mendukung alur `hosting_deploy` native, dan meminimalkan risiko ketidaksesuaian validasi dua bahasa.

### Pendekatan B — React/Vite SPA Statis (LiteSpeed) + API PHP 8 + MySQL Lokal
- **Arsitektur:** Frontend React SPA disajikan sebagai file statis oleh LiteSpeed Hostinger, sementara API token, skoring, dan log integritas ditulis menggunakan PHP 8 + MySQL.
- **Trade-off:** Nol tambahan proses/RAM Node.js di hosting, tetapi memaksa pemeliharaan dua basis kode berbeda (TypeScript di frontend + PHP di backend) sehingga logika verifikasi varian soal dan grading harus diduplikasi.

### Pendekatan C — Hybrid (Subdomain `thetrial.okiwinarto.com` diarahkan ke Vercel + Database Cloud Terpisah)
- **Arsitektur:** Domain tetap memakai subdomain Hostinger melalui DNS CNAME/A record, namun aplikasi dan database di-host di luar Hostinger.
- **Trade-off:** Mengisolasi beban 100% dari hosting pribadi, namun membutuhkan akun/kuota layanan cloud tambahan di luar paket Hostinger unlimited yang sudah dibayar pengguna.

---

## 5. User Experience, Screens & Flows

### A. Alur Peserta (`/join` → `/lobby` → `/arena` → `/submitted`)

1. **`/join` — Gerbang Token & Penguncian Perangkat**
   - Peserta memasukkan token unik 1x pakai berformat `TRIAL-XXXX-XXXX`.
   - Server memvalidasi token, memeriksa status *batch* (`lobby` atau `running`), membuat `active_session_hash` baru untuk perangkat tersebut, dan menetapkan *cookie* sesi bertanda tangan HMAC (`httpOnly`, `SameSite=Lax`, `Secure` di produksi).
   - **Device Lock:** Jika token yang sama sudah terikat pada sesi perangkat lain, login ditolak dengan pesan jelas (`409 Conflict`) sehingga joki atau login ganda di dua perangkat langsung terblokir. Jika browser peserta benar-benar *crash*, Proctor dapat menekan **Reset Device Lock** di Dashboard Live.

2. **`/lobby` — Pra-Penerbangan & Sinkronisasi Serentak**
   - Melakukan pemeriksaan kesiapan sebelum timer 15 menit dimulai:
     - Deteksi ukuran layar desktop/laptop (peringatan jika dibuka di viewport ponsel terlalu sempit).
     - Tombol **Aktifkan Fullscreen Wajib** untuk memverifikasi dukungan Fullscreen browser.
     - **Silent Preload:** Mengunduh dan menginisialisasi biner `sql.js` WASM (~1 MB) secara diam-diam di Lobby sehingga saat ujian dimulai tidak ada jeda muat lagi.
     - Ringkasan aturan main (durasi 15 menit, 3 babak berurutan, Zoom wajib tetap aktif, dilarang keluar tab/copy-paste).
   - Klien melakukan *polling* ringan ke `GET /api/arena/status` setiap **3–4 detik + random jitter** hingga Proctor menekan **Start Trial**.

3. **`/arena` — Arena Ujian 15 Menit (3 Babak Berurutan Satu Arah)**
   - **Keputusan Arsitektural (Pacing & Navigasi):** Timer **15:00** berjalan sebagai jam gabungan otoritatif dari `endsAt` server, disertai indikator target waktu per babak (*Babak 1 ~4m, Babak 2 ~5m, Babak 3 ~6m*). Perpindahan antar babak bersifat **satu arah (*one-way lock*)**: peserta bisa melangkah lebih cepat ke babak berikutnya jika selesai lebih awal (dan menginvestasikan sisa detik untuk debugging), tetapi tidak dapat kembali ke babak sebelumnya guna mencegah saling mencocokkan jawaban. Saat sisa waktu mencapai `00:00`, aplikasi otomatis mengirim progres terakhir dan mengunci layar.
   - **Babak 1 — Rapid Code Reading & Bug Spot (~4 menit target, bobot 25 poin):**
     - 5 soal singkat membaca kode Web & Logika (mencakup JavaScript, sintaks PHP dasar, HTML/CSS, dan logika algoritma/array).
     - **Parameterisasi Deterministik per Peserta:** Setiap peserta mendapatkan variasi angka, batas *loop*, atau nama target yang diturunkan secara deterministik dari `participant.variant_seed` sehingga jawaban tidak identik meski soalnya setipe.
     - **Rendering Anti-Copy + Honeypot:** Cuplikan kode dirender ke **HTML5 `<canvas>` HiDPI** (tidak bisa diblok teks, tidak ada teks di DOM untuk disalin ke prompt AI), dilengkapi elemen perangkap tersembunyi (*DOM Canary*) yang jika tersalin akan langsung memicu peringatan integritas kritis.
     - Format jawaban berupa pilihan ganda cepat atau klik langsung nomor baris yang bermasalah.
   - **Babak 2 — Live SQL Mini-DB (~5 menit target, bobot 35 poin):**
     - 2 tugas menulis query SQL nyata terhadap dataset operasional klinik/layanan kesehatan mini (`patients`, `doctors`, `visits`, `diagnoses`) yang berjalan **100% di browser** menggunakan `sql.js` (SQLite WASM).
     - Tersedia panel inspeksi skema tabel + contoh baris data, editor SQL ber-monospaced font, tombol **Run Query** instan, dan tabel pratinjau hasil query.
     - **Variasi Seeded:** Syarat filter per peserta divariasikan berdasarkan `variant_seed` (misal batas tanggal kunjungan, minimum jumlah kunjungan, atau kode poli/departemen tertentu).
     - Setiap edit query direkam ke *Code Replay* untuk audit proses pengetikan.
   - **Babak 3 — Live Web Debugging + Rapid Code Defense (~6 menit target, bobot 40 poin):**
     - 2 tugas memperbaiki potongan kode **JavaScript / Web Logic murni** (pengolahan data/state aplikasi web, validasi input, sanitasi string/HTML, filtering/paginasi—**tanpa** membutuhkan API DOM browser seperti `document`/`window`).
     - **Keputusan Arsitektural (Bahasa Eksekusi Babak 3):** Kemampuan membaca kode **PHP** dan **HTML/CSS** tetap diuji di **Babak 1** (tanpa butuh runtime PHP), sedangkan **Babak 3** yang dieksekusi langsung menggunakan fungsi **JavaScript murni**. Ini memastikan eksekusi di **Web Worker browser** dan verifikasi ulang di **Node.js `worker_threads` + `vm` server** berjalan 100% deterministik tanpa perlu *DOM shim* maupun proses PHP eksternal.
     - Eksekusi tes di browser berjalan dalam **Web Worker** terisolasi dengan batas waktu keras **1500 ms** untuk memutus *infinite loop*, menampilkan hasil *sample test* agar peserta bisa menguji perbaikannya.
     - **Siklus Submit & Rapid Code Defense (45 detik per soal, teks murni tanpa audio):**
       - Menekan tombol **Submit** pada satu soal Babak 3 langsung **mengunci kode soal tersebut secara permanen** dan memicu pertanyaan verifikasi kilat berdurasi **45 detik** (*pilihan ganda atau isian token/nilai eksak 1 baris yang dinilai otomatis berdasarkan `variant_seed` peserta*, tanpa antrean penilaian manual).
       - Jika waktu global `15:00` habis (`00:00`) di tengah *Code Defense* atau saat masih ada draf kode yang belum di-submit, sistem otomatis mengirimkan draf kode tersinkron terakhir untuk dinilai bagian debugging-nya (sementara *Code Defense* yang belum dijawab mendapat 0 poin).
       - Poin *Code Defense* (4 poin) hanya diberikan jika kode debugging soal tersebut **lolos minimal 1 test case** (mencegah peserta menebak *Defense* pada kode kosong/gagal total).

4. **`/submitted` — Layar Selesai Terkunci**
   - Menampilkan konfirmasi penyelesaian, waktu submit, dan total durasi pengerjaan.
   - Skor teknis dan rincian *Trust Score* bersifat privat dan **tidak** ditampilkan ke peserta.

---

### B. Alur Proctor / Admin (`/admin/*`)

1. **`/admin/login`** — Login menggunakan password Proctor yang diverifikasi dengan `bcryptjs` terhadap `ADMIN_PASSWORD_HASH` di environment server, dilindungi *rate limiter* ketat, menghasilkan *cookie* sesi bertanda tangan `httpOnly`.
2. **`/admin`** — Daftar *batch* ujian (`draft`, `lobby`, `running`, `ended`), tombol buat *batch* baru atau kloning *batch* lama beserta bank soalnya.
3. **`/admin/batches/[id]/participants`** — Impor massal peserta (upload CSV atau tempel daftar `nama,email,asal_instansi`), generator token unik `TRIAL-XXXX-XXXX`, serta tombol ekspor daftar token CSV untuk dibagikan kepada 100 pelamar.
4. **`/admin/batches/[id]/questions`** — Editor bank soal per babak (Babak 1–3) yang sudah terisi penuh (*pre-seeded*) dan siap pakai:
   - **Keputusan Lingkup Editor (Disetujui Pemilik Proyek):** Memakai pendekatan **Parameterized Templates + Bank Soal Teruji**.
   - Untuk seluruh babak (1–3), Admin dapat mengedit judul, redaksi soal, bobot poin, status aktif/nonaktif, serta rentang parameter variasi acak (*seed* angka/filter).
   - Khusus **Babak 1**, Admin juga dapat menambah atau mengubah soal pilihan ganda/bug-spot baru secara langsung.
   - Untuk **Babak 2 (Live SQL)** dan **Babak 3 (Live Web Debugging + Code Defense)**, skema dataset SQLite dan mesin *test suite* deterministik menggunakan template teruji bawaan sistem (*tanpa editor DSL/skema tabel arbitrer dari nol*) sehingga penilaian otomatis saat ujian live 100% stabil dan bebas risiko error sintaks.
5. **`/admin/batches/[id]/live` — Live Proctor Control Room:**
   - **Kontrol Sesi:** *Open Lobby*, **START TRIAL (Sinkron 15:00)**, *Extend Time (+1 / +2 Menit Darurat)*, dan *End Trial Now*.
   - **Ringkasan KPI & Grid 100 Peserta:** Pemantauan otomatis (polling setiap 4 detik) yang dapat difilter berdasarkan status (`Not Joined`, `Lobby`, `Stage 1–3`, `Submitted`, `Frozen`) dan tingkat integritas, menampilkan badge *Trust Score* dan jumlah pelanggaran.
   - **Live Integrity Alert Feed:** Aliran peringatan real-time berisi nama peserta, jenis kejadian, dan durasi pasti (misal: `tab_switch 14.2s`, `paste_attempt`, `burst_typing +165 chars`).
   - **Aksi Langsung Proctor:**
     - **Reset Device Lock:** Membuka kunci perangkat bagi peserta yang mengalami *crash* browser/koneksi agar dapat masuk ulang tanpa kehilangan timer & progres yang sudah tersimpan.
     - **Freeze / Disqualify:** Membekukan layar peserta secara instan (aktif pada sinkronisasi/heartbeat berikutnya) disertai catatan audit alasan diskualifikasi.
6. **`/admin/batches/[id]/results` — Leaderboard Otomatis, Code Replay & Ekspor:**
   - **Peringkat 1–100 Otomatis** dengan filter cepat **"Top 10 Clean"**, menampilkan Skor Teknis (0–100), rincian S1/S2/S3, Waktu Selesai, *Trust Score* (0–100), dan Tier Integritas (`Clean | Review | Flagged | Disqualified`).
   - **Deep-Dive Kandidat:** Menampilkan seluruh jawaban yang dikumpulkan, hasil verifikasi test tersembunyi dari server, lini masa kronologis *Integrity Events*, serta **Code Replay Player** (pemutar ulang rekaman ketikan huruf demi huruf untuk Babak 2 & 3 dengan kecepatan 1x / 4x / 8x dan *timeline scrubber*).
   - **Ekspor:** Unduh ringkasan hasil format CSV serta tampilan cetak yang dioptimalkan untuk browser *Print-to-PDF*.

---

## 6. Anti-Cheat, Anti-AI & Server-Side Grading Mechanics

### 1. Isolasi Kunci Jawaban & Verifikasi Server-Side
Klien **tidak pernah** menerima kunci jawaban Babak 1, query SQL referensi Babak 2, maupun *hidden test case* Babak 3.
- **Babak 1 (25 poin / 5 soal @ 5 poin):** Server membandingkan pilihan peserta dengan kunci deterministik berdasarkan `variant_seed` peserta (nilai penuh per soal yang benar).
- **Babak 2 (35 poin / 2 soal @ 17.5 poin):** Server menjalankan query SQL kiriman peserta di atas instans **`sql.js` (WASM di Node.js)** terhadap database SQLite *in-memory* read-only yang dibangkitkan ulang sesuai `variant_seed` peserta (dengan pembatasan baris dan pengamanan *read-only* agar hanya `SELECT`/`WITH` yang diizinkan). Penilaian bersifat **all-or-nothing per soal** (`17.5` poin jika baris & kolom hasil ter-normalisasi cocok persis dengan query referensi server).
- **Babak 3 (40 poin / 2 soal @ 16 poin debugging + 4 poin Code Defense):**
  - *Debugging (16 poin per soal — **partial credit**):* Skor dihitung proporsional terhadap jumlah *hidden test case* yang lolos (misal 3/4 *test case* lolos = `12` poin). Server mengeksekusi solusi JS peserta di dalam **pool terbatas maksimal 2 `worker_threads` Node.js** (di belakang *concurrency semaphore*) yang membungkus `vm.runInNewContext` dengan *context* kosong terbekukan (`Object.freeze`, tanpa `require`, `process`, `fs`, `fetch`, `document`, `window`, atau `globalThis`), batas memori `resourceLimits`, dan terminasi paksa keras pada **500 ms** per eksekusi. *(Keputusan arsitektural: menghindari `isolated-vm` yang membutuhkan kompilasi C++ native dan mencegah lonjakan thread terhadap batas `NPROC` CloudLinux di Hostinger).*
  - *Rapid Code Defense (4 poin per soal — auto-graded):* Penilaian otomatis eksak berbasis `variant_seed` (pilihan ganda / pencocokan nilai eksak), hanya bernilai `4` poin jika debugging pada soal tersebut lolos minimal 1 *test case*.

### 2. Sistem Integrity Trust Score (Ramah-Zoom)
Skor awal setiap peserta adalah **100** (batas bawah **0**). Sistem mencatat jenis kejadian beserta durasi aktualnya agar kejadian ringan karena Zoom tidak menghukum kandidat secara fatal:

| Kejadian (*Event*) | Kondisi / Durasi | Penalti | Keterangan |
| :--- | :--- | :---: | :--- |
| `window_blur` / `tab_switch` | `< 3 detik` | `-2` | Toleransi toast notifikasi Zoom/OS |
| `window_blur` / `tab_switch` | `3 – 10 detik` | `-12` | Peringatan sedang di layar & Proctor |
| `window_blur` / `tab_switch` | `> 10 detik` | `-25` | Alert tinggi ke Proctor Dashboard |
| `fullscreen_exit` | `<= 5 detik` | `-5` | Pengingat kembali ke mode Fullscreen |
| `fullscreen_exit` | `> 5 detik` | `-15` | Alert ke Proctor Dashboard |
| `paste_attempt` / `drop_attempt` | Diblokir di editor | `-15` | Penempelan teks dicegah langsung |
| `copy_attempt` / `context_menu` | Diblokir di arena | `-5` | Klik kanan & salin teks dimatikan |
| `devtools_or_shortcut` | F12 / Ctrl+Shift+I/J/C | `-20` | Pintasan DevTools diblokir & dicatat |
| `canary_triggered` | Teks jebakan DOM tersalin | `-40` | Alert kritis instan ke Proctor |
| `burst_typing_anomaly` | `> 60` karakter masuk dalam `< 2 dtk` setelah diam `> 15 dtk` | `-20` | Indikasi menyalin jawaban dari perangkat lain (HP) ke editor; ditandai untuk dicek di Code Replay |

**Kategori Integritas:**
- `85 – 100`: **Clean** (Lolos bersih)
- `60 – 84`: **Review** (Perlu cek sekilas di Code Replay/Zoom)
- `< 60`: **Flagged** (Dugaan kuat kecurangan)
- Manual oleh Proctor: **Disqualified**

### 3. Formula Pemeringkatan (Leaderboard)
Urutan peringkat otomatis 1–100:
1. Kandidat non-`Disqualified` selalu di atas `Disqualified`.
2. **Skor Teknis** tertinggi (`Stage 1 + Stage 2 + Stage 3`, maks `100`).
3. **Waktu Penyelesaian Efektif** tercepat (`submitted_at - batch.started_at`, dalam detik) sebagai *tie-breaker*.
4. **Trust Score** tertinggi sebagai *tie-breaker* kedua.

---

## 7. System Architecture, Data Model & 100-User Concurrency Plan

### Tech Stack (Versi Stabil Terbaru & Kompatibel Hostinger Node.js)
- **Framework:** Next.js 16 (App Router, TypeScript strict, *standalone server output* dengan `next build --webpack` sesuai profil runtime Hostinger Node.js 22), React 19, Tailwind CSS v4.
- **Database:** MySQL lokal di `127.0.0.1:3306` melalui driver `mysql2` + Drizzle ORM (`connectionLimit: 5`, `waitForConnections: true`, `queueLimit: 100` — menjaga total koneksi tetap aman meski Hostinger menjalankan lebih dari satu worker proses).
- **Keamanan & Validasi:** `zod` untuk seluruh input API, `bcryptjs` untuk password Admin, `jose` atau HMAC-SHA256 Node `crypto` untuk signed session cookies.
- **Eksekusi Kode Klien:** `sql.js` (SQLite WASM) + native Web Worker.

### Skema Tabel MySQL Inti
1. `batches` — `id`, `slug`, `title`, `subtitle`, `duration_seconds` (default `900`), `status` (`draft | lobby | running | ended`), `started_at`, `ends_at`, `created_at`.
2. `participants` — `id`, `batch_id`, `name`, `email`, `affiliation`, `token_hash`, `token_code` (untuk ekspor/tampilan admin batch aktif), `variant_seed`, `active_session_hash`, `status` (`not_joined | lobby | in_progress | submitted | frozen`), `current_stage` (`1 | 2 | 3`), `started_at`, `submitted_at`, `technical_score`, `stage1_score`, `stage2_score`, `stage3_score`, `trust_score`, `disqualified_reason`, `last_seen_at`.
3. `questions` — `id`, `batch_id`, `stage` (`1 | 2 | 3`), `order_index`, `type`, `title`, `prompt_template`, `code_template`, `config_json` (template varian, test case, dan kunci server), `points`, `is_active`.
4. `submissions` — `id`, `participant_id`, `question_id`, `stage`, `answer_payload_json`, `defense_answer_json`, `is_correct`, `score_awarded`, `server_verified_at`, `submitted_at`.
5. `integrity_events` — `id`, `participant_id`, `batch_id`, `event_type`, `severity` (`low | medium | high | critical`), `duration_ms`, `deduction`, `metadata_json`, `created_at`.
6. `code_replay_chunks` — `id`, `participant_id`, `question_id`, `seq_index`, `events_json` (delta ketikan terkompresi timestamp-offset + patch teks), `created_at`.

### Rencana Penanganan Konkurensi 100 User di Hostinger
1. **Penilaian Bertahap per Babak (*Incremental Stage Grading*):** Setiap kali peserta menyelesaikan satu babak (sekitar menit ke-4, ke-9, dan ke-15), server langsung memverifikasi dan menyimpan skor babak tersebut. Beban grading 100 peserta tersebar secara alami ke tiga gelombang alih-alih menumpuk di detik `15:00`, dan endpoint submit akhir tinggal mengonfirmasi finalisasi.
2. **Worker Pool & Semaphor Terbatas:** Eksekusi grading server-side Babak 3 memakai pool maksimal **2 `worker_threads` persisten yang dipakai ulang** (*reused worker pool*) di belakang antrean *semaphore* agar tidak melampaui batas proses/thread (`NPROC`) CloudLinux Hostinger.
3. **In-Memory TTL Cache Status Sesi (2 detik):** Endpoint `GET /api/arena/status` dibaca oleh 100 klien Lobby setiap 3–4 detik (+ random jitter). Server Node.js menyajikan status dari cache memori lokal berumur maksimal **2 detik** (dan melakukan invalidasi instan pada worker yang memprosesnya); selisih propagasi ≤2 detik pada skenario multi-worker tetap aman untuk sinkronisasi Lobby 15 menit.
4. **Jittered Batched Telemetry (`POST /api/arena/sync`):**
   - Klien menyinkronkan *heartbeat*, potongan *Code Replay* baru, dan *integrity events* ringan secara berkala setiap **12–18 detik (dengan random jitter)**, maksimal *payload* **64 KB**. Total trafik ke server rata-rata hanya **6–8 request ringan per detik** untuk 100 peserta.
   - *Immediate debounced flush (2 detik)* hanya dipicu pada kejadian berisiko tinggi (`tab_switch > 5s`, `paste_attempt`, `canary_triggered`) atau saat peserta menekan **Submit Stage**.
5. **Rate Limiting & Anti-Cache:**
   - Pembatasan percobaan pada `POST /api/join` dan `POST /api/admin/login` (berbasis tabel/counter ringan MySQL atau *sliding window* terindeks sehingga tetap konsisten di lingkungan multi-worker) untuk mencegah *brute force* token maupun password.
   - Seluruh API Route wajib mendeklarasikan `export const dynamic = "force-dynamic"` dan header `Cache-Control: no-store`, serta konfigurasi cache LiteSpeed pada `thetrial.okiwinarto.com` dipastikan tidak men-cache `/api/*`.
6. **Auto-Submit Grace Window & End-of-Exam Spike Mitigation:**
   - Saat timer 15:00 habis, klien menambahkan *jitter* mikro acak **0–2500 ms** sebelum memanggil `POST /api/arena/submit`, dan server menerima pengiriman akhir hingga **+15 detik grace window** setelah `ends_at` (dengan mencatat timestamp `submitted_at` tidak melebihi `ends_at`) agar 100 submit di detik terakhir terdistribusi mulus ke pool MySQL (`connectionLimit: 5`).

---

## 8. Security, Deployment & Verification

### Deployment di Hostinger (`thetrial.okiwinarto.com`)
- Menyiapkan subdomain `thetrial.okiwinarto.com` dan database MySQL khusus di Hostinger (`127.0.0.1:3306`).
- Variabel lingkungan produksi (`DATABASE_URL`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, `NODE_ENV=production`) dikonfigurasi melalui `hosting_nodejs_replace-environment-variables`, **tidak pernah** disimpan di kode atau file `.env` yang ter-commit.
- Deployment menggunakan `hosting_deploy` (`type: "nodejs"`, `appType: "next"`, `nodeVersion: 22`) dengan pemantauan status build hingga `completed`, serta pengaktifan SSL HTTPS redirect pada subdomain.

### Higiene Keamanan & Tata Kelola Kode
- `.gitignore` mengecualikan `.env*`, `*.pem`, `*.key`, `node_modules/`, `.next/`, dan artefak tes lokal; disediakan `.env.example` dengan nilai placeholder aman.
- Validasi Zod di seluruh *route handler*; penanganan error HTTP hanya mengembalikan pesan aman tanpa *stack trace* atau nama variabel env sensitif.
- Pemeriksaan `npm audit --omit=dev`, `lint`, `typecheck`, dan `next build` wajib bersih sebelum rilis/deploy.
- Dokumentasi `README.md`, `CHANGELOG.md` (SemVer), serta sinkronisasi Git & tag versi.

### Strategi Verifikasi
1. **Unit & Integration Tests:** Menguji determinisme `variant_seed`, logika skoring Babak 1, evaluator SQL Babak 2 (`sql.js`), sandbox `worker_threads` + `vm` Babak 3 (termasuk uji proteksi *infinite loop* & larangan akses `process`/`require`), serta perhitungan penalti `Trust Score`.
2. **End-to-End Test (Playwright):** Simulasi lengkap Admin membuat/memulai batch → Peserta `/join` dengan token → `/lobby` cek fullscreen → Start Trial → pengerjaan Babak 1, 2, dan 3 + Code Defense → `/submitted` → verifikasi Leaderboard & Code Replay Player di Dashboard Admin.
3. **Simulasi Beban 100 Klien Serentak:** Skrip *load test* yang mensimulasikan 100 peserta melakukan `/join`, polling `/lobby`, `/arena/sync` ber-jitter, dan submit bersamaan terhadap build produksi/staging untuk memverifikasi nol error 5xx dan nol kelelahan pool MySQL sebelum hari pelaksanaan.

---

## 9. Explicitly Left to the Builder

Hal-hal berikut diserahkan kepada tim pelaksana (*builder*) saat penyusunan rencana implementasi tanpa perlu kembali ke pemilik proyek:
1. Struktur folder internal di dalam `src/` (pemisahan komponen, *engine*, *lib*, dan *app routes*).
2. Pengaturan detail skrip migrasi & *seeding* Drizzle ORM (`drizzle-kit`) serta inisialisasi tabel idempoten.
3. Redaksi detail, isi baris data dummy klinik, serta kasus uji (*sample & hidden tests*) untuk paket soal default Babak 1–3 sesuai struktur dan aturan di Bagian 5 & 6.
4. Organisasi file unit test, skrip Playwright E2E, dan skrip simulasi beban 100 pengguna.

---

## 10. Ringkasan Keputusan Arsitektural (Architectural Calls)

Berikut daftar keputusan teknis yang ditetapkan di dokumen ini untuk Anda tinjau:
1. **Navigasi 15:00 Satu Arah:** Jam gabungan `15:00` berjalan serentak dengan panduan target per babak dan penguncian satu arah (*one-way lock*)—peserta cepat bisa maju lebih awal, tetapi tidak bisa kembali ke babak sebelumnya.
2. **Pemisahan Bahasa Babak 1 vs Babak 3:** Kemampuan membaca kode **PHP & HTML/CSS** diuji di Babak 1 (canvas anti-copy), sedangkan eksekusi langsung Babak 3 memakai fungsi **JavaScript / Web logic murni** (tanpa API DOM `document`/`window`), sehingga Web Worker browser dan sandbox `worker_threads` + `vm` server 100% sinkron tanpa *DOM shim* atau PHP eksternal.
3. **Aturan Skoring & Siklus Code Defense Babak 3:** Submit soal Babak 3 mengunci kode soal tersebut dan langsung memicu *Rapid Code Defense* 45 detik berbasis teks (*auto-gradable* per *seed*). Debugging Babak 3 memakai *partial credit* proporsional per *hidden test*, dan poin Defense (4 poin) hanya diberikan jika debugging lolos minimal 1 *test case*. Jika waktu `15:00` habis di tengah *Defense* atau saat ada draf kode, draf terakhir otomatis disubmit untuk dinilai debugging-nya.
4. **Ketahanan Hostinger (`hostinger_unlimited_v6`):** Menggunakan `next build --webpack` (`standalone`), `mysql2` pool kecil (`connectionLimit: 5`), *incremental grading* tiap selesai babak (bukan menumpuk di menit ke-15), pool maksimal 2 `worker_threads` yang dipakai ulang, serta rate limiter berbasis MySQL agar tetap aman jika Hostinger menjalankan multi-worker.
5. **Lingkup Editor Soal Admin:** *Parameterized Templates + Bank Soal Teruji* (edit teks, poin, status aktif, rentang *seed*, plus tambah/edit soal Babak 1; template dataset & *test suite* Babak 2–3 terjaga stabil).
