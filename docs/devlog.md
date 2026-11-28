# Devlog

## Fase 0 — Fondasi (2026-11-28)

- Vite 8 + Svelte 5 + TypeScript strict (`noUncheckedIndexedAccess`), pnpm, ESLint flat config, Prettier, `svelte-check`.
- `src/sim` dijaga oleh `tsconfig.sim.json` (tanpa lib DOM) dan ESLint: larangan import keluar `sim`, serta `Math.random`, `Date.now`, `performance.now`.
- Worker tersambung lewat `src/worker/protocol.ts`: `PING` → `PONG`.
- Keputusan: TypeScript dipin ke 6.0.3, bukan 7.0.2, karena `typescript-eslint` 8.74 (`<6.1.0`) dan `svelte-check` 4.7.8 (`^5 || ^6`) belum mendukung TS 7.
- Keputusan: ESLint dipin ke 10.15.0 karena 10.16.0 masih di bawah batas umur rilis minimum pnpm.
- `idb-keyval` belum dipasang; masuk saat save/load di Fase 2.
- Demo: https://mohamadadithya.github.io/juragan-petshop/ (menampilkan "PONG dari worker").
- CI run pertama gagal di job `deploy`: environment `github-pages` hanya mengizinkan branch `master` karena Pages diaktifkan sebelum ada setting branch. Branch policy `main` ditambahkan, lalu job di-rerun dan sukses.

## Fase 1 — Inti simulasi headless (2026-11-28)

- `src/sim`: RNG sfc32 ber-seed dengan stream per sistem (state RNG ikut tersimpan di `GameState`), waktu per tick, ledger, inventory + pesanan supplier, pembeli mode agregat, reputasi, laporan harian, bangkrut, command `BUY_STOCK`/`SET_PRICE`, `hashState`.
- Keputusan desain (disetujui):
  - Mode agregat mengambil sampel pembeli per jam (Poisson, lalu daftar keinginan, sensitivitas harga, dan antrean satu kasir), supaya stok tetap bilangan bulat.
  - Kepuasan per item: dibeli 1, kemahalan 0,5, rak kosong 0; pergi kesal 0; hari tanpa pembeli tidak mengubah reputasi.
  - Pesanan supplier dibayar saat dipesan, tiba pukul 08.00 esok hari; rak awal kosong; hari 1 = Senin.
- Bukti DoD: hash identik setelah 90 hari; invarian 1, 2, 3, 6, 7, 8 lulus fast-check 1.000 run (4, 5, 9 baru berlaku di Fase 3 dan 5); coverage `src/sim` 99,11% lines; 365 hari headless 51–59 ms.
- Balancing (median 20 seed, 60 hari). Dengan angka awal PLAN, Pasif baru bangkrut di hari 60, Serakah tidak pernah bangkrut, dan reputasi Wajar jatuh ke 1,2 karena rak 20 selalu kosong. Grid modal 2–3 juta × rak 30–60 diuji:
  - Rak 45 dan 60: Serakah terburuk baru bangkrut di hari 35 dan 40.
  - Rak 55: reputasi Wajar mentok di 100.
  - Modal 3 juta: Pasif bangkrut tepat di hari 20, jadi gagal pita `< 20`.
  - Dipilih **modal Rp 2.500.000, rak 50**: Wajar laba pertama hari 2, 0 seed bangkrut, reputasi hari 60 di 82–90; Pasif bangkrut hari 17; Serakah hari 12 (semua seed 3–25); Murah < Wajar.
- Pita "pergi kesal 5–15%" ditunda ke Fase 3: kasir tunggal di mode agregat hampir tidak pernah penuh (0–2% di semua kombinasi yang diuji).
- Catatan ke depan: dengan angka ini bot Wajar mencapai syarat unlock Toko (omzet Rp 50 juta + reputasi ≥ 50) di hari 13–20, median 17. Target Fase 5 hari 8–14, jadi perlu tuning di sana.
- 3 hal yang perlu diperhatikan di Fase 2: bot Murah (0,8×) bangkrut karena margin terlalu tipis; Serakah bisa bangkrut secepat hari 3 karena modal habis untuk stok awal; harga pokok memakai harga supplier saat ini (shortcut sampai event harga supplier di Fase 5).
- Code review PR #1 (`/code-review high`) menemukan 8 masalah, semuanya valid dan diperbaiki di `bf74fc1` dengan test lebih dulu:
  - command dengan `type` tak dikenal kini ditolak (`UNKNOWN_COMMAND`);
  - rak habis baru dicatat setelah transaksi, bukan saat pembeli kesal mengembalikan unit terakhir;
  - penjualan dicatat di tick awal jam sehingga ledger urut tick (command di tengah jam berlaku jam berikutnya);
  - biaya harian dicatat di tick hari yang ditutup, dan kasir dikosongkan saat buka;
  - `weightedIndex` melempar error bila tidak ada bobot positif;
  - pakai ulang `hourOf` dan pack size produk, serta import lewat barrel `@sim`.
    Hasil `pnpm balance` tidak berubah.

## Devlog #1 — Fase 2: sudah bisa dimainkan (2026-11-28)

Demo: https://mohamadadithya.github.io/juragan-petshop/

