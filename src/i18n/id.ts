import type { NameField, ProductId, RejectionReason, RenderAgent } from '../sim';
import type { SaveSlot, Speed } from '../worker/protocol';

// All player-facing text lives here (PLAN section 2).
export const id = {
  appTitle: 'Juragan Petshop',
  tagline: 'Bangun petshop dari kios kecil jadi usaha besar.',
  devlog: 'Devlog & kode sumber',

  menu: {
    newGame: 'Game baru',
    start: 'Buka toko',
    continueTitle: 'Lanjutkan permainan',
    load: 'Muat',
    emptySlot: 'Kosong',
    slotDetail: (day: number, money: string) => `Hari ${day} · ${money}`,
  },

  nameFields: { ownerName: 'Nama pemilik', shopName: 'Nama toko' } satisfies Record<
    NameField,
    string
  >,
  nameRule: (field: string, min: number, max: number) => `${field} harus ${min}–${max} karakter.`,

  slots: {
    autosave: 'Simpan otomatis',
    'slot-1': 'Slot 1',
    'slot-2': 'Slot 2',
    'slot-3': 'Slot 3',
  } satisfies Record<SaveSlot, string>,

  weekdays: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'],

  hud: {
    owner: (name: string) => `Pemilik: ${name}`,
    day: (day: number, weekday: string) => `Hari ${day} · ${weekday}`,
    money: 'Uang',
    reputation: 'Reputasi',
    speedLabel: 'Kecepatan',
    closed: 'Tutup',
    stock: 'Stok',
    save: 'Simpan',
    menu: 'Menu',
  },

  /** System emoji shown next to HUD labels; decorative, so hidden from screen readers. */
  hudIcons: {
    shop: '🐾',
    day: '📅',
    money: '💰',
    reputation: '⭐',
    stock: '📦',
    save: '💾',
    menu: '☰',
  },

  speeds: { 0: 'Jeda', 1: '1x', 2: '2x', 4: '4x' } satisfies Record<Speed, string>,
  speedIcons: { 0: '⏸️', 1: '▶️', 2: '⏩', 4: '⏭️' } satisfies Record<Speed, string>,

  products: {
    'cat-dry-food-1kg': 'Pakan kucing kering 1 kg',
    'cat-litter-10l': 'Pasir kucing 10 L',
    'pet-snack': 'Snack hewan',
    'dog-dry-food-1kg': 'Pakan anjing kering 1 kg',
    'pet-toy': 'Mainan hewan',
  } satisfies Record<ProductId, string>,

  stock: {
    title: 'Stok & harga',
    shelf: 'Rak',
    incoming: (units: number) => `+${units} tiba pagi`,
    price: 'Harga jual',
    reference: (price: string) => `acuan ${price}`,
    margin: (amount: string) => `untung ${amount}/unit`,
    setPrice: 'Ubah',
    packs: 'Pak',
    packSize: (units: number) => `isi ${units}`,
    order: (cost: string) => `Pesan · ${cost}`,
    cannotOrder: 'Rak penuh atau uang kurang',
  },

  today: {
    title: 'Hari ini',
    revenue: 'Pendapatan',
    arrived: 'Pembeli datang',
    bought: 'Membeli',
    leftAngry: 'Pergi kesal',
    hint: 'Pesanan tiba pagi berikutnya. Pesan sebelum rak kosong.',
  },

  closedShop: {
    preparingTitle: 'Persiapan hari pertama',
    preparingBody:
      'Toko belum buka. Pesan stok dan atur harga dulu: pesanan yang dibuat sekarang sudah ada di rak saat toko buka.',
    nightTitle: 'Toko tutup',
    nightBody: 'Pesanan yang dibuat sekarang sudah ada di rak saat toko buka.',
  },

  report: {
    title: (day: number) => `Laporan hari ${day}`,
    revenue: 'Pendapatan',
    costOfGoods: 'Harga pokok (HPP)',
    operatingCosts: 'Sewa & operasional',
    netProfit: 'Laba bersih',
    customers: (arrived: number, bought: number, leftAngry: number) =>
      `${arrived} pembeli datang, ${bought} membeli, ${leftAngry} pergi kesal`,
    stockedOut: 'Sempat habis',
    nothingStockedOut: 'Tidak ada',
    reputation: 'Reputasi',
    nightHint: 'Toko tutup. Pesanan yang dibuat sekarang tiba saat toko buka.',
    openNextDay: (day: number) => `Buka toko hari ${day}`,
  },

  notices: {
    stockOut: (product: string) => `${product} habis di rak`,
    leftAngry: (names: readonly string[]) =>
      names.length === 1
        ? `${names[0]} pergi kesal karena antre terlalu lama`
        : `${names.length} pembeli pergi kesal karena antre terlalu lama`,
    bankrupt: 'Toko bangkrut',
    saved: (slot: string) => `Tersimpan di ${slot}`,
    saveFailed: 'Gagal menyimpan permainan',
    loadFailed: 'Save tidak bisa dimuat',
    worldFailed: 'Dunia toko tidak bisa ditampilkan di browser ini. Panel stok tetap bisa dipakai.',
    simulationFailed: 'Simulasi berhenti karena kesalahan. Muat simpanan terakhir dari menu.',
    dismiss: 'Tutup',
  },

  rejections: {
    GAME_OVER: 'Permainan sudah berakhir',
    UNKNOWN_COMMAND: 'Perintah tidak dikenal',
    UNKNOWN_PRODUCT: 'Produk tidak dikenal',
    INVALID_QUANTITY: 'Jumlah pesanan tidak valid',
    SHELF_FULL: 'Rak tidak cukup untuk pesanan ini',
    INSUFFICIENT_FUNDS: 'Uang tidak cukup',
    INVALID_PRICE: 'Harga tidak valid',
    INVALID_MODE: 'Mode simulasi tidak valid',
  } satisfies Record<RejectionReason, string>,

  world: {
    label: 'Dunia toko: pembeli dan pemilik bergerak di kios',
    owner: 'Pemilik',
    /** Short product names on the signs in front of the shelves. */
    shelfNames: {
      'cat-dry-food-1kg': 'Pakan kucing',
      'cat-litter-10l': 'Pasir kucing',
      'pet-snack': 'Snack hewan',
      'dog-dry-food-1kg': 'Pakan anjing',
      'pet-toy': 'Mainan',
    } satisfies Record<ProductId, string>,
    shelfStock: (units: number, capacity: number) => `${units}/${capacity}`,
    items: (count: number) => `${count} barang di keranjang`,
    states: {
      IDLE: 'Menunggu pembeli',
      WORKING: 'Melayani pembeli',
      ENTERING: 'Mencari barang',
      BROWSING: 'Melihat rak',
      QUEUING: 'Mengantre',
      PAYING: 'Membayar',
      LEAVING: 'Pulang dengan belanjaan',
      LEAVING_EMPTY_HANDED: 'Pulang tanpa belanja',
      LEAVING_ANGRY: 'Pergi kesal',
    } satisfies Record<RenderAgent['state'], string>,
  },

  saveDialog: { title: 'Simpan permainan', cancel: 'Batal', save: 'Simpan di sini' },

  bankrupt: {
    title: 'Toko bangkrut',
    body: 'Saldo di bawah nol tiga hari berturut-turut.',
    backToMenu: 'Kembali ke menu',
  },
} as const;
