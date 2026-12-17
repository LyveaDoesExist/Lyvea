import { aliveMemberIds, botPhaseAction, cannedLine, isAllBot, randomPhaseAction } from "./bots";
import {
  endScene,
  fillSceneActions,
  masterPresentIn,
  resolveRound,
  sceneReady,
  validateMasterAction,
  validateServantAction,
} from "./combat";
import {
  BONUS_POINTS,
  BOT_MAGECRAFT,
  BOT_MASTER_NAMES,
  BOT_PERSONAS,
  BOT_SERVANTS,
  BOT_WISHES,
  CLASS_INFO,
  CLASSES,
  LOCATIONS,
  MAX_STAT,
  NP_TYPES,
  STAT_LABEL,
  locName,
} from "./data";
import { chance, pick, roll, shuffle } from "./dice";
import {
  activeTeams,
  addLog,
  clamp,
  dayNum,
  fail,
  getPlayer,
  getTeam,
  knows,
  learn,
  nextId,
  phaseLabel,
  phaseName,
  servantLabel,
  stats,
  teamOf,
  teamPlayerIds,
} from "./helpers";
import type {
  Game,
  MasterCombatAction,
  MasterSheet,
  PhaseAction,
  Player,
  Scene,
  SceneParticipant,
  ServantCombatAction,
  ServantSheet,
  Settings,
  StatKey,
  Team,
} from "./types";

const newToken = () => globalThis.crypto.randomUUID().replace(/-/g, "");

// ====================== setup ======================

export function createGame(
  code: string,
  settings: Settings,
  hostName: string,
  now: number,
  seed: number,
): { game: Game; player: Player } {
  const teamCount = clamp(Math.round(settings.teamCount), 2, 7);
  const g: Game = {
    id: code,
    code,
    createdAt: now,
    hostPlayerId: "",
    status: "lobby",
    settings: {
      teamCount,
      phaseHours: clamp(settings.phaseHours, 0.05, 72),
      roundMinutes: clamp(settings.roundMinutes, 1, 24 * 60),
      aiNarration: settings.aiNarration,
      maxDays: clamp(Math.round(settings.maxDays || 7), 2, 30),
    },
    phaseIndex: 0,
    stage: "planning",
    phaseDeadline: 0,
    players: [],
    teams: [],
    pendingActions: {},
    actionBy: {},
    scenes: [],
    chats: [],
    log: [],
    knowledge: {},
    winnerTeam: null,
    botQueue: [],
    seq: 0,
    rngState: seed | 0,
  };
  const classes = shuffle(g, CLASSES).slice(0, teamCount);
  for (const cls of classes) {
    g.teams.push({
      id: nextId(g, "t"),
      cls,
      masterId: null,
      servantId: null,
      master: null,
      servant: null,
      servantHp: 0,
      servantMaxHp: 0,
      masterHp: 0,
      masterMaxHp: 0,
      mana: 0,
      maxMana: 0,
      commandSpells: 3,
      workshop: 0,
      servantAlive: true,
      masterAlive: true,
      fading: null,
      revealedToMaster: false,
      eliminatedAt: null,
      battleContinuationUsed: false,
    });
  }
  const player = joinGame(g, hostName, now);
  g.hostPlayerId = player.id;
  return { game: g, player };
}

/** draw a random free slot (master or servant of some team) */
export function joinGame(g: Game, name: string, now: number): Player {
  if (g.status !== "lobby") fail("เกมเริ่มไปแล้ว เข้าร่วมไม่ได้");
  const clean = name.trim().slice(0, 30);
  if (!clean) fail("กรุณาใส่ชื่อ");
  const slots: { team: Team; role: "master" | "servant" }[] = [];
  for (const t of g.teams) {
    if (!t.masterId) slots.push({ team: t, role: "master" });
    if (!t.servantId) slots.push({ team: t, role: "servant" });
  }
  if (!slots.length) fail("ห้องเต็มแล้ว");
  const slot = pick(g, slots);
  const p: Player = {
    id: nextId(g, "p"),
    token: newToken(),
    name: clean,
    isBot: false,
    teamId: slot.team.id,
    role: slot.role,
    sheetDone: false,
    lastSeen: now,
  };
  g.players.push(p);
  if (slot.role === "master") slot.team.masterId = p.id;
  else slot.team.servantId = p.id;
  return p;
}

function txt(v: unknown, max: number, label: string, required = true): string {
  const s = typeof v === "string" ? v.trim().slice(0, max) : "";
  if (required && !s) fail(`กรุณากรอก${label}`);
  return s;
}

