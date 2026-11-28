# Juragan Petshop — Rencana Pengembangan

Nov 28, 2026 · @Mohamad Adithya

## 1. Ringkasan proyek

Juragan Petshop adalah game manajemen berbasis web: pemain membangun petshop dari kios kecil menjadi usaha dengan grooming, penitipan, dan klinik, di dunia yang terasa hidup karena karyawan dan pembeli bergerak dan bereaksi. Proyek ini untuk belajar dan portfolio, jadi kualitas arsitektur dan bukti performa yang terukur sama pentingnya dengan gameplay.

**Tujuan**

- Game yang dimainkan di browser desktop tanpa backend, dengan loop beli stok → jual → untung → upgrade yang seru dimainkan minimal 15 menit pada MVP.
- Dunia yang hidup: pembeli dan karyawan adalah agen yang bergerak, antre, dan bereaksi terhadap kondisi toko.
- Main thread tetap ringan: simulasi di Web Worker, render di canvas, angka performa diukur dan dipublikasikan.
- Codebase yang layak dipamerkan: tipe ketat, teruji, deterministik, terdokumentasi.

**Non-goals (tidak dikerjakan di versi ini)**

- Backend, akun, leaderboard, multiplayer.
- WebAssembly; baru dipertimbangkan bila profiler menunjukkan hot path (lihat Parking lot).
- Monetisasi, iklan, rilis ke app store.
- Dukungan mobile penuh; target utama desktop, layout cukup tidak rusak di tablet.
- Grafis 3D (gaya isometrik 2D tetap boleh: proyeksi di renderer, bukan model 3D).

**Definisi sukses**

| Area | Ukuran | Target |
| --- | --- | --- |
| Gameplay | Durasi playtest sebelum bosan | ≥ 15 menit di akhir Fase 2, ≥ 45 menit di akhir Fase 5 |
| Performa | FPS dengan 50 agen aktif | ≥ 58 fps rata-rata di laptop referensi |
| Kualitas | Test `src/sim` | 100% lulus, ≥ 80% line coverage |
| Portfolio | Artefak publik | Demo live, README dengan diagram arsitektur dan angka benchmark, devlog per fase |

## 2. Pilar desain dan batasan keras

Empat pilar ini menjadi filter setiap keputusan fitur; fitur yang tidak memperkuat salah satunya masuk Parking lot (bagian 14).

1. **Loop ekonomi yang jelas.** Setiap keputusan pemain (harga, stok, karyawan, upgrade) punya akibat yang terlihat di laporan harian.
2. **Dunia yang hidup.** Kondisi toko terbaca dari perilaku agen: antrean memanjang saat kasir kurang, pembeli pergi kesal saat rak kosong.
3. **Ringan di main thread.** Logika di worker, UI jarang diperbarui, dunia dirender di canvas.
4. **Terukur.** Setiap fase ditutup dengan angka: hasil test, performa, dan simulasi balancing.

**Batasan keras (tidak boleh dilanggar tanpa mengubah dokumen ini)**

- `src/sim` murni: tanpa DOM, tanpa API browser, tanpa `Math.random()`, `Date.now()`, atau `performance.now()`. Semua keacakan lewat RNG ber-seed; semua waktu lewat tick.
- Simulasi deterministik: seed + urutan command yang sama menghasilkan state identik, diverifikasi dengan hash state.
- State simulasi hanya berisi data biasa (object, array, angka, string), tanpa class instance atau function, sehingga bisa langsung diserialisasi.
- Semua perubahan uang lewat ledger transaksi; tidak ada penambahan atau pengurangan saldo langsung.
- Uang disimpan sebagai bilangan bulat Rupiah.
- Angka balancing (harga, laju pembeli, gaji, dan sejenisnya) hanya ada di `src/sim/content/` dan `src/sim/config.ts`, tidak di-hardcode di sistem.
- Dependency di luar daftar tech stack (bagian 3) harus disetujui dulu.
- Kode dan identifier berbahasa Inggris; semua teks yang dilihat pemain berbahasa Indonesia dan dikumpulkan di `src/i18n/`: teks UI di `id.ts`, teks cerita di `story.id.ts` (mulai Fase 6).

## 3. Tech stack

Stack web biasa tanpa game engine penuh dan tanpa WebAssembly; versi dipasang di Fase 0 dengan memakai rilis stabil terbaru saat itu.

| Lapisan | Pilihan | Alasan |
| --- | --- | --- |
| Build dan dev server | Vite | Worker modul didukung langsung, HMR cepat |
| Bahasa | TypeScript, `strict: true`, `noUncheckedIndexedAccess: true` | State game kompleks butuh tipe ketat |
| UI | Svelte 5 (runes) | Reaktivitas halus, bundle kecil, sudah dikuasai |
| Simulasi | TypeScript murni di Web Worker | Main thread bebas dari logika game |
| Render dunia | PixiJS v8 (mulai Fase 3), tampilan isometrik 2:1 | Sprite batching di GPU, cocok untuk 2D berbasis tile; proyeksi cukup di renderer |
| Penyimpanan | IndexedDB lewat `idb-keyval` | Async, tidak memblok, kapasitas besar |
| Test unit | Vitest + `@vitest/web-worker` | Satu konfigurasi dengan Vite, worker bisa dites |
| Test properti | fast-check | Mencari pelanggaran invarian dengan input acak |
| Test e2e | Playwright (smoke test saja) | Menjaga alur utama tetap jalan |
| Script CLI | `tsx` | Menjalankan simulasi headless dan benchmark di Node |
| Kualitas kode | ESLint (flat config), Prettier, `svelte-check` | Aturan larangan import dan API di `src/sim` |
| Package manager | pnpm | Cepat, lockfile ketat |
| CI/CD | GitHub Actions → GitHub Pages | Gratis; tidak butuh header COOP/COEP karena tidak memakai `SharedArrayBuffer` |
| Aset | Digambar lewat kode: balok isometrik 3 warna dan karakter sederhana dengan PixiJS Graphics, dijadikan texture sekali saat mulai | Konsisten, tajam di semua zoom, tanpa file gambar dan tanpa pipeline art |

Sengaja tidak dipakai: Phaser atau engine game lain, React, library state eksternal, WebAssembly, `SharedArrayBuffer`.

## 4. Arsitektur

Data mengalir satu arah: UI mengirim command ke worker, worker menjalankan simulasi dan mengirim snapshot, lalu renderer dan UI hanya menampilkan snapshot itu.

&#91;embedded content: arsitektur thread · main thread, worker, 3 jalur pesan\]

Panah di tengah adalah satu-satunya jalur data antar thread, dan frekuensinya dibatasi supaya main thread tetap lega.

**Waktu dan tick**

- Fixed timestep: 1 tick = 1 menit waktu game.
- Kecepatan 1x = 4 tick per detik nyata, jadi 1 jam game = 15 detik dan satu hari buka (08.00–20.00, 720 tick) = 3 menit (45 detik di 4x). Diturunkan dari 10 tick per detik setelah Fase 3: pembeli berjalan 5 tile per detik nyata dan terasa terlalu cepat; kini 2 tile per detik.
- Pilihan kecepatan: pause, 1x, 2x, 4x.
- Loop di worker memakai akumulator waktu (selisih waktu nyata dikonversi ke jumlah tick), bukan satu tick per callback timer, supaya tidak drift. Jam nyata hanya dibaca di `src/worker`, tidak pernah di `src/sim`.

**Determinisme**

- RNG ber-seed (mulberry32 atau sfc32) dengan satu stream per sistem (pembeli, event, karyawan), supaya menambah fitur di satu sistem tidak menggeser angka acak sistem lain.
- `hashState(state)` = FNV-1a atas JSON dengan kunci terurut; dipakai di test determinisme dan round-trip save.

**Command dan event**

- UI tidak pernah mengubah state langsung. UI mengirim command bertipe: `BUY_STOCK`, `SET_PRICE`, `HIRE_STAFF`, `FIRE_STAFF`, `BUY_UPGRADE`, `PLACE_FURNITURE`.
- Command divalidasi dan diterapkan di awal tick berikutnya; command yang ditolak menghasilkan event `COMMAND_REJECTED` beserta alasannya.
- Simulasi memancarkan event domain (`SALE`, `STOCK_OUT`, `CUSTOMER_LEFT_ANGRY`, `DAY_ENDED`, dan sejenisnya) untuk toast di UI dan statistik.

