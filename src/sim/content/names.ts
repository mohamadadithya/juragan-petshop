import { hash32 } from '../core/rng';

// Indonesian first names for customers (PLAN section 6). Phase 4 adds last names for staff.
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