export function submitSheet(g: Game, playerId: string, raw: Record<string, unknown>): void {
  if (g.status !== "lobby") fail("แก้ชีทได้เฉพาะก่อนเริ่มเกม");
  const p = getPlayer(g, playerId);
  const t = getTeam(g, p.teamId);
  if (p.role === "master") {
    const home = txt(raw.home, 40, "ที่ตั้งฐาน");
    if (!LOCATIONS.some((l) => l.id === home)) fail("ที่ตั้งฐานไม่ถูกต้อง");
    const sheet: MasterSheet = {
      name: txt(raw.name, 40, "ชื่อตัวละคร"),
      appearance: txt(raw.appearance, 300, "รูปลักษณ์"),
      magecraft: txt(raw.magecraft, 200, "สายเวท"),
      wish: txt(raw.wish, 300, "คำขอต่อจอก"),
      bio: txt(raw.bio, 1000, "ประวัติ", false),
      home,
    };
    t.master = sheet;
  } else {
    const npType = raw.npType as ServantSheet["npType"];
    if (!(npType in NP_TYPES)) fail("เลือกประเภทไม้ตาย");
    const bonusRaw = (raw.bonus ?? {}) as Record<string, unknown>;
    const bonus: Partial<Record<StatKey, number>> = {};
    let total = 0;
    for (const k of Object.keys(STAT_LABEL) as StatKey[]) {
      const v = Math.max(0, Math.floor(Number(bonusRaw[k] ?? 0)) || 0);
      if (v) bonus[k] = v;
      total += v;
      if (CLASS_INFO[t.cls].base[k] + v > MAX_STAT) fail(`ค่า${STAT_LABEL[k]}เกินขีดจำกัด`);
    }
    if (total > BONUS_POINTS) fail(`แต้มโบนัสเกิน ${BONUS_POINTS}`);
    t.servant = {
      trueName: txt(raw.trueName, 60, "ชื่อจริง"),
      alias: txt(raw.alias, 60, "ฉายาที่คนอื่นเห็น"),
      appearance: txt(raw.appearance, 300, "รูปลักษณ์"),
      legend: txt(raw.legend, 1000, "ตำนาน"),
      weakness: txt(raw.weakness, 200, "จุดอ่อน"),
      personality: txt(raw.personality, 200, "นิสัย"),
      npName: txt(raw.npName, 80, "ชื่อไม้ตาย"),
      npDesc: txt(raw.npDesc, 300, "คำอธิบายไม้ตาย"),
      npType,
      bonus,
    };
  }
  p.sheetDone = true;
}

function makeBot(g: Game, t: Team, role: "master" | "servant", now: number): Player {
  const p: Player = {
    id: nextId(g, "p"),
    token: newToken(),
    name: "บอท",
    isBot: true,
    teamId: t.id,
    role,
    sheetDone: true,
    lastSeen: now,
  };
  g.players.push(p);
  if (role === "master") {
    t.masterId = p.id;
    const used = new Set(g.teams.map((x) => x.master?.name));
    const name = shuffle(g, BOT_MASTER_NAMES).find((n) => !used.has(n)) ?? `มาสเตอร์ ${t.id}`;
    t.master = {
      name,
      appearance: pick(g, [
        "ใส่แว่นกรอบหนา สวมเสื้อคลุมยาว",
        "ผมสั้นเท่ ใส่แจ็กเก็ตหนัง ท่าทางมั่นใจ",
        "ชุดนักศึกษา แต่แววตาไม่ธรรมดา",
        "หญิงชราในผ้าซิ่น ถือไม้เท้าสลักลาย",
        "สูทดำเรียบกริบ สวมแหวนอัญมณีหลายวง",
      ]),
      magecraft: pick(g, BOT_MAGECRAFT),
      wish: pick(g, BOT_WISHES),
      bio: "",
      home: pick(g, LOCATIONS).id,
    };
  } else {
    t.servantId = p.id;
    const used = new Set(g.teams.map((x) => x.servant?.trueName));
    const fits = BOT_SERVANTS.filter((s) => s.classes.includes(t.cls) && !used.has(s.trueName));
    const any = BOT_SERVANTS.filter((s) => !used.has(s.trueName));
    const tpl = pick(g, fits.length ? fits : any.length ? any : BOT_SERVANTS);
    const keys = Object.keys(STAT_LABEL) as StatKey[];
    const bonus: Partial<Record<StatKey, number>> = {};
    for (let i = 0; i < BONUS_POINTS; i++) {
      const open = keys.filter((k) => CLASS_INFO[t.cls].base[k] + (bonus[k] ?? 0) < MAX_STAT);
      const k = pick(g, open);
      bonus[k] = (bonus[k] ?? 0) + 1;
    }
    t.servant = { ...tpl, bonus };
    delete (t.servant as unknown as Record<string, unknown>).classes;
  }
  t.botPersona = t.botPersona ?? pick(g, BOT_PERSONAS);
  return p;
}

function initTeamStats(t: Team) {
  const st = stats(t);
  t.servantMaxHp = 30 + st.end * 6;
  t.servantHp = t.servantMaxHp;
  t.masterMaxHp = 20;
  t.masterHp = 20;
  t.maxMana = 10 + st.mana * 2;
  t.mana = t.maxMana;
  t.commandSpells = 3;
}

