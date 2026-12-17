import {
  activeParts,
  botMasterAction,
  botServantAction,
  enemyParts,
  randomMasterAction,
  randomServantAction,
} from "./bots";
import { CLASS_INFO, NP_COST, NP_TYPES } from "./data";
import { roll, rollN } from "./dice";
import {
  activeTeams,
  addLog,
  clamp,
  getPlayer,
  getTeam,
  knows,
  learn,
  phaseName,
  servantLabel,
  stats,
} from "./helpers";
import { locName } from "./data";
import type { Game, MasterCombatAction, Scene, SceneParticipant, ServantCombatAction, Team } from "./types";

// ---------------- who has to act ----------------

export function masterPresentIn(s: Scene, teamId: string): boolean {
  return !!s.participants.find((p) => p.teamId === teamId && !p.fled && p.masterPresent);
}

/** players whose action the round waits for */
export function requiredActors(g: Game, s: Scene): { teamId: string; role: "servant" | "master" }[] {
  const out: { teamId: string; role: "servant" | "master" }[] = [];
  for (const p of activeParts(s)) {
    const t = getTeam(g, p.teamId);
    if (p.servantPresent && t.servantAlive) out.push({ teamId: t.id, role: "servant" });
    if (p.masterPresent && t.masterAlive) out.push({ teamId: t.id, role: "master" });
  }
  return out;
}

export function sceneReady(g: Game, s: Scene): boolean {
  return requiredActors(g, s).every((a) =>
    a.role === "servant" ? !!s.servantActions[a.teamId] : !!s.masterActions[a.teamId],
  );
}

/** players present in the scene (they see everything that happens in it) */
export function presentPlayers(g: Game, s: Scene): string[] {
  const ids: string[] = [];
  for (const p of s.participants) {
    if (p.fled) continue;
    const t = getTeam(g, p.teamId);
    if (p.servantPresent && t.servantId) ids.push(t.servantId);
    if (p.masterPresent && t.masterId) ids.push(t.masterId);
  }
  return ids;
}

/** everyone who was ever in the scene (for the scene chat & log) */
export function sceneWitnesses(g: Game, s: Scene): string[] {
  const chat = g.chats.find((c) => c.id === s.chatId);
  return chat ? chat.members.slice() : presentPlayers(g, s);
}

/** bots act immediately; humans who ran out of time get a random action */
export function fillSceneActions(g: Game, s: Scene, timeout: boolean): string[] {
  const randomized: string[] = [];
  for (const p of s.participants) {
    if (p.fled) continue;
    const t = getTeam(g, p.teamId);
    if (p.servantPresent && t.servantAlive && !s.servantActions[t.id] && t.servantId) {
      const pl = getPlayer(g, t.servantId);
      if (pl.isBot) s.servantActions[t.id] = botServantAction(g, s, t);
      else if (timeout) {
        s.servantActions[t.id] = randomServantAction(g, s, t);
        randomized.push(pl.id);
      }
    }
    if (t.masterAlive && !s.masterActions[t.id] && t.masterId) {
      const pl = getPlayer(g, t.masterId);
      if (pl.isBot) s.masterActions[t.id] = botMasterAction(g, s, t, p.masterPresent);
      else if (timeout && p.masterPresent) {
        s.masterActions[t.id] = randomMasterAction(g, true);
        randomized.push(pl.id);
      }
    }
  }
  return randomized;
}

// ---------------- labels ----------------

function sLabel(s: Scene, t: Team): string {
  if (s.revealedNames.includes(t.id)) return `${t.servant?.trueName} (${t.cls})`;
  if (s.revealedClasses.includes(t.id)) return `${t.cls} «${servantLabel(t)}»`;
  return `«${servantLabel(t)}»`;
}

function mLabel(t: Team): string {
  return `มาสเตอร์ ${t.master?.name ?? "?"}`;
}

function revealClass(g: Game, s: Scene, t: Team) {
  if (!s.revealedClasses.includes(t.id)) s.revealedClasses.push(t.id);
  for (const pid of presentPlayers(g, s)) learn(g, pid, t.id, { cls: true, seenServant: true });
}