Juragan Petshop sekarang bisa dimainkan dari awal sampai bangkrut:

- isi nama pemilik dan nama toko
- pesan stok ke supplier dan atur harga jual
- jalankan hari di 1x, 2x, atau 4x
- baca laporan harian saat toko tutup
- simpan permainan ke 3 slot, plus simpan otomatis tiap akhir hari

Belum ada peta atau pembeli yang berjalan. Itu masuk Fase 3.

**Arsitektur**

- Simulasi berjalan di Web Worker. Main thread hanya menerima snapshot kecil maksimal 4 kali per detik, dan komponen Svelte tidak pernah diperbarui per frame.
- Loop worker (`src/worker/loop.ts`) memakai jam yang diinjeksi, jadi kecepatan, jeda di akhir hari, batas 4 Hz, dan save bisa dites tanpa timer sungguhan.
- Command dari UI langsung diterapkan pada tick berjalan, termasuk saat jeda. Hasilnya sama dengan menerapkannya di awal tick berikutnya, tapi pemain langsung melihat pesanannya.
- Aturan permainan tetap satu sumber di `src/sim`: panjang nama, jumlah pak yang muat di rak, dan harga maksimum dihitung sim lalu dikirim lewat snapshot. UI tidak menghitung ulang.
- Save berupa JSON di IndexedDB dengan `schemaVersion` dan kerangka migrasi. Round-trip save → load menghasilkan hash state yang sama.

**Keputusan selama Fase 2**

- Pesanan yang dibuat saat toko tutup tiba saat toko buka berikutnya. Sebelumnya pesanan malam baru tiba lusa. Semua pita `pnpm balance` tetap lulus dengan median yang sama; hanya saldo hari 60 yang sedikit bergeser, karena bot yang memesan di awal hari kini menerima stok pagi itu juga (Murah −412.000 → −394.500, Wajar 76.365.000 → 78.943.500).
- Laporan harian tidak menutupi panel stok, supaya pemain bisa memesan untuk besok sebelum membuka toko.
- Test worker sungguhan dipisah ke project Vitest sendiri, karena emulasi web worker menimpa data coverage sim.

**Angka**

- 0 long task > 50 ms selama 5 menit bermain di 4x.
- Dengan throttle CPU 4× masih ada long task: 2 di build produksi (58 dan 76 ms) dan 7 di dev server, semuanya saat toko tutup. Dua penyebab ditemukan lewat trace dan Long Animation Frames:
  - Autosave: state penuh disalin ke main thread lalu di-`JSON.stringify` di sana. **Sudah diperbaiki**: file save kini di-encode di worker, sehingga dev turun dari 11 ke 7 dan `SAVE_DATA` tinggal 3 ms.
  - Render kartu laporan dan layout ulang halaman, sekitar 12–16 ms di CPU normal. **Belum diperbaiki**: dicoba `contain: content`, tidak membantu. Dievaluasi lagi di Fase 3 saat tata letak berubah untuk canvas.
- Update UI rata-rata 3,85 per detik, maksimal 4.
- Bundle JS awal 26,97 KB gzip.
- Coverage `src/sim` 99,15%.

**Playtest 15 menit**
_Ditunda: pemilik proyek melakukan playtest setelah semua fase selesai, lalu 3 hal paling membosankan dicatat di sini._

- Code review PR #2 (`/code-review high`) menemukan 7 masalah. Semuanya valid dan sudah diperbaiki:
  - **Harga jual tidak bisa diubah.** Ada dua sebab:
    - Input memakai `min="1"` dengan `step="500"`, sehingga browser menolak 30.000.
    - Isian harga ditimpa setiap snapshot.
    - Kini ada test e2e yang mengubah harga di 4x. Test ini gagal dengan kode lama.
  - **Tombol "Buka toko hari N" sempat menunjukkan hari yang salah** sampai 250 ms. Snapshot kini dikirim bersamaan dengan laporan.
  - **Menu mem-parse save penuh hanya untuk menampilkan daftar slot.** Ringkasan slot kini disimpan di key IndexedDB sendiri.
  - **Worker yang error tidak terlihat oleh pemain.** Kini ada notice, misalnya saat memuat save yang rusak. Ada test e2e-nya.
  - Key i18n yang tidak terpakai dihapus, dan komentar batas backlog di loop diperbaiki.

## Devlog #2 — Fase 3: dunia hidup (2026-11-28)

![Pembeli bingung di rak kosong dan pergi kesal karena antrean](media/phase-3-shop.gif)

Kios kini digambar di canvas, dan pembeli berjalan sebagai agen:

- masuk lewat pintu dan mendatangi rak yang mereka cari
- bingung ("?") saat raknya kosong
- antre di depan kasir, lalu membayar ke pemilik
- pulang membawa belanjaan, atau keluar kesal ("!") kalau antrean terlalu lama

Arahkan kursor ke seseorang untuk melihat nama dan apa yang sedang ia lakukan.

**Arsitektur**

