import { hash32, intInRange, nextFloat, type RngState } from '../core/rng';

// Indonesian names (PLAN section 6): first names for customers, first + last names for staff.
export const FIRST_NAMES = {
  female: [
    'Sari',
    'Dewi',
    'Rina',
    'Ayu',
    'Putri',
    'Wulan',
    'Indah',
    'Lestari',
    'Maya',
    'Nur',
    'Fitri',
    'Ratna',
    'Siti',
    'Tika',
    'Yuni',
    'Dian',
  ],
  male: [
    'Budi',
    'Agus',
    'Andi',
    'Bayu',
    'Dedi',
    'Eko',
    'Fajar',
    'Hadi',
    'Joko',
    'Rudi',
    'Slamet',
    'Teguh',
    'Wahyu',
    'Yudi',
    'Rizky',
    'Arif',
  ],
} as const;

const SALUTATIONS = { female: 'Bu', male: 'Pak', young: 'Kak' } as const;

/**
 * Customer name computed from (seed, id) instead of stored in state (PLAN section 6):
 * same input, same name, and saves stay small.
 */
export function customerName(seed: number, customerId: number): string {
  const hash = hash32(seed, customerId);
  const gender = hash & 1 ? 'female' : 'male';
  const names = FIRST_NAMES[gender];
  const name = names[(hash >>> 2) % names.length] ?? names[0];
  const salutation = (hash >>> 1) & 1 ? SALUTATIONS.young : SALUTATIONS[gender];
  return `${salutation} ${name}`;
}

export const LAST_NAMES = [
  'Santoso',
  'Wijaya',
  'Saputra',
  'Wulandari',
  'Hidayat',
  'Pratama',
  'Kusuma',
  'Setiawan',
  'Nugroho',
  'Purnomo',
  'Halim',
  'Siregar',
  'Nasution',
  'Gunawan',
  'Rahayu',
  'Susanti',
  'Permata',
  'Hakim',
  'Utomo',
  'Simanjuntak',
] as const;

/** PLAN section 6: draw again at most this many times when a name is taken. */
const MAX_NAME_DRAWS = 10;
const INITIALS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

function pick<T>(rng: RngState, items: readonly T[]): T {
  const item = items[intInRange(rng, { min: 0, max: items.length - 1 })];
  if (item === undefined) throw new Error('Cannot pick from an empty list');
  return item;
}

function drawFullName(rng: RngState): string {
  const firstNames = nextFloat(rng) < 0.5 ? FIRST_NAMES.female : FIRST_NAMES.male;
  return `${pick(rng, firstNames)} ${pick(rng, LAST_NAMES)}`;
}

/**
 * A staff name from the `people` RNG stream that `isTaken` accepts: drawn again up to 10 times,
 * then told apart with an initial ("Rina Wulandari B.").
 */
export function staffName(rng: RngState, isTaken: (name: string) => boolean): string {
  let name = drawFullName(rng);
  for (let draw = 1; draw < MAX_NAME_DRAWS && isTaken(name); draw++) name = drawFullName(rng);
  if (!isTaken(name)) return name;
  const withInitial = INITIALS.map((initial) => `${name} ${initial}.`).find(
    (candidate) => !isTaken(candidate),
  );
  // Unreachable while the company has fewer than 26 people sharing one name.
  if (!withInitial) throw new Error(`No free name left for ${name}`);
  return withInitial;
}
