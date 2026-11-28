import { get, getMany, setMany } from 'idb-keyval';
import { SAVE_SLOTS, type SaveListing, type SaveSlot } from '../worker/protocol';

const fileKey = (slot: SaveSlot) => `save:${slot}`;
const listingKey = (slot: SaveSlot) => `save-summary:${slot}`;

/** Stores a save file that the worker already encoded, plus its menu listing. */
export async function writeSave(slot: SaveSlot, file: string, listing: SaveListing) {
  await setMany([
    [fileKey(slot), file],
    [listingKey(slot), listing],
  ]);
}

/** The stored SaveFile JSON; decoding happens in the worker. */
export async function readSave(slot: SaveSlot): Promise<string | null> {
  return (await get<string>(fileKey(slot))) ?? null;
}

export type SlotListing = { slot: SaveSlot; listing?: SaveListing };

/** One entry per slot; empty slots have no listing. */
export async function listSaves(): Promise<SlotListing[]> {
  const listings = await getMany<SaveListing | undefined>(SAVE_SLOTS.map(listingKey));
  return SAVE_SLOTS.map((slot, index) => ({ slot, listing: listings[index] }));
}
