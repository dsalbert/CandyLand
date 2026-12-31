import type { RngState } from '@core/types/common';

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const UINT32_MOD = 0x100000000;

/** 32-bit FNV-1a hash of a UTF-16 string, forced to unsigned 32-bit. */
export function hashSeed(seed: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash >>> 0;
}

export function gameIdFromSeed(seed: string): string {
  return `game-${hashSeed(seed).toString(16).padStart(8, '0')}`;
}

export function createRngState(seed: string): RngState {
  return { s: hashSeed(seed) };
}

export function normalizeRngState(state: RngState): RngState {
  return { s: state.s >>> 0 };
}

/**
 * mulberry32. Mutates the serialized RngState in place and returns a float in [0, 1).
 * Uses Math.imul and >>> 0 to preserve 32-bit wrap-around semantics.
 */
export function nextRandom(rng: RngState): number {
  const nextS = (rng.s + 0x6d2b79f5) >>> 0;
  rng.s = nextS;
  let t = nextS;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) >>> 0;
  return ((t ^ (t >>> 14)) >>> 0) / UINT32_MOD;
}

/** Consumes exactly one draw and compares it with the supplied probability. */
export function rollChance(rng: RngState, chance: number): boolean {
  return nextRandom(rng) < chance;
}