export function startGame(g: Game, playerId: string, now: number): void {
  if (g.hostPlayerId !== playerId) fail("เฉพาะเจ้าของห้องที่เริ่มเกมได้");
  if (g.status !== "lobby") fail("เกมเริ่มไปแล้ว");
  const notReady = g.players.filter((p) => !p.isBot && !p.sheetDone);
  if (notReady.length) fail(`ยังกรอกชีทไม่เสร็จ: ${notReady.map((p) => p.name).join(", ")}`);
  for (const t of g.teams) {
    if (!t.masterId) makeBot(g, t, "master", now);
    if (!t.servantId) makeBot(g, t, "servant", now);
    initTeamStats(t);
    const ids = teamPlayerIds(t);
    g.chats.push({
      id: nextId(g, "c"),
      kind: "team",
      members: ids,
      title: "แชทลับระหว่างมาสเตอร์กับเซอร์แวนท์",
      open: true,
      messages: [],
    });
    // the master knows their own servant's face & class, not the secrets
    if (t.masterId) learn(g, t.masterId, t.id, { seenServant: true, seenMaster: true, pairing: true, cls: true, home: true });
    if (t.servantId)
      learn(g, t.servantId, t.id, {
        seenServant: true,
        seenMaster: true,
        pairing: true,
        cls: true,
        home: true,
        trueName: true,
        npName: true,
        weakness: true,
      });
  }
  g.status = "running";
  g.phaseIndex = 0;
  addLog(
    g,
    now,
    "all",
    "🏆 สงครามจอกศักดิ์สิทธิ์เริ่มขึ้นแล้ว",
    `จอกศักดิ์สิทธิ์ปรากฏเหนือกรุงเทพฯ ผู้ร่วมสงคราม ${g.teams.length} ทีมถูกเลือก แต่ไม่มีใครรู้ว่าอีกฝ่ายเป็นใคร... ทุกเฟสให้เลือกการกระทำของทีม แล้วเรื่องราวจะดำเนินต่อไป`,
    {
      narrate: `บทนำ: สงครามจอกศักดิ์สิทธิ์ครั้งใหม่เริ่มต้นในกรุงเทพมหานคร มีผู้ร่วมสงคราม ${g.teams.length} ทีม (ไม่มีใครรู้ตัวตนของกันและกัน) บรรยายบรรยากาศเมืองยามที่จอกศักดิ์สิทธิ์ปรากฏ`,
    },
  );
  for (const t of g.teams) {
    const own = teamPlayerIds(t);
    addLog(
      g,
      now,
      own,
      "📜 พันธสัญญา",
      `มาสเตอร์ ${t.master?.name} ได้อัญเชิญเซอร์แวนท์คลาส ${t.cls} (${CLASS_INFO[t.cls].th}) มาสำเร็จ ฐานตั้งอยู่ที่${locName(t.master!.home)} · คาถาบัญชา 3 ขีด`,
    );
  }
  beginPhase(g, now);
}

// ====================== phases ======================

function beginPhase(g: Game, now: number) {
  g.stage = "planning";
  g.pendingActions = {};
  g.actionBy = {};
  g.scenes = [];
  g.phaseDeadline = now + g.settings.phaseHours * 3_600_000;
  if (isFinalNight(g)) {
    // nobody chooses anything: the grail calls every survivor
    for (const t of activeTeams(g)) {
      g.pendingActions[t.id] = { kind: "home" };
      g.actionBy[t.id] = "grail";
    }
    return;
  }
  for (const t of activeTeams(g)) {
    if (isAllBot(g, t)) {
      g.pendingActions[t.id] = botPhaseAction(g, t);
      g.actionBy[t.id] = t.masterAlive && t.masterId ? t.masterId : t.servantId!;
    }
  }
}

export function submitPhaseAction(g: Game, playerId: string, a: PhaseAction): void {
  if (g.status !== "running" || g.stage !== "planning") fail("ตอนนี้ยังเลือกการกระทำไม่ได้");
  const p = getPlayer(g, playerId);
  const t = getTeam(g, p.teamId);
  if (!t.servantAlive) fail("ทีมของเธอออกจากสงครามแล้ว");
  if (p.role === "master" && !t.masterAlive) fail("มาสเตอร์สิ้นชีพแล้ว");
  let action: PhaseAction;
  switch (a?.kind) {
    case "explore":
      if (!LOCATIONS.some((l) => l.id === a.location)) fail("ไม่รู้จักสถานที่นี้");
      action = { kind: "explore", location: a.location, masterComes: !!a.masterComes && t.masterAlive };
      break;
    case "home":
      action = { kind: "home" };
      break;
    case "scout": {
      const target = getTeam(g, a.targetTeam);
      const k = knows(g, playerId, target.id);
      if (target.id === t.id || !target.servantAlive || !(k.seenServant || k.seenMaster)) fail("สืบได้เฉพาะทีมที่เคยพบเห็น");
      action = { kind: "scout", targetTeam: target.id };
      break;
    }
    case "raid": {
      const target = getTeam(g, a.targetTeam);
      if (target.id === t.id || !target.servantAlive) fail("เป้าหมายไม่ถูกต้อง");
      if (!knows(g, playerId, target.id).home) fail("ยังไม่รู้ที่ตั้งฐานของทีมนี้");
      action = { kind: "raid", targetTeam: target.id, masterComes: !!a.masterComes && t.masterAlive };
      break;
    }
    default:
      fail("การกระทำไม่ถูกต้อง");
  }
  g.pendingActions[t.id] = action;
  g.actionBy[t.id] = playerId;
}

/** where each team's members are during this phase */
interface Whereabouts {
  servant: string | null; // spot key or null (scouting)
  master: string | null;
}