- **Peta dan jalur:** peta 24 × 16 ditulis sebagai teks di `content/maps.ts`. A\* 4 arah dengan cache per layout: tiles baru (edit layout atau save dimuat) berarti cache baru.
- **Satu aturan untuk dua mode:** mode agen dan mode agregat memakai aturan pembeli yang sama (profil, keputusan beli, checkout, pergi kesal). Kedatangan dihitung per tick di kedua mode.
- **Tab tersembunyi memakai mode agregat.** Peralihannya lewat command `SET_CUSTOMER_MODE`, jadi tetap deterministik dan bisa diputar ulang.
- **Worker hanya mengirim data mentah ke renderer:** nama jenis tile (`WORLD_LAYOUT`) dan `RENDER_FRAME` berupa `Float32Array` 24 byte per agen, ≤ 20 Hz, transferable. Renderer PixiJS tidak mengimpor sim.
- **Renderer:** tilemap di-cache sebagai satu texture, sprite agen di-pool dan dipakai ulang, posisi diinterpolasi antara dua frame terakhir.
- **Format save versi 2** dengan migrasi dari versi 1. Worker kini memegang format save sepenuhnya, jadi main thread tidak pernah mem-parse save.

**Keputusan selama Fase 3**

- **Grafis placeholder; aset CC0 ditunda ke Fase 6.** Tata letak: dunia di kiri, panel stok di kanan, laporan harian sebagai kartu di atas dunia.
- **Antrean dilayani berdasarkan siapa yang paling dulu berdiri di slot, bukan siapa yang paling dulu selesai belanja.** Dengan urutan lama, kasir menganggur menunggu orang yang masih berjalan dari rak jauh. Selisih omzet agen vs agregat di seed 3 sempat 10,9%; setelah perbaikan 3,6%.
- **Model agregat memperhitungkan waktu maju satu slot ke kasir**, agar kapasitas kasirnya sama dengan agen.
- **Toko tutup:** pembeli yang masih membawa barang langsung membayar, sisanya pulang. Kapasitas kasir tidak dihitung pada saat itu, dan ini ditandai sebagai shortcut di kode.

**Angka**

- **Kriteria waktu tick, fps, dan scripting:**
  - Waktu tick p95: 0,014 ms (50 agen) dan 0,032 ms (200 agen).
  - 50 agen: 60 fps normal maupun dengan throttle 4×.
  - Scripting main thread 0,47 ms/frame normal, 0,14 ms/frame dengan throttle.
- **Test 10.000 pembeli:** semua keluar dalam ≤ 120 menit game, dan tidak ada agen di tile yang tidak bisa dilewati.
- **Invarian 4 dan 5** kini ikut dicek di test properti 1.000 run.
- **Selisih omzet agen vs agregat dalam 30 hari:** ≤ 10% untuk seed 1–5.
- **Pita `pnpm balance` "pergi kesal 5–15%"** kini ditegakkan (mode agen): 8,1%.
- **Bundle JS awal 119,8 KB gzip.**

**Pelajaran soal pengukuran**

- Test performa sempat mencatat 40–77 long task dalam 5 menit. Trace menunjukkan isinya `Commit` compositor, bukan JS. Penyebabnya WebGL yang dirender di CPU oleh Chromium headless-shell.
- Dengan Chromium penuh: 0 long task. `pnpm test:perf` kini memakai Chromium penuh.
- Investigasi itu juga menemukan dua bug sungguhan:
  - Pool sprite tidak memakai ulang sprite, sehingga scene terus membesar.
  - Snapshot paksa saat toko tutup melanggar batas 4 Hz.
- Dengan throttle CPU 4× masih ada 2 long task saat toko tutup, sama seperti di Fase 2.
- Code review PR #3 (`/code-review high`) menemukan 7 masalah. Semuanya valid dan sudah diperbaiki; untuk masalah di sim dan worker, test ditulis lebih dulu:
  - **Toast "Permainan sudah berakhir" setiap ganti tab setelah bangkrut.** Kini mode hanya diganti selama game masih berjalan. E2e lalu menangkap regresi dari perbaikan ini: save bangkrut tidak membuka layar game. Itu juga sudah diperbaiki dan punya test.
  - **Penjualan saat tutup tercatat di hari berikutnya.** Pembeli kini diselesaikan di menit terakhir hari itu, sehingga ledger tetap urut tick.
  - **Kedua mode berbagi jadwal kasir.** Saat tab disembunyikan, semua agen kini langsung diselesaikan dengan aturan agregat yang sama, jadi kedua mode tidak pernah bercampur.
  - **Pembeli yang dipulangkan saat tutup tanpa belanjaan** kini ikut dihitung dalam kepuasan.
  - **Agen yang kesal di tengah langkah tidak lagi meloncat mundur.**
  - **Tooltip** dibersihkan saat agen keluar atau kursor meninggalkan canvas, dan diperbarui tiap 500 ms.
  - **Renderer yang gagal mulai** (misalnya tanpa WebGL) memunculkan notice; panel stok tetap bisa dipakai.

## Art isometrik dan dunia layar penuh (2026-11-28, antara Fase 3 dan 4)

- **Tampilan isometrik 2:1 yang digambar lewat kode**, menggantikan rencana aset CC0 (PLAN §3, §7, dan Fase 6 diperbarui):
  - Lantai dan rumput berupa belah ketupat.
  - Dinding, rak, dan meja kasir berupa balok 3 warna; dinding sisi depan dibuat rendah.
  - Barang di rak berwarna sesuai produk.
  - Karakter kecil dengan sprite depan/belakang dan 6 warna baju; pemilik memakai celemek.
