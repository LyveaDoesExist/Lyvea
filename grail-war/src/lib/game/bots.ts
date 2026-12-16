import { chance, pick, rand } from "./dice";
import { LOCATIONS, NP_COST } from "./data";
import { getPlayer, knows, teamPlayerIds } from "./helpers";
import type {
  Game,
  MasterCombatAction,
  PhaseAction,
  Scene,
  SceneParticipant,
  ServantCombatAction,
  Team,
} from "./types";

export function isAllBot(g: Game, t: Team): boolean {
  const alive = aliveMemberIds(t);
  return alive.length > 0 && alive.every((id) => getPlayer(g, id).isBot);
}

export function aliveMemberIds(t: Team): string[] {
  const ids: string[] = [];
  if (t.masterId && t.masterAlive) ids.push(t.masterId);
  if (t.servantId && t.servantAlive) ids.push(t.servantId);
  return ids;
}

/** union of what the members of a team know (used by bots only) */
function teamKnows(g: Game, t: Team, otherTeamId: string) {
  const out: Record<string, boolean> = {};
  for (const pid of teamPlayerIds(t)) {
    for (const [k, v] of Object.entries(knows(g, pid, otherTeamId))) if (v) out[k] = true;
  }
  return out;
}

function others(g: Game, t: Team): Team[] {
  return g.teams.filter((o) => o.id !== t.id && o.servantAlive);
}

export function botPhaseAction(g: Game, t: Team): PhaseAction {
  const persona = t.botPersona ?? "";
  const hpRatio = t.servantHp / t.servantMaxHp;
  const raidable = others(g, t).filter((o) => teamKnows(g, t, o.id).home);
  const scoutable = others(g, t).filter((o) => {
    const k = teamKnows(g, t, o.id);
    return (k.seenServant || k.seenMaster) && !k.home;
  });
  if (hpRatio < 0.45 || (t.masterAlive && t.masterHp < t.masterMaxHp * 0.5)) return { kind: "home" };

  const aggressive = persona.startsWith("บ้าสู้") || persona.startsWith("นักล่า");
  const careful = persona.startsWith("ระแวง");
  const raidP = aggressive ? 0.7 : careful ? 0.4 : 0.5;
  if (raidable.length && chance(g, raidP)) {
    return { kind: "raid", targetTeam: pick(g, raidable).id, masterComes: chance(g, 0.4) };
  }
  if (scoutable.length && chance(g, careful ? 0.5 : 0.25)) {
    return { kind: "scout", targetTeam: pick(g, scoutable).id };
  }
  const homeP = careful ? 0.4 : aggressive ? 0.1 : 0.25;
  if (chance(g, homeP)) return { kind: "home" };
  return {
    kind: "explore",
    location: pick(g, LOCATIONS).id,
    masterComes: t.masterAlive && chance(g, aggressive ? 0.6 : 0.35),
  };
}

/** used when a human player lets the timer run out */
export function randomPhaseAction(g: Game, t: Team, playerId: string): PhaseAction {
  const r = rand(g);
  const raidable = others(g, t).filter((o) => knows(g, playerId, o.id).home);
  if (raidable.length && r < 0.3) return { kind: "raid", targetTeam: pick(g, raidable).id, masterComes: false };
  const scoutable = others(g, t).filter((o) => {
    const k = knows(g, playerId, o.id);
    return k.seenServant || k.seenMaster;
  });
  if (r < 0.15 && scoutable.length) return { kind: "scout", targetTeam: pick(g, scoutable).id };
  if (r < 0.55) return { kind: "home" };
  return { kind: "explore", location: pick(g, LOCATIONS).id, masterComes: t.masterAlive && chance(g, 0.3) };
}

// ---------------- combat ----------------

export function activeParts(s: Scene): SceneParticipant[] {
  return s.participants.filter((p) => !p.fled && (p.servantPresent || p.masterPresent));
}

export function enemyParts(g: Game, s: Scene, teamId: string): SceneParticipant[] {
  return activeParts(s).filter((p) => {
    if (p.teamId === teamId) return false;
    const t = g.teams.find((x) => x.id === p.teamId)!;
    return (p.servantPresent && t.servantAlive) || (p.masterPresent && t.masterAlive);
  });
}

function targetableServants(g: Game, s: Scene, teamId: string): Team[] {
  return enemyParts(g, s, teamId)
    .filter((p) => p.servantPresent)
    .map((p) => g.teams.find((x) => x.id === p.teamId)!)
    .filter((t) => t.servantAlive);
}

function targetableMasters(g: Game, s: Scene, teamId: string): Team[] {
  return enemyParts(g, s, teamId)
    .filter((p) => p.masterPresent)
    .map((p) => g.teams.find((x) => x.id === p.teamId)!)
    .filter((t) => t.masterAlive);
}