function spotOf(g: Game, t: Team, a: PhaseAction): Whereabouts {
  const home = `home:${t.id}`;
  const m = t.masterAlive ? home : null;
  switch (a.kind) {
    case "home":
      return { servant: home, master: m };
    case "explore":
      return { servant: `loc:${a.location}`, master: t.masterAlive ? (a.masterComes ? `loc:${a.location}` : home) : null };
    case "scout":
      return { servant: null, master: m };
    case "raid":
      return {
        servant: `home:${a.targetTeam}`,
        master: t.masterAlive ? (a.masterComes ? `home:${a.targetTeam}` : home) : null,
      };
  }
}

export function isFinalNight(g: Game): boolean {
  return phaseName(g) === "night" && dayNum(g) >= g.settings.maxDays;
}

function resolvePlanning(g: Game, now: number) {
  const night = phaseName(g) === "night";
  const teams = activeTeams(g);
  if (isFinalNight(g)) {
    const parts = teams.map((t) => ({ teamId: t.id, servantPresent: true, masterPresent: t.masterAlive, fled: false }));
    const s = makeScene(g, now, "rattanakosin", "encounter", parts);
    s.final = true;
    s.maxRounds = 40;
    s.hostile = true;
    s.ambushBy = undefined;
    g.stage = "scenes";
    return;
  }
  const where = new Map<string, Whereabouts>();
  const describe = (a: PhaseAction): string => {
    switch (a.kind) {
      case "home":
        return "อยู่ฐาน พักฟื้น";
      case "explore":
        return `ออกสำรวจ${locName(a.location)}${a.masterComes ? " (มาสเตอร์ไปด้วย)" : ""}`;
      case "scout":
        return `สืบข่าวทีมของ «${servantLabel(getTeam(g, a.targetTeam))}»`;
      case "raid":
        return `บุกฐานของ «${servantLabel(getTeam(g, a.targetTeam))}»${a.masterComes ? " (มาสเตอร์ไปด้วย)" : ""}`;
    }
  };

  for (const t of teams) {
    const a = g.pendingActions[t.id];
    where.set(t.id, spotOf(g, t, a));
    addLog(g, now, teamPlayerIds(t), `🧭 ${phaseLabel(g)}`, `ทีมของเธอเลือก: ${describe(a)}`);
  }

  // ---- home rest ----
  for (const t of teams) {
    const a = g.pendingActions[t.id];
    if (a.kind !== "home") continue;
    const h = Math.ceil(t.servantMaxHp * 0.25);
    t.servantHp = clamp(t.servantHp + h, 0, t.servantMaxHp);
    t.mana = clamp(t.mana + 6, 0, t.maxMana);
    if (t.masterAlive) t.masterHp = clamp(t.masterHp + 5, 0, t.masterMaxHp);
    const extra: string[] = [];
    if (t.workshop < (t.cls === "Caster" ? 3 : 1)) {
      t.workshop += 1;
      extra.push(`เสริมเขตป้องกันฐานเป็นขั้น ${t.workshop}`);
    }
    addLog(g, now, teamPlayerIds(t), "🏠 พักที่ฐาน", [`ฟื้น HP +${h}, มานา +6`, ...extra].join(" · "));
  }

  // ---- scouting ----
  for (const t of teams) {
    const a = g.pendingActions[t.id];
    if (a.kind !== "scout" || !t.servantId) continue;
    const target = getTeam(g, a.targetTeam);
    const r = roll(g, 20) + stats(t).luck + (t.cls === "Assassin" ? 5 : 0) + (night ? 1 : 0);
    const found: string[] = [];
    if (r >= 12) {
      learn(g, t.servantId, target.id, { home: true, seenMaster: true, pairing: true });
      found.push(`พบฐานของพวกเขาที่${locName(target.master?.home ?? "")} และเห็นหน้ามาสเตอร์: ${target.master?.name} (${target.master?.appearance})`);
    }
    if (r >= 17) {
      learn(g, t.servantId, target.id, { cls: true, seenServant: true });
      found.push(`ยืนยันได้ว่าเซอร์แวนท์ของพวกเขาคือคลาส ${target.cls}`);
    }
    if (r >= 22) {
      learn(g, t.servantId, target.id, { trueName: true, weakness: true });
      found.push(`ได้ยินบทสนทนาลับ! ชื่อจริงคือ ${target.servant?.trueName} จุดอ่อน: ${target.servant?.weakness}`);
    }
    addLog(
      g,
      now,
      [t.servantId],
      "🕵️ รายงานการสืบข่าว (รู้แค่เซอร์แวนท์ — จะบอกมาสเตอร์หรือไม่ก็แล้วแต่)",
      `ทอย ${r} — ` + (found.length ? found.join("\n") : "ไม่พบเบาะแสใด ๆ"),
    );
  }

  // ---- gather spots ----
  const spots = new Map<string, Map<string, SceneParticipant>>();
  for (const t of teams) {
    const w = where.get(t.id)!;
    for (const [spot, role] of [
      [w.servant, "servant"],
      [w.master, "master"],
    ] as const) {
      if (!spot) continue;
      const m = spots.get(spot) ?? new Map<string, SceneParticipant>();
      spots.set(spot, m);
      const sp = m.get(t.id) ?? { teamId: t.id, servantPresent: false, masterPresent: false, fled: false };
      if (role === "servant") sp.servantPresent = true;
      else sp.masterPresent = true;
      m.set(t.id, sp);
    }
  }

  // ---- raids ----
  for (const target of g.teams) {
    const spot = spots.get(`home:${target.id}`);
    if (!spot) continue;
    const raiders = [...spot.values()].filter((p) => p.teamId !== target.id);
    if (!raiders.length) continue;
    const defender = spot.get(target.id);
    const homeLoc = target.master?.home ?? "rattanakosin";
    if (!defender || (!defender.servantPresent && !defender.masterPresent) || !target.servantAlive) {
      target.workshop = 0;
      for (const r of raiders) {
        const rt = getTeam(g, r.teamId);
        const ids = presentIds(rt, r);
        for (const pid of ids) learn(g, pid, target.id, { seenMaster: true });
        addLog(g, now, ids, "🏚️ ฐานว่างเปล่า", `บุกเข้าไปในฐานที่${locName(homeLoc)} แต่ไม่มีใครอยู่ ทำลายเขตป้องกันทิ้ง และพบรูปถ่ายของมาสเตอร์ ${target.master?.name}`);
      }
      addLog(g, now, teamPlayerIds(target), "🚨 ฐานถูกบุก", "มีใครบางคนบุกเข้ามาในฐานขณะที่ไม่มีใครอยู่ เขตป้องกันถูกทำลายหมด");
      continue;
    }
    makeScene(g, now, homeLoc, "raid", [...spot.values()], target.id);
  }

  // ---- encounters while exploring ----
  for (const [spot, m] of spots) {
    if (!spot.startsWith("loc:")) continue;
    const loc = spot.slice(4);
    const parts = [...m.values()];
    // exploration gains
    for (const p of parts) {
      const t = getTeam(g, p.teamId);
      if (!p.servantPresent) continue;
      const r = roll(g, 20) + stats(t).luck + (t.cls === "Rider" ? 2 : 0);
      const ids = presentIds(t, p);
      if (r >= 15) {
        t.mana = clamp(t.mana + 4, 0, t.maxMana);
        addLog(g, now, ids, `✨ สำรวจ${locName(loc)}`, `พบสายแร่เวทมนตร์ ดูดซับมานา +4 (ทอย ${r})`);
      } else {
        addLog(g, now, ids, `👣 สำรวจ${locName(loc)}`, `เดินสำรวจทั่ว${locName(loc)} (ทอย ${r})`, {
          narrate: `ทีมผู้เล่นออกสำรวจ${locName(loc)} ช่วง${night ? "กลางคืน" : "กลางวัน"} ไม่พบอะไรพิเศษ บรรยายบรรยากาศและความรู้สึกถูกจับตามองสั้น ๆ`,
        });
      }
      // stumble upon bases in this district
      for (const other of teams) {
        if (other.id === t.id || other.master?.home !== loc) continue;
        const stayed = g.pendingActions[other.id]?.kind === "home";
        if (stayed && chance(g, 0.35)) {
          for (const pid of ids) learn(g, pid, other.id, { home: true, seenMaster: true });
          addLog(g, now, ids, "🏯 พบฐานลับ", `สังเกตเห็นเขตอาคมรอบบ้านหลังหนึ่งใน${locName(loc)} และเห็นคนที่น่าจะเป็นมาสเตอร์: ${other.master?.name} (${other.master?.appearance})`);
        }
      }
    }
    const withServant = parts.filter((p) => p.servantPresent);
    if (parts.length < 2 || withServant.length < 1) continue;
    const meetP = night ? 1 : 0.6;
    if (!chance(g, meetP)) {
      const ids = parts.flatMap((p) => presentIds(getTeam(g, p.teamId), p));
      addLog(g, now, ids, "🌫️ เงาที่ผ่านไป", `รู้สึกถึงพลังเวทบางอย่างใน${locName(loc)} แต่คลาดกันไป`);
      continue;
    }
    makeScene(g, now, loc, "encounter", parts);
  }

  g.stage = "scenes";
  if (!g.scenes.some((s) => !s.ended)) endPhase(g, now);
}

