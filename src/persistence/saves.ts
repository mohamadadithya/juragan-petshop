import { get, getMany, setMany } from 'idb-keyval';
import {
  SAVE_SLOTS,
  SCHEMA_VERSION,
  type SaveFile,
  type SaveListing,
  type SaveSlot,
} from '../worker/protocol';
import { migrate } from './migrations';

function isSaveFile(value: object): value is SaveFile {
  const file = value as Partial<SaveFile>;
  return (
    typeof file.savedAt === 'number' &&
    typeof file.seed === 'number' &&
    typeof file.tick === 'number' &&
    typeof file.summary === 'object' &&
    file.summary !== null &&
    typeof file.state === 'object' &&
    file.state !== null
  );
}

export function decodeSave(text: string): SaveFile {
  const file = migrate(JSON.parse(text), SCHEMA_VERSION);
  if (!isSaveFile(file)) throw new Error('Save file is missing required fields');
  return file;
}

const fileKey = (slot: SaveSlot) => `save:${slot}`;
const listingKey = (slot: SaveSlot) => `save-summary:${slot}`;

/** Stores a save file that the worker already encoded, plus its menu listing. */
export async function writeSave(slot: SaveSlot, file: string, listing: SaveListing) {
  await setMany([
    [fileKey(slot), file],
    [listingKey(slot), listing],
  ]);
}

export async function readSave(slot: SaveSlot): Promise<SaveFile | null> {
  const text = await get<string>(fileKey(slot));
  return text === undefined ? null : decodeSave(text);
}

export type SlotListing = { slot: SaveSlot; listing?: SaveListing };

/** One entry per slot; empty slots have no listing. */
export async function listSaves(): Promise<SlotListing[]> {
  const listings = await getMany<SaveListing | undefined>(SAVE_SLOTS.map(listingKey));
  return SAVE_SLOTS.map((slot, index) => ({ slot, listing: listings[index] }));
}
