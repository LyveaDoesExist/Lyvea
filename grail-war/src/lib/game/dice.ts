import type { Game } from "./types";

/** mulberry32 — the RNG state lives in the game so results are reproducible. */
export function rand(g: Game): number {
  let t = (g.rngState = (g.rngState + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function roll(g: Game, sides: number): number {
  return 1 + Math.floor(rand(g) * sides);
}

export function rollN(g: Game, n: number, sides: number): number {
  let s = 0;
  for (let i = 0; i < n; i++) s += roll(g, sides);
  return s;
}

export function pick<T>(g: Game, arr: T[]): T {
  return arr[Math.floor(rand(g) * arr.length)];
}

export function shuffle<T>(g: Game, arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(g) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function chance(g: Game, p: number): boolean {
  return rand(g) < p;
}