function presentIds(t: Team, p: SceneParticipant): string[] {
  const ids: string[] = [];
  if (p.servantPresent && t.servantId) ids.push(t.servantId);
  if (p.masterPresent && t.masterId) ids.push(t.masterId);
  return ids;
}

function makeScene(
  g: Game,
  now: number,
  loc: string,
  kind: "encounter" | "raid",
  parts: SceneParticipant[],
  raidTarget?: string,
): Scene {
  const night = phaseName(g) === "night";
  const members = parts.flatMap((p) => presentIds(getTeam(g, p.teamId), p));
  const chatId = nextId(g, "c");
  g.chats.push({
    id: chatId,
    kind: "scene",
    members,
    title: `${kind === "raid" ? "บุกฐาน" : "เผชิญหน้า"} ที่${locName(loc)} (${phaseLabel(g)})`,
    open: true,
    messages: [],
  });
  const s: Scene = {
    id: nextId(g, "s"),
    location: loc,
    kind,
    raidTarget,
    participants: parts.map((p) => ({ ...p })),
    round: 1,
    maxRounds: night ? 6 : 2,
    roundDeadline: now + g.settings.roundMinutes * 60_000,
    servantActions: {},
    masterActions: {},
    hostile: kind === "raid",
    ended: false,
    chatId,
    revealedNames: [],
    revealedClasses: [],
    summary: [],
  };
  // ambush: an exploring Assassin sees the others first
  if (kind === "encounter") {
    const assassin = parts.find((p) => p.servantPresent && getTeam(g, p.teamId).cls === "Assassin");
    if (assassin) s.ambushBy = assassin.teamId;
  }
  g.scenes.push(s);

  // everyone present sees everyone present
  const lines: string[] = [];
  for (const p of parts) {
    const t = getTeam(g, p.teamId);
    const who: string[] = [];
    if (p.servantPresent) who.push(`เซอร์แวนท์ «${servantLabel(t)}» — ${t.servant?.appearance}`);
    if (p.masterPresent) who.push(`ผู้ใช้เวท ${t.master?.name} — ${t.master?.appearance}`);
    lines.push(`• ${who.join(" พร้อมกับ ")}`);
    for (const pid of members) {
      learn(g, pid, t.id, {
        seenServant: p.servantPresent,
        seenMaster: p.masterPresent,
        pairing: p.servantPresent && p.masterPresent,
        home: kind === "raid" && raidTarget === t.id,
      });
    }
  }
  const intro =
    kind === "raid"
      ? `การบุกฐานที่${locName(loc)}! ผู้ที่อยู่ในที่เกิดเหตุ:\n${lines.join("\n")}`
      : `ใน${locName(loc)} ${night ? "ท่ามกลางความมืด" : "กลางแสงแดด"} ผู้ร่วมสงครามได้พบกัน:\n${lines.join("\n")}`;
  s.summary.push(intro);
  addLog(
    g,
    now,
    members,
    kind === "raid" ? `🚨 บุกฐานที่${locName(loc)}` : `👁️ เผชิญหน้าที่${locName(loc)}`,
    intro +
      `\n\nเปิดห้องคุยของฉากนี้แล้ว · ${night ? "กลางคืนสู้ได้สูงสุด 6 รอบ" : "กลางวันสู้ได้แค่ 2 รอบ ก่อนผู้คนจะสังเกตเห็น"}`,
    { sceneId: s.id, narrate: `ฉากเปิด ${kind === "raid" ? "การบุกฐาน" : "การเผชิญหน้าโดยบังเอิญ"} ที่${locName(loc)} ช่วง${night ? "กลางคืน" : "กลางวัน"}\nผู้ที่อยู่ในฉาก (ใช้ฉายา ห้ามเดาชื่อจริง):\n${lines.join("\n")}` },
  );
  fillSceneActions(g, s, false);
  return s;
}