- **Hanya `src/render/` yang berubah.** Sim, worker, dan protokol tetap sama, karena renderer memang hanya menerima nama tile dan `RENDER_FRAME`.
- **Dunia layar penuh:** HUD, panel stok (bisa disembunyikan; di layar sempit jadi lembar dari bawah), ringkasan hari, dan laporan harian melayang di atas dunia. Kamera membingkai toko di area yang tidak tertutup UI.
- **Pemeriksaan:** dengan 50 agen dan throttle CPU 4×: 60 fps, scripting 0,9 ms/frame; e2e tetap lulus.
- **Pelajaran:** screenshot dari Chromium headless-shell sempat menunjukkan blok putih di canvas. Itu artefak WebGL yang dirender di CPU; dengan Chromium penuh tampilannya benar. Pemeriksaan visual kini memakai Chromium penuh.
- Code review PR #4 (`/code-review high`) menemukan 9 masalah, semuanya valid dan sudah diperbaiki:
  - Batas kamera kini menghormati area yang tertutup UI. Sebelumnya batas itu membatalkan pembingkaian, sehingga dinding belakang tertutup HUD.
  - Kamera dibingkai ulang setelah canvas berubah ukuran.
  - Klik biasa tidak lagi dihitung sebagai menggeser kamera.
  - Grafis tetap tajam saat di-zoom: lantai digambar sebagai vektor, dan texture karakter dibuat untuk zoom 3× di layar 2×.
  - Tooltip melewati orang yang tertutup rak atau meja kasir.
  - Ringkasan hari tetap tampil di layar sempit.
  - Logika isometrik murni dipindah ke `render/iso.ts` dan diberi test; warna outline kini satu sumber; nama singkatan diganti nama lengkap.
- HUD diberi ikon emoji bawaan sistem (📅 💰 ⭐ ⏸️ ▶️ ⏩ ⏭️ 📦 💾 ☰), dengan label teks tetap ada.

## Wajah, isi rak sesuai stok, dan gambar produk (2026-11-28)

- **Wajah:** karakter dari depan kini punya mata, mulut, dan pipi, dengan 4 ekspresi yang mengikuti emote: netral, senang (tersenyum dan merona), bingung (mulut "o" dan alis naik), kesal (cemberut dan alis turun). Pemilik selalu tampak dari depan, menghadap antrean.
- **Isi rak:** rak kini gondola rendah dengan 12 slot barang (2 baris × 3 kolom × 2 tumpuk). Jumlah barang yang tampil sebanding stok rak (`goodsShown`, dengan test): rak kosong tampil kosong, dan rak yang masih berisi menampilkan minimal satu barang. Stok diambil dari snapshot UI yang sudah ada, jadi protokol worker tidak berubah.
- **Gambar produk, digambar lewat kode:** kantong pakan kucing bergambar ikan, jeriken pasir kucing, bungkus snack bergambar tulang, kantong pakan anjing bergambar tulang, dan bola mainan.
- **Pelajaran:** `arc()` di PixiJS tersambung ke titik terakhir path sebelumnya, sehingga rambut dan mulut sempat tergambar sebagai bentuk aneh. Kini setiap busur dimulai dengan `moveTo` sendiri.
- **Performa:** 200 agen dengan throttle CPU 4× tetap 60 fps, scripting 0,95 ms/frame.
- Code review PR #6 menemukan 5 masalah. Semuanya valid dan sudah diperbaiki:
  - Alis bingung dan kesal tertutup rambut. Garis rambut kini dinaikkan.
  - Tooltip menembus tumpukan barang. Barang yang terlihat kini ikut menutupi.
  - Dua rak untuk satu produk akan saling menimpa. Peta kini menolaknya, karena stok dihitung per produk.
  - Arah hadap pemilik diatur di dua tempat. Kini hanya di sim.
  - Warna produk ditulis berulang. Kini satu tabel.

## Persiapan hari pertama (2026-11-28)

- **Permainan kini dimulai dengan toko tutup.** Pemain memesan stok dan mengatur harga, lalu menekan "Buka toko hari 1".
  - Pesanan yang dibuat saat persiapan sudah ada di rak saat toko buka. Ini aturan yang sama dengan pesanan malam: awal permainan sekarang dihitung sebagai "toko tutup".
  - Sebelumnya hari 1 selalu dimulai dengan rak kosong: pembeli bingung dan reputasi turun sekitar 6.
- **Pita balancing:** "laba pertama Wajar di hari 2–5" tidak bermakna lagi, karena Wajar kini untung di hari 1 di semua seed (Rp 251–557 ribu). Penggantinya, yang disetujui: "saldo kas kembali ke modal awal di hari 5–10". Hasilnya hari 6–8, median 7.
- **Serakah:** kini bangkrut di median hari 25 (pita `< 30` tetap memakai median, sesuai keputusan). Ada 8 dari 20 seed yang baru bangkrut di hari 32–45.
- Code review PR #7 menemukan 5 masalah. Semuanya valid dan sudah diperbaiki:
  - **Kartu persiapan masih tampil sesaat setelah toko dibuka.** Kini bridge memegang kecepatan, jadi toko langsung tampak buka.
  - **Save lama di tick 0 menjanjikan stok tiba saat buka, padahal pesanannya tiba hari 2.** Migrasi save versi 3 memperbaikinya.
  - **Aturan "toko tutup" diduplikasi di bridge.** Kini snapshot membawa `phase` (`preparing`, `open`, `night`) yang dihitung sim.
  - **Bug lama:** save malam yang dimuat tampil seolah toko buka, tanpa cara membukanya. Kini muncul kartu "Toko tutup" dengan tombol "Buka toko hari N"; ada test e2e-nya.
  - **Test pengiriman** kini memeriksa isi rak.

