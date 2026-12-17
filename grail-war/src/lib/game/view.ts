import { CLASS_INFO, LOCATIONS, NP_COST, NP_TYPES, locName } from "./data";
import { activeTeams, dayNum, knows, phaseLabel, phaseName, servantLabel, stats } from "./helpers";
import { masterPresentIn, requiredActors } from "./combat";
import type { Game, Player, Team } from "./types";

/** how a viewer refers to another player in chats */
function speakerLabel(g: Game, viewer: Player, speakerId: string): string {
  if (speakerId === "gm") return "ผู้คุมเกม";
  const sp = g.players.find((p) => p.id === speakerId);
  if (!sp) return "?";
  const t = g.teams.find((x) => x.id === sp.teamId)!;
  if (sp.id === viewer.id) return "ฉัน";
  const k = knows(g, viewer.id, t.id);
  if (sp.role === "master") {
    const n = k.seenMaster || sp.teamId === viewer.teamId ? t.master?.name ?? "มาสเตอร์" : "ผู้ใช้เวทนิรนาม";
    return sp.teamId === viewer.teamId ? `${n} (มาสเตอร์)` : n;
  }
  if (sp.teamId === viewer.teamId) {
    return k.trueName ? `${t.servant?.trueName} (เซอร์แวนท์)` : `${t.cls} (เซอร์แวนท์)`;
  }
  if (k.trueName) return `${t.servant?.trueName}`;
  if (k.cls) return `${t.cls} «${servantLabel(t)}»`;
  return `«${servantLabel(t)}»`;
}

function myTeamView(g: Game, me: Player, t: Team) {
  const k = knows(g, me.id, t.id);
  const isServant = me.role === "servant";
  const sv = t.servant;
  const partnerId = isServant ? t.masterId : t.servantId;
  const partner = g.players.find((p) => p.id === partnerId);
  return {
    id: t.id,
    cls: t.cls,
    classInfo: CLASS_INFO[t.cls],
    stats: stats(t),
    servantHp: t.servantHp,
    servantMaxHp: t.servantMaxHp,
    masterHp: t.masterHp,
    masterMaxHp: t.masterMaxHp,
    mana: t.mana,
    maxMana: t.maxMana,
    npCost: NP_COST,
    commandSpells: t.commandSpells,
    workshop: t.workshop,
    servantAlive: t.servantAlive,
    masterAlive: t.masterAlive,
    fading: t.fading,
    revealedToMaster: t.revealedToMaster,
    partner: partner ? { name: partner.isBot ? "บอท (AI)" : partner.name, isBot: partner.isBot } : null,
    master: t.master
      ? {
          name: t.master.name,
          appearance: t.master.appearance,
          magecraft: t.master.magecraft,
          home: t.master.home,
          homeName: locName(t.master.home),
          wish: isServant ? undefined : t.master.wish,
          bio: isServant ? undefined : t.master.bio,
        }
      : null,
    servant: sv
      ? {
          alias: sv.alias,
          appearance: sv.appearance,
          personality: sv.personality,
          npType: sv.npType,
          npTypeName: NP_TYPES[sv.npType].th,
          trueName: isServant || k.trueName ? sv.trueName : undefined,
          legend: isServant || k.trueName ? sv.legend : undefined,
          npName: isServant || k.npName ? sv.npName : undefined,
          npDesc: isServant || k.npName ? sv.npDesc : undefined,
          weakness: isServant || k.weakness ? sv.weakness : undefined,
        }
      : null,
    pendingAction: g.pendingActions[t.id] ?? null,
    actionBy:
      g.actionBy[t.id] === undefined
        ? null
        : g.actionBy[t.id] === "timeout"
          ? "ระบบสุ่ม"
          : g.actionBy[t.id] === me.id
            ? "ฉัน"
            : "คู่หู",
  };
}

function otherTeamsView(g: Game, me: Player) {
  const out = [];
  for (const t of g.teams) {
    if (t.id === me.teamId) continue;
    const k = knows(g, me.id, t.id);
    if (!k.seenServant && !k.seenMaster && !k.home) continue;
    out.push({
      teamId: t.id,
      servant: k.seenServant || k.cls || k.trueName
        ? {
            alias: k.seenServant ? t.servant?.alias : undefined,
            appearance: k.seenServant ? t.servant?.appearance : undefined,
            cls: k.cls ? t.cls : undefined,
            classHint: k.cls ? CLASS_INFO[t.cls].hint : undefined,
            trueName: k.trueName ? t.servant?.trueName : undefined,
            legend: k.trueName ? t.servant?.legend : undefined,
            npName: k.npName ? t.servant?.npName : undefined,
            weakness: k.weakness ? t.servant?.weakness : undefined,
          }
        : null,
      master: k.seenMaster ? { name: t.master?.name, appearance: t.master?.appearance } : null,
      paired: !!k.pairing,
      home: k.home ? t.master?.home : undefined,
      homeName: k.home ? locName(t.master?.home ?? "") : undefined,
      canScout: t.servantAlive && (k.seenServant || k.seenMaster),
      canRaid: t.servantAlive && !!k.home,
    });
  }
  return out;
}