function endPhase(g: Game, now: number) {
  for (const s of g.scenes) if (!s.ended) endScene(g, s, now, "เฟสจบลง");
  for (const c of g.chats) if (c.kind === "scene") c.open = false;

  // upkeep
  for (const t of activeTeams(g)) {
    if (t.cls !== "Berserker" || g.pendingActions[t.id]?.kind === "home") t.mana = clamp(t.mana + 2, 0, t.maxMana);
    if (t.fading !== null) {
      t.fading -= 1;
      if (t.fading <= 0) {
        // late import avoided: inline kill
        t.servantAlive = false;
        t.servantHp = 0;
        t.eliminatedAt = g.phaseIndex;
        addLog(g, now, teamPlayerIds(t), "🌫️ สลายไป", "ไร้มาสเตอร์คอยส่งมานา เซอร์แวนท์ค่อย ๆ จางหายไป...");
        addLog(g, now, "all", "🕯️ วิญญาณวีรชนกลับคืนสู่จอก", `ทุกคนรู้สึกได้ว่าวิญญาณวีรชนดวงหนึ่งสลายไป (เหลือ ${activeTeams(g).length} ทีม)`);
      } else {
        addLog(g, now, teamPlayerIds(t), "⏳ ร่างกายเริ่มจางหาย", `ไม่มีมาสเตอร์ จะอยู่ได้อีก ${t.fading} เฟส`);
      }
    }
  }

  let alive = activeTeams(g);
  if (alive.length > 1 && isFinalNight(g)) {
    // the grail chooses the strongest survivor
    const best = alive.slice().sort((a, b) => b.servantHp / b.servantMaxHp - a.servantHp / a.servantMaxHp)[0];
    for (const t of alive) if (t.id !== best.id) killServantQuiet(g, t);
    alive = [best];
  }
  if (alive.length <= 1) {
    g.status = "ended";
    g.winnerTeam = alive[0]?.id ?? null;
    const w = alive[0];
    addLog(
      g,
      now,
      "all",
      "🏆 จอกศักดิ์สิทธิ์เต็มแล้ว",
      w
        ? `ผู้ชนะคือ ${w.servant?.trueName} (${w.cls}) และมาสเตอร์ ${w.master?.name}! คำขอ: "${w.master?.wish}"`
        : "ไม่มีผู้ใดเหลือรอด จอกศักดิ์สิทธิ์สลายไปพร้อมกับความเงียบ",
      {
        narrate: w
          ? `ฉากจบ: ${w.servant?.trueName} คลาส ${w.cls} และมาสเตอร์ ${w.master?.name} ชนะสงคราม คำขอต่อจอก: "${w.master?.wish}" บรรยายฉากจอกศักดิ์สิทธิ์ปรากฏและคำขอเป็นจริง`
          : "ฉากจบ: ไม่มีผู้รอดชีวิต จอกศักดิ์สิทธิ์สลายไป",
      },
    );
    return;
  }

  g.phaseIndex += 1;
  grailWhisper(g, now);
  if (isFinalNight(g)) {
    addLog(
      g,
      now,
      "all",
      "🌕 คืนสุดท้าย",
      "จอกศักดิ์สิทธิ์ใกล้เต็มเปี่ยม! ทุกทีมที่เหลือถูกดึงไปยังเกาะรัตนโกสินทร์ การต่อสู้ครั้งสุดท้ายจะไม่มีใครหนีได้ ถ้าจบคืนแล้วยังเหลือหลายทีม จอกจะเลือกผู้ที่แข็งแกร่งที่สุด",
      { narrate: "คืนสุดท้ายของสงครามจอกศักดิ์สิทธิ์ ทุกทีมที่เหลือถูกดึงไปยังเกาะรัตนโกสินทร์ จอกลอยเด่นกลางฟ้า บรรยายความยิ่งใหญ่และความตึงเครียด" },
    );
  }
  addLog(
    g,
    now,
    "all",
    `🕰️ ${phaseLabel(g)}`,
    `${phaseName(g) === "day" ? "ดวงอาทิตย์ขึ้น" : "ราตรีมาเยือน"} — เหลือผู้ร่วมสงคราม ${alive.length} ทีม เลือกการกระทำของทีมได้แล้ว`,
    {
      narrate: `เริ่ม${phaseLabel(g)} ในกรุงเทพฯ ระหว่างสงครามจอกศักดิ์สิทธิ์ เหลือผู้ร่วมสงคราม ${alive.length} ทีม เขียนบรรยากาศสั้น ๆ และข่าวลือแปลก ๆ ในเมือง 1 เรื่อง (ห้ามระบุตัวตนผู้เล่น)`,
    },
  );
  beginPhase(g, now);
}

