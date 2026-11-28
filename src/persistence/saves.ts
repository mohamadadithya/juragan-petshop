import { get, getMany, set } from 'idb-keyval';
import {
  SAVE_SLOTS,
  SCHEMA_VERSION,
  type SaveFile,
  type SaveSlot,
  type SaveSummary,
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

const keyOf = (slot: SaveSlot) => `save:${slot}`;

/** Stores a save file that the worker already encoded. */
export async function writeSave(slot: SaveSlot, file: string) {
  await set(keyOf(slot), file);
}

export async function readSave(slot: SaveSlot): Promise<SaveFile | null> {
  const text = await get<string>(keyOf(slot));
  return text === undefined ? null : decodeSave(text);
}

export type SlotSummary =
  { slot: SaveSlot; savedAt: number; summary: SaveSummary } | { slot: SaveSlot };

/** One entry per slot; slots that are empty or unreadable have no summary. */
export async function listSaves(): Promise<SlotSummary[]> {
  const texts = await getMany<string | undefined>(SAVE_SLOTS.map(keyOf));
  return SAVE_SLOTS.map((slot, index) => {
    const text = texts[index];
    if (text === undefined) return { slot };
    try {
      const { savedAt, summary } = decodeSave(text);
      return { slot, savedAt, summary };
    } catch {
      return { slot };
    }
  });
}