**Protokol pesan** (`src/worker/protocol.ts`, dipakai bersama oleh kedua sisi)

| Arah | Pesan | Isi | Frekuensi |
| --- | --- | --- | --- |
| main → worker | `INIT` | seed + nama pemilik + nama toko, atau data save | sekali saat mulai |
| main → worker | `COMMAND` | satu command bertipe | saat pemain bertindak |
| main → worker | `SET_SPEED` | 0, 1, 2, atau 4 | saat diubah |
| main → worker | `REQUEST_SAVE` | slot | autosave tiap akhir hari + manual |
| main → worker | `VISIBILITY` | `visible` / `hidden` | saat tab berubah |
| worker → main | `UI_SNAPSHOT` | nama pemilik dan toko, uang, jam, reputasi, stok, harga, antrean, daftar karyawan beserta nama (object kecil) | ≤ 4 Hz |
| worker → main | `RENDER_FRAME` | `Float32Array` berisi `[id, x, y, kind, state, facing]` per agen + nomor tick, dikirim sebagai transferable | ≤ 20 Hz |
| worker → main | `EVENTS` | batch event domain sejak pesan terakhir | ≤ 4 Hz |
| worker → main | `DAY_REPORT` | ringkasan keuangan dan statistik harian | tiap akhir hari |
| worker → main | `SAVE_DATA` | state terserialisasi | saat diminta |
| worker → main | `PERF` | waktu tick p50/p95, jumlah agen | 1 Hz, hanya build dev |

**Render dan interpolasi**

- Renderer memutar ulang `RENDER_FRAME` menurut nomor tick-nya, sekitar 1 tick di belakang frame terbaru, dengan jam putar yang mengikuti laju tick yang teramati, lalu menggambar posisi `lerp(prev, next, alpha)`. Waktu tiba frame tidak dipakai, karena frame tiba tidak rata (timer worker 16 ms) sehingga gerak tersendat.
- Komponen Svelte hanya membaca `UI_SNAPSHOT`; tidak ada komponen Svelte yang diperbarui per frame.
- Saat tab tersembunyi, `requestAnimationFrame` berhenti dengan sendirinya dan worker beralih ke mode agregat (bagian 7).

**Save**

- Format: `SaveFile = { schemaVersion, savedAt, seed, tick, state }` sebagai JSON di IndexedDB, slot `autosave` dan `slot-1` sampai `slot-3`.
- Setiap perubahan bentuk state menaikkan `schemaVersion` dan menambah fungsi `migrate_vN_to_vN1` beserta test-nya.

## 5. Struktur folder dan aturan dependensi

`src/sim` adalah pusat yang tidak bergantung pada apa pun, sehingga kode yang sama jalan di worker, di test, dan di script CLI Node.

```text
juragan-petshop/
├─ src/
│  ├─ sim/                 # murni, deterministik; jalan di worker DAN di Node
│  │  ├─ core/             # tipe state, tick loop, rng, waktu, ledger, hash
│  │  ├─ systems/          # economy, customers, staff, jobs, inventory, reputation, events, welfare
│  │  ├─ world/            # grid, POI, pathfinding, path cache, layout
│  │  ├─ content/          # data: produk, upgrade, peran karyawan, event, peta awal
│  │  ├─ commands.ts       # tipe command, validasi, apply
│  │  ├─ snapshot.ts       # state → UI_SNAPSHOT dan RENDER_FRAME
│  │  ├─ config.ts         # konstanta tuning
│  │  └─ index.ts          # createGame(seed | save), step(state, commands)
│  ├─ worker/
│  │  ├─ sim.worker.ts     # loop waktu, terima command, kirim snapshot
│  │  └─ protocol.ts       # tipe pesan main ↔ worker
│  ├─ bridge/              # klien worker di main thread + state rune Svelte
│  ├─ render/              # PixiJS: tilemap, sprite agen, interpolasi, kamera
│  ├─ ui/                  # komponen Svelte: HUD, panel, dialog
│  ├─ persistence/         # IndexedDB, slot save, migrasi
│  ├─ i18n/id.ts           # semua teks yang dilihat pemain
│  ├─ dev/                 # overlay performa, panel debug (hanya build dev)
│  └─ main.ts
├─ tests/
│  ├─ sim/                 # unit, properti, determinisme
│  ├─ balance/             # bot + simulasi panjang, cek pita target
│  └─ e2e/                 # smoke test Playwright
├─ scripts/
│  ├─ simulate.ts          # jalankan N hari headless → CSV
│  └─ bench.ts             # ukur waktu tick untuk N agen
├─ docs/
│  ├─ PLAN.md              # dokumen ini
│  ├─ perf.md              # angka performa per fase
│  └─ devlog.md            # catatan per fase
└─ CLAUDE.md               # ringkasan aturan untuk Claude Code
```

**Aturan dependensi** (ditegakkan oleh ESLint `no-restricted-imports` dan `tsconfig.sim.json` dengan `lib: ["ES2022"]` tanpa DOM)

- `sim` tidak boleh mengimpor apa pun di luar `sim`.
- `worker` boleh mengimpor `sim` dan `protocol`.
- `bridge`, `render`, dan `ui` hanya boleh mengimpor `protocol` serta tipe dari `sim` lewat `import type`, tidak boleh fungsi sim.
- `ui` dan `render` tidak saling mengimpor; keduanya berkomunikasi lewat `bridge`.
- `dev` hanya dimuat di build dev (`import.meta.env.DEV`).

## 6. Spesifikasi game

MVP berisi satu kios, lima produk, pembeli, harga, stok, dan laporan harian. Semua angka di bawah adalah nilai awal yang akan diubah lewat balancing (bagian 10), dan disimpan di `content/` atau `config.ts`.

**Waktu**

- Toko buka 08.00–20.00. Setelah toko tutup, laporan harian muncul; malam dilewati otomatis begitu pemain menutup laporan.
- Biaya harian dipotong saat hari berakhir. Satu minggu 7 hari; Sabtu dan Minggu lebih ramai.

**Modal dan biaya**

- Modal awal: Rp 2.500.000 (diturunkan dari Rp 10.000.000 di Fase 1: dengan modal itu bot Pasif dan Serakah tidak bisa bangkrut sesuai pita target; data di `docs/devlog.md`).
- Sewa kios: Rp 150.000 per hari (dibayar harian agar sederhana).
- Listrik dan operasional: Rp 25.000 per hari.
- Bangkrut: saldo di bawah 0 pada 3 akhir hari berturut-turut → game over, bisa mulai ulang.

**Identitas orang di perusahaan**

- Setiap orang di bawah perusahaan (pemilik, karyawan, dokter hewan sewaan) adalah entitas `Person` dengan `id`, `name`, `role`, dan `hiredOnDay`. Tidak boleh ada `Person` tanpa nama.
- Saat memulai game baru, pemain wajib mengisi nama pemilik (2–24 karakter) dan nama toko (2–32 karakter), lalu memilih pemilik Bapak atau Ibu (sprite pemilik mengikutinya). Nama tampil di HUD, laporan harian, dan daftar slot save.
- Kandidat karyawan sudah bernama saat muncul di daftar rekrut. Nama dibentuk dari nama depan dan nama belakang Indonesia dengan gender yang sama (data locale id_ID dari Faker, lisensi MIT, disalin ke `content/names.ts`; sim tidak memakai package) memakai stream RNG `people`, sehingga deterministik per seed. Gender tersimpan bersama kandidat dan menentukan sprite.
- Nama unik di dalam perusahaan. Bila bentrok, ambil ulang (maksimal 10 kali), lalu tambahkan inisial pembeda.
- Pemain boleh mengganti nama karyawan lewat command `RENAME_PERSON` (validasi panjang 2–24 karakter dan keunikan).
- Nama tampil di panel karyawan, tooltip saat agen di-hover, dan entri ledger gaji (misalnya "Gaji — Rina Wulandari").
- Pembeli bukan bagian dari perusahaan dan tidak memakai entitas Person; aturan nama mereka ada di bawah.

**Nama pembeli dan pelanggan tetap**