## Langkah lebih tenang dan papan nama rak (2026-11-28, sebelum Fase 4)

- **Jam 1x diperlambat:** dari 10 menjadi 4 tick per detik nyata (PLAN §4 diperbarui, disetujui). Pembeli kini berjalan 2 tile per detik, bukan 5. Satu hari buka = 3 menit di 1x, 45 detik di 4x. Aturan game dan angka balancing tidak berubah, karena waktu game tetap dihitung dalam tick.
- **Gerak tidak lagi tersendat:** frame dari worker tiba tidak rata (timer 16 ms, jarak 96–112 ms). Renderer dulu menginterpolasi menurut waktu tiba, jadi pembeli kadang sampai lebih dulu lalu diam sesaat.
  - Kini `render/playback.ts` memutar frame menurut nomor tick, sekitar 1 tick di belakang frame terbaru. Jam putarnya mengikuti laju tick yang teramati dan tidak pernah mundur. Modul ini murni dan punya test.
  - Ayunan langkah mengikuti jarak yang ditempuh, bukan jam dinding. Pembeli yang berdiri diam tidak lagi "berjalan di tempat", dan pembeli yang bergeser di antrean ikut melangkah.
- **Papan nama di depan setiap rak:** nama pendek produk dan stok rak (`32/50`), merah saat rak kosong. Teks diambil dari `i18n/id.ts` dan diperbarui dari snapshot UI, jadi protokol worker tidak berubah.
- **Test:** worker dan e2e kini memakai durasi hari yang baru (test e2e satu hari di 4x kini butuh ±45 detik).

## Fase 4 — Karyawan dan job system (2026-11-28)

**Yang dibangun**

- **Nama karyawan:** nama depan + belakang Indonesia dari stream RNG `people`. Bila bentrok, nama diambil ulang sampai 10 kali, lalu diberi inisial pembeda. Nama unik tanpa membedakan huruf besar-kecil, juga terhadap daftar pelamar, supaya merekrut tidak pernah menghasilkan nama kembar.
- **Pelamar dan rekrut:**
  - 3 kasir dan 3 petugas stok, diganti setiap malam.
  - Kecepatan jalan 1,0–1,5 petak/menit. Gaji dasar Rp 80.000 (kasir) dan Rp 70.000 (stok) per hari, naik sampai 30% untuk yang tercepat.
  - Maksimal 10 karyawan. `HIRE_STAFF`, `FIRE_STAFF`, dan `RENAME_PERSON` punya alasan penolakan sendiri.
- **Gaji lewat ledger:** setiap akhir hari, dengan nama di entri ("Gaji — Rina Wulandari") dan di laporan harian. Dipecat saat toko buka tetap dibayar untuk hari itu, jadi tidak ada hari kerja gratis.
- **Gudang:**
  - Pesanan masuk gudang (100 unit per produk). Batas pesanan = kapasitas rak + gudang.
  - Saat toko buka, pemilik mengisi semua rak dari gudang. Di siang hari, petugas stok yang mengisi: ambil di gudang (1 menit), jalan ke rak, isi (1 menit). Barang yang tidak muat kembali ke gudang.
- **Job system:**
  - `RESTOCK` saat rak < 30% dan gudang berisi; `SERVE_CHECKOUT` untuk kasir kedua saat ada antrean.
  - Prioritas dasar + aging. Setiap tick, job diberikan ke karyawan `IDLE` berperan cocok yang terdekat (panjang jalur A\*).
  - Job yang tidak lagi dibutuhkan dan belum diambil dihapus.
- **Energi:** turun 0,2/menit selama memegang job. Di bawah 20, karyawan beristirahat di ruang belakang (+1/menit) sampai 80. Kasir hanya meninggalkan kasir saat tidak ada yang sedang membayar. Energi penuh lagi setiap pagi.
- **Peta:** kasir kedua, dan ruang belakang (gudang + tempat istirahat) lewat celah di dinding kanan. Semua tile lama tetap di tempatnya. Karyawan `IDLE` kembali ke posnya: petugas stok ke gudang, kasir ke kasir 2.
- **Gerak bersama:** `walk`/`walkTo` kini dipakai pembeli dan karyawan (`systems/walking.ts`).
- **Save versi 4:** migrasi memasang peta baru, menghapus pembeli yang masih di toko (jalur mereka milik peta lama), mengosongkan gudang, dan membuat daftar pelamar dari stream `people` milik save itu sendiri.
- **UI:**
  - Panel "Karyawan": daftar karyawan dengan ganti nama, peran, gaji, langkah, energi, tugas saat ini, dan tombol pecat dua langkah. Di bawahnya pelamar per peran.
  - Panel stok kini menampilkan isi gudang, dan laporan harian menampilkan gaji per orang.
  - Tooltip karyawan berisi nama, peran, dan tugas.
  - Seragam digambar lewat kode: kasir bercelemek hijau tua, petugas stok berompi kuning. Gudang berupa tumpukan kardus.
  - Di layar sempit, tombol aksi HUD hanya menampilkan ikon (labelnya tetap terbaca pembaca layar), sehingga HUD ponsel tetap 3 baris.

