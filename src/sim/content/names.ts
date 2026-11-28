import { hash32, intInRange, nextFloat, type RngState } from '../core/rng';

/** Picks the salutation (Pak or Bu) and the sprite. */
export const GENDERS = ['female', 'male'] as const;
export type Gender = (typeof GENDERS)[number];

// Indonesian names (PLAN section 6), per gender, from the id_ID locale of Faker
// (https://github.com/faker-js/faker, MIT license, see names.LICENSE.txt). Copied in as data, so
// the sim imports no package; names over 10 letters are left out so a full name with an
// initial stays within the 24-character name rule. A few clearly female names in Faker's male
// list (Olga, Dariati, Darsirah, Daryani, Martani) are left out.
export const FIRST_NAMES: Record<Gender, readonly string[]> = {
  female: (
    'Agnes Agustina Aisyah Ajeng Alika Almira Amalia Amelia Ami Ana Anastasia Anggun Ani ' +
    'Anita Aulia Aurora Ayu Azalea Belinda Bella Betania Calista Carla Chelsea Ciaobella Cici ' +
    'Cindy Cinta Cinthia Citra Clara Cornelia Dalima Devi Dewi Diah Dian Diana Dina Dinda ' +
    'Ditya Dyah Eli Elisa Ella Ellis Elma Elvina Endah Eva Faizah Fara Farah Farhunnisa ' +
    'Fathonah Febi Febriana Febrina Fitri Fitria Fitriani Gabriella Gadis Ganesha Gasti ' +
    'Gawati Genta Ghaliyati Gilda Gina Hafshah Halima Hamima Hana Hani Hasna Hesti Hilda ' +
    'Humaira Icha Ida Ifa Ika Ilsa Ina Indah Indira Intan Ira Irawati Iriana Irma Jamalia ' +
    'Jane Janet Jasmin Jelita Jessica Juli Julia Kamaria Kamila Kani Kania Karen Karimah ' +
    'Kartika Kasiyah Kayla Keisha Kezia Kiandra Kirana Laila Laksita Lala Lalita Laras Latika ' +
    'Lestari Lidya Lili Linda Lintang Maida Maimunah Mala Malika Maria Maya Melani Melinda ' +
    'Michelle Mila Mutia Nabila Nada Nadia Nadine Najwa Natalia Naura Nilam Nimas Nova Novi ' +
    'Noviana Novita Nur Nurul Oliva Olivia Oni Ophelia Padma Padmi Paramita Paris Patricia ' +
    'Paulin Pia Pratiwi Prita Puji Puput Puspa Puspita Puti Putri Qori Queen Rachel Rahayu ' +
    'Rahmawati Rahmi Raina Raisa Ratih Ratna Restu Retno Ria Rika Rina Rini Rita Rosa ' +
    'Rosalina Sabrina Sadina Safina Safira Sakura Salimah Salsabila Salwa Samiah Sarah Sari ' +
    'Sartika Sasha Septi Shakila Shania Sherly Silvia Sintia Siska Siti Suci Syahrini Talia ' +
    'Tami Tania Tantri Tari Tiara Tina Tira Titi Titin Tsabita Uchita Uli Ulva Ulya Umi ' +
    'Unjani Usyi Vanesa Vania Vanya Vera Vicky Victoria Violet Vivi Wani Widya Winda Wirda ' +
    'Wulan Wulandari Yance Yani Yessi Yulia Yuliana Yuni Yunita Zaenab Zahra Zalindra Zamira ' +
    'Zelaya Zelda Zizi Zulaikha Zulfa'
  ).split(' '),
  male: (
    'Abyasa Adhiarja Adiarja Adika Adikara Adinata Aditya Agus Ajiman Ajimat Ajimin Ajiono ' +
    'Akarsana Alambana Among Anggabaya Anom Argono Aris Arsipatra Arta Artanto Artawan ' +
    'Asirwada Asirwanda Aslijan Asmadi Asman Asmianto Asmuni Aswani Atma Atmaja Bagas Bagiya ' +
    'Bagus Bagya Bahuraksa Bahuwarna Bahuwirya Bajragin Bakda Bakiadi Bakianto Bakidin ' +
    'Bakijan Bakiman Bakiono Bakti Baktiadi Baktianto Baktiono Bala Balamantri Balangga ' +
    'Balapati Balidin Balijan Bambang Banara Banawa Banawi Bancar Budi Cagak Cager Cahya ' +
    'Cahyadi Cahyanto Cahyo Cahyono Caket Cakrabuana Cakrajiya Cakrawala Candra Capa Caraka ' +
    'Carub Catur Caturangga Cawisadi Cawisono Cawuk Cayadi Cecep Cemani Cemeti Cemplunk ' +
    'Cengkal Cengkir Chandra Dacin Dadap Dadi Dagel Daliman Dalimin Daliono Damar Damu Danang ' +
    'Daniswara Danu Danuja Darijan Darimin Darmaji Darman Darmana Darmanto ' +
    'Dartono Daru Daruna Dasa Digdaya Dimas Dimaz Dipa Dirja Dodo Dono Drajat Edi ' +
    'Edison Edward Ega Eja Eko Elon Eluh Elvin Eman Emas Embuh Emil Emin Emong Empluk Endra ' +
    'Enteng Erik Estiawan Estiono Gada Gadang Gading Gaduh Gaiman Galak Galang Galar Galih ' +
    'Galiono Galuh Galur Gaman Gamani Gamanto Gambira Gamblang Ganda Gandewa Gandi Ganep ' +
    'Gangsa Gangsar Ganjaran Gantar Gara Garan Garang Garda Gatot Gatra Ghani Gibran Gilang ' +
    'Hadi Hairyanto Halim Hamzah Hardana Hardi Hari Harimurti Harja Harjasa Harjaya Harjo ' +
    'Harsana Harsanto Harsaya Hartaka Hartana Harto Hasan Hasim Hasta Hendra Hendri Heru ' +
    'Heryanto Himawan Ian Ibrahim Ibrani Ibun Ihsan Ikhsan Ikin Ilyas Imam Indra Irfan ' +
    'Irnanto Irsad Irwan Ismail Ivan Jabal Jaeman Jaga Jagapati Jagaraga Jail Jaiman Jais ' +
    'Jaka Jamal Jamil Jarwa Jarwadi Jarwi Jasmani Jaswadi Jati Jatmiko Jaya Jayadi Jayeng ' +
    'Jefri Jinawi Jindra Johan Joko Jono Jumadi Jumari Kacung Kadir Kairav Kajen Kala Kalim ' +
    'Kamal Kambali Kamidin Kanda Kardi Kariman Karja Karma Karman Karna Karsa Karsana Karta ' +
    'Karya Kasim Kasiran Kasusra Kawaca Kawaya Kayun Kemal Kemba Kenari Kenes Kenzie Koko ' +
    'Kuncara Kunthara Kurnia Kusuma Labuh Laksana Lamar Lanang Langgeng Lanjar Lantar ' +
    'Lasmanto Lasmono Laswi Latif Lega Legawa Lembah Leo Liman Limar Luhung Luis Lukita ' +
    'Lukman Luluh Lulut Lurhur Lutfan Luthfi Luwar Luwes Mahdi Mahesa Mahfud Mahmud Makara ' +
    'Makuta Malik Maman Manah Maras Margana Mariadi Marsito Marsudi Martaka Martana ' +
    'Marwata Maryadi Maryanto Mitra Muhammad Mujur Mulya Mulyanto Mulyono Mumpuni Muni ' +
    'Mursinin Mursita Murti Mustika Mustofa Najam Najib Nalar Naradi Nardi Narji Nasab Nasim ' +
    'Nasrullah Niyaga Nrima Nugraha Nyana Nyoman Okta Okto Oman Omar Opan Opung Oskar ' +
    'Ozy Paiman Panca Pandu Pangeran Pangestu Panji Pardi Parman Perkasa Praba Prabawa ' +
    'Prabowo Prabu Prakosa Pranata Pranawa Prasetya Prasetyo Prayitna Prayoga Prayogo Prima ' +
    'Purwa Purwadi Purwanto Putu Raden Radika Radit Raditya Rafi Rafid Raharja Rahman Rahmat ' +
    'Raihan Rama Rangga Reksa Rendy Respati Reza Ridwan Rizki Rosman Rudi Rusman Saadat Sabar ' +
    'Sabri Saiful Saka Sakti Salman Samsul Satya Setya Sidiq Simon Slamet Soleh Surya Tasdik ' +
    'Tasnim Taswir Taufan Taufik Teddy Tedi Teguh Timbul Tirta Tirtayasa Tomi Tugiman Uda ' +
    'Umar Umay Umaya Unggul Upik Usman Utama Vega Vero Viktor Viman Vino Vinsen Virman Wadi ' +
    'Wage Wahyu Wakiman Waluyo Wardaya Wardi Warji Warsa Warsita Warta Wasis Wawan Wira Wisnu ' +
    'Xanana Yahya Yoga Yono Yosef Yusuf Zaki Zakir Zulfikar'
  ).split(' '),
};