function revealName(g: Game, s: Scene, t: Team) {
  revealClass(g, s, t);
  if (!s.revealedNames.includes(t.id)) s.revealedNames.push(t.id);
  for (const pid of presentPlayers(g, s)) learn(g, pid, t.id, { trueName: true, npName: true });
}

// ---------------- deaths ----------------

export function killServant(g: Game, t: Team, now: number, cause: string): void {
  if (!t.servantAlive) return;
  t.servantAlive = false;
  t.servantHp = 0;
  t.eliminatedAt = g.phaseIndex;
  t.fading = null;
  const left = activeTeams(g).length;
  addLog(
    g,
    now,
    "all",
    "🕯️ วิญญาณวีรชนกลับคืนสู่จอก",
    `ทุกคนรู้สึกได้ว่าวิญญาณวีรชนดวงหนึ่งสลายไป จอกศักดิ์สิทธิ์เต็มขึ้นอีกขั้น (เหลือผู้ร่วมสงคราม ${left} ทีม)`,
    { narrate: `วิญญาณเซอร์แวนท์ดวงหนึ่ง (ไม่ระบุตัวตน) เพิ่งถูกจอกศักดิ์สิทธิ์ดูดกลับไป เหลือผู้ร่วมสงคราม ${left} ทีม` },
  );
  const own = [t.masterId, t.servantId].filter((x): x is string => !!x);
  addLog(g, now, own, "💔 เซอร์แวนท์ของทีมเธอพ่ายแพ้", cause);
}

export function killMaster(g: Game, t: Team, now: number, cause: string): void {
  if (!t.masterAlive) return;
  t.masterAlive = false;
  t.masterHp = 0;
  t.commandSpells = 0;
  if (t.servantAlive) t.fading = t.cls === "Archer" ? 4 : 2;
  const own = [t.masterId, t.servantId].filter((x): x is string => !!x);
  addLog(
    g,
    now,
    own,
    "⚰️ มาสเตอร์สิ้นใจ",
    `${cause} — สายสัมพันธ์ขาดลง เซอร์แวนท์จะคงอยู่ได้อีก ${t.fading ?? 0} เฟสเท่านั้น`,
  );
}

// ---------------- resolution ----------------

interface Eff {
  boost: boolean;
  defend: boolean;
  hide: boolean;
  aegis: boolean;
  power: boolean;
  dealtOffense: boolean;
}