**Keputusan selama fase**

- **Antrean tidak lagi "berayun":**
  - Versi pertama menghitung ulang slot setiap kali ada pembeli di kasir, sehingga semua orang bolak-balik dan rata-rata antrean nyaris tidak turun dengan kasir kedua (8,73 → 8,62).
  - Kini slot tunggu hanya bergeser saat kasir mulai atau berhenti bertugas, dan pembeli terdepan langsung ke kasir yang kosong.
- **Waktu layanan kasir 1–2 menit menjadi 2–4 menit (disetujui):**
  - Antrean baru lebih efisien, karena pembeli tidak lagi berjalan melewati kasir lalu berbalik. Akibatnya yang pergi kesal turun ke 2,5% dan keluar dari pita 5–15%.
  - Dengan 2–4 menit hasilnya 7,4% (lihat perbaikan code review di bawah: angka akhirnya 8,8%), dan merekrut kasir kedua kembali bermakna.
  - Kesabaran tetap dihitung sampai pembeli benar-benar mulai membayar (PLAN §7), juga di langkah terakhir menuju kasir.
- **Waktu mengisi rak 2 menjadi 1 menit:** dengan 2 menit, rak mainan (dinding kiri, terjauh dari gudang) butuh 16 menit bagi petugas stok paling lambat. Dengan 1 menit, semua rak ≤ 15 menit.
- **Long task saat tutup toko:** uji 5 menit di 4x sempat mencatat 3–8 long task (51–345 ms), hampir semuanya saat tutup atau buka hari. Kode Fase 3 di hari yang sama juga mencatat 1, jadi angka 0 di Fase 3 ternyata tidak stabil.
  - CSS containment pada panel sudah dicoba, tetapi hasilnya tidak konsisten, jadi dikembalikan.
  - Perbaikan yang dipakai: autosave akhir hari kini ditulis ke IndexedDB saat browser senggang, tidak lagi di frame yang sama dengan kartu laporan. Isinya tetap, karena worker sudah membekukannya saat hari berakhir. Daftar slot di menu dimuat ulang setelah penulisan selesai.
  - Hasil: 0 long task di 2 run.
  - Temuan lain: dua run sempat menggantung sampai batas 10 menit. Penyebabnya halaman dimuat ulang oleh klien Vite di tengah pengukuran (pesan `full-reload` atau koneksi server yang sempat putus), sehingga overlay dev hilang. Mematikan HMR tidak mencegahnya. Kini test perf langsung gagal saat halaman ter-reload, dengan pesan `[vite]` dari console di laporan galatnya, dan angka overlay dibaca dengan batas 5 detik.
- **Bot balancing tetap mengisi sampai kapasitas rak saja.** Batas pesanan yang lebih besar sempat membuat bot Wajar menimbun stok di gudang dan bangkrut di hari 43.
- **Ide fitur "bursa karyawan" dari pemilik proyek** (profil, kelebihan dan kekurangan, gaji, lowongan berbayar, cek referensi) dikembangkan dan masuk PLAN sebagai bagian Fase 5. Lanjutannya (tawar gaji, shift paruh waktu, moral) masuk Parking lot.

**Bukti DoD**

