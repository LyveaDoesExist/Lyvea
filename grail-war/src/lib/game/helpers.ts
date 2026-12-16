import { CLASS_INFO } from "./data";
import type { Game, Intel, LogEntry, PhaseName, Player, Stats, Team } from "./types";

export class GameError extends Error {}

export function fail(msg: string): never {
  throw new GameError(msg);
}

export function nextId(g: Game, prefix: string): string {
  g.seq += 1;
  return `${prefix}${g.seq}`;
}

export function phaseName(g: Game): PhaseName {
  return g.phaseIndex % 2 === 0 ? "day" : "night";
}

export function dayNum(g: Game): number {
  return Math.floor(g.phaseIndex / 2) + 1;
}

export function phaseLabel(g: Game): string {
  return `วันที่ ${dayNum(g)} · ${phaseName(g) === "day" ? "กลางวัน ☀️" : "กลางคืน 🌙"}`;
}

export function getPlayer(g: Game, id: string): Player {
  return g.players.find((p) => p.id === id) ?? fail("ไม่พบผู้เล่น");
}

export function getTeam(g: Game, id: string): Team {
  return g.teams.find((t) => t.id === id) ?? fail("ไม่พบทีม");
}

export function teamOf(g: Game, playerId: string): Team {
  return getTeam(g, getPlayer(g, playerId).teamId);
}

export function teamPlayerIds(t: Team): string[] {
  return [t.masterId, t.servantId].filter((x): x is string => !!x);
}

export function stats(t: Team): Stats {
  const base = CLASS_INFO[t.cls].base;
  const b = t.servant?.bonus ?? {};
  return {
    str: base.str + (b.str ?? 0),
    end: base.end + (b.end ?? 0),
    agi: base.agi + (b.agi ?? 0),
    mana: base.mana + (b.mana ?? 0),
    luck: base.luck + (b.luck ?? 0),
  };
}

/** a team still in the war = its servant is alive */
export function activeTeams(g: Game): Team[] {
  return g.teams.filter((t) => t.servantAlive);
}

export function servantLabel(t: Team): string {
  return t.servant?.alias ?? `เซอร์แวนท์ไร้นาม`;
}

export function masterLabel(t: Team): string {
  return t.master?.name ?? "มาสเตอร์ไร้นาม";
}

export function addLog(
  g: Game,
  now: number,
  visibleTo: string[] | "all",
  title: string,
  text: string,
  opts: { narrate?: string; sceneId?: string } = {},
): LogEntry {
  const e: LogEntry = {
    id: nextId(g, "l"),
    at: now,
    day: dayNum(g),
    phase: phaseName(g),
    visibleTo,
    title,
    text,
    sceneId: opts.sceneId,
  };
  if (opts.narrate && g.settings.aiNarration) {
    e.narrationPending = true;
    e.narrationContext = opts.narrate;
  }
  g.log.push(e);
  // keep the log bounded
  if (g.log.length > 800) g.log.splice(0, g.log.length - 800);
  return e;
}

export function learn(g: Game, playerId: string, teamId: string, facts: Intel): void {
  if (!g.players.some((x) => x.id === playerId)) return;
  const byP = (g.knowledge[playerId] ??= {});
  const cur = (byP[teamId] ??= {});
  for (const [k, v] of Object.entries(facts)) {
    if (v) (cur as Record<string, boolean>)[k] = true;
  }
}

export function knows(g: Game, playerId: string, teamId: string): Intel {
  return g.knowledge[playerId]?.[teamId] ?? {};
}

/** name of a team's servant as known by a given player */
export function servantNameFor(g: Game, viewerId: string, t: Team): string {
  const viewer = g.players.find((p) => p.id === viewerId);
  if (viewer && viewer.teamId === t.id && viewer.role === "servant") return t.servant?.trueName ?? "?";
  const k = knows(g, viewerId, t.id);
  if (k.trueName) return `${t.servant?.trueName} (${t.cls})`;
  if (k.cls) return `${t.cls} — ${servantLabel(t)}`;
  return servantLabel(t);
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}
