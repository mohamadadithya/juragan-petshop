# Kontrak prompt sprite

Kontrak ini mengikat semua aset gambar yang digenerate AI (misalnya Gemini) supaya cocok dengan gaya game. Setiap prompt dimulai dengan **blok kontrak** (bagian 2), lalu diikuti **satu** blok pack (bagian 4). Satu pack per generate: kalau semua digabung, ukuran dan gaya antar-sprite cenderung tidak konsisten.

Sumber kebenaran warna dan ukuran adalah kode renderer. Kalau kode berubah, perbarui tabel di bagian 3 dan blok prompt yang memakainya.

- `src/render/iso.ts`: ukuran petak, warna garis (`INK`), aturan bayangan (`shades`).
- `src/render/textures.ts`: warna kulit, rambut, celana, baju, seragam, hewan, dan produk.
- `src/render/scenery.ts`: warna lantai, dinding, rak, meja kasir, peti, meja grooming, bangku.

## 1. Aturan tetap

| Aturan         | Nilai                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------ |
| Proyeksi       | Isometrik 2:1, satu petak lantai = belah ketupat 64×32 px                                        |
| Gaya           | Vektor datar, proporsi chibi, tanpa gradien, tekstur, atau noise                                 |
| Bayangan balok | Sisi atas = warna dasar, sisi kiri 18% lebih gelap, sisi kanan 34% lebih gelap                   |
| Garis tepi     | Tipis, `#2D2A26` dengan opasitas sekitar 35%                                                     |
| Grid sheet     | Sel persegi sama besar 128×128 px, satu sprite per sel, tidak melewati batas sel                 |
| Titik jangkar  | Kaki atau alas sprite menyentuh tengah bawah sel                                                 |
| Skala          | Sama di semua sel dan semua pack (orang ±40 px, hewan ±18 px, ikon produk 16–20 px)              |
| Background     | Magenta polos `#FF00FF`, tanpa bayangan, lantai, atau pemandangan (Gemini tidak bisa transparan) |
| Larangan       | Tanpa teks, label, angka, atau watermark                                                         |

## 2. Blok kontrak (tempel di awal setiap prompt)

```
Sprite sheet for a cozy 2D isometric management game about a small Indonesian neighborhood pet shop.
Style: clean flat vector art, cute chibi proportions, no gradients, no textures, no noise.
Isometric projection 2:1 (one floor tile is a 64x32 px diamond).
Every solid object uses 3-tone block shading: top face = base color, left face 18% darker, right face 34% darker.
Thin soft outline in #2D2A26 at about 35% opacity. Warm, friendly, readable at small size.
Layout: a strict grid of equal square cells (128x128 px each), one sprite per cell, centered, feet or base touching the bottom center of the cell, same scale in every cell, nothing crossing cell borders.
Background: solid flat magenta #FF00FF everywhere (no shadows on the background, no floor, no scenery).
No text, no labels, no numbers, no watermark.
```

## 3. Palet

| Token           | Warna                                                            | Dipakai untuk    |
| --------------- | ---------------------------------------------------------------- | ---------------- |
| `ink`           | `#2D2A26`                                                        | garis tepi, mata |
| `skin`          | `#F1C7A1`                                                        | kulit            |
| `cheeks`        | `#E89A8A`                                                        | pipi             |
| `hair`          | `#3B2F2A`                                                        | rambut           |
| `pants`         | `#4A4F63`                                                        | celana           |
| `owner`         | baju `#FAF4EA`, celemek `#E8833A`                                | pemilik          |
| `cashier`       | baju `#FAF4EA`, celemek `#2F7F75`                                | kasir            |
| `stocker`       | baju `#4D6A9C`, celemek `#F2C14E`                                | petugas stok     |
| `groomer`       | baju `#FAF4EA`, celemek `#D45D8C`                                | groomer          |
| `shirts`        | `#3F8F85`, `#E0874B`, `#6C8ED4`, `#D9677E`, `#8FB35A`, `#A678C8` | baju pembeli     |
| `cat`           | bulu `#E39A4F`, telinga dan ekor `#C77A35`                       | kucing           |
| `dog`           | bulu `#C9A27A`, telinga `#7A5A3C`                                | anjing           |
| `foam`          | putih, kilau `#CFE9F5`                                           | busa grooming    |
| `floor`         | `#F3E7D3`                                                        | lantai toko      |
| `wall`          | `#B79A7A`                                                        | dinding          |
| `shelf`         | `#8A6A4A`                                                        | rak              |
| `counter`       | `#6F5843`                                                        | meja kasir       |
| `crates`        | `#C89B5F`                                                        | peti gudang      |
| `groomingTable` | `#9FB7C9`                                                        | meja grooming    |
| `bench`         | `#B08A5E`                                                        | bangku tunggu    |
| `door`          | `#A7D8D0`                                                        | keset pintu      |
| `grass`         | `#9CC58A`                                                        | rumput           |