- Pembeli biasa (Fase 3): nama tidak disimpan di state. Nama dihitung saat dibutuhkan dengan `customerName(seed, customerId)` = hash dari keduanya yang dipetakan ke `content/names.ts`, ditambah sapaan dari bit hash yang sama: Pak untuk pria, Bu untuk wanita, Kak untuk keduanya. Gender dari hash yang sama menentukan sprite (wanita berambut panjang), sehingga sapaan dan sprite selalu cocok. Dipakai di tooltip saat agen di-hover dan di toast, misalnya "Bu Sari pergi kesal karena antrean". Hasilnya deterministik dan tidak menambah ukuran save.
- Pelanggan tetap (Fase 5): maksimal 20 orang tersimpan di state sebagai `RegularCustomer` dengan `id`, `name`, `pet` (jenis dan nama hewan), `favoriteProducts`, `loyalty` (0–100), dan `lastVisitDay`.
- Pembeli biasa yang puas 3 kali berturut-turut berpeluang 25% menjadi pelanggan tetap selama kuota belum penuh. Namanya diambil dari `customerName` saat itu, lalu disimpan.
- Pelanggan tetap datang rutin setiap 2–5 hari, di luar laju kedatangan biasa. Loyalitas naik bila puas dan turun tajam bila kecewa (rak kosong, pergi kesal). Loyalitas 0 berarti ia berhenti datang dan keluar dari daftar, dengan toast bernama.
- Panel "Pelanggan tetap" menampilkan nama, hewan, produk favorit, loyalitas, dan kunjungan terakhir. Agen pelanggan tetap diberi penanda kecil di atas kepala.

**Produk MVP**

| Produk | Harga beli supplier (Rp) | Harga jual acuan (Rp) | Bobot permintaan | Ukuran pesanan |
| --- | --- | --- | --- | --- |
| Pakan kucing kering 1 kg | 38.000 | 50.000 | 30 | 10 |
| Pasir kucing 10 L | 45.000 | 60.000 | 25 | 10 |
| Snack hewan | 12.000 | 18.000 | 20 | 20 |
| Pakan anjing kering 1 kg | 35.000 | 48.000 | 15 | 10 |
| Mainan hewan | 15.000 | 25.000 | 10 | 10 |

- Pesanan ke supplier datang besok pagi (lead time 1 hari), jadi keputusan stok harus direncanakan. Pesanan yang dibuat saat toko tutup tiba saat toko buka berikutnya. Toko tutup berarti malam (layar laporan harian) atau persiapan di awal permainan: permainan dimulai dengan toko tutup, pemain memesan stok dan mengatur harga, lalu menekan "Buka toko hari 1".
- Kapasitas rak MVP: 50 unit per produk (dinaikkan dari 20 di Fase 1: rak 20 selalu kosong sehingga reputasi bot Wajar jatuh ke ±1 di hari 60).
- Gudang (mulai Fase 4): 100 unit per produk, terpisah dari rak. Pesanan supplier masuk gudang dan dibatasi kapasitas rak + gudang. Saat toko buka, pemilik mengisi semua rak dari gudang; di siang hari hanya petugas stok yang mengisi ulang rak.

**Model pembeli**

- Laju kedatangan per jam: `λ = baseRate × hourCurve[jam] × dayFactor × reputationFactor`, dengan `baseRate = 6`, `dayFactor = 1,3` untuk Sabtu–Minggu (1,0 lainnya), dan `reputationFactor = 0,5 + reputasi / 100`.
- `hourCurve` = array 12 angka di `config.ts`: rendah di pagi hari, puncak pukul 11–13 dan 17–19.
- Kedatangan per tick diambil dari distribusi Poisson memakai stream RNG pembeli.
- Setiap pembeli punya daftar keinginan 1–3 produk (dipilih berbobot permintaan), sensitivitas harga `k` acak 1,5–3,0, dan kesabaran antre 3–8 menit game.
- Peluang membeli satu item: `p = clamp(1 − k × (harga / hargaAcuan − 1), 0,05, 1)`.
- Rak kosong untuk produk yang dicari menurunkan kepuasan; antre melewati batas kesabaran membuat pembeli pergi tanpa membeli.
- Reputasi (0–100, mulai 40) bergerak di akhir hari: `reputasi += (rataKepuasanHarian − 0,6) × 10`.

**Laporan harian** berisi pendapatan, HPP, biaya, laba bersih, jumlah pembeli datang / membeli / pergi kesal, produk yang sempat habis, dan perubahan reputasi.

**Progresi (Fase 5)**

| Tahap | Syarat buka | Biaya renovasi | Yang terbuka |
| --- | --- | --- | --- |
| 1. Kios | awal permainan | – | 5 produk, pemilik sebagai kasir |
| 2. Toko | omzet kumulatif Rp 40 juta dan reputasi ≥ 45 (diturunkan dari Rp 50 juta dan ≥ 50 agar bot Wajar membuka Toko di hari 8–14) | Rp 5.000.000 | area toko lebih luas, 4 produk baru dengan raknya, edit layout |
| 3. Grooming | omzet kumulatif Rp 150 juta | Rp 10.000.000 | layanan mandi dan potong bulu, peran groomer |
| 4. Penitipan | reputasi ≥ 65 | Rp 15.000.000 | kandang titipan, peran perawat, skor kesejahteraan |
| 5. Klinik | omzet kumulatif Rp 500 juta | Rp 30.000.000 | dokter hewan sewaan, layanan vaksin (versi minimal) |

- Tahap dibuka berurutan. Syarat yang terpenuhi membuka pilihan renovasi (toast dan kartu milestone); pemain lalu membayar renovasi lewat ledger dengan command `BUY_UPGRADE`.
- Renovasi dan edit layout hanya bisa dilakukan saat toko tutup (persiapan atau malam), supaya tidak ada agen yang sedang berjalan saat peta berubah.
- Produk baru di tahap Toko (harga beli / harga jual acuan / isi pak): pakan kucing basah sachet (Rp 5.000 / Rp 8.000 / 24), shampo hewan (Rp 22.000 / Rp 35.000 / 10), vitamin hewan (Rp 30.000 / Rp 45.000 / 10), kalung dan tali (Rp 25.000 / Rp 40.000 / 10). Setiap produk tetap punya satu rak. Sebelum Toko dibuka, produk ini terkunci dan tidak dicari pembeli.

Perekrutan karyawan (kasir dan stocker) terbuka sejak Fase 4 tanpa syarat tahap.

**Bursa karyawan (Fase 5)**

Merekrut menjadi keputusan ekonomi yang dipikirkan, bukan sekadar menekan tombol: setiap kandidat punya profil dengan kelebihan dan kekurangan yang terlihat di dunia, dan gaji yang mengikuti kemampuannya. Fase 4 menyiapkan dasarnya (kandidat bernama dengan kecepatan dan gaji); Fase 5 melengkapinya.

- **Mencari kandidat lewat lowongan.** Pemain memasang lowongan untuk satu peran lewat satu saluran (command `POST_JOB_AD`). Biayanya lewat ledger (`HIRING_AD`). Kandidat datang keesokan pagi dan bertahan 3 hari di daftar, lalu pergi. Daftar harian gratis dari Fase 4 menjadi saluran "Papan pengumuman".

| Saluran | Biaya | Kandidat | Kualitas atribut |
| --- | --- | --- | --- |
| Papan pengumuman di depan toko | gratis | 2 per peran, setiap malam | rendah–sedang |
| Grup WhatsApp warga | Rp 25.000 | 3 | sedang |
| Situs lowongan kerja | Rp 100.000 | 5 | sedang–tinggi |

- **Profil kandidat:**
  - Nama, umur (18–55), dan peran yang dilamar.
  - Deskripsi 1–2 kalimat, dirangkai dari template di `i18n/id.ts` menurut sifat dan pengalamannya. Yang disimpan di state hanya id sifat dan angka atribut, sehingga save tetap kecil.
  - Tiga atribut 1–5 bintang: **Kecepatan** (kecepatan jalan), **Keterampilan** (kasir: lama melayani; stocker: lama mengisi rak), dan **Stamina** (laju energi turun).
  - Pengalaman 0–10 tahun: menaikkan Keterampilan dan gaji yang diminta.
  - 1 kelebihan dan 0–1 kekurangan, ditambah gaji harian yang diminta.
- **Sifat** (data di `content/traits.ts`, efeknya berupa pengali di sistem yang sudah ada). Sifat yang bertentangan, misalnya Cekatan dan Lamban, tidak pernah muncul bersamaan.