/**
 * As the grail fills, it pulls the survivors together: from day 3 on, every
 * dawn each surviving team learns where one rival hides (fewer teams = sooner).
 */
function grailWhisper(g: Game, now: number) {
  if (phaseName(g) !== "day") return;
  const alive = activeTeams(g);
  const startDay = alive.length <= 3 ? 2 : 3;
  if (dayNum(g) < startDay) return;
  for (const t of alive) {
    const ids = teamPlayerIds(t).filter((id) => (id === t.masterId ? t.masterAlive : t.servantAlive));
    const unknown = alive.filter((o) => o.id !== t.id && !ids.every((id) => knows(g, id, o.id).home));
    if (!unknown.length) continue;
    const o = pick(g, unknown);
    for (const id of ids) learn(g, id, o.id, { home: true, seenMaster: true });
    addLog(
      g,
      now,
      ids,
      "🏆 จอกกระซิบ",
      `ในความฝัน จอกศักดิ์สิทธิ์เผยภาพบ้านหลังหนึ่งใน${locName(o.master?.home ?? "")} และใบหน้าของผู้ใช้เวท ${o.master?.name} — ศัตรูอยู่ที่นั่น`,
    );
  }
}

function killServantQuiet(g: Game, t: Team) {
  t.servantAlive = false;
  t.eliminatedAt = g.phaseIndex;
}

// ====================== combat input ======================

export function findSceneFor(g: Game, playerId: string, sceneId: string): Scene {
  const s = g.scenes.find((x) => x.id === sceneId && !x.ended) ?? fail("ฉากนี้จบไปแล้ว");
  if (!s.participants.some((p) => p.teamId === getPlayer(g, playerId).teamId)) fail("เธอไม่ได้อยู่ในฉากนี้");
  return s;
}

export function submitCombatAction(
  g: Game,
  playerId: string,
  sceneId: string,
  action: ServantCombatAction | MasterCombatAction,
): void {
  if (g.status !== "running" || g.stage !== "scenes") fail("ตอนนี้ไม่ได้อยู่ในช่วงต่อสู้");
  const s = findSceneFor(g, playerId, sceneId);
  const p = getPlayer(g, playerId);
  const t = getTeam(g, p.teamId);
  const part = s.participants.find((x) => x.teamId === t.id)!;
  if (part.fled) fail("ทีมเธอถอนตัวจากฉากนี้แล้ว");
  try {
    if (p.role === "servant") {
      if (!part.servantPresent || !t.servantAlive) fail("เซอร์แวนท์ไม่ได้อยู่ในฉากนี้");
      const a = action as ServantCombatAction;
      if (!["attack", "np", "defend", "flee", "hold"].includes(a?.kind)) fail("การกระทำไม่ถูกต้อง");
      validateServantAction(g, s, t, a);
      s.servantActions[t.id] = a;
    } else {
      if (!t.masterAlive) fail("มาสเตอร์สิ้นชีพแล้ว");
      const a = action as MasterCombatAction;
      if (!["boost", "heal", "analyze", "hide", "command", "wait"].includes(a?.kind)) fail("การกระทำไม่ถูกต้อง");
      validateMasterAction(g, s, t, a, masterPresentIn(s, t.id));
      s.masterActions[t.id] = a;
    }
  } catch (e) {
    fail((e as Error).message);
  }
}

// ====================== tick ======================