export function botServantAction(g: Game, s: Scene, t: Team): ServantCombatAction {
  const persona = t.botPersona ?? "";
  const servants = targetableServants(g, s, t.id);
  const masters = targetableMasters(g, s, t.id);
  const hpRatio = t.servantHp / t.servantMaxHp;
  const negotiator = persona.startsWith("นักเจรจา");
  const npType = t.servant?.npType;

  if (!servants.length && !masters.length) return { kind: "hold" };
  if (!s.hostile && negotiator && s.round === 1 && chance(g, 0.7)) return { kind: "hold" };
  if (!s.hostile && chance(g, 0.25)) return { kind: "hold" };
  if (hpRatio < 0.3) return chance(g, negotiator ? 0.7 : 0.45) ? { kind: "flee" } : { kind: "defend" };
  if (t.mana >= NP_COST) {
    if ((npType === "aegis" || npType === "renewal") && hpRatio < 0.5 && servants.length) {
      return { kind: "np", targetTeam: servants[0].id };
    }
    if ((npType === "strike" || npType === "barrage") && servants.length && chance(g, 0.35)) {
      const weakest = servants.slice().sort((a, b) => a.servantHp - b.servantHp)[0];
      return { kind: "np", targetTeam: weakest.id };
    }
  }
  if (masters.length && (chance(g, 0.15) || !servants.length)) {
    return { kind: "attack", targetTeam: pick(g, masters).id, targetRole: "master" };
  }
  if (!servants.length) return { kind: "hold" };
  const target = chance(g, 0.6)
    ? servants.slice().sort((a, b) => a.servantHp - b.servantHp)[0]
    : pick(g, servants);
  return { kind: "attack", targetTeam: target.id, targetRole: "servant" };
}

export function botMasterAction(g: Game, s: Scene, t: Team, present: boolean): MasterCombatAction {
  const hpRatio = t.servantHp / t.servantMaxHp;
  if (!present) {
    if (hpRatio < 0.25 && t.commandSpells >= 2 && chance(g, 0.5)) return { kind: "command", order: "restore" };
    return { kind: "wait" };
  }
  if (hpRatio < 0.3 && t.commandSpells >= 2 && chance(g, 0.35)) return { kind: "command", order: "restore" };
  if (hpRatio < 0.6 && t.servantAlive && chance(g, 0.6)) return { kind: "heal" };
  if (t.masterHp < t.masterMaxHp * 0.6) return { kind: "hide" };
  const unknown = enemyParts(g, s, t.id).filter((p) => !knows(g, t.masterId!, p.teamId).cls && p.servantPresent);
  if (unknown.length && chance(g, 0.35)) return { kind: "analyze", targetTeam: pick(g, unknown).teamId };
  if (s.hostile && t.servantAlive) return { kind: "boost" };
  return chance(g, 0.5) ? { kind: "wait" } : { kind: "hide" };
}

export function randomServantAction(g: Game, s: Scene, t: Team): ServantCombatAction {
  const servants = targetableServants(g, s, t.id);
  const r = rand(g);
  if (t.mana >= NP_COST && servants.length && r < 0.1) return { kind: "np", targetTeam: pick(g, servants).id };
  if (servants.length && r < 0.65) return { kind: "attack", targetTeam: pick(g, servants).id, targetRole: "servant" };
  if (r < 0.85) return { kind: "defend" };
  return { kind: "hold" };
}

export function randomMasterAction(g: Game, present: boolean): MasterCombatAction {
  if (!present) return { kind: "wait" };
  return pick<MasterCombatAction>(g, [{ kind: "boost" }, { kind: "heal" }, { kind: "hide" }, { kind: "wait" }]);
}

// --------------- canned bot chatter (used when AI is off) ---------------

const LINES_SERVANT = [
  "...ข้าได้ยินแล้ว",
  "อย่าประมาทศัตรู คืนนี้ลมแรงผิดปกติ",
  "ถ้าเจ้าต้องการ ข้าจะเป็นดาบให้",
  "หึ น่าสนใจ",
  "ข้าจะไม่บอกชื่อของข้าง่าย ๆ หรอกนะ",
  "มาสเตอร์ พักผ่อนเถอะ ข้าจะเฝ้าเอง",
];
const LINES_ENEMY = [
  "เจ้าคือใคร? แสดงตัวมา",
  "จอกศักดิ์สิทธิ์จะต้องเป็นของข้า",
  "ไม่จำเป็นต้องสู้กันตอนนี้ก็ได้... หรือว่าเจ้าอยากลอง?",
  "ฮึ่ม... กลิ่นอายนี้ไม่ธรรมดา",
  "ถอยไปซะ ก่อนที่ข้าจะเปลี่ยนใจ",
];

const LINES_ALLY = ["ระวังตัวด้วย อย่าเพิ่งเปิดเผยอะไรมาก", "ข้าอยู่ตรงนี้ ไม่ต้องห่วง", "ดูท่าทางพวกนั้นไว้ให้ดี"];

export function cannedLine(g: Game, kind: "team" | "scene", allied = false): string {
  if (kind === "team") return pick(g, LINES_SERVANT);
  return pick(g, allied ? LINES_ALLY : LINES_ENEMY);
}
