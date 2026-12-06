import type { SeedQuestionInput } from "./default-questions";

export type KnowledgePillar =
  | "environment"
  | "tech_stack"
  | "mobile"
  | "safe_coding"
  | "hospital_pdp";

export const KNOWLEDGE_PILLAR_LABELS: Record<
  KnowledgePillar,
  { id: string; en: string }
> = {
  environment: {
    id: "Environment & Workflow",
    en: "Environment & Workflow",
  },
  tech_stack: {
    id: "Tech Stack & Tren AI",
    en: "Tech Stack & AI Trends",
  },
  mobile: {
    id: "Mobile (Flutter / RN)",
    en: "Mobile (Flutter / RN)",
  },
  safe_coding: {
    id: "Safe Coding",
    en: "Safe Coding",
  },
  hospital_pdp: {
    id: "IT RS · RME & UU PDP",
    en: "Hospital IT · EMR & PDP Law",
  },
};

/**
 * Returns 20 beginner-friendly (fresh graduate) multiple-choice scenarios (6 choices A-F, 5 pts each = 100 pts)
 * for Stage 0 (displayed as Babak 1 in the 4-stage batch flow).
 */
export function getInternKnowledgeQuestions(): SeedQuestionInput[] {
  return [
    // =========================================================================
    // PILAR 1: ENVIRONMENT & WORKFLOW KERJA (4 SOAL)
    // =========================================================================
    {
      stage: 0,
      orderIndex: 1,
      type: "knowledge_mc",
      title: "Pemisahan Environment Dev, Staging, dan Production",
      promptTemplate:
        "Anda baru saja menyelesaikan fitur {{FEATURE_NAME}} di laptop Anda (environment development). Sebelum fitur tersebut langsung dibuka ke seluruh pengguna rumah sakit di server production, lingkungan mana yang paling tepat dipakai untuk menguji fitur secara menyeluruh pada kondisi yang menyerupai server asli tanpa mengganggu data live?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "environment",
        options: [
          {
            id: "A",
            labelTemplate:
              "Environment staging sebagai tempat simulasi dan pengujian akhir sebelum dirilis ke production",
          },
          {
            id: "B",
            labelTemplate:
              "Langsung di server production tengah malam agar tidak perlu menyiapkan server kedua",
          },
          {
            id: "C",
            labelTemplate:
              "Langsung mengedit file kode melalui File Manager di server live agar perubahan instan",
          },
          {
            id: "D",
            labelTemplate:
              "Membagikan alamat localhost laptop pribadi ke seluruh bagian loket pendaftaran",
          },
          {
            id: "E",
            labelTemplate:
              "Menyalin seluruh database pasien production ke laptop pribadi lalu mematikannya saat istirahat",
          },
          {
            id: "F",
            labelTemplate:
              "Menghapus cache DNS browser setiap pengguna agar kode development otomatis berjalan",
          },
        ],
        variantPool: [
          {
            params: { FEATURE_NAME: "cetak kartu antrean poliklinik" },
            answerOption: "A",
          },
          {
            params: { FEATURE_NAME: "formulir registrasi pasien rawat jalan" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 2,
      type: "knowledge_mc",
      title: "Alur Kerja Git Branch & Pull Request",
      promptTemplate:
        "Saat magang dalam tim yang beranggotakan beberapa programmer, Anda diminta mengerjakan perbaikan bug {{MODULE_NAME}} menggunakan Git. Kebiasaan kerja tim mana yang paling aman dan sesuai standar sebelum kode digabungkan ke branch utama (main)?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "environment",
        options: [
          {
            id: "A",
            labelTemplate:
              "Membuat feature branch terpisah, menguji perubahan, lalu mengajukan Pull Request untuk code review sebelum merge ke main",
          },
          {
            id: "B",
            labelTemplate:
              "Langsung melakukan git push --force ke branch main agar riwayat commit terlihat pendek",
          },
          {
            id: "C",
            labelTemplate:
              "Mengirim folder proyek yang di-zip lewat WhatsApp ke pembimbing agar tidak repot memakai Git",
          },
          {
            id: "D",
            labelTemplate:
              "Mengubah file langsung di halaman GitHub production tanpa menjalankan tes di lokal",
          },
          {
            id: "E",
            labelTemplate:
              "Menghapus branch milik rekan satu tim setiap kali muncul merge conflict",
          },
          {
            id: "F",
            labelTemplate:
              "Mematikan linter dan semua unit test supaya Pull Request bisa langsung digabungkan otomatis",
          },
        ],
        variantPool: [
          {
            params: { MODULE_NAME: "tampilan jadwal dokter spesialis" },
            answerOption: "A",
          },
          {
            params: { MODULE_NAME: "tombol filter daftar kunjungan harian" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 3,
      type: "knowledge_mc",
      title: "Fungsi File .env dan Keamanan Konfigurasi",
      promptTemplate:
        "Dalam proyek aplikasi {{APP_STACK}}, konfigurasi sensitif seperti password database MySQL, SESSION_SECRET, dan kunci API disimpan di file .env yang diabaikan oleh .gitignore. Mengapa file .env asli tidak boleh ikut di-push ke repository GitHub?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "environment",
        options: [
          {
            id: "A",
            labelTemplate:
              "Karena menyimpan kredensial rahasia dan konfigurasi spesifik lingkungan yang bisa bocor dan disalahgunakan jika masuk riwayat Git",
          },
          {
            id: "B",
            labelTemplate:
              "Karena GitHub menolak menyimpan file apa pun yang diawali dengan tanda titik",
          },
          {
            id: "C",
            labelTemplate:
              "Karena file .env hanya dibutuhkan oleh HTML statis saat dirender di browser Chrome",
          },
          {
            id: "D",
            labelTemplate:
              "Karena mengupload .env otomatis akan menghapus semua tabel di database MySQL",
          },
          {
            id: "E",
            labelTemplate:
              "Karena file .env ukurannya terlalu besar melebihi batas maksimal 100 MB di Git",
          },
          {
            id: "F",
            labelTemplate:
              "Karena Node.js dan PHP otomatis membaca password database langsung dari README.md",
          },
        ],
        variantPool: [
          {
            params: { APP_STACK: "Next.js dan Laravel" },
            answerOption: "A",
          },
          {
            params: { APP_STACK: "backend web dan REST API" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 4,
      type: "knowledge_mc",
      title: "Langkah Awal Troubleshooting Error di Server",
      promptTemplate:
        "Petugas loket melaporkan bahwa halaman {{PAGE_NAME}} mendadak menampilkan pesan gagal saat tombol Simpan ditekan setelah deploy terbaru. Sebagai programmer magang, tindakan pertama yang paling tepat untuk mendiagnosis penyebabnya adalah...",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "environment",
        options: [
          {
            id: "A",
            labelTemplate:
              "Memeriksa catatan error log server atau tab Network/Console untuk melihat detail error lalu mereproduksinya di dev/staging",
          },
          {
            id: "B",
            labelTemplate:
              "Langsung melakukan DROP TABLE dan mengimpor ulang skema database agar tabel kembali bersih",
          },
          {
            id: "C",
            labelTemplate:
              "Menghapus blok try/catch pada kode agar pesan error tidak tampil lagi di layar pengguna",
          },
          {
            id: "D",
            labelTemplate:
              "Mengubah password akun admin di server karena mengira session user sedang bermasalah",
          },
          {
            id: "E",
            labelTemplate:
              "Menginstal ulang sistem operasi komputer petugas loket terlebih dahulu",
          },
          {
            id: "F",
            labelTemplate:
              "Menyalakan mode DEBUG beserta tampilan stack trace penuh di halaman publik untuk selamanya",
          },
        ],
        variantPool: [
          {
            params: { PAGE_NAME: "pendaftaran poli umum" },
            answerOption: "A",
          },
          {
            params: { PAGE_NAME: "pembuatan surat kontrol" },
            answerOption: "A",
          },
        ],
      },
    },

    // =========================================================================
    // PILAR 2: TECH STACK & PERKEMBANGAN TEKNOLOGI (4 SOAL)
    // =========================================================================
    {
      stage: 0,
      orderIndex: 5,
      type: "knowledge_mc",
      title: "Validasi Input: Frontend vs Backend",
      promptTemplate:
        "Di sebuah aplikasi web modern, form {{FORM_NAME}} sudah diberi atribut HTML required dan validasi JavaScript di browser. Mengapa programmer tetap wajib menuliskan validasi input yang sama di sisi Backend (API server)?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "tech_stack",
        options: [
          {
            id: "A",
            labelTemplate:
              "Karena validasi di browser bisa dilewati pengguna lewat DevTools, curl, atau Postman sehingga server tetap harus memvalidasi setiap request",
          },
          {
            id: "B",
            labelTemplate:
              "Karena browser Chrome dan Firefox tidak mendukung tag form HTML5 sama sekali",
          },
          {
            id: "C",
            labelTemplate:
              "Karena validasi backend membuat tampilan tombol dan animasi CSS menjadi lebih cepat",
          },
          {
            id: "D",
            labelTemplate:
              "Karena file CSS hanya bisa dibaca oleh server MySQL sebelum query dijalankan",
          },
          {
            id: "E",
            labelTemplate:
              "Karena tanpa validasi backend, server tidak bisa mengirimkan file gambar favicon dan PNG",
          },
          {
            id: "F",
            labelTemplate:
              "Karena validasi frontend otomatis memblokir koneksi HTTPS pada jaringan rumah sakit",
          },
        ],
        variantPool: [
          {
            params: { FORM_NAME: "pengajuan cuti pegawai" },
            answerOption: "A",
          },
          {
            params: { FORM_NAME: "input stok obat farmasi" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 6,
      type: "knowledge_mc",
      title: "Memahami Kode Status HTTP pada REST API",
      promptTemplate:
        "Saat menguji endpoint REST API {{ENDPOINT_PATH}}, seorang pengguna yang sudah login sebagai staf biasa mencoba mengakses menu khusus Admin Keuangan dan ditolak karena perannya tidak memiliki izin. Kode status HTTP manakah yang paling tepat dikembalikan server untuk kasus 'sudah login, tetapi tidak punya izin akses'?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "tech_stack",
        options: [
          {
            id: "A",
            labelTemplate: "403 Forbidden",
          },
          {
            id: "B",
            labelTemplate: "200 OK",
          },
          {
            id: "C",
            labelTemplate: "201 Created",
          },
          {
            id: "D",
            labelTemplate: "301 Moved Permanently",
          },
          {
            id: "E",
            labelTemplate: "404 Not Found untuk menandakan server kehabisan RAM",
          },
          {
            id: "F",
            labelTemplate: "500 Internal Server Error",
          },
        ],
        variantPool: [
          {
            params: { ENDPOINT_PATH: "/api/admin/laporan-keuangan" },
            answerOption: "A",
          },
          {
            params: { ENDPOINT_PATH: "/api/admin/rekap-tarif" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 7,
      type: "knowledge_mc",
      title: "Konsep Dasar Caching & CDN",
      promptTemplate:
        "Website informasi publik rumah sakit seperti {{PUBLIC_PORTAL}} diakses ribuan kali per jam oleh masyarakat untuk melihat jadwal poliklinik yang jarang berubah. Mengapa tim IT menambahkan mekanisme caching dan CDN (Content Delivery Network)?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "tech_stack",
        options: [
          {
            id: "A",
            labelTemplate:
              "Untuk mempercepat waktu muat halaman dan mengurangi beban query berulang ke server/database utama",
          },
          {
            id: "B",
            labelTemplate:
              "Untuk menggantikan database MySQL secara permanen sehingga tabel database bisa dihapus",
          },
          {
            id: "C",
            labelTemplate:
              "Untuk mengenkripsi password admin secara otomatis tanpa perlu library auth",
          },
          {
            id: "D",
            labelTemplate:
              "Agar aplikasi bisa berjalan offline total tanpa pernah terhubung internet sekali pun",
          },
          {
            id: "E",
            labelTemplate:
              "Agar setiap transaksi pembayaran pasien langsung tersimpan di memori browser pengunjung",
          },
          {
            id: "F",
            labelTemplate:
              "Untuk mengubah kode PHP menjadi aplikasi mobile Flutter secara otomatis",
          },
        ],
        variantPool: [
          {
            params: { PUBLIC_PORTAL: "portal informasi RSUD" },
            answerOption: "A",
          },
          {
            params: { PUBLIC_PORTAL: "halaman jadwal dokter & layanan" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 8,
      type: "knowledge_mc",
      title: "Penggunaan AI Coding Assistant Secara Kritis",
      promptTemplate:
        "Di era teknologi modern, banyak developer menggunakan AI Coding Assistant (seperti {{AI_TOOL}}) untuk mempercepat pembuatan kode. Apa risiko utama jika programmer pemula menyalin kode dari AI mentah-mentah tanpa membaca, memahami, dan mengujinya?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "tech_stack",
        options: [
          {
            id: "A",
            labelTemplate:
              "AI dapat berhalusinasi memakai library/method yang tidak ada, menulis bug logika tersembunyi, atau menyisipkan celah keamanan",
          },
          {
            id: "B",
            labelTemplate:
              "Kode hasil AI otomatis tidak akan bisa dijalankan di Node.js maupun PHP versi mana pun",
          },
          {
            id: "C",
            labelTemplate:
              "AI selalu menghapus seluruh commit Git lokal setiap kali menghasilkan satu fungsi baru",
          },
          {
            id: "D",
            labelTemplate:
              "Compiler TypeScript menolak setiap file yang ditulis lebih cepat dari 5 menit",
          },
          {
            id: "E",
            labelTemplate:
              "Browser hanya mengizinkan eksekusi kode yang diketik manual per karakter di notepad",
          },
          {
            id: "F",
            labelTemplate:
              "Kode dari AI otomatis terenkripsi sehingga tidak bisa dibaca oleh tim code review",
          },
        ],
        variantPool: [
          {
            params: { AI_TOOL: "ChatGPT, Copilot, atau Cursor" },
            answerOption: "A",
          },
          {
            params: { AI_TOOL: "asisten coding berbasis LLM" },
            answerOption: "A",
          },
        ],
      },
    },

    // =========================================================================
    // PILAR 3: MOBILE APP DEVELOPMENT — FLUTTER / DART & REACT NATIVE (4 SOAL)
    // =========================================================================
    {
      stage: 0,
      orderIndex: 9,
      type: "knowledge_mc",
      title: "Cross-Platform Mobile: Flutter (Dart) & React Native",
      promptTemplate:
        "Tim IT berencana membangun {{MOBILE_APP}} agar bisa berjalan di Android maupun iOS dengan satu basis kode (single codebase), sekaligus mempertimbangkan skill tim yang sudah terbiasa memakai JavaScript/React atau ingin mencoba Flutter. Pernyataan manakah yang paling akurat mengenai Flutter dan React Native?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "mobile",
        options: [
          {
            id: "A",
            labelTemplate:
              "Keduanya adalah framework cross-platform untuk Android dan iOS dari satu codebase: Flutter memakai bahasa Dart dengan engine rendering sendiri, sedangkan React Native memakai JavaScript/TypeScript",
          },
          {
            id: "B",
            labelTemplate:
              "Flutter hanya bisa dipakai membuat aplikasi iOS di macOS, sedangkan React Native hanya untuk aplikasi desktop Windows",
          },
          {
            id: "C",
            labelTemplate:
              "Flutter ditulis memakai bahasa SQL murni, sementara React Native wajib dijalankan di server PHP Apache",
          },
          {
            id: "D",
            labelTemplate:
              "Aplikasi Flutter dan React Native hanya berupa link shortcut browser dan tidak bisa mengakses kamera atau notifikasi perangkat",
          },
          {
            id: "E",
            labelTemplate:
              "React Native memakai bahasa Dart, sedangkan Flutter memakai sintaks CSS Flexbox secara langsung tanpa widget",
          },
          {
            id: "F",
            labelTemplate:
              "Keduanya mewajibkan developer menulis dua kode UI terpisah 100% dalam Kotlin dan Swift dari nol",
          },
        ],
        variantPool: [
          {
            params: { MOBILE_APP: "aplikasi mobile antrean & hasil lab pasien" },
            answerOption: "A",
          },
          {
            params: { MOBILE_APP: "aplikasi mobile absensi & jadwal jaga perawat" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 10,
      type: "knowledge_mc",
      title: "Fungsi Hot Reload Saat Pengembangan Mobile UI",
      promptTemplate:
        "Ketika menyusun tampilan antarmuka pada {{MOBILE_FRAMEWORK}}, developer sering memanfaatkan fitur Hot Reload. Apa manfaat praktis utama dari Hot Reload selama proses pengembangan?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "mobile",
        options: [
          {
            id: "A",
            labelTemplate:
              "Menampilkan perubahan kode tampilan hampir seketika di emulator/perangkat tanpa build ulang dari awal dan sambil menjaga state layar saat ini",
          },
          {
            id: "B",
            labelTemplate:
              "Mengunggah otomatis file aplikasi final ke Google Play Store setiap kali file disimpan",
          },
          {
            id: "C",
            labelTemplate:
              "Menghapus memori cache HP pengguna produksi jarak jauh setiap malam",
          },
          {
            id: "D",
            labelTemplate:
              "Mengubah proyek React web secara otomatis menjadi file instalasi .ipa untuk App Store",
          },
          {
            id: "E",
            labelTemplate:
              "Menggantikan kebutuhan koneksi REST API karena seluruh data rumah sakit dipindahkan ke RAM ponsel",
          },
          {
            id: "F",
            labelTemplate:
              "Menutup paksa aplikasi ketika terjadi warning ringan pada penataan tata letak",
          },
        ],
        variantPool: [
          {
            params: { MOBILE_FRAMEWORK: "Flutter maupun React Native" },
            answerOption: "A",
          },
          {
            params: { MOBILE_FRAMEWORK: "Flutter (Dart) atau React Native" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 11,
      type: "knowledge_mc",
      title: "Penyimpanan Token Login Aman di Aplikasi Mobile",
      promptTemplate:
        "Pada aplikasi mobile {{MOBILE_CASE}}, setelah pengguna berhasil login melalui API, aplikasi perlu menyimpan access token atau refresh token sesi di perangkat. Di mana tempat penyimpanan yang paling aman untuk data sensitif tersebut?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "mobile",
        options: [
          {
            id: "A",
            labelTemplate:
              "Penyimpanan aman terenkripsi milik OS seperti Android Keystore / iOS Keychain (misalnya flutter_secure_storage atau expo-secure-store)",
          },
          {
            id: "B",
            labelTemplate:
              "Disimpan sebagai teks polos di SharedPreferences atau AsyncStorage standar tanpa enkripsi",
          },
          {
            id: "C",
            labelTemplate:
              "Ditulis permanen di dalam kode sumber (hardcode) sebelum build dirilis",
          },
          {
            id: "D",
            labelTemplate:
              "Disimpan di file .txt di folder Download publik agar mudah dicek pengguna",
          },
          {
            id: "E",
            labelTemplate:
              "Dikirim terus-menerus di query parameter URL pada setiap pemanggilan gambar",
          },
          {
            id: "F",
            labelTemplate:
              "Dicetak di console.log setiap kali layar aplikasi dibuka agar mudah di-debug di perangkat produksi",
          },
        ],
        variantPool: [
          {
            params: { MOBILE_CASE: "portal pasien dan dokter" },
            answerOption: "A",
          },
          {
            params: { MOBILE_CASE: "layanan rawat jalan mobile" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 12,
      type: "knowledge_mc",
      title: "Perbedaan Format APK vs AAB Saat Build Android",
      promptTemplate:
        "Ketika aplikasi Android selesai dibuat (misalnya dengan {{BUILD_TOOL}}) dan siap dipublikasikan ke Google Play Store sekaligus dibagikan ke tim QA internal untuk dicoba di HP uji, manakah pasangan penggunaan format APK dan AAB yang tepat?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "mobile",
        options: [
          {
            id: "A",
            labelTemplate:
              "APK dipakai untuk instalasi dan pengujian langsung di perangkat internal, sedangkan AAB (Android App Bundle) adalah format standar untuk upload rilis ke Google Play Store",
          },
          {
            id: "B",
            labelTemplate:
              "AAB dipakai untuk instalasi di iPhone iOS, sedangkan APK hanya untuk sistem operasi Windows Desktop",
          },
          {
            id: "C",
            labelTemplate:
              "Google Play Store mewajibkan upload APK versi debug dan menolak format AAB untuk aplikasi baru",
          },
          {
            id: "D",
            labelTemplate:
              "APK dan AAB adalah file gambar ikon aplikasi yang dipasang di layar utama ponsel",
          },
          {
            id: "E",
            labelTemplate:
              "AAB tidak membutuhkan signing key atau keystore sama sekali ketika dipublikasikan ke Play Store",
          },
          {
            id: "F",
            labelTemplate:
              "File APK langsung dijalankan di browser web tanpa perlu diinstal di perangkat Android",
          },
        ],
        variantPool: [
          {
            params: { BUILD_TOOL: "Flutter atau React Native" },
            answerOption: "A",
          },
          {
            params: { BUILD_TOOL: "Flutter CLI / Gradle" },
            answerOption: "A",
          },
        ],
      },
    },

    // =========================================================================
    // PILAR 4: SAFE CODING & KEAMANAN APLIKASI (4 SOAL)
    // =========================================================================
    {
      stage: 0,
      orderIndex: 13,
      type: "knowledge_mc",
      title: "Standar Aman Menyimpan Password Pengguna",
      promptTemplate:
        "Anda diminta merancang sistem login untuk {{SYSTEM_NAME}}. Cara penyimpanan password pengguna di database MySQL manakah yang sesuai standar keamanan modern?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "safe_coding",
        options: [
          {
            id: "A",
            labelTemplate:
              "Melakukan one-way password hashing yang kuat disertai salt unik seperti bcrypt atau Argon2",
          },
          {
            id: "B",
            labelTemplate:
              "Menyimpan password dalam bentuk teks biasa (plaintext) agar admin bisa membacakan saat user lupa",
          },
          {
            id: "C",
            labelTemplate:
              "Mengubah password dengan Base64 encode karena tampilannya sudah terlihat acak",
          },
          {
            id: "D",
            labelTemplate:
              "Menggunakan hash cepat usang seperti MD5 tanpa salt supaya proses login paling singkat",
          },
          {
            id: "E",
            labelTemplate:
              "Menyimpan password asli di localStorage browser agar tidak membebani tabel users",
          },
          {
            id: "F",
            labelTemplate:
              "Menyamakan kunci enkripsi seluruh user dengan nomor ID rumah sakit di kolom terpisah",
          },
        ],
        variantPool: [
          {
            params: { SYSTEM_NAME: "portal pegawai dan tenaga medis" },
            answerOption: "A",
          },
          {
            params: { SYSTEM_NAME: "sistem informasi kepegawaian internal" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 14,
      type: "knowledge_mc",
      title: "Mencegah Celah IDOR (Ganti ID di URL/API)",
      promptTemplate:
        "Pada aplikasi pasien, endpoint {{IDOR_ENDPOINT}} menampilkan ringkasan hasil kunjungan milik pasien ID 1042. Saat seorang pengguna iseng mengubah angka di URL menjadi 1043 dan ternyata bisa melihat data milik pasien lain, celah apa yang terjadi dan bagaimana cara mencegahnya?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "safe_coding",
        options: [
          {
            id: "A",
            labelTemplate:
              "Celah IDOR (Broken Object Level Authorization); pencegahannya wajib memeriksa di sisi server bahwa pemilik data atau perannya berhak mengakses ID tersebut",
          },
          {
            id: "B",
            labelTemplate:
              "Celah CSS Overflow; pencegahannya cukup menyembunyikan address bar lewat JavaScript",
          },
          {
            id: "C",
            labelTemplate:
              "Celah DNS Cache; pencegahannya cukup me-restart router Wi-Fi di ruang pendaftaran",
          },
          {
            id: "D",
            labelTemplate:
              "Bukan masalah keamanan karena pengguna tersebut sudah punya akun dan login",
          },
          {
            id: "E",
            labelTemplate:
              "Cukup mengganti method API dari GET menjadi POST tanpa mengecek sesi login di server",
          },
          {
            id: "F",
            labelTemplate:
              "Menghapus tombol kembali pada halaman HTML agar URL tidak terlihat lagi",
          },
        ],
        variantPool: [
          {
            params: { IDOR_ENDPOINT: "GET /api/visits/1042" },
            answerOption: "A",
          },
          {
            params: { IDOR_ENDPOINT: "GET /api/rekam-medis/1042" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 15,
      type: "knowledge_mc",
      title: "Prinsip RBAC & Least Privilege",
      promptTemplate:
        "Dalam membangun sistem internal dengan berbagai peran seperti {{ROLES_EXAMPLE}}, kita menerapkan prinsip Least Privilege dan Role-Based Access Control (RBAC). Apa maksud praktis dari prinsip tersebut?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "safe_coding",
        options: [
          {
            id: "A",
            labelTemplate:
              "Setiap akun dan service hanya diberi hak akses seminimal mungkin sesuai tugasnya, bukan akses penuh ke semua fitur dan data",
          },
          {
            id: "B",
            labelTemplate:
              "Semua staf diberi peran Super Admin di awal agar tidak perlu mengatur izin menu satu per satu",
          },
          {
            id: "C",
            labelTemplate:
              "Setiap pengguna boleh memakai satu akun bersama-sama agar menghemat baris pada tabel users",
          },
          {
            id: "D",
            labelTemplate:
              "Hak akses hanya dicek di menu sidebar frontend menggunakan kondisi show/hide tombol",
          },
          {
            id: "E",
            labelTemplate:
              "Database production menggunakan user root tanpa password supaya koneksi API lebih cepat",
          },
          {
            id: "F",
            labelTemplate:
              "Token login dibuat berlaku selamanya tanpa masa kedaluwarsa agar pengguna tidak perlu login ulang",
          },
        ],
        variantPool: [
          {
            params: { ROLES_EXAMPLE: "petugas loket, perawat, apoteker, dan admin IT" },
            answerOption: "A",
          },
          {
            params: { ROLES_EXAMPLE: "kasir, dokter poli, rekam medis, dan proctor" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 16,
      type: "knowledge_mc",
      title: "Kebiasaan Aman Memilih & Mengaudit Library",
      promptTemplate:
        "Saat mengerjakan proyek {{PROJECT_TYPE}}, Anda butuh library tambahan dari registry publik (misalnya npm, pub.dev, atau Composer). Praktik safe coding manakah yang paling tepat dilakukan sebelum dan sesudah memasang package pihak ketiga?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "safe_coding",
        options: [
          {
            id: "A",
            labelTemplate:
              "Memastikan nama package resmi tidak typo (hindari typosquatting), memilih versi stabil terawat, serta menjalankan audit kerentanan seperti npm audit",
          },
          {
            id: "B",
            labelTemplate:
              "Menginstal semua package yang disarankan tanpa mengecek sumber maupun jumlah unduhan karena registry publik pasti aman 100%",
          },
          {
            id: "C",
            labelTemplate:
              "Menggunakan flag --force dan mengabaikan seluruh peringatan kerentanan High/Critical selamanya",
          },
          {
            id: "D",
            labelTemplate:
              "Menghapus file package-lock.json agar server production mengunduh versi acak setiap kali restart",
          },
          {
            id: "E",
            labelTemplate:
              "Mengunggah folder node_modules yang dimodifikasi manual dari forum tidak resmi ke server rumah sakit",
          },
          {
            id: "F",
            labelTemplate:
              "Mematikan HTTPS saat mengunduh dependency agar instalasi di jaringan kantor berjalan lebih ringan",
          },
        ],
        variantPool: [
          {
            params: { PROJECT_TYPE: "web dan mobile" },
            answerOption: "A",
          },
          {
            params: { PROJECT_TYPE: "aplikasi fullstack" },
            answerOption: "A",
          },
        ],
      },
    },

    // =========================================================================
    // PILAR 5: IT RUMAH SAKIT — REKAM MEDIS (RME) & UU PDP (4 SOAL)
    // =========================================================================
    {
      stage: 0,
      orderIndex: 17,
      type: "knowledge_mc",
      title: "Klasifikasi Data Kesehatan di UU PDP (UU No. 27/2022)",
      promptTemplate:
        "Dalam sistem informasi rumah sakit, aplikasi mengelola data {{MEDICAL_DATA}}. Menurut UU Pelindungan Data Pribadi (UU PDP No. 27 Tahun 2022), data kesehatan dan rekam medis pasien termasuk kategori apa dan apa konsekuensi teknisnya bagi tim IT?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "hospital_pdp",
        options: [
          {
            id: "A",
            labelTemplate:
              "Data Pribadi yang bersifat Spesifik (sensitif), sehingga wajib dilindungi dengan kontrol akses ketat, enkripsi, dan dasar pemrosesan yang sah",
          },
          {
            id: "B",
            labelTemplate:
              "Data publik terbuka yang bebas diunduh masyarakat asalkan nama kota pasien disamarkan",
          },
          {
            id: "C",
            labelTemplate:
              "Data teknis sementara yang boleh dibagikan ke vendor pihak ketiga tanpa perjanjian kerahasiaan",
          },
          {
            id: "D",
            labelTemplate:
              "Data yang hanya dilindungi jika pasien meminta secara tertulis melalui formulir cetak di loket",
          },
          {
            id: "E",
            labelTemplate:
              "Data yang aman dicantumkan di URL GET publik agar memudahkan dokter membuka dari grup chat",
          },
          {
            id: "F",
            labelTemplate:
              "Data non-pribadi yang tidak diatur oleh regulasi pemerintah Indonesia di sektor kesehatan",
          },
        ],
        variantPool: [
          {
            params: { MEDICAL_DATA: "riwayat diagnosis, hasil lab, dan NIK pasien" },
            answerOption: "A",
          },
          {
            params: { MEDICAL_DATA: "catatan klinis, alergi, dan riwayat pengobatan" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 18,
      type: "knowledge_mc",
      title: "Larangan Memakai Data Pasien Asli untuk Testing / AI Publik",
      promptTemplate:
        "Anda sedang menguji fitur {{TEST_SCENARIO}} dan kebingungan memperbaiki sebuah bug format data. Agar tetap patuh terhadap UU PDP dan kerahasiaan pasien rumah sakit, tindakan manakah yang BENAR?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "hospital_pdp",
        options: [
          {
            id: "A",
            labelTemplate:
              "Menggunakan data dummy/sintetis atau data teranonimisasi sepenuhnya di development, serta tidak pernah menempelkan data asli pasien ke layanan AI publik",
          },
          {
            id: "B",
            labelTemplate:
              "Meng-export 1.000 baris data pasien asli dari database produksi ke laptop pribadi supaya hasil tes lebih realistis",
          },
          {
            id: "C",
            labelTemplate:
              "Mengirim screenshot catatan diagnosis dan NIK pasien asli ke ChatGPT versi publik untuk meminta dibuatkan query SQL",
          },
          {
            id: "D",
            labelTemplate:
              "Mengunggah file CSV berisi daftar nomor HP dan nama lengkap pasien ke repository GitHub publik sebagai file seed contoh",
          },
          {
            id: "E",
            labelTemplate:
              "Meminta rekan magang lain mengecek file pasien asli lewat Google Drive pribadi agar lebih cepat",
          },
          {
            id: "F",
            labelTemplate:
              "Menggunakan data pasien nyata di server staging publik tanpa password karena alamat URL-nya susah ditebak",
          },
        ],
        variantPool: [
          {
            params: { TEST_SCENARIO: "ekspor ringkasan resume medis pasien" },
            answerOption: "A",
          },
          {
            params: { TEST_SCENARIO: "validasi riwayat kunjungan pasien rawat inap" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 19,
      type: "knowledge_mc",
      title: "Integritas Rekam Medis Elektronik & Audit Trail",
      promptTemplate:
        "Berdasarkan prinsip tata kelola Rekam Medis Elektronik (Permenkes No. 24 Tahun 2022), apabila terjadi kesalahan input pada catatan {{RME_RECORD}} yang sudah tersimpan oleh tenaga kesehatan, desain fitur manakah yang tepat?",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "hospital_pdp",
        options: [
          {
            id: "A",
            labelTemplate:
              "Tidak menghapus permanen (no hard-delete), melainkan mencatat perbaikan/koreksi terpisah beserta jejak audit (siapa, kapan, dan nilai sebelum/sesudah)",
          },
          {
            id: "B",
            labelTemplate:
              "Menyediakan tombol Hapus Permanen (DELETE FROM) yang menimpa dan menghilangkan riwayat lama tanpa jejak siapa pun",
          },
          {
            id: "C",
            labelTemplate:
              "Membolehkan semua staf magang langsung mengubah isi diagnosis dokter melalui phpMyAdmin produksi",
          },
          {
            id: "D",
            labelTemplate:
              "Menyimpan catatan medis hanya di memori browser sementara agar bisa diedit bebas sebelum komputer dimatikan",
          },
          {
            id: "E",
            labelTemplate:
              "Menghapus log aktivitas pengguna setiap akhir shift supaya ukuran tabel database tetap kecil",
          },
          {
            id: "F",
            labelTemplate:
              "Mengganti semua nama dokter pengisi menjadi 'System' agar tidak ada pihak yang tercatat dalam riwayat perubahan",
          },
        ],
        variantPool: [
          {
            params: { RME_RECORD: "tindakan klinis dan resep obat pasien" },
            answerOption: "A",
          },
          {
            params: { RME_RECORD: "anamnesis dan catatan keperawatan pasien" },
            answerOption: "A",
          },
        ],
      },
    },
    {
      stage: 0,
      orderIndex: 20,
      type: "knowledge_mc",
      title: "Penanganan Insiden Kebocoran Data & Batas Waktu UU PDP",
      promptTemplate:
        "Ketika sedang mengecek sistem {{INCIDENT_CONTEXT}}, Anda menemukan endpoint API yang tidak sengaja dapat diakses publik dan menampilkan data identitas pasien. Sebagai programmer magang, sikap profesional sekaligus sesuai ketentuan notifikasi insiden pada UU PDP adalah...",
      codeTemplate: "",
      points: 5,
      isActive: true,
      config: {
        stage: 0,
        language: "general",
        pillar: "hospital_pdp",
        options: [
          {
            id: "A",
            labelTemplate:
              "Segera melaporkan temuan tersebut ke atasan/tim keamanan IT RS agar akses langsung ditutup dan pelaporan insiden memenuhi batas maksimal 3×24 jam sesuai UU PDP",
          },
          {
            id: "B",
            labelTemplate:
              "Mendiamkan celah tersebut sampai masa magang selesai karena bukan tugas modul yang Anda kerjakan",
          },
          {
            id: "C",
            labelTemplate:
              "Memposting bukti data pasien yang bocor tersebut di media sosial agar pihak rumah sakit cepat memperbaikinya",
          },
          {
            id: "D",
            labelTemplate:
              "Menghapus seluruh file log akses server supaya tidak ada yang tahu celah tersebut pernah ada",
          },
          {
            id: "E",
            labelTemplate:
              "Menunda laporan selama 30 hari sambil menunggu jadwal rapat bulanan manajemen berikutnya",
          },
          {
            id: "F",
            labelTemplate:
              "Mengunduh seluruh isi endpoint tersebut sebagai arsip portofolio pribadi di laptop",
          },
        ],
        variantPool: [
          {
            params: { INCIDENT_CONTEXT: "SIMRS modul antrean" },
            answerOption: "A",
          },
          {
            params: { INCIDENT_CONTEXT: "portal hasil pemeriksaan pasien" },
            answerOption: "A",
          },
        ],
      },
    },
  ];
}