/** advance the game as far as time & submitted actions allow. returns true if anything changed */
export function tick(g: Game, now: number): boolean {
  if (g.status !== "running") return false;
  let changed = false;
  for (let guard = 0; guard < 50; guard++) {
    if (g.status !== "running") break;
    if (g.stage === "planning") {
      const teams = activeTeams(g);
      const missing = teams.filter((t) => !g.pendingActions[t.id]);
      if (missing.length && now < g.phaseDeadline) break;
      for (const t of missing) {
        const pid = aliveMemberIds(t)[0];
        g.pendingActions[t.id] = isAllBot(g, t) ? botPhaseAction(g, t) : randomPhaseAction(g, t, pid);
        g.actionBy[t.id] = "timeout";
        if (!isAllBot(g, t)) addLog(g, now, teamPlayerIds(t), "⏰ หมดเวลา", "ไม่มีใครเลือกการกระทำทันเวลา ระบบสุ่มให้แล้ว");
      }
      resolvePlanning(g, now);
      changed = true;
      continue;
    }
    // scenes
    let progressed = false;
    for (const s of g.scenes) {
      if (s.ended) continue;
      if (!sceneReady(g, s)) {
        if (now < s.roundDeadline) continue;
        const randomized = fillSceneActions(g, s, true);
        if (randomized.length) addLog(g, now, randomized, "⏰ หมดเวลา", "ไม่ได้เลือกการกระทำในรอบนี้ทันเวลา ระบบสุ่มให้แล้ว", { sceneId: s.id });
      }
      resolveRound(g, s, now);
      progressed = true;
    }
    if (g.scenes.every((s) => s.ended)) {
      endPhase(g, now);
      changed = true;
      continue;
    }
    if (!progressed) break;
    changed = true;
  }
  return changed;
}

// ====================== chat & secrets ======================

export function sendChat(g: Game, playerId: string, chatId: string, text: string, now: number): void {
  const c = g.chats.find((x) => x.id === chatId) ?? fail("ไม่พบห้องแชท");
  if (!c.members.includes(playerId)) fail("เธอไม่ได้อยู่ในห้องนี้");
  if (!c.open) fail("ห้องนี้ปิดแล้ว");
  let clean = text.trim().slice(0, 1000);
  if (!clean) fail("ข้อความว่าง");
  const p = getPlayer(g, playerId);
  const t = getTeam(g, p.teamId);
  if (c.kind === "scene" && p.role === "servant" && t.cls === "Berserker") clean = garble(g, clean);
  c.messages.push({ id: nextId(g, "m"), at: now, from: playerId, text: clean });
  if (c.messages.length > 300) c.messages.splice(0, c.messages.length - 300);
  // bots in the room will answer
  for (const mid of c.members) {
    if (mid === playerId) continue;
    const m = getPlayer(g, mid);
    const mt = getTeam(g, m.teamId);
    const alive = m.role === "master" ? mt.masterAlive : mt.servantAlive;
    if (!m.isBot || !alive) continue;
    // in a scene only one bot per team answers, and not every time
    if (c.kind === "scene" && !chance(g, 0.7)) continue;
    if (!g.botQueue.some((q) => q.chatId === c.id && q.botId === mid)) g.botQueue.push({ chatId: c.id, botId: mid });
  }
  if (!g.settings.aiNarration) flushCannedBotReplies(g, now);
}

function garble(g: Game, s: string): string {
  const words = s.split(/\s+/);
  return words.map((w) => (chance(g, 0.6) ? pick(g, ["อ๊ากกก", "กรrrr", "■■■", "ฮึ่มมม", "......"]) : w)).join(" ");
}

export function flushCannedBotReplies(g: Game, now: number): void {
  for (const q of g.botQueue.splice(0)) {
    const c = g.chats.find((x) => x.id === q.chatId);
    if (!c || !c.open) continue;
    const last = c.messages.at(-1);
    const lastSpeaker = last ? g.players.find((p) => p.id === last.from) : undefined;
    const allied = !!lastSpeaker && lastSpeaker.teamId === getPlayer(g, q.botId).teamId;
    c.messages.push({ id: nextId(g, "m"), at: now, from: q.botId, text: cannedLine(g, c.kind, allied) });
  }
}

/** a servant tells their own master who they really are */
export function revealToMaster(g: Game, playerId: string, now: number): void {
  const p = getPlayer(g, playerId);
  if (p.role !== "servant") fail("เฉพาะเซอร์แวนท์");
  const t = getTeam(g, p.teamId);
  if (!t.masterId || !t.masterAlive) fail("ไม่มีมาสเตอร์ให้บอก");
  learn(g, t.masterId, t.id, { trueName: true, npName: true, weakness: true });
  t.revealedToMaster = true;
  addLog(
    g,
    now,
    teamPlayerIds(t),
    "🤝 เปิดเผยตัวตน",
    `เซอร์แวนท์บอกชื่อจริงกับมาสเตอร์แล้ว: ${t.servant?.trueName} — ไม้ตาย「${t.servant?.npName}」`,
  );
}

export function touch(g: Game, playerId: string, now: number): void {
  const p = g.players.find((x) => x.id === playerId);
  if (p) p.lastSeen = now;
}

export function playerByToken(g: Game, token: string): Player | undefined {
  return g.players.find((p) => !p.isBot && p.token === token);
}

export { dayNum, teamOf };
