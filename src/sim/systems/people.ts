import type { RejectionReason } from '../commands';
import { config } from '../config';
import { staffName } from '../content/names';
import { record } from '../core/ledger';
import { floatInRange } from '../core/rng';
import type { StageId } from '../content/stages';
import type { Candidate, Employee, GameState, Person, StaffRole } from '../core/types';
import { isStageOpen } from './progression';

// The people in the company (PLAN section 6): names, the hiring list, renaming and wages.

/** PLAN section 6: every person's name is 2-24 characters after trimming. */
export const PERSON_NAME_LENGTH = { min: 2, max: 24 } as const;
/** The stage from which each role is on the hiring list. */
const ROLE_STAGE: Record<StaffRole, StageId> = {
  cashier: 'kiosk',
  stocker: 'kiosk',
  groomer: 'grooming',
};
/** Walking speeds on the hiring list are rounded to this step, so they read well. */
const SPEED_STEP = 0.05;

export const isEmployee = (person: Person): person is Employee => person.role !== 'owner';
export const employeesOf = (state: GameState): Employee[] => state.people.filter(isEmployee);

/** Names are unique regardless of case and surrounding spaces. */
const nameKey = (name: string) => name.trim().toLocaleLowerCase('id');

/** True when someone in the company or on the hiring list (other than `exceptId`) has this name. */
export function isNameTaken(state: GameState, name: string, exceptId?: string): boolean {
  const key = nameKey(name);
  return [...state.people, ...state.candidates].some(
    (person) => person.id !== exceptId && nameKey(person.name) === key,
  );
}

function wageFor(role: StaffRole, walkTilesPerTick: number): number {
  const { staff } = config;
  const { min, max } = staff.walkTilesPerTick;
  const speedShare = (walkTilesPerTick - min) / (max - min);
  const wage = staff.dailyWage[role] * (1 + staff.maxSpeedPremium * speedShare);
  return Math.round(wage / staff.wageRounding) * staff.wageRounding;
}

function drawCandidate(state: GameState, role: StaffRole): Candidate {
  const rng = state.rng.people;
  const id = `person-${state.nextPersonNumber++}`;
  const { name, gender } = staffName(rng, (drawn) => isNameTaken(state, drawn));
  const speed = floatInRange(rng, config.staff.walkTilesPerTick);
  const walkTilesPerTick = Math.round(speed / SPEED_STEP) * SPEED_STEP;
  return { id, name, gender, role, dailyWage: wageFor(role, walkTilesPerTick), walkTilesPerTick };
}

/** Adds one role's share of candidates to the hiring list. */
function addCandidates(state: GameState, role: StaffRole): void {
  for (let i = 0; i < config.staff.candidatesPerRole; i++) {
    state.candidates.push(drawCandidate(state, role));
  }
}

/** A stage that opens a staff role puts its candidates on the hiring list at once. */
export function addCandidatesOpenedBy(state: GameState, stage: StageId): void {
  for (const role of Object.keys(ROLE_STAGE) as StaffRole[]) {
    if (ROLE_STAGE[role] === stage) addCandidates(state, role);
  }
}

/** PLAN section 6: a fresh hiring list every night for the roles open at this stage, named from
 *  the `people` stream. */
export function drawCandidates(state: GameState): void {
  state.candidates = [];
  for (const role of Object.keys(ROLE_STAGE) as StaffRole[]) {
    if (isStageOpen(state, ROLE_STAGE[role])) addCandidates(state, role);
  }
}

export function renamePerson(
  state: GameState,
  personId: string,
  name: unknown,
): RejectionReason | null {
  const person = state.people.find((item) => item.id === personId);
  if (!person) return 'UNKNOWN_PERSON';
  if (typeof name !== 'string') return 'INVALID_NAME';
  const trimmed = name.trim();
  const { min, max } = PERSON_NAME_LENGTH;
  if (trimmed.length < min || trimmed.length > max) return 'INVALID_NAME';
  if (isNameTaken(state, trimmed, personId)) return 'NAME_TAKEN';
  person.name = trimmed;
  return null;
}

/** One day's wage through the ledger, named in the entry and the day's report. */
export function payWage(state: GameState, employee: Employee, tick: number): void {
  record(state, {
    tick,
    kind: 'WAGE',
    amount: -employee.dailyWage,
    personName: employee.name,
  });
  state.today.wages.push({
    personId: employee.id,
    name: employee.name,
    amount: employee.dailyWage,
  });
}