export const LAST_NAMES: Record<Gender, readonly string[]> = {
  female: (
    'Afifah Agustina Amanta Ananda Anandya Andini Andriani Anggraini Anjani Aqila Ardiyanti ' +
    'Aryani Aryanti Astuti Aurelia Azizah Azzahra Damayanti Elvina Farida Fathina Febrianti ' +
    'Fernanda Fujiati Halimah Handayani Harini Hariyah Hartati Haryanti Hasanah Hassanah ' +
    'Hastuti Jelita Juwita Kahyang Kusmawati Kusuma Kuswandari Lailasari Laksita Laksmiwati ' +
    'Leilani Lestari Maharani Mahestri Maheswari Mandasari Mardhiyah Maryati Mayasari Melani ' +
    'Melinda Mulyani Mustika Namaga Nasyiah Nasyidah Nathania Ningrum Novitasari Nuraini ' +
    'Nurdiyanti Nurlaela Oktaviani Padmasari Palastri Permata Pertiwi Prastuti Pratiwi ' +
    'Purnawati Purwanti Puspasari Puspita Putri Rachmawati Rahayu Rahimah Rahmawati Ramadhani ' +
    'Riyanti Safitri Salma Salsabilla Saputri Saraswati Suartini Sudiati Suryatmi Susanti ' +
    'Usada Usamah Utami Uyainah Wahyuni Wastuti Widiastuti Wijayanti Winarsih Wulandari ' +
    'Yolanda Yulianti Yuliarti Yuniar Zahrah Zulaika'
  ).split(' '),
  male: (
    'Abimanyu Abiputra Adhitama Adriansyah Agustian Ahmad Airlangga Alamsyah Anggriawan ' +
    'Antoni Ardana Ardianto Arifin Aswandi Bagaskara Budiman Budiyanto Damanik Darmawan ' +
    'Darojat Dirgantara Fabian Faresta Febian Firgantoro Firmansyah Gunarto Gunawan Habibi ' +
    'Haikal Hakim Halim Handoko Haryanto Herlambang Hermawan Hidayanto Hidayat Himawan ' +
    'Hutagalung Hutapea Hutasoit Irawan Irfandi Iswahyudi Jailani Januar Kurniawan Kusumo ' +
    'Kuswoyo Latupono Lazuardi Lesmana Mahardika Mahendra Maheswara Mandala Mangunsong Mansur ' +
    'Manullang Marbun Marpaung Maryadi Maulana Megantara Mustofa Nababan Nainggolan Najmudin ' +
    'Nanda Napitupulu Narpati Natsir Nugraha Nugroho Oktavian Oktovian Pangestu Perdana ' +
    'Permadi Prabowo Pradana Pradipta Prakasa Pranowo Prasasta Prasetya Prasetyo Pratama ' +
    'Prayoga Purwadi Putra Rahardian Rajasa Rajata Ramadan Rayhan Rendra Sabian Saefullah ' +
    'Salahudin Samosir Santoso Saptono Saputra Saragih Satria Setiawan Sihombing Sihotang ' +
    'Simbolon Sinaga Sirait Siregar Sitompul Sitorus Situmorang Sudrajat Supriyanto Suryono ' +
    'Suwarno Syahreza Tamba Tampubolon Tarihoran Thamrin Utama Uwais Wacana Wahyudin Waluyo ' +
    'Wardana Wasita Waskita Wibisono Wibowo Wicaksono Widodo Wijaya Winarno Yanuar Yudhistira ' +
    'Yulianto Zulkarnain'
  ).split(' '),
};