export function resolveRound(g: Game, s: Scene, now: number): void {
  const lines: string[] = [];
  const priv: { to: string[]; title: string; text: string }[] = [];
  const eff: Record<string, Eff> = {};
  const E = (id: string) =>
    (eff[id] ??= { boost: false, defend: false, hide: false, aegis: false, power: false, dealtOffense: false });
  const part = (id: string) => s.participants.find((p) => p.teamId === id)!;
  let offensive = false;

  const alivePresent = (p: SceneParticipant) => {
    const t = getTeam(g, p.teamId);
    return { t, sv: !p.fled && p.servantPresent && t.servantAlive, ms: !p.fled && p.masterPresent && t.masterAlive };
  };

  // ---- 1. master actions ----
  for (const p of s.participants) {
    const t = getTeam(g, p.teamId);
    const ma = s.masterActions[t.id];
    if (!ma || !t.masterAlive || p.fled) continue;
    const { sv, ms } = alivePresent(p);
    switch (ma.kind) {
      case "boost":
        if (ms && sv) {
          E(t.id).boost = true;
          lines.push(`✨ ${mLabel(t)} ส่งพลังเวทเสริมให้ ${sLabel(s, t)}`);
        }
        break;
      case "heal":
        if (ms && sv) {
          const h = roll(g, 6) + 3;
          t.servantHp = clamp(t.servantHp + h, 0, t.servantMaxHp);
          lines.push(`💚 ${mLabel(t)} รักษา ${sLabel(s, t)} +${h} HP`);
        }
        break;
      case "hide":
        if (ms) {
          E(t.id).hide = true;
          lines.push(`🫥 ${mLabel(t)} หลบเข้าที่กำบัง`);
        }
        break;
      case "analyze": {
        if (!ms || !t.masterId) break;
        const target = s.participants.find((x) => x.teamId === ma.targetTeam && !x.fled && x.servantPresent);
        if (!target) break;
        const tt = getTeam(g, target.teamId);
        const r = roll(g, 20) + 3;
        const found: string[] = [];
        if (r >= 12) {
          learn(g, t.masterId, tt.id, { cls: true, seenServant: true });
          found.push(`คลาสของ «${servantLabel(tt)}» คือ ${tt.cls} (${CLASS_INFO[tt.cls].th}) — ${CLASS_INFO[tt.cls].hint}`);
          const st = stats(tt);
          found.push(`ค่าพลังโดยประมาณ: พลัง ${st.str} ทนทาน ${st.end} ว่องไว ${st.agi} มานา ${st.mana} โชค ${st.luck}`);
        }
        if (r >= 18) {
          learn(g, t.masterId, tt.id, { weakness: true });
          found.push(`สังเกตเห็นจุดอ่อน: ${tt.servant?.weakness}`);
        }
        priv.push({
          to: [t.masterId],
          title: "🔍 ผลการวิเคราะห์",
          text: `ทอย ${r} — ` + (found.length ? found.join("\n") : "มองไม่ออกว่าเป็นเซอร์แวนท์คลาสอะไร"),
        });
        break;
      }
      case "command": {
        if (t.commandSpells <= 0 || !t.servantAlive) break;
        t.commandSpells -= 1;
        const where = ms ? `${mLabel(t)} ชูมือขึ้น ` : "จากที่ไกลออกไป ";
        if (ma.order === "power") {
          E(t.id).power = true;
          lines.push(`🔴 ${where}คาถาบัญชาส่องแสง! "จงใช้พลังทั้งหมด!" — ${sLabel(s, t)} ได้รับพลังมหาศาล`);
        } else if (ma.order === "restore") {
          const h = Math.ceil(t.servantMaxHp * 0.5);
          t.servantHp = clamp(t.servantHp + h, 0, t.servantMaxHp);
          t.mana = clamp(t.mana + 8, 0, t.maxMana);
          lines.push(`🔴 ${where}คาถาบัญชาส่องแสง! "จงลุกขึ้นอีกครั้ง!" — ${sLabel(s, t)} ฟื้นคืน +${h} HP`);
        } else if (ma.order === "recall") {
          if (!sv && ms) {
            // summon the servant to the master's side, from wherever it is
            for (const other of g.scenes) {
              if (other.id === s.id || other.ended) continue;
              const q = other.participants.find((x) => x.teamId === t.id && x.servantPresent && !x.fled);
              if (!q) continue;
              q.servantPresent = false;
              if (!q.masterPresent) q.fled = true;
              other.summary.push(`🔴 «${servantLabel(t)}» หายวับไปจากสนามด้วยพลังคาถาบัญชา`);
              addLog(g, now, presentPlayers(g, other), "🔴 หายวับไป", `«${servantLabel(t)}» ถูกคาถาบัญชาเรียกตัวกลับไป`, { sceneId: other.id });
            }
            p.servantPresent = true;
            const chat = g.chats.find((c) => c.id === s.chatId);
            if (chat && t.servantId && !chat.members.includes(t.servantId)) chat.members.push(t.servantId);
            for (const pid of presentPlayers(g, s)) learn(g, pid, t.id, { seenServant: true, pairing: true });
            lines.push(`🔴 ${mLabel(t)} ชูมือขึ้น คาถาบัญชาส่องแสง! "มาหาข้าเดี๋ยวนี้!" — ${sLabel(s, t)} ปรากฏตัวขึ้นข้างกาย`);
          } else if (sv) {
            lines.push(`🔴 ${where}คาถาบัญชาส่องแสง! "กลับมาหาข้า!" — ${sLabel(s, t)} หายวับไปจากสนาม`);
            p.servantPresent = false;
            if (!p.masterPresent) p.fled = true;
            // join the master if the master is in trouble elsewhere
            const other = g.scenes.find(
              (x) => x.id !== s.id && !x.ended && x.participants.some((q) => q.teamId === t.id && q.masterPresent && !q.servantPresent && !q.fled),
            );
            if (other) {
              const q = other.participants.find((x) => x.teamId === t.id)!;
              q.servantPresent = true;
              const chat = g.chats.find((c) => c.id === other.chatId);
              if (chat && t.servantId && !chat.members.includes(t.servantId)) chat.members.push(t.servantId);
              other.summary.push(`🔴 ${sLabel(other, t)} ปรากฏตัวขึ้นข้างมาสเตอร์ด้วยพลังคาถาบัญชา!`);
              addLog(g, now, presentPlayers(g, other), "🔴 การปรากฏตัวกะทันหัน", `เซอร์แวนท์ «${servantLabel(t)}» วาร์ปมาปกป้องมาสเตอร์ของตน!`, { sceneId: other.id });
              for (const pid of presentPlayers(g, other)) learn(g, pid, t.id, { seenServant: true, pairing: true });
            }
          }
        }
        break;
      }
      case "wait":
        break;
    }
  }

  // ---- 2. defensive declarations (defend / aegis) ----
  for (const p of s.participants) {
    const { t, sv } = alivePresent(p);
    const a = s.servantActions[t.id];
    if (!sv || !a) continue;
    if (a.kind === "defend") {
      E(t.id).defend = true;
      t.mana = clamp(t.mana + 2, 0, t.maxMana);
      lines.push(`🛡️ ${sLabel(s, t)} ตั้งการ์ดป้องกัน${p.masterPresent ? "มาสเตอร์" : ""}`);
    }
    if (a.kind === "np" && t.servant?.npType === "aegis") {
      if (payNp(t, E(t.id).power)) {
        E(t.id).aegis = true;
        revealName(g, s, t);
        lines.push(`🌟 ไม้ตาย「${t.servant?.npName}」! ${sLabel(s, t)} สร้างปราการที่ไม่มีสิ่งใดทะลวงได้`);
      } else lines.push(`💨 ${sLabel(s, t)} พยายามปลดปล่อยไม้ตาย แต่มานาไม่พอ`);
    }
  }

  // ---- 3. initiative ----
  const order = s.participants
    .filter((p) => alivePresent(p).sv && s.servantActions[p.teamId])
    .map((p) => {
      const t = getTeam(g, p.teamId);
      const init = roll(g, 20) + stats(t).agi + (s.round === 1 && s.ambushBy === t.id ? 100 : 0);
      return { p, t, init };
    })
    .sort((a, b) => b.init - a.init);

  const dmgServant = (target: Team, amount: number, attacker: Team, reason: string) => {
    if (E(target.id).aegis) {
      const back = roll(g, 10);
      attacker.servantHp -= back;
      lines.push(`   ↳ ปราการของ ${sLabel(s, target)} กันไว้ได้หมด และสะท้อนกลับ ${back} ดาเมจ!`);
      return;
    }
    target.servantHp -= amount;
    lines.push(`   ↳ ${reason} ${sLabel(s, target)} รับ ${amount} ดาเมจ (เหลือ ${Math.max(0, target.servantHp)}/${target.servantMaxHp})`);
  };

  for (const { p, t } of order) {
    if (!t.servantAlive || t.servantHp <= 0 || p.fled || !p.servantPresent) continue;
    const a = s.servantActions[t.id] as ServantCombatAction;
    const st = stats(t);
    const e = E(t.id);
    const ambush = s.round === 1 && s.ambushBy === t.id ? 3 : 0;
    const atkStat = t.cls === "Caster" ? st.mana : st.str;

    if (a.kind === "attack") {
      const tp = part(a.targetTeam);
      const target = g.teams.find((x) => x.id === a.targetTeam);
      if (!tp || !target || tp.fled) {
        lines.push(`❔ ${sLabel(s, t)} มองหาเป้าหมาย แต่เป้าหมายไม่อยู่แล้ว`);
        continue;
      }
      offensive = true;
      e.dealtOffense = true;
      revealClass(g, s, t);
      const knowName = t.servantId ? knows(g, t.servantId, target.id) : {};
      const d20 = roll(g, 20);
      const toHit = d20 + atkStat + (t.cls === "Archer" ? 2 : 0) + (e.boost ? 2 : 0) + ambush + (knowName.trueName ? 2 : 0);
      const nat = toHit; // displayed total
      if (a.targetRole === "master") {
        if (!tp.masterPresent || !target.masterAlive) {
          lines.push(`❔ ${sLabel(s, t)} มองหามาสเตอร์ศัตรู แต่ไม่พบ`);
          continue;
        }
        const def = 10 + (E(target.id).hide ? 5 : 0) + (E(target.id).defend ? 4 : 0) + (E(target.id).aegis ? 99 : 0);
        if (e.power || toHit >= def) {
          const dmg = roll(g, 8) + atkStat + (t.cls === "Berserker" ? 3 : 0) + (e.boost ? 2 : 0) + (e.power ? 5 : 0);
          target.masterHp -= dmg;
          lines.push(`⚔️ ${sLabel(s, t)} พุ่งเข้าหา ${mLabel(target)}! (ทอย ${nat} vs ${def}) — โดน ${dmg} ดาเมจ (เหลือ ${Math.max(0, target.masterHp)}/${target.masterMaxHp})`);
        } else {
          lines.push(`⚔️ ${sLabel(s, t)} พุ่งเข้าหา ${mLabel(target)} แต่พลาด (ทอย ${nat} vs ${def})`);
        }
        continue;
      }
      if (!tp.servantPresent || !target.servantAlive) {
        lines.push(`❔ ${sLabel(s, t)} มองหาเซอร์แวนท์ศัตรู แต่ไม่พบ`);
        continue;
      }
      const tst = stats(target);
      const home = s.kind === "raid" && s.raidTarget === target.id ? target.workshop * 2 : 0;
      const def = 10 + tst.agi + (E(target.id).defend ? 4 : 0) + home;
      const crit = d20 === 20;
      if (e.power || crit || toHit >= def) {
        let dmg =
          (crit ? rollN(g, 2, 8) : roll(g, 8)) +
          atkStat +
          (t.cls === "Berserker" ? 3 : 0) +
          (e.boost ? 2 : 0) +
          (e.power ? 5 : 0) +
          (knowName.weakness || knowName.trueName ? 3 : 0);
        if (t.cls === "Caster" && target.cls === "Saber") dmg = Math.max(1, dmg - 3);
        lines.push(`⚔️ ${sLabel(s, t)} โจมตี ${sLabel(s, target)}${crit ? " 💥คริติคอล!" : ""} (ทอย ${toHit} vs ${def})`);
        dmgServant(target, dmg, t, "");
      } else {
        lines.push(`⚔️ ${sLabel(s, t)} โจมตี ${sLabel(s, target)} แต่ถูกปัดป้อง (ทอย ${toHit} vs ${def})`);
      }
    } else if (a.kind === "np") {
      const type = t.servant?.npType ?? "strike";
      if (type === "aegis") continue; // already handled
      if (!payNp(t, e.power)) {
        lines.push(`💨 ${sLabel(s, t)} พยายามปลดปล่อยไม้ตาย แต่มานาไม่พอ จึงทำได้แค่ตั้งท่า`);
        continue;
      }
      revealName(g, s, t);
      const npRank = CLASS_INFO[t.cls].np;
      lines.push(`🌟 ไม้ตาย「${t.servant?.npName}」! (${NP_TYPES[type].th}) — ตัวตนที่แท้จริงของ ${t.servant?.trueName} ถูกเปิดเผย!`);
      if (type === "renewal") {
        const h = Math.ceil(t.servantMaxHp * 0.4);
        t.servantHp = clamp(t.servantHp + h, 0, t.servantMaxHp);
        t.mana = clamp(t.mana + 6, 0, t.maxMana);
        lines.push(`   ↳ ฟื้นคืน +${h} HP และมานา +6`);
        continue;
      }
      offensive = true;
      e.dealtOffense = true;
      const targets =
        type === "barrage"
          ? enemyParts(g, s, t.id)
              .filter((x) => x.servantPresent)
              .map((x) => getTeam(g, x.teamId))
              .filter((x) => x.servantAlive)
          : [g.teams.find((x) => x.id === a.targetTeam)].filter(
              (x): x is Team => !!x && x.servantAlive && !!part(x.id)?.servantPresent && !part(x.id)?.fled,
            );
      if (!targets.length) lines.push(`   ↳ แต่ไม่มีเป้าหมายอยู่ในระยะ`);
      for (const target of targets) {
        let dmg = type === "barrage" ? rollN(g, 2, 8) + npRank * 2 : rollN(g, 3, 10) + npRank * 3;
        if (e.power) dmg += 5;
        if (target.cls === "Saber") dmg = Math.max(1, dmg - 3);
        const save = roll(g, 20) + stats(target).luck;
        if (save >= 15 && !e.power) {
          dmg = Math.ceil(dmg / 2);
          dmgServant(target, dmg, t, `(เซฟได้ ${save} ลดครึ่ง)`);
        } else dmgServant(target, dmg, t, "");
      }
    } else if (a.kind === "flee") {
      const enemies = enemyParts(g, s, t.id).filter((x) => x.servantPresent).map((x) => getTeam(g, x.teamId));
      const best = Math.max(0, ...enemies.map((x) => stats(x).agi));
      const dc = s.final ? 999 : s.hostile || offensive ? 10 + best : 0;
      const r = roll(g, 20) + st.agi + (t.cls === "Rider" ? 5 : 0);
      if (r >= dc) {
        p.fled = true;
        lines.push(`🏃 ${sLabel(s, t)}${p.masterPresent ? " พา" + mLabel(t) : ""} ถอนตัวออกจากสนามได้สำเร็จ (ทอย ${r} vs ${dc})`);
      } else {
        lines.push(`🏃 ${sLabel(s, t)} พยายามหนี แต่ถูกขวางไว้ (ทอย ${r} vs ${dc})`);
      }
    } else if (a.kind === "hold") {
      lines.push(`💬 ${sLabel(s, t)} ยังไม่ลงมือ จับตามองอีกฝ่าย`);
    }
  }

  // ---- 4. deaths ----
  for (const p of s.participants) {
    const t = getTeam(g, p.teamId);
    if (t.servantAlive && t.servantHp <= 0) {
      if (t.cls === "Lancer" && !t.battleContinuationUsed) {
        t.battleContinuationUsed = true;
        t.servantHp = 1;
        lines.push(`🔥 ${sLabel(s, t)} ควรจะล้มลงแล้ว แต่ยังยืนหยัดด้วยความดื้อรั้น! (HP 1)`);
      } else {
        lines.push(`☠️ ${sLabel(s, t)} ล้มลงและสลายเป็นละอองแสง...`);
        killServant(g, t, now, `${sLabel(s, t)} พ่ายแพ้ที่${locName(s.location)}`);
        p.servantPresent = false;
      }
    }
    if (t.masterAlive && t.masterHp <= 0) {
      lines.push(`☠️ ${mLabel(t)} ล้มลงไม่ไหวติง...`);
      killMaster(g, t, now, `${mLabel(t)} ถูกสังหารที่${locName(s.location)}`);
      p.masterPresent = false;
    }
  }

  if (offensive) s.hostile = true;

  // ---- 5. log ----
  const witnesses = sceneWitnesses(g, s);
  const title = `⚔️ ${s.kind === "raid" ? "บุกฐาน" : "ปะทะ"} ที่${locName(s.location)} — รอบ ${s.round}`;
  const text = lines.join("\n") || "ทุกฝ่ายต่างเงียบงัน จ้องมองกันและกัน";
  s.summary.push(text);
  addLog(g, now, witnesses, title, text, {
    sceneId: s.id,
    narrate: `สถานที่: ${locName(s.location)} ช่วง${phaseName(g) === "day" ? "กลางวัน" : "กลางคืน"} รอบที่ ${s.round}\nเหตุการณ์ (ตามกฎ):\n${text}`,
  });
  for (const pv of priv) addLog(g, now, pv.to, pv.title, pv.text);

  // absent masters feel their servant through the contract
  for (const p of s.participants) {
    const t = getTeam(g, p.teamId);
    if (!p.masterPresent && t.masterAlive && t.masterId && !witnesses.includes(t.masterId)) {
      addLog(
        g,
        now,
        [t.masterId],
        "🔗 รับรู้ผ่านสายสัมพันธ์",
        t.servantAlive
          ? `เซอร์แวนท์ของเธอกำลังต่อสู้ที่${locName(s.location)} — HP ${Math.max(0, t.servantHp)}/${t.servantMaxHp}, มานา ${t.mana}`
          : "สายสัมพันธ์ขาดหายไป...",
      );
    }
  }

  // ---- 6. end or next round ----
  const stillHere = activeParts(s).filter((p) => {
    const t = getTeam(g, p.teamId);
    return (p.servantPresent && t.servantAlive) || (p.masterPresent && t.masterAlive);
  });
  const teamsWithServant = stillHere.filter((p) => p.servantPresent && getTeam(g, p.teamId).servantAlive);
  let endText = "";
  if (stillHere.length < 2 || teamsWithServant.length === 0) endText = "การปะทะจบลง ไม่มีคู่ต่อสู้เหลืออยู่ในสนาม";
  else if (!offensive && !s.final) endText = "ไม่มีฝ่ายใดลงมือ ต่างแยกย้ายกันไปอย่างระแวดระวัง";
  else if (s.round >= s.maxRounds)
    endText =
      phaseName(g) === "day"
        ? "ผู้คนเริ่มมุงดู ทุกฝ่ายต้องถอนตัวก่อนความลับของเวทมนตร์จะถูกเปิดเผย"
        : "ฟ้าเริ่มสาง ทุกฝ่ายต่างถอนตัวกลับไปพักฟื้น";

  if (endText) {
    endScene(g, s, now, endText);
    return;
  }
  s.round += 1;
  s.servantActions = {};
  s.masterActions = {};
  s.roundDeadline = now + g.settings.roundMinutes * 60_000;
  fillSceneActions(g, s, false);
}