| Sifat | Jenis | Efek |
| --- | --- | --- |
| Cekatan | kelebihan | kecepatan jalan +20% |
| Tangan cepat | kelebihan | waktu melayani atau mengisi rak −30% |
| Tahan banting | kelebihan | energi turun 30% lebih lambat |
| Ramah (kasir) | kelebihan | kepuasan pembeli yang dilayaninya +0,1 |
| Lamban | kekurangan | kecepatan jalan −20% |
| Mudah lelah | kekurangan | energi turun 50% lebih cepat |
| Jutek (kasir) | kekurangan | kepuasan pembeli yang dilayaninya −0,1 |
| Ceroboh (stocker) | kekurangan | peluang 5% satu unit rusak setiap mengisi rak; tampil sebagai "stok rusak" di laporan harian |
| Sering telat | kekurangan | peluang 20% datang 30–60 menit setelah toko buka |

- **Informasi tidak lengkap.** Kelebihan dan atribut langsung terlihat. Kekurangan tersembunyi sampai karyawan bekerja 3 hari, kecuali pemain membayar "Cek referensi" (Rp 20.000 per kandidat, command `CHECK_REFERENCE`), yang langsung membukanya. Pilihannya: kandidat murah tanpa dicek bisa berisiko.
- **Gaji yang diminta** = gaji dasar peran × (1 + bonus atribut + bonus pengalaman + bonus kelebihan − potongan kekurangan), dibulatkan ke Rp 1.000. Kandidat dengan kekurangan meminta gaji lebih rendah, jadi pilihannya: murah tapi berisiko, atau mahal tapi andal.
- **Layar "Cari karyawan":**
  - Tab per peran, saring menurut gaji maksimal dan sifat, urutkan menurut gaji, Kecepatan, Keterampilan, atau Stamina.
  - Kartu kandidat menampilkan sisa hari di daftar, dan dua kandidat bisa dibandingkan berdampingan.
  - Panel karyawan menampilkan profil yang sama, plus kekurangan yang sudah terbuka.
- **Determinisme:** kandidat, atribut, dan sifat diambil dari stream RNG `people`; efek sifat yang acak (Ceroboh, Sering telat) memakai stream `staff`.

**Event dan kesejahteraan hewan (Fase 5)**

- Mudik Lebaran: permintaan penitipan ×3 selama 7 hari sebelum tanggal Lebaran di kalender game.
- Musim hujan: kedatangan −15%, permintaan pasir kucing +20%.
- Supplier menaikkan harga: harga beli satu produk acak naik 10–25% selama 5 hari.
- Pesaing buka di dekat toko: `reputationFactor` −0,1 sampai reputasi pemain melewati ambang tertentu.
- Hewan titipan punya kebutuhan lapar, kebersihan, dan mood (0–100, turun per jam). Rata-ratanya menjadi skor kesejahteraan yang memengaruhi reputasi.

**Cerita dan chapter (Fase 6)**

Cerita membuat setiap tahap progresi terasa sebagai babak baru, bukan pengulangan loop yang sama. Cerita tidak menggantikan ekonomi: setiap adegan memberi tujuan atau pilihan yang akibatnya terlihat di laporan harian.

- **Premis:** pemain mewarisi kios petshop almarhum Om Darto, beserta utang Rp 5.000.000 kepada Bu Ratmi yang harus dicicil. Cerita berakhir saat utang lunas dan toko bertahan dari pesaing besar; sesudahnya permainan berlanjut sebagai mode bebas.
- **Tokoh tetap:** Bu Ratmi (pemberi pinjaman), Mbak Sinta (pelanggan tetap pertama, pemilik kucing Mochi), Koh Hendra (supplier), Dimas (groomer muda), drh. Laras (dokter hewan), dan Pak Bram (manajer rantai toko PetMart). Tokoh yang datang ke toko tampil sebagai agen dengan penanda di atas kepala, bukan hanya di dialog.
- **Lima chapter, satu per tahap progresi** (bagian 6, tabel Progresi). Setiap chapter punya adegan pembuka, 2–4 adegan di tengah, tujuan bertenggat, dan adegan penutup dengan kartu ringkasan.

| Chapter | Tahap | Tujuan utama | Contoh drama dan pilihan |
| --- | --- | --- | --- |
| 1. Warisan Om Darto | Kios | Bayar cicilan pertama Rp 1.000.000 ke Bu Ratmi sebelum akhir hari 7 | Mbak Sinta minta kasbon: beri (uang masuk belakangan, loyalitas naik) atau tolak |
| 2. Toko yang Ramai | Toko | Buka tahap Toko dan rekrut karyawan pertama | Koh Hendra menawarkan stok murah yang kualitasnya meragukan: terima (HPP turun, sebagian pembeli kecewa) atau tolak |
| 3. Salon Bulu | Grooming | Buka grooming bersama Dimas dan layani 20 grooming | Anjing pelanggan stres saat dimandikan: kembalikan uang (reputasi aman) atau tidak |
| 4. Mudik | Penitipan | Jaga skor kesejahteraan ≥ 70 selama musim mudik Lebaran | Hewan titipan tidak dijemput tepat waktu: rawat gratis atau tagih biaya tambahan |
| 5. PetMart Datang | Klinik | Pertahankan reputasi ≥ 60 selama 14 hari setelah PetMart buka, dan lunasi utang | Pak Bram menawarkan membeli toko: terima (akhir cerita alternatif) atau tolak |

- **Gagal tidak langsung kalah:** tenggat yang terlewat memberi konsekuensi, misalnya denda dari Bu Ratmi lewat ledger dan tenggat baru. Game over tetap hanya karena bangkrut (bagian 6).
- **Pilihan berefek terukur**, lewat sistem yang sudah ada: entri ledger (jenis `STORY`), perubahan reputasi atau loyalitas, atau pengali sementara (misalnya harga beli ×0,8 selama 5 hari) yang tampil di laporan harian.
- **Data, bukan kode:** chapter, adegan, pemicu (hari, uang, reputasi, unlock, event), pilihan, dan efeknya berupa data di `content/story.ts`. Teksnya di `i18n/story.id.ts`, dirujuk lewat id adegan dan id pilihan. State menyimpan chapter aktif, adegan yang sudah lewat, adegan yang menunggu, pilihan yang diambil, dan pengali yang masih aktif.
- **Determinisme:** pemicu dicek tiap tick di sim. Pilihan pemain adalah command `CHOOSE_STORY_OPTION { sceneId, optionId }`, sehingga replay dengan seed dan command yang sama tetap menghasilkan hash yang sama. Keacakan cerita (bila ada) memakai stream RNG `events`.
- **Alur di layar:** saat adegan muncul di tengah hari, worker menjeda kecepatan seperti saat laporan harian, lalu UI menampilkan kartu adegan (nama tokoh, potret yang digambar lewat kode, dialog pendek, pilihan). Adegan tanpa pilihan bisa dilewati dengan satu tombol. Panel "Cerita" menampilkan chapter aktif, tujuan, dan tenggatnya.
- **Keterbacaan:** dialog pendek (maksimal 3 baris per kartu, 2–3 kartu per adegan), dan pengaturan "Lewati cerita" untuk pemain yang hanya ingin mengelola toko.

## 7. Dunia hidup: agen, pathfinding, rendering

Agen berjalan di grid tile dan digerakkan oleh state machine sederhana, ditambah job system untuk karyawan. Ini cukup untuk terasa hidup dengan biaya CPU kecil.

**Peta**

- Grid 24 × 16 tile (kios awal memakai area 10 × 8), ukuran tile 32 px. Setiap tile bertipe lantai, dinding, rak, kasir, atau pintu, dengan flag `walkable`.
- Titik penting (POI): pintu, setiap rak, slot antrean kasir, kasir, gudang, area grooming, kandang.

**Pathfinding**

- A\* 4 arah pada grid, heuristik Manhattan.
- Jalur di-cache per pasangan POI (`from:to`) dan dibuat ulang hanya saat layout berubah (`layoutVersion` naik).
- Antrean berupa deret tile di depan kasir; pembeli mengisi slot kosong pertama.
- Tabrakan antar agen tidak disimulasikan (agen boleh saling tembus). Renderer cukup memberi offset visual kecil agar tidak bertumpuk.

**State machine pembeli**

&#91;embedded content: state machine pembeli · 7 state, 2 jalur keluar tanpa transaksi\]

