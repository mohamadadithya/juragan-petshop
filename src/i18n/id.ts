import type {
  Gender,
  NameField,
  ProductId,
  RejectionReason,
  RenderAgent,
  ServiceId,
  StageId,
  StaffRole,
  StaffState,
} from '../sim';
import type { SaveSlot, Speed } from '../worker/protocol';

// All player-facing text lives here (PLAN section 2).

const staffStates = {
  IDLE: 'Menunggu tugas',
  MOVING: 'Menuju tugas',
  WORKING: 'Bekerja',
  BREAK: 'Istirahat',
} satisfies Record<StaffState, string>;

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
  ownerGender: {
    label: 'Pemilik',
    options: { male: 'Bapak', female: 'Ibu' } satisfies Record<Gender, string>,
  },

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
    staff: 'Karyawan',
    business: 'Usaha',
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
    staff: '👥',
    business: '🏪',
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
    'wet-cat-food': 'Pakan kucing basah sachet',
    'pet-shampoo': 'Shampo hewan',
    'pet-vitamins': 'Vitamin hewan',
    'collar-leash': 'Kalung & tali',
  } satisfies Record<ProductId, string>,

  stages: { kiosk: 'Kios', shop: 'Toko', grooming: 'Grooming' } satisfies Record<StageId, string>,

  business: {
    title: 'Usaha',
    stage: (stage: string) => `Tahap: ${stage}`,
    next: (stage: string) => `Berikutnya: ${stage}`,
    opens: {
      kiosk: '',
      shop: 'Area toko lebih luas, 4 produk baru dengan raknya, dan rak bisa diatur ulang.',
      grooming:
        'Ruang grooming dengan 2 meja: layanan mandi dan potong bulu, dan bisa merekrut groomer.',
    } satisfies Record<StageId, string>,
    revenue: 'Omzet kumulatif',
    reputation: 'Reputasi',
    renovate: (cost: string) => `Renovasi · ${cost}`,
    notReady: 'Syarat belum terpenuhi',
    onlyClosed: 'Renovasi dan atur rak hanya saat toko tutup',
    notEnoughMoney: 'Uang belum cukup',
    allOpen: 'Semua tahap sudah terbuka.',
    layoutTitle: 'Atur rak',
    editLayout: 'Atur rak',
    doneEditing: 'Selesai',
    pickShelf: 'Klik rak yang mau dipindah.',
    pickTile: (product: string) => `Klik petak lantai kosong untuk rak ${product}.`,
  },

  milestones: {
    kiosk: { title: '', body: '' },
    shop: {
      title: 'Toko dibuka!',
      body: 'Ada 4 produk baru dengan raknya. Pesan stoknya, dan atur letak rak dari panel Usaha saat toko tutup.',
    },
    grooming: {
      title: 'Ruang grooming dibuka!',
      body: 'Pelanggan mulai membawa kucing dan anjingnya. Rekrut groomer dulu: tanpa groomer, mereka pulang kesal.',
    },
  } satisfies Record<StageId, { title: string; body: string }>,
  continue: 'Lanjut',

  services: {
    title: 'Layanan grooming',
    names: { bath: 'Mandi', haircut: 'Potong bulu' } satisfies Record<ServiceId, string>,
    minutes: (minutes: number) => `${minutes} menit`,
  },

  stock: {
    title: 'Stok & harga',
    shelf: 'Rak',
    warehouse: 'Gudang',
    incoming: (units: number) => `+${units} tiba pagi`,
    price: 'Harga jual',
    reference: (price: string) => `acuan ${price}`,
    margin: (amount: string) => `untung ${amount}/unit`,
    setPrice: 'Ubah',
    packs: 'Pak',
    packSize: (units: number) => `isi ${units}`,
    order: (cost: string) => `Pesan · ${cost}`,
    cannotOrder: 'Rak dan gudang penuh, atau uang kurang',
  },

  staff: {
    title: 'Karyawan',
    count: (count: number, max: number) => `${count}/${max} orang`,
    empty: 'Belum ada karyawan. Pemilik melayani kasir dan mengisi rak setiap pagi.',
    roles: {
      cashier: 'Kasir',
      stocker: 'Petugas stok',
      groomer: 'Groomer',
    } satisfies Record<StaffRole, string>,
    roleHints: {
      cashier: 'Membuka kasir kedua saat ada antrean.',
      stocker: 'Mengisi rak dari gudang saat rak tinggal sedikit.',
      groomer: 'Memandikan dan merapikan bulu hewan di meja grooming.',
    } satisfies Record<StaffRole, string>,
    wage: (amount: string) => `${amount}/hari`,
    speed: (tilesPerMinute: number) =>
      `Langkah ${tilesPerMinute.toLocaleString('id-ID', { maximumFractionDigits: 2 })} petak/menit`,
    energy: 'Energi',
    states: staffStates,
    restocking: (product: string) => `Mengisi rak ${product}`,
    serving: (register: number) => `Menjaga kasir ${register + 1}`,
    grooming: (table: number) => `Menggrooming di meja ${table + 1}`,
    rename: 'Ganti nama',
    renameLabel: (name: string) => `Nama baru untuk ${name}`,
    saveName: 'Simpan',
    cancel: 'Batal',
    fire: 'Pecat',
    confirmFire: 'Yakin pecat?',
    fireHint: 'Dipecat saat toko buka: gaji hari ini tetap dibayar.',
    candidatesTitle: 'Pelamar',
    candidatesHint: 'Daftar pelamar diganti setiap malam. Gaji dipotong setiap akhir hari.',
    noCandidates: 'Tidak ada pelamar lagi hari ini.',
    hire: 'Rekrut',
  },

  today: {
    title: 'Hari ini',
    revenue: 'Pendapatan',
    arrived: 'Pembeli datang',
    bought: 'Membeli',
    leftAngry: 'Pergi kesal',
    groomed: 'Hewan digrooming',
    groomingLeftAngry: 'Pelanggan grooming kesal',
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
    wages: 'Gaji karyawan',
    wageLine: (name: string) => `Gaji — ${name}`,
    netProfit: 'Laba bersih',
    customers: (arrived: number, bought: number, leftAngry: number) =>
      `${arrived} pembeli datang, ${bought} membeli, ${leftAngry} pergi kesal`,
    grooming: (arrived: number, groomed: number, leftAngry: number) =>
      `Grooming: ${arrived} pelanggan datang, ${groomed} hewan selesai, ${leftAngry} pulang kesal`,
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
    stageAvailable: (stage: string) =>
      `Renovasi ke ${stage} sudah bisa: buka panel Usaha saat toko tutup`,
  },

  rejections: {
    GAME_OVER: 'Permainan sudah berakhir',
    UNKNOWN_COMMAND: 'Perintah tidak dikenal',
    UNKNOWN_PRODUCT: 'Produk tidak dikenal',
    INVALID_QUANTITY: 'Jumlah pesanan tidak valid',
    STORAGE_FULL: 'Rak dan gudang tidak cukup untuk pesanan ini',
    INSUFFICIENT_FUNDS: 'Uang tidak cukup',
    INVALID_PRICE: 'Harga tidak valid',
    INVALID_MODE: 'Mode simulasi tidak valid',
    UNKNOWN_CANDIDATE: 'Pelamar itu sudah tidak ada',
    STAFF_FULL: 'Karyawan sudah penuh',
    UNKNOWN_PERSON: 'Orang itu tidak ada di toko',
    CANNOT_FIRE_OWNER: 'Pemilik tidak bisa dipecat',
    INVALID_NAME: 'Nama harus 2–24 karakter',
    NAME_TAKEN: 'Nama itu sudah dipakai',
    NO_FREE_REGISTER: 'Semua meja kasir sudah ada kasirnya',
    NO_FREE_TABLE: 'Semua meja grooming sudah ada groomernya',
    PRODUCT_LOCKED: 'Produk ini terbuka di tahap berikutnya',
    MAX_STAGE: 'Semua tahap sudah terbuka',
    REQUIREMENTS_NOT_MET: 'Syarat renovasi belum terpenuhi',
    SHOP_OPEN: 'Hanya bisa saat toko tutup',
    LAYOUT_LOCKED: 'Rak bisa diatur mulai tahap Toko',
    INVALID_TILE: 'Rak hanya bisa ditaruh di petak lantai kosong',
    PATH_BLOCKED: 'Rak di situ menghalangi jalan pembeli atau karyawan',
    UNKNOWN_SERVICE: 'Layanan tidak dikenal',
    SERVICE_LOCKED: 'Layanan grooming belum dibuka',
  } satisfies Record<RejectionReason, string>,

  world: {
    label: 'Dunia toko: pembeli, pemilik, dan karyawan bergerak di kios',
    owner: 'Pemilik',
    /** Short product names on the signs in front of the shelves. */
    shelfNames: {
      'cat-dry-food-1kg': 'Pakan kucing',
      'cat-litter-10l': 'Pasir kucing',
      'pet-snack': 'Snack hewan',
      'dog-dry-food-1kg': 'Pakan anjing',
      'pet-toy': 'Mainan',
      'wet-cat-food': 'Pakan basah',
      'pet-shampoo': 'Shampo',
      'pet-vitamins': 'Vitamin',
      'collar-leash': 'Kalung',
    } satisfies Record<ProductId, string>,
    shelfStock: (units: number, capacity: number) => `${units}/${capacity}`,
    items: (count: number) => `${count} barang di keranjang`,
    /** Rises above a customer's head when they pay. */
    income: (amount: string) => `+${amount}`,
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
      MOVING: staffStates.MOVING,
      BREAK: staffStates.BREAK,
    } satisfies Record<RenderAgent['state'], string>,
  },

  saveDialog: { title: 'Simpan permainan', cancel: 'Batal', save: 'Simpan di sini' },

  bankrupt: {
    title: 'Toko bangkrut',
    body: 'Saldo di bawah nol tiga hari berturut-turut.',
    backToMenu: 'Kembali ke menu',
  },
} as const;