function payNp(t: Team, power: boolean): boolean {
  if (power) return true;
  if (t.mana < NP_COST) return false;
  t.mana -= NP_COST;
  return true;
}

export function endScene(g: Game, s: Scene, now: number, why: string): void {
  s.ended = true;
  s.summary.push(`🏁 ${why}`);
  addLog(g, now, sceneWitnesses(g, s), `🏁 จบฉากที่${locName(s.location)}`, why, { sceneId: s.id });
}

export function validateServantAction(g: Game, s: Scene, t: Team, a: ServantCombatAction): void {
  const err = (m: string) => {
    throw new Error(m);
  };
  if (a.kind === "attack") {
    const p = s.participants.find((x) => x.teamId === a.targetTeam && !x.fled);
    if (!p || a.targetTeam === t.id) err("เป้าหมายไม่อยู่ในฉาก");
    if (a.targetRole === "master" && !p!.masterPresent) err("มาสเตอร์ของเป้าหมายไม่ได้อยู่ในฉาก");
    if (a.targetRole === "servant" && !p!.servantPresent) err("เซอร์แวนท์ของเป้าหมายไม่ได้อยู่ในฉาก");
  }
  if (a.kind === "np") {
    const type = t.servant?.npType;
    if (type === "strike") {
      const p = s.participants.find((x) => x.teamId === a.targetTeam && !x.fled && x.servantPresent);
      if (!p || a.targetTeam === t.id) err("ต้องเลือกเป้าหมายไม้ตาย");
    }
  }
}

export function validateMasterAction(g: Game, s: Scene, t: Team, a: MasterCombatAction, present: boolean): void {
  if (!present && a.kind !== "command" && a.kind !== "wait") throw new Error("มาสเตอร์ไม่ได้อยู่ในฉาก ใช้ได้เฉพาะคาถาบัญชา");
  if (a.kind === "command" && t.commandSpells <= 0) throw new Error("คาถาบัญชาหมดแล้ว");
  if (a.kind === "analyze" && !s.participants.some((p) => p.teamId === a.targetTeam && p.teamId !== t.id)) {
    throw new Error("เป้าหมายไม่อยู่ในฉาก");
  }
}