Dua jalur keluar tanpa transaksi (pergi tanpa beli dan pergi kesal) adalah sinyal bagi pemain bahwa stok atau kasir kurang.

1. `ENTERING`: berjalan dari pintu ke rak pertama di daftar keinginan.
2. `BROWSING`: berdiri di rak 2–5 menit game, lalu memutuskan beli memakai rumus peluang di bagian 6. Rak kosong dicatat sebagai kekecewaan, lalu lanjut ke rak berikutnya.
3. Setelah semua rak dikunjungi: bila tidak membawa barang → `LEAVING_EMPTY_HANDED`; bila membawa → `QUEUING`.
4. `QUEUING`: menunggu di slot antrean. Bila waktu tunggu melewati kesabaran → `LEAVING_ANGRY` (barang dikembalikan, kepuasan 0).
5. `PAYING`: dilayani kasir selama 2–4 menit game (dinaikkan dari 1–2 di Fase 4), transaksi dicatat ke ledger. Sejak Fase 4, setiap pembeli di antrean, sesuai urutan, berjalan ke kasir yang paling cepat bisa melayaninya, dan sudah melangkah maju saat pembeli di depannya hampir selesai membayar, supaya kasir tidak menganggur selama ia berjalan.
6. `LEAVING`: berjalan ke pintu lalu dihapus dari state.

**Karyawan dan job system (Fase 4)**

- Peran: kasir, stocker, groomer, perawat. Atribut: nama (aturan di bagian 6), kecepatan jalan, gaji harian, energi 0–100.
- Kandidat (Fase 4): 3 per peran, diganti setiap malam. Kecepatan jalan 1,0–1,5 tile per menit; gaji dasar kasir Rp 80.000 dan stocker Rp 70.000 per hari, naik sampai 30% untuk yang tercepat. Maksimal 10 karyawan.
- Gaji dipotong lewat ledger setiap akhir hari, dengan nama karyawan di entri. Karyawan yang dipecat saat toko buka tetap dibayar untuk hari itu; dipecat malam hari tidak dibayar lagi.
- Pemilik selalu melayani di kasir 1 dan tidak punya energi. Satu meja kasir untuk satu kasir: pemain hanya bisa merekrut kasir sebanyak meja kasir selain meja pemilik (penolakan `NO_FREE_REGISTER`); petugas stok menunggu di gudang. Karyawan `IDLE` kembali ke posnya.
- Peta Fase 4: kasir kedua di sebelah kasir pertama, dan ruang belakang berisi gudang dan tempat istirahat. Sejak Fase 5 lantai ruang belakang adalah "lantai staf": bisa dilalui, tetapi rak tidak boleh ditaruh di sana.
- State: `IDLE → MOVING → WORKING → IDLE`. Energi turun 0,2 per menit selama memegang job; di bawah 20 karyawan masuk `BREAK` di tempat istirahat (naik 1 per menit) sampai energi 80. Kasir hanya meninggalkan kasir saat tidak ada pembeli yang sedang membayar. Energi penuh lagi setiap pagi.
- Job dibuat oleh sistem: `RESTOCK(shelf)` saat stok rak < 30% kapasitas dan gudang punya stok; `SERVE_CHECKOUT` saat ada antrean; `GROOM(pet)`; `CARE(pet)`.
- Penugasan setiap tick: job diurutkan menurut prioritas lalu umur, diberikan ke karyawan `IDLE` berperan cocok dengan jarak terpendek. Prioritas naik seiring umur job (aging) agar tidak ada job yang terabaikan.

**Mode agregat (level of detail)**

- Saat tab tersembunyi, pembeli tidak disimulasikan sebagai agen. Hasil tiap jam dihitung dari model ekspektasi: kedatangan × peluang beli × ketersediaan stok, dengan batas kapasitas layanan kasir.
- Model yang sama dipakai Fase 1 (sebelum ada agen), oleh script `simulate.ts`, dan untuk balancing.
- Syarat: selisih omzet mode agen dan mode agregat dalam 30 hari ≤ 10% pada seed yang sama.

**Rendering (PixiJS, isometrik)**

- Sim tetap memakai grid persegi; hanya renderer yang memproyeksikannya ke isometrik 2:1 (tile 64 × 32 px).
- Lantai dan rumput adalah satu lapisan statis yang di-cache. Dinding, rak, meja kasir, dan orang ada di satu lapisan yang diurutkan berdasarkan kedalaman (x + y di grid), sehingga orang di belakang rak tertutup rak.
- Dinding di sisi penonton digambar rendah (cut-away) agar isi toko tetap terlihat.
- Semua grafis digambar lewat kode dan dijadikan texture sekali saat mulai. Sprite di-pool per id agen: dibuat sekali, disembunyikan saat agen keluar, dipakai ulang.
- Animasi (jalan, diam, bekerja) dan arah hadap (sprite depan atau belakang) dipilih renderer dari field `state` dan `facing` di `RENDER_FRAME`; worker tidak tahu soal frame animasi.
- Emote di atas kepala (senang, bingung karena rak kosong, marah) berupa sprite, bukan teks DOM.
- Dunia mengisi seluruh layar; HUD, panel stok, ringkasan hari, laporan harian, dan notifikasi melayang di atasnya. Kamera membingkai toko di bagian layar yang tidak tertutup UI, sampai pemain menggeser atau zoom.
- Kamera bisa pan dan zoom dalam batas peta; resolusi mengikuti `devicePixelRatio`, maksimal 2.

## 8. Anggaran performa

Anggaran ini dicek di akhir setiap fase mulai Fase 2, dan hasilnya dicatat di `docs/perf.md` bersama tanggal dan commit.

Perangkat referensi: spesifikasi laptop yang dipakai (CPU, RAM, browser dan versinya) ditulis di bagian atas `docs/perf.md`. Setiap angka diukur dalam dua kondisi: normal, dan dengan CPU throttling 4× di Chrome DevTools.

| Metrik | Target | Cara ukur |
| --- | --- | --- |
| Frame rate, 50 agen, 1x | ≥ 58 fps rata-rata; ≥ 30 fps dengan throttle 4× | Overlay dev (rata-rata 10 detik) + Performance panel |
| Scripting main thread per frame | ≤ 4 ms rata-rata | Performance panel, rekaman 10 detik |
| Long task main thread saat bermain | 0 task > 50 ms | `PerformanceObserver` tipe `longtask` di overlay dev |
| Waktu tick worker, 50 agen | p95 ≤ 2 ms | Pesan `PERF` + `pnpm bench --agents 50` |
| Waktu tick worker, 200 agen (stress) | p95 ≤ 8 ms | `pnpm bench --agents 200` |
| Simulasi headless 365 hari, mode agregat | ≤ 2 detik | `pnpm simulate --days 365` |
| Update UI Svelte | ≤ 4 kali per detik | Counter di `bridge` |
| Ukuran `RENDER_FRAME` | 24 byte × jumlah agen + header | Test di protocol |
| Memori | heap naik ≤ 10% selama 30 menit di 4x | Memory panel, dua heap snapshot |
| Save dan load | ≤ 100 ms pada state akhir Fase 5 | `performance.measure` di `persistence` |
| Bundle JS awal (gzip) | ≤ 350 KB | `vite build` + `rollup-plugin-visualizer` |
| Lighthouse desktop | Performance ≥ 90 | Lighthouse CI di GitHub Actions (Fase 7) |