function scenesView(g: Game, me: Player) {
  const t = g.teams.find((x) => x.id === me.teamId)!;
  const out = [];
  for (const s of g.scenes) {
    const mine = s.participants.find((p) => p.teamId === me.teamId);
    if (!mine) continue;
    const chat = g.chats.find((c) => c.id === s.chatId);
    const present = !!chat?.members.includes(me.id);
    const myRolePresent = !mine.fled && (me.role === "servant" ? mine.servantPresent : mine.masterPresent);
    const canAct =
      !s.ended &&
      !mine.fled &&
      (me.role === "servant" ? mine.servantPresent && t.servantAlive : t.masterAlive);
    const submitted = me.role === "servant" ? s.servantActions[t.id] : s.masterActions[t.id];
    const waitingFor = requiredActors(g, s).filter((a) =>
      a.role === "servant" ? !s.servantActions[a.teamId] : !s.masterActions[a.teamId],
    ).length;
    out.push({
      id: s.id,
      location: s.location,
      locationName: locName(s.location),
      kind: s.kind,
      round: s.round,
      maxRounds: s.maxRounds,
      roundDeadline: s.roundDeadline,
      ended: s.ended,
      present,
      myRolePresent,
      canAct,
      masterRemote: me.role === "master" && !masterPresentIn(s, t.id),
      submitted: submitted ?? null,
      waitingFor,
      chatId: present ? s.chatId : null,
      summary: present ? s.summary : [],
      participants: present
        ? s.participants.map((p) => {
            const pt = g.teams.find((x) => x.id === p.teamId)!;
            const own = pt.id === me.teamId;
            const k = knows(g, me.id, pt.id);
            return {
              teamId: pt.id,
              own,
              servantLabel: own
                ? me.role === "servant"
                  ? `${pt.servant?.trueName} (ฉัน)`
                  : `${pt.cls} — เซอร์แวนท์ของฉัน`
                : k.trueName
                  ? `${pt.servant?.trueName} (${pt.cls})`
                  : k.cls
                    ? `${pt.cls} «${servantLabel(pt)}»`
                    : `«${servantLabel(pt)}»`,
              masterLabel: own ? `${pt.master?.name} (มาสเตอร์ของทีม)` : pt.master?.name ?? "?",
              servantPresent: p.servantPresent && pt.servantAlive,
              masterPresent: p.masterPresent && pt.masterAlive,
              fled: p.fled,
              servantHpPct: Math.max(0, Math.round((pt.servantHp / pt.servantMaxHp) * 100)),
              masterHpPct: Math.max(0, Math.round((pt.masterHp / pt.masterMaxHp) * 100)),
            };
          })
        : [],
    });
  }
  return out;
}

export function buildView(g: Game, me: Player, now: number) {
  const t = g.teams.find((x) => x.id === me.teamId)!;
  const ended = g.status === "ended";
  return {
    now,
    me: { id: me.id, name: me.name, role: me.role, isHost: g.hostPlayerId === me.id, sheetDone: me.sheetDone },
    game: {
      code: g.code,
      status: g.status,
      stage: g.stage,
      phaseIndex: g.phaseIndex,
      phase: phaseName(g),
      day: dayNum(g),
      phaseLabel: phaseLabel(g),
      phaseDeadline: g.phaseDeadline,
      settings: g.settings,
      teamsLeft: activeTeams(g).length,
      teamsTotal: g.teams.length,
      submittedTeams: Object.keys(g.pendingActions).filter((id) => activeTeams(g).some((x) => x.id === id)).length,
      winner: ended && g.winnerTeam ? g.winnerTeam : null,
    },
    lobby:
      g.status === "lobby"
        ? {
            players: g.players.filter((p) => !p.isBot).map((p) => ({ name: p.name, ready: p.sheetDone, me: p.id === me.id })),
            freeSlots: g.teams.length * 2 - g.players.length,
            myClass: me.role === "servant" ? t.cls : null,
            myClassInfo: me.role === "servant" ? CLASS_INFO[t.cls] : null,
            mySheet: me.role === "master" ? t.master : t.servant,
          }
        : null,
    myTeam: g.status === "lobby" ? null : myTeamView(g, me, t),
    others: g.status === "lobby" ? [] : otherTeamsView(g, me),
    scenes: g.status === "running" ? scenesView(g, me) : [],
    chats: g.chats
      .filter((c) => c.members.includes(me.id))
      .map((c) => ({
        id: c.id,
        kind: c.kind,
        title: c.title,
        open: c.open,
        messages: c.messages.slice(-150).map((m) => ({
          id: m.id,
          at: m.at,
          mine: m.from === me.id,
          from: speakerLabel(g, me, m.from),
          text: m.text,
        })),
      })),
    log: g.log
      .filter((e) => e.visibleTo === "all" || e.visibleTo.includes(me.id))
      .slice(-150)
      .map((e) => ({
        id: e.id,
        at: e.at,
        day: e.day,
        phase: e.phase,
        title: e.title,
        text: e.text,
        narration: e.narration,
        pending: !!e.narrationPending,
        sceneId: e.sceneId,
      })),
    locations: LOCATIONS,
    reveal: ended
      ? g.teams.map((x) => ({
          teamId: x.id,
          cls: x.cls,
          trueName: x.servant?.trueName,
          alias: x.servant?.alias,
          npName: x.servant?.npName,
          master: x.master?.name,
          wish: x.master?.wish,
          servantPlayer: playerName(g, x.servantId),
          masterPlayer: playerName(g, x.masterId),
          winner: x.id === g.winnerTeam,
        }))
      : null,
  };
}

function playerName(g: Game, id: string | null): string {
  const p = g.players.find((x) => x.id === id);
  return p ? (p.isBot ? "บอท" : p.name) : "-";
}

export type GameView = ReturnType<typeof buildView>;