- **Job tidak menunggu > 60 menit selama ada karyawan cocok yang `IDLE`:** test properti 1.000 run (mencampur rekrut, pecat, dan rename) memeriksa aturan yang lebih ketat, yaitu setelah setiap tick tidak ada job yang menunggu bila ada karyawan cocok yang `IDLE`.
- **Rak < 30% penuh lagi ≤ 15 menit:** test untuk kelima rak, dengan petugas stok paling lambat (1,0 petak/menit) yang menunggu di gudang. Hasilnya 7–15 menit.
- **Antrean turun ≥ 40% dengan kasir kedua:** skenario ramai (pembeli tiap 3 menit, waktu layanan dari config, seed 11), rata-rata 6,96 → 3,27 (−53%).
- **Invarian nama:** fast-check 1.000 run mencampur rekrut, pecat, dan rename; nama unik dan tidak kosong, juga terhadap pelamar. Seed sama menghasilkan pelamar yang sama (test).
- **Anggaran performa dengan 10 karyawan + 50 pembeli:** lihat `docs/perf.md`.
- **`pnpm balance`:** semua pita lulus. Wajar kembali ke modal di hari 7 dan tidak ada yang bangkrut. Pasif bangkrut di hari 17, Serakah di hari 25. Pergi kesal 8,8%, dan Murah < Wajar. Selisih omzet agen vs agregat ≤ 4,9% (seed 1–5).
- Code review PR #9 (`/code-review high`) menemukan 6 masalah. Semuanya valid dan sudah diperbaiki; untuk sim, test ditulis lebih dulu:
  - **Migrasi save versi 3 menghilangkan barang.** Barang di keranjang pembeli yang dihapus saat migrasi kini dikembalikan ke rak.
  - **Pembeli melangkah dua kali dalam satu tick** saat mendapat kasir. Kini paling banyak satu langkah per tick (ada test-nya).
    - Bug ini ikut mendongkrak hasil DoD antrean. Tanpanya, kasir kedua hanya memangkas antrean 32%: kasir menganggur selama pembeli berikutnya baru mulai berjalan.
    - Perbaikannya, setiap pembeli di antrean (sesuai urutan) menuju kasir yang paling cepat bisa melayaninya, dan sudah maju saat pembeli di depannya hampir selesai. Hasilnya −53% dengan waktu layanan dari config (test sebelumnya masih memakai 1–2 menit), pergi kesal 8,8%, selisih agen vs agregat ≤ 4,9%.
  - **`DEV_HIRE_STAFF` bisa berputar tanpa henti** bila jumlahnya melebihi batas karyawan. Kini berhenti saat rekrutan ditolak.
  - **Angka sim ditulis ulang di UI** (meter energi, panjang nama, daftar peran, dan batas 30% di meter rak). Kini dikirim lewat snapshot atau diambil dari i18n.
  - **Label "Menuju tugas" dan "Istirahat" tertulis dua kali** di `id.ts`. Kini satu sumber.
  - **Autosave yang ditunda bisa tertinggal** bila pemain langsung ke menu atau menutup tab. Kini langsung ditulis saat ke menu atau saat tab disembunyikan.

## Fase 5, bagian 1 — Progresi, Toko, dan edit layout (2026-11-28)

Fase 5 dikirim dalam 7 PR berurutan (disetujui). Ini PR pertama.

**Yang dibangun**

- **Tahap dan renovasi:**
  - State tahap, omzet kumulatif (dari setiap penjualan), dan tahap yang sudah diumumkan.
  - Saat syarat tahap berikutnya terpenuhi di akhir hari, muncul notice satu kali. Pemain lalu membayar renovasi lewat ledger (`BUY_UPGRADE`, jenis `RENOVATION`), hanya saat toko tutup.
  - Setelah renovasi muncul kartu milestone.
- **Toko:**
  - Lantai toko diperluas sampai baris 14, dengan 4 produk baru dan raknya (pakan kucing basah, shampo, vitamin, kalung & tali), dan 2 slot antrean tambahan.
  - Sebelum Toko, produk baru terkunci: tidak bisa dipesan dan tidak dicari pembeli.
  - Gambar keempat produk digambar lewat kode.
- **Edit layout:**
  - `PLACE_FURNITURE` memindah rak ke petak lantai kosong, hanya saat toko tutup dan mulai tahap Toko.
  - Penempatan ditolak bila rak menutup jalan ke rak lain, antrean, kasir, gudang, atau tempat istirahat (dicek dengan flood fill dari pintu).
  - Ruang belakang kini "lantai staf", jadi rak pembeli tidak bisa ditaruh di sana. Test properti sempat menemukan rak di ruang belakang yang membuat kunjungan pembeli 121 menit, melanggar invarian 5.
  - Worker mengirim ulang peta setiap kali layout berubah.
- **UI:**
  - Panel "Usaha" berisi tahap, syarat dengan meter, tombol renovasi beserta alasan kalau belum bisa, dan "Atur rak".
  - Di mode atur rak, pemain klik rak lalu klik petak tujuan. Petak di bawah kursor dan rak yang dipilih disorot.
  - Papan nama rak dinaikkan agar tidak tertutup dinding depan.
- **Save versi 5:** tahap 0, omzet kumulatif dihitung tepat dari ledger, produk baru ditambahkan ke inventori, dan peta kios dipasang ulang dengan lantai staf.

**Keputusan selama PR ini (disetujui)**

- **Syarat Toko diturunkan** dari Rp 50 juta / reputasi 50 menjadi Rp 40 juta / 45. Dengan syarat lama, bot Wajar baru memenuhinya di hari 13–16 (reputasi yang menahan) dan membuka Toko di hari 17.
- **Bot yang mengisi stok kini merekrut 1 kasir termurah setelah Toko dibuka.** Dengan 9 produk, lebih banyak pembeli membawa belanjaan ke kasir, sehingga pergi kesal naik dari ±6% ke ±20% tanpa kasir kedua.

**Angka**

- **`pnpm balance`, semua pita lulus:**
  - Wajar: kas kembali ke modal di hari 7, tidak ada yang bangkrut, Toko dibuka hari 13 (pita 8–14).
  - Pasif bangkrut di hari 17, Serakah di hari 25.
  - Pergi kesal 5,1%.
  - Saldo hari 60: Murah −Rp 0,4 juta, Wajar Rp 89 juta.
- **Stress test kunjungan di peta Toko** (3 rak jauh per pembeli, kesabaran dan layanan maksimum): kunjungan terlama 115 menit dari batas 120. Ini perlu dijaga saat peta membesar di PR berikutnya.
- **Tick p95** dengan 50 pembeli + 10 karyawan naik dari 0,015 ms menjadi 0,027 ms, karena pemilihan kasir terdekat memakai jalur.