Overlay dev (tombol `` ` ``, hanya build dev) menampilkan fps, frame time, waktu tick p50/p95, jumlah agen, pesan per detik, dan jumlah long task.

Target bundle dicek pertama kali di Fase 3 setelah PixiJS masuk; bila tidak realistis, target boleh direvisi dengan alasan tertulis di `docs/perf.md`.

## 9. Roadmap dan Definition of Done

Delapan fase, sekitar 18–20 minggu dengan ritme hobi ±8 jam per minggu. Setiap fase berakhir dengan game yang tetap bisa dijalankan, dan baru dianggap selesai bila semua poin DoD terbukti (output test, angka benchmark, screenshot atau GIF).

&#91;embedded content: roadmap · 8 fase, gate di akhir tiap fase\]

Fase 2 adalah gate terpenting: bila loop ekonomi belum seru di sini, perbaiki dulu sebelum membangun agen dan rendering.

### Fase 0 — Fondasi (±1 minggu)

- [x] Inisialisasi Vite + Svelte 5 + TypeScript strict dengan pnpm; ESLint flat config, Prettier, `svelte-check`.
- [x] `tsconfig.sim.json` tanpa lib DOM; ESLint `no-restricted-imports` untuk `src/sim` dan `no-restricted-properties` untuk `Math.random`, `Date.now`, `performance.now` di `src/sim`.
- [x] Vitest, fast-check, Playwright terpasang, masing-masing dengan satu test contoh.
- [x] Worker tersambung lewat `protocol.ts` bertipe: main mengirim `PING`, worker membalas `PONG`.
- [x] GitHub Actions: lint, typecheck, test, build; deploy ke GitHub Pages dari branch `main`.
- [x] `docs/PLAN.md`, template `docs/perf.md` dan `docs/devlog.md`, serta `CLAUDE.md` ringkas.

DoD:

- `pnpm lint && pnpm typecheck && pnpm test && pnpm build` lulus di lokal dan di CI.
- Halaman ter-deploy menampilkan "PONG dari worker".
- Kode percobaan yang memakai `Math.random` di `src/sim` gagal di lint (dibuktikan, lalu dihapus).

### Fase 1 — Inti simulasi headless (±2–3 minggu)

- [x] Tipe `GameState`, RNG ber-seed dengan stream per sistem, waktu (tick → jam dan hari), ledger.
- [x] Sistem: inventory (rak + pesanan supplier), economy (biaya harian, bangkrut), customers mode agregat, reputation, laporan harian.
- [x] Command `BUY_STOCK` dan `SET_PRICE` beserta validasinya.
- [x] `hashState` dan test determinisme.
- [x] `scripts/simulate.ts` dengan bot Pasif, Wajar, Serakah, Murah (bagian 10); output CSV per hari.

DoD:

- Seed + command yang sama menghasilkan hash identik setelah 90 hari game.
- Semua invarian (bagian 10) lulus fast-check 1.000 run.
- Line coverage `src/sim` ≥ 80%.
- 365 hari headless ≤ 2 detik.
- Bot Wajar mencapai laba harian positif pertama di hari 2–5 dan tidak bangkrut selama 60 hari; bot Serakah bangkrut sebelum hari 30. (Sejak ada persiapan hari pertama, pita "laba pertama" diganti "saldo kas kembali ke modal awal di hari 5–10"; lihat bagian 10.)

### Fase 2 — Worker + UI ekonomi, sudah bisa dimainkan (±2 minggu)

- [x] `sim.worker.ts`: loop akumulator, kecepatan pause/1x/2x/4x, kirim `UI_SNAPSHOT`, `EVENTS`, `DAY_REPORT`.
- [x] `bridge`: klien worker + state rune Svelte.
- [x] Layar game baru: input nama pemilik dan nama toko dengan validasi; keduanya tampil di HUD, laporan harian, dan slot save.
- [x] UI: HUD (nama toko, uang, jam, hari, reputasi, kontrol kecepatan), panel stok dan harga, pesan ke supplier, dialog laporan harian, toast event.
- [x] Save/load: autosave tiap akhir hari, 3 slot manual, `schemaVersion` + migrasi.
- [x] Overlay dev; semua teks dari `i18n/id.ts`.

DoD:

- Playtest 15 menit tanpa bug pemblokir; 3 hal paling membosankan dicatat di devlog. (Ditunda: dilakukan pemilik proyek setelah semua fase selesai.)
- 0 long task > 50 ms di main thread selama 5 menit bermain di 4x.
- Update UI ≤ 4 kali per detik (counter).
- Test round-trip: save → load → hash state sama.
- Smoke test Playwright: mulai game, beli stok, jalankan 1 hari di 4x, laporan harian muncul.
- Milestone vertical slice: demo ter-deploy, devlog #1 terbit.

### Fase 3 — Dunia hidup: peta dan pembeli (±3 minggu)

- [x] `world/`: grid, POI, A\*, path cache dengan `layoutVersion`.
- [x] Pembeli sebagai agen dengan state machine (bagian 7); mode agregat tetap dipakai saat tab tersembunyi.
- [x] `customerName(seed, id)` untuk tooltip hover dan toast bernama.
- [x] Satu kasir default (pemilik) melayani antrean.
- [x] `RENDER_FRAME` sebagai `Float32Array` transferable, ≤ 20 Hz.
- [x] `render/`: tilemap PixiJS, pool sprite, interpolasi, kamera; bentuk placeholder dulu, lalu aset CC0 (diganti: art isometrik digambar lewat kode dan dunia layar penuh, disetujui setelah Fase 3).
- [x] Emote senang, bingung, marah.
- [x] `scripts/bench.ts`.

DoD:

- 50 agen: ≥ 58 fps normal, ≥ 30 fps dengan throttle 4×, scripting main thread ≤ 4 ms per frame.
- Waktu tick p95 ≤ 2 ms (50 agen) dan ≤ 8 ms (200 agen).
- Test 10.000 pembeli: semuanya keluar dalam ≤ 120 menit game, tidak ada agen di tile non-walkable.
- Selisih omzet mode agen vs agregat dalam 30 hari ≤ 10%.
- GIF di devlog menunjukkan pembeli pergi kesal saat rak kosong.

### Fase 4 — Karyawan dan job system (±2 minggu)

- [x] `content/names.ts` (nama depan dan belakang Indonesia) + generator nama memakai stream RNG `people`.
- [x] Rekrut dan pecat; kandidat sudah bernama; peran kasir dan stocker; gaji harian lewat ledger dengan nama karyawan di entri.
- [x] Command `RENAME_PERSON` dengan validasi panjang dan keunikan.
- [x] Job system dengan prioritas + aging; energi dan istirahat.
- [x] Gudang terpisah dari rak; restock fisik oleh stocker.
- [x] Panel karyawan (nama, peran, gaji, energi, tugas saat ini) + tooltip nama saat agen di-hover.

DoD:

- Tidak ada job menunggu > 60 menit game selama ada karyawan berperan cocok yang `IDLE` (test properti).
- Rak di bawah 30% terisi kembali ≤ 15 menit game bila gudang berisi dan stocker tersedia.
- Rata-rata panjang antrean turun ≥ 40% saat kasir kedua direkrut, pada skenario ramai dengan seed yang sama.
- Invarian nama (nomor 8 di bagian 10) lulus fast-check 1.000 run yang mencampur rekrut, pecat, dan rename; seed sama menghasilkan nama kandidat yang sama.
- Anggaran performa Fase 3 tetap terpenuhi dengan 10 karyawan + 50 pembeli.

### Fase 5 — Progresi dan konten (±3–4 minggu)

Dikirim dalam 7 PR berurutan, masing-masing di-review dan di-merge: (1) progresi, Toko, dan edit layout; (2) grooming; (3) penitipan dan kesejahteraan; (4) pelanggan tetap; (5) event; (6) bursa karyawan; (7) Klinik minimal, bot Ekspansif, balancing, dan bukti DoD.

- [ ] Sistem unlock sesuai tabel progresi (bagian 6), dengan renovasi berbayar + layar milestone.
- [ ] Edit layout: tambah dan pindah rak di grid, dengan validasi jalur pintu–kasir tetap ada.
- [ ] Grooming + groomer; penitipan + perawat + skor kesejahteraan; Klinik minimal (dokter hewan sewaan, vaksin).
- [ ] Hewan aktif yang terikat gameplay: agen kucing dan anjing dengan sprite sendiri. Pelanggan grooming datang membawa hewannya, hewan titipan bergerak di kandang sesuai kebutuhannya, dan sebagian pembeli biasa menuntun anjing saat belanja (PR grooming dan penitipan).
- [ ] Pelanggan tetap: promosi dari pembeli biasa, kunjungan rutin, loyalitas, panel "Pelanggan tetap", penanda di atas kepala.
- [ ] Event: Lebaran, musim hujan, kenaikan harga supplier, pesaing.
- [ ] Bursa karyawan: lowongan per saluran, profil kandidat (deskripsi, atribut, pengalaman, kelebihan, kekurangan, gaji), cek referensi, dan layar "Cari karyawan" dengan saring dan urut (bagian 6).
- [ ] Bot Ekspansif dan pita balancing untuk semua tahap.

DoD:

- Median 20 seed: bot Wajar membuka Toko di hari 8–14 dan Grooming di hari 20–35.
- Penempatan rak yang memutus jalur ditolak (test).
- Setiap event punya test efek dan tampil di laporan harian.
- Bot Wajar punya 8–20 pelanggan tetap di hari 60; bot Pasif kehilangan semua pelanggan tetapnya sebelum hari 30.
- Bursa karyawan: setiap sifat punya test efek; seed dan lowongan yang sama menghasilkan kandidat yang sama; kekurangan terbuka tepat di hari kerja ke-3 atau setelah cek referensi (test).
- Tidak ada kandidat dominan: median 20 seed, bot Wajar yang selalu merekrut kandidat termurah dan yang selalu merekrut kandidat terbaik berselisih saldo ≤ 15% di hari 60.
- Playtest 45 menit; temuan dicatat di devlog.

### Fase 6 — Cerita dan chapter (±3 minggu)

- [ ] `content/story.ts` dan `i18n/story.id.ts`: lima chapter, tokoh, adegan, pemicu, pilihan, dan efek (bagian 6, Cerita dan chapter).
- [ ] State cerita dan command `CHOOSE_STORY_OPTION`; efek pilihan lewat ledger, reputasi, loyalitas, dan pengali sementara; `schemaVersion` + migrasi.
- [ ] Kartu adegan (worker menjeda saat adegan muncul), potret tokoh digambar lewat kode, panel "Cerita" dengan tujuan dan tenggat, kartu ringkasan chapter.
- [ ] Tokoh cerita datang ke toko sebagai agen bernama dengan penanda.
- [ ] Mode bebas setelah chapter terakhir; pengaturan "Lewati cerita".
- [ ] Bot balancing memilih pilihan bawaan dan mengejar tujuan chapter.

Kerjakan chapter 1 dulu sampai lengkap sebagai vertical slice, playtest, lalu baru tulis chapter 2–5.

DoD:

- Kelima chapter bisa dimainkan dari awal sampai mode bebas; e2e: adegan pembuka chapter 1 → pilihan → tujuan tercapai → kartu ringkasan.
- Setiap pilihan punya test efek; seed dan command yang sama, termasuk pilihan cerita, menghasilkan hash state yang sama.
- Tenggat yang terlewat memberi konsekuensi tanpa langsung game over (test).
- Median 20 seed: bot Wajar menyelesaikan setiap chapter di dalam pita target (bagian 10).
- Playtest 60 menit; bagian yang terasa membosankan atau terlalu banyak bicara dicatat di devlog.
- Anggaran performa tetap terpenuhi: kartu adegan tidak menambah long task.

### Fase 7 — Polish dan portfolio (±2 minggu)

- [ ] Tutorial 5 langkah untuk hari pertama.
- [ ] Pengaturan: volume, kecepatan default, reduced motion.
- [ ] Aksesibilitas: semua panel bisa dioperasikan dengan keyboard; kontras teks UI memenuhi WCAG AA.
- [ ] Polish art isometrik: animasi langkah, dekorasi toko, lingkungan di luar kios (jalan, trotoar, pepohonan).
- [ ] Hewan dekorasi tanpa efek ekonomi: kucing maskot yang tidur di dekat kasir dan berkeliaran saat sepi, kucing liar dan anjing tetangga di trotoar. Kalau maskot diberi efek (mis. kepuasan pembeli), ia pindah ke Fase 5 bersama pita balancing-nya.
- [ ] Suara (opsional).
- [ ] Hilangkan 2 long task > 50 ms saat toko tutup dengan throttle CPU 4× (render kartu laporan + layout ulang; sisa dari Fase 2 dan 3, lihat `docs/perf.md`).
- [ ] README: GIF demo, diagram arsitektur, tabel angka dari `docs/perf.md`, cara menjalankan.
- [ ] Lighthouse CI.
- [ ] Studi kasus portfolio: masalah → keputusan arsitektur → angka hasil.

DoD:

- Lighthouse desktop: Performance ≥ 90, Accessibility ≥ 90.
- Semua target di bagian 8 terpenuhi dan tercatat.
- Dua orang yang belum pernah melihat game ini bisa memainkan hari pertama tanpa penjelasan.
- README dan studi kasus terbit.

## 10. Testing dan balancing

Logika game dites tanpa browser, dan keseimbangan ekonomi diukur oleh bot yang memainkan ratusan hari secara headless.

**Lapisan test**

| Jenis | Alat | Cakupan | Kapan jalan |
| --- | --- | --- | --- |
| Unit | Vitest | Setiap sistem di `src/sim` sebagai fungsi `(state, rng) → state`; coverage ≥ 80% | Setiap commit, CI |
| Properti | fast-check | Invarian di bawah, 1.000 run | Setiap commit, CI |
| Determinisme | Vitest + `hashState` | Seed + command sama → hash sama | Setiap commit, CI |
| Integrasi worker | Vitest + `@vitest/web-worker` | Protokol pesan, ukuran `RENDER_FRAME` | Setiap commit, CI |
| E2E smoke | Playwright | 1–3 alur utama | CI di branch `main` |
| Balancing | `pnpm balance` | Pita target di bawah, median 20 seed | Manual + workflow mingguan, tidak memblok CI |
| Visual | Manual | GIF per fase di devlog | Akhir fase |

**Invarian (harus selalu benar)**

1. Stok setiap produk di rak, gudang, dan pesanan selalu bilangan bulat ≥ 0.
2. Saldo = modal awal + jumlah semua entri ledger.
3. Uang selalu bilangan bulat Rupiah.
4. Setiap agen berada di tile walkable atau sedang transit di antara dua tile walkable yang bersebelahan.
5. Setiap pembeli yang masuk pasti keluar dalam ≤ 120 menit game.
6. Reputasi dan kebutuhan hewan selalu di rentang 0–100.
7. Tidak ada `NaN` atau `Infinity` di state (dicek oleh `hashState`).
8. Setiap `Person` (pemilik dan karyawan) punya nama tidak kosong yang unik di dalam perusahaan, termasuk setelah rekrut, pecat, rename, dan load save.
9. `customerName(seed, id)` selalu menghasilkan nama yang sama untuk input yang sama; jumlah pelanggan tetap ≤ 20 dan loyalitas mereka di rentang 0–100.

**Bot balancing** (`tests/balance/bots.ts`)

- Pasif: tidak pernah restock.
- Wajar: harga acuan, restock saat stok < 30%, sampai kapasitas rak (tanpa stok gudang, jadi pemilik yang mengisi rak setiap pagi). Membayar renovasi tahap berikutnya saat syaratnya terpenuhi dan uang masih tersisa Rp 2 juta, dan merekrut 1 kasir termurah setelah Toko dibuka (Fase 5). Serakah dan Murah berperilaku sama, hanya harganya berbeda.
- Serakah: harga 2× acuan.
- Murah: harga 0,8× acuan.
- Ekspansif (Fase 5): membeli upgrade secepat mungkin.

Setiap run menghasilkan CSV harian: laba, saldo, reputasi, persentase pembeli pergi kesal, dan hari unlock tiap tahap.

**Pita target (nilai awal)**

| KPI | Bot | Target |
| --- | --- | --- |
| Saldo kas kembali ke modal awal (setelah belanja stok pertama) | Wajar | hari 5–10 |
| Bangkrut | Pasif | sebelum hari 20 |
| Bangkrut | Serakah | sebelum hari 30 |
| Pembeli pergi kesal (mulai Fase 3, saat antrean memakai agen) | Wajar | 5–15% |
| Tidak ada strategi dominan | Murah vs Wajar | saldo hari 60 Murah < Wajar |
| Unlock Toko | Wajar | hari 8–14 |
| Unlock Grooming | Wajar | hari 20–35 |
| Cicilan pertama chapter 1 lunas | Wajar | sebelum akhir hari 7 di ≥ 18 dari 20 seed |
| Chapter 5 selesai (utang lunas) | Wajar | hari 90–150 |

Setiap perubahan di `content/` atau `config.ts` wajib diikuti `pnpm balance`, dan ringkasan hasilnya ditulis di pesan commit.

## 11. Konvensi kerja untuk Claude Code

Claude Code mengerjakan satu fase per branch dan berhenti setelah DoD fase itu terbukti, menunggu konfirmasi sebelum lanjut.

1. Baca `docs/PLAN.md` dan `CLAUDE.md` sebelum mulai. Kerjakan hanya fase yang diminta, di branch `phase-N-<nama>`; jangan menyentuh fitur fase berikutnya.
2. Di awal fase, pecah tugas fase menjadi todo list dan tunjukkan rencana singkat sebelum menulis kode. Tanyakan bila ada keputusan desain yang tidak tercakup dokumen ini.
3. Untuk `src/sim`, tulis atau ubah test lebih dulu, baru implementasi.
4. Sebelum commit, `pnpm lint && pnpm typecheck && pnpm test` wajib lulus. Commit kecil dengan format Conventional Commits, misalnya `feat(sim): add poisson customer arrivals`.
5. Fase selesai hanya bila setiap poin DoD punya bukti: output test, angka benchmark, URL deploy, atau screenshot/GIF. Catat angka di `docs/perf.md` dan ringkasan di `docs/devlog.md`.
6. Jangan menambah dependency di luar bagian 3 dan jangan melanggar batasan keras di bagian 2 tanpa persetujuan.
7. Angka tuning hanya di `content/` atau `config.ts`; setiap perubahannya diikuti `pnpm balance`.
8. Jangan optimasi dini: ukur dulu dengan `pnpm bench` atau profiler, optimasi, lalu catat angka sebelum dan sesudah.
9. Bila dokumen ini ternyata salah atau kurang, usulkan perubahannya dalam bentuk diff ke `docs/PLAN.md` dan tunggu persetujuan; jangan menyimpang diam-diam.

**Script pnpm standar**

| Script | Fungsi |
| --- | --- |
| `dev` | Dev server Vite |
| `build` / `preview` | Build produksi dan pratinjau |
| `lint` | ESLint + Prettier check |
| `typecheck` | `svelte-check` + `tsc -p tsconfig.sim.json` |
| `test` | Vitest (unit, properti, determinisme, integrasi) |
| `test:e2e` | Playwright smoke |
| `simulate` | `tsx scripts/simulate.ts --days N --bot <nama> --seed S` |
| `bench` | `tsx scripts/bench.ts --agents N` |
| `balance` | Semua bot × 20 seed, cek pita target |

## 12. Risiko dan mitigasi

Risiko terbesar adalah scope creep dan game yang ternyata tidak seru, jadi loop ekonomi dibuktikan dulu di Fase 2 sebelum investasi besar di dunia hidup.

| Risiko | Tanda awal | Mitigasi |
| --- | --- | --- |
| Scope creep | Fitur baru muncul sebelum DoD fase lulus | Non-goals (bagian 1); ide di luar fase masuk Parking lot |
| Game tidak seru | Playtest Fase 2 sudah bosan sebelum 15 menit | Perbaiki loop ekonomi dulu sebelum masuk Fase 3 |
| Ekonomi rusak atau ada strategi dominan | KPI keluar dari pita target | Bot + `pnpm balance` setiap kali angka berubah |
| Performa turun diam-diam | Angka di `docs/perf.md` memburuk antar fase | Ukur di akhir setiap fase; benchmark di CI (tidak memblok) |
| Simulasi tidak deterministik | Test hash gagal secara acak | Larangan `Math.random`/`Date.now` lewat lint; stream RNG per sistem |
| Aset art menghambat | Fase tertahan menunggu gambar | Art digambar lewat kode (balok isometrik, karakter sederhana); gaya visual sederhana dan konsisten |
| Save rusak setelah update | Load gagal di versi baru | `schemaVersion` + migrasi + test round-trip |
| Kehilangan motivasi | Jeda lebih dari 2 minggu | Fase kecil yang selalu bisa dimainkan; devlog publik per fase |

## 13. Cara memakai dokumen ini di Claude Code

Ekspor dokumen ini ke Markdown, simpan sebagai `docs/PLAN.md` di repo kosong, lalu jalankan Claude Code dengan prompt Fase 0 di bawah. Diagram di dokumen ini hanya pelengkap; isi teks setiap bagian sudah lengkap tanpa diagram.

**Prompt Fase 0**

```text
Kamu akan membangun game web "Juragan Petshop" sesuai docs/PLAN.md.

1. Baca seluruh docs/PLAN.md, terutama bagian 2 (batasan keras), 4 (arsitektur),
   5 (struktur folder), 9 (roadmap) dan 11 (konvensi kerja).
2. Kerjakan HANYA Fase 0. Susun todo list dari tugas Fase 0 dan tunjukkan rencanamu
   sebelum menulis kode.
3. Cek versi stabil terbaru Vite, Svelte, TypeScript, Vitest, fast-check, Playwright,
   dan idb-keyval sebelum memasang. Jangan pasang PixiJS dulu (masuk Fase 3).
4. Buat CLAUDE.md di root berisi ringkasan batasan keras, aturan dependensi folder,
   dan daftar script pnpm dari PLAN.
5. Setelah selesai, tunjukkan bukti setiap poin DoD Fase 0 (output perintah, URL deploy),
   lalu berhenti dan tunggu konfirmasiku sebelum Fase 1.

Jika ada keputusan yang tidak tercakup PLAN, tanyakan dulu.
```

**Prompt fase berikutnya** (ganti `N` dan nama fase)

```text
Lanjut Fase N sesuai docs/PLAN.md. Buat branch phase-N-<nama>, susun todo dari tugas
Fase N dan tunjukkan rencanamu dulu. Untuk src/sim pakai test-first. Tutup fase dengan
bukti setiap poin DoD, perbarui docs/perf.md dan docs/devlog.md, lalu berhenti dan
tunggu konfirmasiku.
```

**Prompt review akhir fase** (dijalankan di sesi baru agar penilaiannya segar)

```text
Review branch phase-N-<nama> terhadap docs/PLAN.md: cek setiap poin DoD Fase N dan
batasan keras di bagian 2. Jalankan lint, typecheck, test, dan bench. Laporkan poin
yang belum terbukti atau melanggar aturan, tanpa mengubah kode.
```

## 14. Parking lot

Ide berikut sengaja ditunda sampai Fase 7 selesai; masing-masing harus lolos filter pilar desain sebelum masuk roadmap baru.

- Cabang kedua dan manajemen beberapa toko.
- Rust/WebAssembly untuk hot path yang terbukti lambat lewat profiler (misalnya pathfinding massal atau simulasi multi-cabang).
- Offline progress: menghitung hasil saat game ditutup memakai mode agregat, dengan batas maksimal.
- Cuaca visual dan kalender event yang lebih kaya.
- Layout mobile dan kontrol sentuh.
- PWA agar bisa dipasang dan dimainkan offline.
- Mode sandbox dan achievement.
- Ulasan pelanggan berupa teks pendek yang dihasilkan dari kepuasan.
- Bursa karyawan lanjutan: tawar gaji saat rekrut, shift paruh waktu (pagi atau sore, gaji ±55%), pengalaman yang bertambah selama bekerja beserta permintaan naik gaji, dan moral karyawan.
- Lokalisasi bahasa Inggris (struktur `i18n/` sudah disiapkan).
- Enkripsi save data: file save dienkripsi dengan Web Crypto (AES-GCM, bawaan browser, tanpa dependency baru) sebelum disimpan ke IndexedDB, didekripsi di worker saat dimuat. Kuncinya ikut di bundle, jadi tujuannya mencegah edit iseng dan mendeteksi save yang rusak atau diubah, bukan keamanan sungguhan. Perlu `schemaVersion` baru dengan migrasi dari save JSON biasa, dan Save Editor dev harus ikut bisa mendekripsi dan mengenkripsi ulang.
- Sistem anti-cheat. Game ini offline tanpa server, jadi anti-cheat di klien hanya bisa mendeteksi dan mempersulit, tidak bisa mencegah sepenuhnya. Isinya:
  - Cek invarian saat load: uang = modal awal + ledger, stok bulat ≥ 0, reputasi 0–100, harga dalam rentang (invarian §10). Save yang gagal ditandai "dimodifikasi", bukan ditolak.
  - Log command per save. Karena sim deterministik, seed + log command bisa diputar ulang di worker dan hash-nya dibandingkan dengan state yang tersimpan.
  - Dipasangkan dengan enkripsi save (integritas AES-GCM) dan alat dev yang tidak ikut build production.
  - Baru sepadan kalau ada fitur kompetitif seperti leaderboard atau achievement. Verifikasi yang benar-benar aman butuh server yang memutar ulang log command.
