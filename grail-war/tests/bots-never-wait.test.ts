import { it, expect } from "vitest";
import { createGame, joinGame, startGame, submitCombatAction, submitPhaseAction, submitSheet, tick } from "../src/lib/game/engine";
import { requiredActors } from "../src/lib/game/combat";
import type { Game } from "../src/lib/game/types";
const sheet = (role: string) => role === "master" ? { name: "M", appearance: "x", magecraft: "x", wish: "x", home: "siam" } : { trueName: "T", alias: "A", appearance: "x", legend: "x", weakness: "x", personality: "x", npName: "n", npDesc: "x", npType: "strike", bonus: {} };
function waitingOn(g: Game, humanIds: string[]) {
  // who is the game waiting on right now?
  if (g.status !== "running") return [];
  if (g.stage === "planning") return g.teams.filter(t => t.servantAlive && !g.pendingActions[t.id]).map(t => [t.masterId, t.servantId].map(id => g.players.find(p => p.id === id)!).map(p => (p.isBot ? "BOT" : "H") + p.role).join("+"));
  const out: string[] = [];
  for (const s of g.scenes.filter(s => !s.ended)) for (const a of requiredActors(g, s)) {
    const has = a.role === "servant" ? s.servantActions[a.teamId] : s.masterActions[a.teamId];
    if (!has) { const t = g.teams.find(x => x.id === a.teamId)!; const p = g.players.find(x => x.id === (a.role === "servant" ? t.servantId : t.masterId))!; out.push((p.isBot ? "BOT" : "H") + a.role); }
  }
  return out;
}
it("never waits on bots", () => {
  const bad = new Set<string>();
  for (let seed = 1; seed < 200; seed++) {
    const { game: g, player: h } = createGame("AAAAA", { teamCount: 4, phaseHours: 1, roundMinutes: 10, aiNarration: false, maxDays: 7 }, "H", 0, seed);
    const h2 = joinGame(g, "H2", 0);
    for (const p of [h, h2]) submitSheet(g, p.id, sheet(p.role) as any);
    startGame(g, h.id, 0);
    let now = 0;
    for (let i = 0; i < 300 && g.status === "running"; i++) {
      for (const w of waitingOn(g, [h.id, h2.id])) if (w.includes("BOT") && !w.includes("H")) bad.add(`${g.stage}:${w}`);
      for (const p of [h, h2]) {
        const t = g.teams.find(x => x.id === p.teamId)!;
        if (g.stage === "planning") { try { submitPhaseAction(g, p.id, { kind: "explore", location: "siam", masterComes: true }); } catch {} }
        for (const s of g.scenes.filter(x => !x.ended)) { try { submitCombatAction(g, p.id, s.id, p.role === "servant" ? { kind: "defend" } : { kind: "wait" }); } catch {} }
      }
      tick(g, now);
      for (const w of waitingOn(g, [h.id, h2.id])) if (w.includes("BOT") && !w.includes("H")) bad.add(`after:${g.stage}:${w}`);
      if (waitingOn(g, []).length) now += 11 * 60_000;
    }
  }
  expect([...bad]).toEqual([]);
});