## Teks pemasukan, kartu stok ringkas, dan satu kasir per meja (2026-11-28)

- **Teks "+Rp 25.000" di atas kepala pembeli yang membayar.** Event `SALE` kini membawa id pembeli. Teks naik sambil memudar selama 1,2 detik, mulai di atas emote. Teks yang muncul berdekatan ditumpuk agar tidak saling menimpa. Label teks dipakai ulang, jadi penjualan tidak terus membuat objek baru.
- **Kartu stok dan harga lebih ringkas** (±165 px per produk, sebelumnya ±260 px). Isinya per baris:
  - nama dan angka rak/gudang;
  - meter tipis;
  - harga, tombol Ubah, dan info acuan/untung;
  - jumlah pak dan tombol Pesan.
- **Satu meja kasir untuk satu kasir** (permintaan pemilik proyek). Sebelumnya kasir ekstra bisa direkrut untuk menggantikan yang istirahat, sehingga dua kasir berdiri di meja yang sama.
  - Kini rekrut kasir ditolak (`NO_FREE_REGISTER`) bila semua meja selain meja pemilik sudah ada kasirnya, dan tombol Rekrut di UI ikut nonaktif.
  - Alat dev dan bench yang merekrut 10 karyawan kini mengisi 1 kasir dan sisanya petugas stok.
- Code review PR #11 (`/code-review high`) menemukan 8 masalah. Semuanya valid dan sudah diperbaiki:
  - **Teks pemasukan bisa melompat ke atas kepala pembeli lain di kolom layar yang sama.** Kini teks hanya ditumpuk di atas teks yang benar-benar dekat, dan paling tinggi 3 susun. Logikanya ada di `render/floating.ts`, dengan test.
  - **Setiap kasir kini punya meja sendiri saat menunggu**, tidak lagi semua menuju meja ke-2. Ini bug lama yang baru akan muncul di peta dengan 3 meja atau lebih.
  - **Aturan rekrut tidak lagi disalin di UI.** Snapshot membawa alasan penolakan per pelamar, dan tombol memakai teks penolakan yang sama.
  - **Loop rekrut di alat dev dan bench** berhenti bila sim tetap menolak, tidak lagi berputar tanpa henti.
  - Catatan: save lama yang sudah punya lebih dari satu kasir tetap menyimpannya sampai pemain memecat salah satunya. Kasir ekstra itu berbagi meja.

## Nama dan sprite per gender (2026-11-28)

- **Masalah dari playtest:**
  - Nama karyawan bisa tidak natural, misalnya "Wahyu Rahayu": nama depan pria dengan nama belakang wanita.
  - Sprite yang tampak pria bisa dipanggil "Bu". Sapaan diambil dari hash, sedangkan sprite tidak punya gender.
- **Data nama baru:** diambil dari locale id_ID Faker, dipisah per gender (259 nama depan wanita, 486 pria; 107 dan 144 nama belakang).
  - Datanya disalin sekali ke `content/names.ts` beserta lisensi MIT-nya, sehingga sim tetap tanpa package dan deterministik.
  - Nama di atas 10 huruf dibuang, supaya nama lengkap dengan inisial pembeda tetap ≤ 24 karakter.
- **Nama lengkap karyawan** kini selalu dari gender yang sama, dan gendernya disimpan bersama kandidat/karyawan.
- **Pembeli:** nama, sapaan, dan gender dihitung dari satu hash. Pak hanya untuk pria, Bu hanya untuk wanita, Kak untuk keduanya.
- **Sprite:** wanita berambut panjang (jatuh di belakang bahu, dengan helai di sisi wajah); pria berambut pendek. Gender dikirim di `RENDER_FRAME` (dikemas di slot jenis agen).
- **Pemilik:** dipilih di layar game baru ("Pemilik: Bapak / Ibu").
- **Save versi 6:**
  - Pemilik dari save lama menjadi Bapak.
  - Kandidat dan karyawan dari save lama diberi gender menurut nama depannya, termasuk daftar nama wanita lama.
- Code review PR #12 (`/code-review high`) menemukan 5 masalah. Semuanya valid dan sudah diperbaiki:
  - **Dari belakang, wanita tampak seperti pria**, karena rambut panjang tertutup baju dan kepala. Kini rambut jatuh di atas bahu pada tampilan belakang.
  - **Nama depan dan belakang bisa sama** ("Lestari Lestari"), karena 13 nama wanita dan 13 nama pria ada di kedua daftar. Kini nama belakang diambil ulang bila sama dengan nama depan.
  - **Lima nama bernuansa wanita di daftar pria Faker** (Olga, Dariati, Darsirah, Daryani, Martani) dibuang.
  - **Migrasi v5 → v6 kini hanya memakai daftar nama wanita lama yang dibekukan**, sehingga hasilnya tidak berubah bila `names.ts` diedit nanti. Gender yang sudah ada di save dipertahankan.
  - **`GENDERS` dan `Gender` kini satu sumber** di `content/names.ts`. Kode biner di protokol tetap ditulis tersendiri (diperiksa dengan `satisfies`), seperti daftar kode lain di sana, supaya main thread tidak ikut memuat data nama.
