import { after } from "next/server";
import { NextResponse } from "next/server";
import { playerByToken, tick, touch } from "./game/engine";
import { GameError } from "./game/helpers";
import type { Game, Player } from "./game/types";
import { buildView } from "./game/view";
import { runNarrator } from "./narrator";
import { getStore } from "./store";

export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newCode(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(5));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function errorResponse(e: unknown) {
  if (e instanceof GameError) return json({ error: e.message }, 400);
  console.error(e);
  return json({ error: "เกิดข้อผิดพลาดในเซิร์ฟเวอร์" }, 500);
}

/**
 * Load a game, advance its clock, apply a change, and save with
 * compare-and-set (retrying if another player wrote at the same moment).
 */
export async function mutate<T>(
  code: string,
  fn: (g: Game, now: number) => T,
): Promise<{ game: Game; result: T }> {
  const store = getStore();
  for (let attempt = 0; attempt < 8; attempt++) {
    const st = await store.get(code);
    if (!st) throw new GameError("ไม่พบห้องนี้");
    const now = Date.now();
    const g = st.game;
    tick(g, now);
    const result = fn(g, now);
    tick(g, now); // resolve right away if this was the last missing action
    if (await store.put(code, g, st.version)) {
      scheduleNarrator(g);
      return { game: g, result };
    }
  }
  throw new GameError("มีคนกำลังเล่นพร้อมกันเยอะ ลองใหม่อีกครั้ง");
}

/** read-only view, but still advances the clock (timeouts) when needed */
export async function viewFor(code: string, token: string) {
  const store = getStore();
  const st = await store.get(code);
  if (!st) throw new GameError("ไม่พบห้องนี้");
  const me = playerByToken(st.game, token);
  if (!me) throw new GameError("ไม่พบผู้เล่น (โทเคนไม่ถูกต้อง)");
  const now = Date.now();
  const probe = structuredClone(st.game);
  const changed = tick(probe, now);
  const needsTouch = now - me.lastSeen > 60_000;
  if (changed || needsTouch) {
    const { game } = await mutate(code, (g, t) => touch(g, me.id, t));
    return buildView(game, playerByToken(game, token)!, now);
  }
  scheduleNarrator(st.game);
  return buildView(st.game, me, now);
}

export function requirePlayer(g: Game, token: unknown): Player {
  const p = typeof token === "string" ? playerByToken(g, token) : undefined;
  if (!p) throw new GameError("ไม่พบผู้เล่น (โทเคนไม่ถูกต้อง)");
  return p;
}

function scheduleNarrator(g: Game) {
  const pending = g.botQueue.length > 0 || g.log.some((e) => e.narrationPending);
  if (!pending) return;
  try {
    after(() => runNarrator(g.code).catch((e) => console.warn("[narrator]", e)));
  } catch {
    void runNarrator(g.code).catch(() => undefined);
  }
}