## 4. Blok pack

### 4.1 Karakter

```
Characters, about 40 px tall (a bit taller than half a tile width). Round head, rounded rectangle torso, short legs, skin #F1C7A1, rosy cheeks #E89A8A, dark brown hair #3B2F2A, pants #4A4F63. Women have long hair falling behind the shoulders. Small oval soft shadow under the feet.
Rows (each row: male front, male back, female front, female back, then walking frames front-left and front-right):
1. Shop owner: cream shirt #FAF4EA, orange apron #E8833A.
2. Cashier: cream shirt #FAF4EA, teal apron #2F7F75.
3. Stock clerk: blue shirt #4D6A9C, yellow apron #F2C14E.
4. Groomer: cream shirt #FAF4EA, pink apron #D45D8C, holding a small brush.
5. Customers in casual shirts, one per cell: #3F8F85, #E0874B, #6C8ED4, #D9677E, #8FB35A, #A678C8.
Extra row of face expressions on the same head: neutral, happy, confused, angry.
```

### 4.2 Hewan

```
Small pets, about 18 px tall, simple and cute, same outline and flat style.
Cat: orange fur #E39A4F, darker ears and tail #C77A35, pointed ears, tail up.
Dog: tan fur #C9A27A, floppy brown ears #7A5A3C.
For each animal, one row: sitting facing viewer, sitting back view, walking left, walking right, lying down, wet and covered in white soap foam bubbles (light blue highlight #CFE9F5), freshly groomed with a small sparkle, sleeping curled up.
```

### 4.3 Furnitur dan properti

```
Isometric props, each sitting exactly on one 64x32 floor diamond:
wooden store shelf (#8A6A4A) empty and full, cashier counter (#6F5843) with a small cash register, stacked warehouse crates (#C89B5F), grooming table with steel-blue top (#9FB7C9), short wooden waiting bench (#B08A5E), pet bathing tub, small pet cage for boarding, potted plant, shop door with a teal mat (#A7D8D0), floor tile cream (#F3E7D3), wall block (#B79A7A) tall back wall and low front wall, grass tile (#9CC58A).
```

### 4.4 Ikon produk

```
Tiny product icons, flat, readable at 20 px: bag of dry cat food (orange #E0873A), cat litter tub (light blue #7FB0CF), pet snack pack (pink #D16B8A), bag of dry dog food (brown #B07A45), pet toy ball with bone (green #72B356), wet cat food can (purple #8E6CC4), pet shampoo bottle (teal #4FB3B0), vitamin jar with white lid and cross (yellow #E2B33C), coiled collar with gold buckle (red #D2553F).
```

## 5. Cek hasil sebelum dipakai

- [ ] Background magenta polos di seluruh gambar, tanpa bayangan atau lantai.
- [ ] Grid rata: semua sel sama besar dan tidak ada sprite yang melewati batas sel.
- [ ] Kaki atau alas tiap sprite ada di tengah bawah sel.
- [ ] Skala sama dengan pack lain (bandingkan tinggi orang, hewan, dan rak).
- [ ] Warna cocok dengan palet di bagian 3, terutama seragam per peran.
- [ ] Sudut isometrik 2:1 dan arah bayangan balok sama (kiri lebih terang dari kanan).
- [ ] Tidak ada teks, angka, atau watermark.

Hasil yang lolos disimpan sebagai `assets/sprites/<pack>.png` (`characters`, `pets`, `props`, `products`), lengkap dengan catatan urutan sel. Game belum memuat file gambar: sprite sekarang digambar langsung lewat kode di `src/render/textures.ts` dan `scenery.ts`, jadi memakai sprite ini butuh perubahan renderer tersendiri.
