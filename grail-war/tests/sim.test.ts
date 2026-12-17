import { describe, expect, it } from "vitest";
import { createGame, joinGame, startGame, submitCombatAction, submitPhaseAction, submitSheet, tick, sendChat, revealToMaster } from "../src/lib/game/engine";
import { buildView } from "../src/lib/game/view";
import type { Game, Player } from "../src/lib/game/types";

const settings = { teamCount: 5, phaseHours: 1, roundMinutes: 10, aiNarration: false, maxDays: 7 };

function sheetFor(g: Game, p: Player) {
  if (p.role === "master")
    return { name: `M-${p.name}`, appearance: "ใส่แว่น", magecraft: "ยันต์", wish: "อยากรวย", home: "siam" };
  return {
    trueName: `TRUE-${p.name}`,
    alias: `ALIAS-${p.name}`,
    appearance: "ชุดเกราะ",
    legend: "ตำนานลับ",
    weakness: `WEAK-${p.name}`,
    personality: "เงียบ",
    npName: `NP-${p.name}`,
    npDesc: "แรงมาก",
    npType: "strike",
    bonus: { end: 1, luck: 1 },
  };
}

function setup(seed: number) {
  const { game: g, player: host } = createGame("ABCDE", settings, "Host", 0, seed);
  const a = joinGame(g, "Ann", 0);
  const b = joinGame(g, "Bee", 0);
  for (const p of [host, a, b]) submitSheet(g, p.id, sheetFor(g, p) as Record<string, unknown>);
  startGame(g, host.id, 0);
  return { g, humans: [host, a, b] };
}

describe("grail war engine", () => {
  it("runs full games to the end with timeouts only", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { g } = setup(seed);
      let now = 0;
      for (let i = 0; i < 2000 && g.status === "running"; i++) {
        now += 11 * 60_000; // past round deadlines
        tick(g, now);
      }
      expect(g.status, `seed ${seed}`).toBe("ended");
      expect(g.phaseIndex, `seed ${seed}`).toBeLessThanOrEqual(13);
    }
  });

  it("lets humans act and never leaks secrets in views", () => {
    for (let seed = 100; seed < 115; seed++) {
      const { g, humans } = setup(seed);
      let now = 0;
      for (let i = 0; i < 400 && g.status === "running"; i++) {
        for (const h of humans) {
          const t = g.teams.find((x) => x.id === h.teamId)!;
          if (g.stage === "planning" && t.servantAlive) {
            try {
              submitPhaseAction(g, h.id, { kind: "explore", location: "siam", masterComes: true });
            } catch {}
          }
          for (const s of g.scenes.filter((x) => !x.ended)) {
            const enemy = s.participants.find((p) => p.teamId !== t.id && !p.fled && p.servantPresent);
            try {
              if (h.role === "servant" && enemy)
                submitCombatAction(g, h.id, s.id, { kind: "attack", targetTeam: enemy.teamId, targetRole: "servant" });
              else submitCombatAction(g, h.id, s.id, { kind: "boost" });
            } catch {}
          }
          const chat = g.chats.find((c) => c.open && c.members.includes(h.id));
          if (chat) {
            try {
              sendChat(g, h.id, chat.id, "สวัสดี", now);
            } catch {}
          }
        }
        // views must never contain other players' secrets unless learned
        for (const h of humans) {
          const v = JSON.stringify(buildView(g, h, now));
          for (const t of g.teams) {
            if (t.id === h.teamId && h.role === "servant") continue;
            const k = g.knowledge[h.id]?.[t.id] ?? {};
            if (!k.weakness && t.servant!.weakness.startsWith("WEAK-")) expect(v.includes(t.servant!.weakness)).toBe(false);
            if (!k.trueName && t.servant!.trueName.startsWith("TRUE-")) expect(v.includes(t.servant!.trueName)).toBe(false);
          }
          expect(v.includes('"token"') && !v.includes(`"token":"${h.token}"`)).toBe(false);
        }
        now += 11 * 60_000;
        tick(g, now);
      }
      expect(g.status).toBe("ended");
    }
  });

  it("servant can reveal true name to master", () => {
    const { g, humans } = setup(7);
    const servant = humans.find((h) => h.role === "servant");
    if (!servant) return;
    const t = g.teams.find((x) => x.id === servant.teamId)!;
    revealToMaster(g, servant.id, 1);
    expect(g.knowledge[t.masterId!][t.id].trueName).toBe(true);
  });
});