const SALUTATIONS = { female: 'Bu', male: 'Pak', young: 'Kak' } as const;

export interface Identity {
  name: string;
  gender: Gender;
}

/**
 * Customer name and gender computed from (seed, id) instead of stored in state (PLAN section 6):
 * same input, same identity, and saves stay small. "Kak" is for younger customers of either
 * gender; Pak and Bu follow the gender, which the sprite shows too.
 */
export function customerIdentity(seed: number, customerId: number): Identity {
  const hash = hash32(seed, customerId);
  const gender: Gender = hash & 1 ? 'female' : 'male';
  const names = FIRST_NAMES[gender];
  const name = names[(hash >>> 2) % names.length] ?? names[0];
  const salutation = (hash >>> 1) & 1 ? SALUTATIONS.young : SALUTATIONS[gender];
  return { name: `${salutation} ${name}`, gender };
}

export const customerName = (seed: number, customerId: number) =>
  customerIdentity(seed, customerId).name;

/** PLAN section 6: draw again at most this many times when a name is taken. */
const MAX_NAME_DRAWS = 10;
const INITIALS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

function pick<T>(rng: RngState, items: readonly T[]): T {
  const item = items[intInRange(rng, { min: 0, max: items.length - 1 })];
  if (item === undefined) throw new Error('Cannot pick from an empty list');
  return item;
}

/** First and last name of the same gender, so a man is never "Wahyu Rahayu". */
function drawIdentity(rng: RngState): Identity {
  const gender: Gender = nextFloat(rng) < 0.5 ? 'female' : 'male';
  const first = pick(rng, FIRST_NAMES[gender]);
  // Some names are both first and last names: never "Lestari Lestari".
  let last = pick(rng, LAST_NAMES[gender]);
  while (last === first) last = pick(rng, LAST_NAMES[gender]);
  return { name: `${first} ${last}`, gender };
}

/**
 * A staff identity from the `people` RNG stream whose name `isTaken` accepts: drawn again up to
 * 10 times, then told apart with an initial ("Rina Wulandari B.").
 */
export function staffName(rng: RngState, isTaken: (name: string) => boolean): Identity {
  let identity = drawIdentity(rng);
  for (let draw = 1; draw < MAX_NAME_DRAWS && isTaken(identity.name); draw++) {
    identity = drawIdentity(rng);
  }
  if (!isTaken(identity.name)) return identity;
  const withInitial = INITIALS.map((initial) => `${identity.name} ${initial}.`).find(
    (candidate) => !isTaken(candidate),
  );
  // Unreachable while the company has fewer than 26 people sharing one name.
  if (!withInitial) throw new Error(`No free name left for ${identity.name}`);
  return { name: withInitial, gender: identity.gender };
}
