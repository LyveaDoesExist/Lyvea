"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { STAT_LABEL, rank } from "@/lib/game/data";
import type { StatKey } from "@/lib/game/types";
import { fmtLeft, type GameView } from "./api";

type Act = (body: Record<string, unknown>) => Promise<void>;
type Tab = "phase" | "chat" | "team" | "intel" | "log";

function useNow(serverNow: number) {
  const offset = useRef(0);
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    offset.current = serverNow - Date.now();
  }, [serverNow]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + offset.current), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function seenKey(code: string, k: string) {
  return `gw-seen:${code}:${k}`;
}

export function GameScreen({ view, act, code }: { view: GameView; act: Act; code: string }) {
  const [tab, setTab] = useState<Tab>("phase");
  const [chatId, setChatId] = useState<string | null>(null);
  const [seenTick, setSeenTick] = useState(0);
  const now = useNow(view.now);
  const g = view.game;

  const unreadChat = useMemo(() => {
    if (typeof window === "undefined") return 0;
    return view.chats.reduce((n, c) => {
      const seen = Number(localStorage.getItem(seenKey(code, c.id)) ?? 0);
      return n + c.messages.filter((m) => !m.mine && m.at > seen).length;
    }, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, code, seenTick]);
  const unreadLog = useMemo(() => {
    if (typeof window === "undefined") return 0;
    const seen = Number(localStorage.getItem(seenKey(code, "log")) ?? 0);
    return view.log.filter((e) => e.at > seen).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, code, seenTick]);

  useEffect(() => {
    if (tab === "log" && view.log.length) {
      localStorage.setItem(seenKey(code, "log"), String(Math.max(...view.log.map((e) => e.at))));
      setSeenTick((x) => x + 1);
    }
  }, [tab, view.log, code]);

  const status = nowStatus(view, now);

  return (
    <>
      <div className="topbar">
        <div className="wrap">
          <div className="row">
            <Link href="/" className="small" aria-label="กลับหน้าแรก">
              ←
            </Link>
            <b className="title" style={{ fontSize: 18 }}>
              {g.status === "ended" ? "🏆 สงครามจบแล้ว" : g.phaseLabel}
            </b>
            <span className="spacer" />
            <span className="pill" title="ทีมที่ยังเหลืออยู่">
              ⚔️ {g.teamsLeft}/{g.teamsTotal}
            </span>
            <span className="pill gold" title="รหัสห้อง">
              {code}
            </span>
          </div>
          <div className="tabs nav">
            <TabBtn t="phase" tab={tab} setTab={setTab} icon="🎯" badge={status.kind === "todo" || status.kind === "fight" ? "!" : ""}>
              เล่น
            </TabBtn>
            <TabBtn t="chat" tab={tab} setTab={setTab} icon="💬" badge={unreadChat || ""}>
              แชท
            </TabBtn>
            <TabBtn t="team" tab={tab} setTab={setTab} icon="🛡️">
              ทีมฉัน
            </TabBtn>
            <TabBtn t="intel" tab={tab} setTab={setTab} icon="🗂️">
              ศัตรู
            </TabBtn>
            <TabBtn t="log" tab={tab} setTab={setTab} icon="📜" badge={unreadLog || ""}>
              เรื่องราว
            </TabBtn>
          </div>
        </div>
      </div>
      <main className="wrap has-nav">
        <button className={`banner ${status.kind}`} onClick={() => setTab("phase")}>
          <span className="ico">{status.icon}</span>
          <div>
            <b>{status.title}</b>
            {status.sub && <span>{status.sub}</span>}
          </div>
        </button>
        {tab === "phase" && (
          <PhaseTab
            view={view}
            act={act}
            now={now}
            openChat={(id) => {
              setChatId(id);
              setTab("chat");
            }}
            openLog={() => setTab("log")}
          />
        )}
        {tab === "chat" && (
          <ChatTab view={view} act={act} code={code} chatId={chatId} setChatId={setChatId} onSeen={() => setSeenTick((x) => x + 1)} />
        )}
        {tab === "team" && <TeamTab view={view} act={act} />}
        {tab === "intel" && <IntelTab view={view} />}
        {tab === "log" && <LogTab view={view} />}
      </main>
    </>
  );
}

/** the one thing the player should know right now */
function nowStatus(view: GameView, now: number): { kind: "todo" | "fight" | "done" | ""; icon: string; title: string; sub?: string } {
  const g = view.game;
  const t = view.myTeam;
  if (g.status === "ended") return { kind: "", icon: "🏆", title: "สงครามจบแล้ว", sub: "ดูเฉลยว่าใครเป็นใครได้ที่หน้า เล่น" };
  if (!t?.servantAlive) return { kind: "", icon: "💔", title: "ทีมของเธอออกจากสงครามแล้ว", sub: "ยังดูเรื่องราวและแชทต่อได้จนจบเกม" };
  const left = (ms: number) => `เหลือเวลา ${fmtLeft(ms - now)}`;
  if (g.stage === "planning") {
    if (!t.pendingAction)
      return { kind: "todo", icon: "👉", title: `ถึงตาเธอ: เลือกว่าทีมจะทำอะไร${g.phase === "day" ? "ตอนกลางวัน" : "ตอนกลางคืน"}`, sub: `${left(g.phaseDeadline)} · ถ้าไม่เลือก ระบบจะสุ่มให้` };
    const waiting = g.teamsLeft - g.submittedTeams;
    return {
      kind: "done",
      icon: "✅",
      title: "ทีมเธอเลือกแล้ว — รอทีมอื่น",
      sub: waiting > 0 ? `ยังรออีก ${waiting} ทีม · ${left(g.phaseDeadline)}` : "กำลังดำเนินเรื่อง...",
    };
  }
  const mine = view.scenes.filter((s) => !s.ended);
  const toAct = mine.find((s) => s.canAct && !s.submitted && (s.myRolePresent || s.masterRemote));
  if (toAct && toAct.present)
    return { kind: "fight", icon: "⚔️", title: `เธออยู่ในการต่อสู้ที่${toAct.locationName}! เลือกท่าของรอบ ${toAct.round}`, sub: left(toAct.roundDeadline) };
  if (toAct)
    return { kind: "", icon: "🔗", title: `เซอร์แวนท์ของเธอกำลังสู้ที่${toAct.locationName}`, sub: "เธออยู่ไกล ใช้ได้แค่คาถาบัญชา (ไม่ใช้ก็ได้)" };
  if (mine.length) {
    const s = mine[0];
    return { kind: "done", icon: "✅", title: "ส่งท่าแล้ว — รอคนอื่น", sub: `ยังรออีก ${s.waitingFor} คน · ${left(s.roundDeadline)}` };
  }
  return { kind: "", icon: "⏳", title: "ทีมอื่นกำลังปะทะกันอยู่ที่ไหนสักแห่ง", sub: "รอให้จบ แล้วเฟสใหม่จะเริ่มเอง" };
}

function TabBtn({
  t,
  tab,
  setTab,
  icon,
  badge,
  children,
}: {
  t: Tab;
  tab: Tab;
  setTab: (t: Tab) => void;
  icon: string;
  badge?: string | number;
  children: React.ReactNode;
}) {
  return (
    <button className={`tab ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>
      <span className="ti">{icon}</span> {children}
      {badge ? <span className="badge">{badge}</span> : null}
    </button>
  );
}

function Bar({ v, max, kind }: { v: number; max: number; kind?: "mana" | "master" }) {
  const pct = Math.max(0, Math.min(100, (v / Math.max(1, max)) * 100));
  return (
    <div className={`bar ${kind ?? ""} ${!kind && pct < 30 ? "low" : ""}`}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

function useRunner() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, run };
}

/** rules text: dice numbers dimmed, "↳" lines indented */
function RulesText({ text }: { text: string }) {
  return (
    <div className="rl">
      {text.split("\n").map((line, i) => {
        const sub = line.trimStart().startsWith("↳");
        const clean = sub ? line.trimStart().slice(1).trim() : line;
        const parts = clean.split(/(\((?:ทอย|เซฟได้)[^)]*\))/g);
        return (
          <div key={i} className={sub ? "sub" : ""}>
            {sub && "→ "}
            {parts.map((p, j) =>
              /^\((ทอย|เซฟได้)/.test(p) ? (
                <span key={j} className="dice">
                  {" "}
                  🎲{p.slice(1, -1)}
                </span>
              ) : (
                <span key={j}>{p}</span>
              ),
            )}
          </div>
        );
      })}
    </div>
  );
}

// ============================ PHASE ============================

function describeAction(view: GameView, a: NonNullable<NonNullable<GameView["myTeam"]>["pendingAction"]>): string {
  const loc = (id: string) => view.locations.find((l) => l.id === id)?.name ?? id;
  const other = (id: string) => {
    const o = view.others.find((x) => x.teamId === id);
    return o?.servant?.trueName ?? o?.servant?.alias ?? o?.master?.name ?? "ทีมปริศนา";
  };
  switch (a.kind) {
    case "home":
      return "🏠 อยู่ฐาน พักฟื้น";
    case "explore":
      return `🗺️ สำรวจ${loc(a.location)} · ${a.masterComes ? "มาสเตอร์ไปด้วย" : "มาสเตอร์เฝ้าบ้าน"}`;
    case "scout":
      return `🕵️ สืบข่าว ${other(a.targetTeam)}`;
    case "raid":
      return `⚔️ บุกฐานของ ${other(a.targetTeam)} · ${a.masterComes ? "มาสเตอร์ไปด้วย" : "มาสเตอร์เฝ้าบ้าน"}`;
  }
}

function PhaseTab({
  view,
  act,
  now,
  openChat,
  openLog,
}: {
  view: GameView;
  act: Act;
  now: number;
  openChat: (id: string) => void;
  openLog: () => void;
}) {
  const g = view.game;
  const t = view.myTeam!;
  if (g.status === "ended") return <EndScreen view={view} />;
  return (
    <>
      {t.servantAlive && g.stage === "planning" && <PlanningCard view={view} act={act} />}
      {view.scenes
        .filter((s) => !s.ended)
        .map((s) => (
          <SceneCard key={s.id} view={view} scene={s} act={act} now={now} openChat={openChat} />
        ))}
      {view.scenes
        .filter((s) => s.ended)
        .map((s) => (
          <SceneCard key={s.id} view={view} scene={s} act={act} now={now} openChat={openChat} />
        ))}
      <LatestLog view={view} openLog={openLog} />
    </>
  );
}

const PHASE_OPTS = [
  { k: "explore", icon: "🗺️", title: "ออกสำรวจ", desc: "ไปย่านหนึ่ง ถ้ามีทีมอื่นไปที่เดียวกันจะเจอกัน" },
  { k: "home", icon: "🏠", title: "อยู่ฐาน", desc: "ฟื้น HP 25% มานา +6 เสริมเขตป้องกัน" },
  { k: "scout", icon: "🕵️", title: "สืบข่าว", desc: "สืบทีมที่เคยเห็น อาจรู้ฐาน คลาส หรือชื่อจริง" },
  { k: "raid", icon: "⚔️", title: "บุกฐาน", desc: "บุกบ้านศัตรูที่รู้ที่ตั้งแล้ว" },
] as const;

function PlanningCard({ view, act }: { view: GameView; act: Act }) {
  const t = view.myTeam!;
  const [kind, setKind] = useState<"explore" | "home" | "scout" | "raid" | null>(null);
  const [loc, setLoc] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [masterComes, setMasterComes] = useState(false);
  const { busy, err, run } = useRunner();
  const scoutable = view.others.filter((o) => o.canScout);
  const raidable = view.others.filter((o) => o.canRaid);
  const label = (o: GameView["others"][number]) =>
    o.servant?.trueName ?? (o.servant?.cls ? `${o.servant.cls} «${o.servant.alias ?? "?"}»` : o.servant?.alias) ?? o.master?.name ?? "ทีมปริศนา";
  const placeName = (id: string) => view.locations.find((l) => l.id === id)?.name ?? id;
  const targetName = (id: string) => label(view.others.find((o) => o.teamId === id)!);

  const needsTarget = kind === "scout" || kind === "raid";
  const ready = kind && (kind !== "explore" || loc) && (!needsTarget || target);
  const summary = !kind
    ? ""
    : kind === "home"
      ? "ทั้งทีมอยู่บ้าน พักฟื้น — แต่ถ้ามีคนรู้ที่ตั้งฐาน อาจโดนบุก"
      : kind === "explore"
        ? loc
          ? `เซอร์แวนท์ไปสำรวจ${placeName(loc)} · ${masterComes ? "มาสเตอร์ไปด้วย" : "มาสเตอร์อยู่บ้านคนเดียว"}`
          : "เลือกสถานที่ก่อน"
        : kind === "scout"
          ? target
            ? `เซอร์แวนท์ไปสืบข่าว ${targetName(target)} (ผลจะรู้แค่เซอร์แวนท์) · มาสเตอร์อยู่บ้าน`
            : "เลือกเป้าหมายก่อน"
          : target
            ? `บุกฐานของ ${targetName(target)} · ${masterComes ? "มาสเตอร์ไปด้วย" : "มาสเตอร์อยู่บ้านคนเดียว"}`
            : "เลือกเป้าหมายก่อน";

  const submit = () =>
    run(async () => {
      const action =
        kind === "explore"
          ? { kind, location: loc, masterComes }
          : kind === "home"
            ? { kind }
            : kind === "scout"
              ? { kind, targetTeam: target }
              : { kind, targetTeam: target, masterComes };
      await act({ type: "phase", action });
      setKind(null);
    });

  return (
    <div className="card">
      <h2>ทีมจะทำอะไร{view.game.phase === "day" ? "ตอนกลางวัน ☀️" : "ตอนกลางคืน 🌙"}?</h2>
      {t.pendingAction && (
        <div className="chosen">
          ✅ ตอนนี้ทีมเลือก: <b>{describeAction(view, t.pendingAction)}</b>
          <div className="small muted">โดย {t.actionBy} · เปลี่ยนได้จนกว่าทุกทีมจะเลือกครบ</div>
        </div>
      )}
      <p className="hint" style={{ marginTop: 0 }}>
        เธอหรือคู่หูเลือกก็ได้ ใครกดหลังสุดคือคำตอบของทีม — ปรึกษากันในแชทลับก่อนก็ดี
      </p>

      <div className="step">
        <i>1</i> เลือกการกระทำ
      </div>
      <div className="choices">
        {PHASE_OPTS.map((o) => {
          const disabled = (o.k === "scout" && !scoutable.length) || (o.k === "raid" && !raidable.length);
          return (
            <button
              key={o.k}
              className={`choice ${kind === o.k ? "sel" : ""}`}
              disabled={disabled}
              onClick={() => {
                setKind(o.k);
                setTarget(null);
              }}
            >
              <span className="ci">{o.icon}</span>
              <b>{o.title}</b>
              <span>
                {disabled ? (o.k === "scout" ? "ยังไม่เคยเห็นใครเลย" : "ยังไม่รู้ว่าฐานใครอยู่ที่ไหน") : o.desc}
              </span>
            </button>
          );
        })}
      </div>

      {kind === "explore" && (
        <>
          <div className="step">
            <i>2</i> ไปที่ไหน?
          </div>
          <div className="chips">
            {view.locations.map((l) => (
              <button key={l.id} className={`chip ${loc === l.id ? "sel" : ""}`} onClick={() => setLoc(l.id)}>
                {l.icon} {l.name}
              </button>
            ))}
          </div>
          {loc && <p className="hint">{view.locations.find((l) => l.id === loc)?.desc}</p>}
        </>
      )}

      {needsTarget && (
        <>
          <div className="step">
            <i>2</i> {kind === "scout" ? "สืบใคร?" : "บุกบ้านใคร?"}
          </div>
          <div className="chips">
            {(kind === "scout" ? scoutable : raidable).map((o) => (
              <button key={o.teamId} className={`chip ${target === o.teamId ? "sel" : ""}`} onClick={() => setTarget(o.teamId)}>
                {label(o)}
                {o.homeName ? ` · 🏠${o.homeName}` : ""}
              </button>
            ))}
          </div>
        </>
      )}

      {(kind === "explore" || kind === "raid") && t.masterAlive && (
        <>
          <div className="step">
            <i>3</i> มาสเตอร์ไปด้วยไหม?
          </div>
          <div className="choices">
            <button className={`choice ${masterComes ? "sel" : ""}`} onClick={() => setMasterComes(true)}>
              <span className="ci">🧙</span>
              <b>ไปด้วยกัน</b>
              <span>ช่วยเสริมพลัง/รักษาได้ แต่ศัตรูโจมตีมาสเตอร์ได้</span>
            </button>
            <button className={`choice ${!masterComes ? "sel" : ""}`} onClick={() => setMasterComes(false)}>
              <span className="ci">🏠</span>
              <b>มาสเตอร์เฝ้าบ้าน</b>
              <span>ปลอดภัยกว่าในสนาม แต่ถ้ามีคนบุกบ้าน จะอยู่คนเดียว</span>
            </button>
          </div>
        </>
      )}

      {kind && (
        <div className="summary">
          <div className="small muted">สรุป</div>
          <div style={{ marginBottom: 10 }}>{summary}</div>
          <button className="wide" disabled={busy || !ready} onClick={submit}>
            {t.pendingAction ? "เปลี่ยนเป็นแบบนี้" : "ยืนยัน"}
          </button>
        </div>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}

type SceneV = GameView["scenes"][number];

function Fighter({ side, icon, name, pct, kind, gone }: { side: "us" | "them"; icon: string; name: string; pct: number; kind?: "master"; gone?: boolean }) {
  return (
    <div className={`fighter ${side} ${gone ? "gone" : ""}`}>
      <span className="fi">{icon}</span>
      <div className="fn">
        <div>{name}</div>
        {!gone && <Bar v={pct} max={100} kind={kind} />}
      </div>
      <span className="pct">{gone ? "ไม่อยู่" : `${pct}%`}</span>
    </div>
  );
}

function SceneCard({
  view,
  scene: s,
  act,
  now,
  openChat,
}: {
  view: GameView;
  scene: SceneV;
  act: Act;
  now: number;
  openChat: (id: string) => void;
}) {
  const isServant = view.me.role === "servant";
  const t = view.myTeam!;
  if (!s.present) {
    if (s.ended) return null;
    return (
      <div className="card">
        <h2>🔗 เซอร์แวนท์ของเธอกำลังสู้ที่{s.locationName}</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          เธอไม่ได้อยู่ที่นั่น แต่รับรู้ผ่านสายสัมพันธ์ได้
        </p>
        <Fighter side="us" icon="⚔️" name="เซอร์แวนท์ของฉัน" pct={Math.max(0, Math.round((t.servantHp / t.servantMaxHp) * 100))} />
        {s.canAct && <MasterActions view={view} scene={s} act={act} remote />}
      </div>
    );
  }
  const us = s.participants.filter((p) => p.own);
  const them = s.participants.filter((p) => !p.own);
  const rounds = s.summary.slice(1).reverse();
  return (
    <div className="card" style={s.ended ? { opacity: 0.8 } : undefined}>
      <div className="row">
        <h2 style={{ margin: 0, flex: 1 }}>
          {s.kind === "raid" ? "🚨 บุกฐาน" : "⚔️ ปะทะ"} · {s.locationName}
        </h2>
        {s.ended ? <span className="pill">จบแล้ว</span> : <span className="pill red">รอบ {s.round}/{s.maxRounds}</span>}
      </div>
      {!s.ended && <p className="hint">⏱ {fmtLeft(s.roundDeadline - now)} · รออีก {s.waitingFor} คน</p>}

      <div className="side-title us">ฝ่ายเรา</div>
      {us.map((p) => (
        <div key={p.teamId}>
          <Fighter side="us" icon="⚔️" name={p.servantLabel} pct={p.servantHpPct} gone={!p.servantPresent || p.fled} />
          <Fighter side="us" icon="🧙" name={p.masterLabel} pct={p.masterHpPct} kind="master" gone={!p.masterPresent || p.fled} />
        </div>
      ))}
      <div className="side-title them">ฝ่ายตรงข้าม</div>
      {them.map((p) => (
        <div key={p.teamId}>
          {(p.servantPresent || !p.masterPresent) && (
            <Fighter side="them" icon="⚔️" name={p.fled ? `${p.servantLabel} (หนีไปแล้ว)` : p.servantLabel} pct={p.servantHpPct} gone={!p.servantPresent || p.fled} />
          )}
          {p.masterPresent && <Fighter side="them" icon="🧙" name={p.masterLabel} pct={p.masterHpPct} kind="master" gone={p.fled} />}
        </div>
      ))}

      {s.chatId && (
        <button className="ghost small" style={{ marginTop: 6 }} onClick={() => openChat(s.chatId!)}>
          💬 คุยกับคนในฉากนี้
        </button>
      )}

      {!s.ended && s.canAct && (isServant ? <ServantActions view={view} scene={s} act={act} /> : <MasterActions view={view} scene={s} act={act} remote={s.masterRemote} />)}

      {rounds.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="round">
            <h5>เกิดอะไรขึ้นล่าสุด</h5>
            <RulesText text={rounds[0]} />
          </div>
          {rounds.length > 1 && (
            <details>
              <summary>ดูรอบก่อนหน้า ({rounds.length - 1})</summary>
              {rounds.slice(1).map((x, i) => (
                <div key={i} className="round">
                  <RulesText text={x} />
                </div>
              ))}
            </details>
          )}
        </div>
      )}
      {s.summary[0] && (
        <details style={{ marginTop: 8 }}>
          <summary>ตอนเจอกัน ใครอยู่ในฉากบ้าง</summary>
          <RulesText text={s.summary[0]} />
        </details>
      )}
    </div>
  );
}

type Pick = { kind: string; teamId?: string; role?: string; order?: string };

function sameAs(sub: unknown, p: Pick | null): boolean {
  if (!sub || !p) return false;
  const x = sub as Record<string, unknown>;
  return x.kind === p.kind && (p.teamId === undefined || x.targetTeam === p.teamId) && (p.role === undefined || x.targetRole === p.role) && (p.order === undefined || x.order === p.order);
}

function describeCombat(sub: Record<string, unknown> | null, s: SceneV): string {
  if (!sub) return "";
  const name = (id: unknown) => {
    const p = s.participants.find((x) => x.teamId === id);
    return p ? p.servantLabel : "?";
  };
  const mname = (id: unknown) => s.participants.find((x) => x.teamId === id)?.masterLabel ?? "?";
  switch (sub.kind) {
    case "attack":
      return `⚔️ โจมตี ${sub.targetRole === "master" ? mname(sub.targetTeam) : name(sub.targetTeam)}`;
    case "np":
      return `🌟 ใช้ไม้ตาย`;
    case "defend":
      return "🛡️ ป้องกัน";
    case "flee":
      return "🏃 หนี";
    case "hold":
      return "💬 รอ/เจรจา";
    case "boost":
      return "✨ เสริมพลัง";
    case "heal":
      return "💚 รักษา";
    case "hide":
      return "🫥 หลบซ่อน";
    case "analyze":
      return `🔍 วิเคราะห์ ${name(sub.targetTeam)}`;
    case "command":
      return `🔴 คาถาบัญชา`;
    case "wait":
      return "⏸️ รอ";
  }
  return "";
}

function ServantActions({ view, scene: s, act }: { view: GameView; scene: SceneV; act: Act }) {
  const t = view.myTeam!;
  const { busy, err, run } = useRunner();
  const [move, setMove] = useState<string | null>(null);
  const [tgt, setTgt] = useState<string | null>(null);
  const enemies = s.participants.filter((p) => !p.own && !p.fled);
  const atkTargets = enemies.flatMap((p) => [
    ...(p.servantPresent ? [{ key: `${p.teamId}:servant`, teamId: p.teamId, role: "servant", label: `⚔️ ${p.servantLabel}` }] : []),
    ...(p.masterPresent ? [{ key: `${p.teamId}:master`, teamId: p.teamId, role: "master", label: `🧙 ${p.masterLabel}` }] : []),
  ]);
  const npTargets = enemies.filter((p) => p.servantPresent);
  const npType = t.servant?.npType;
  const canNp = t.mana >= t.npCost;

  const moves = [
    { k: "attack", icon: "⚔️", title: "โจมตี", desc: "ทอย d20 + พลัง ชนะค่าป้องกันศัตรูได้ = โดน", off: !atkTargets.length },
    {
      k: "np",
      icon: "🌟",
      title: "ไม้ตาย",
      desc: canNp ? `${t.servant?.npTypeName} · ใช้มานา ${t.npCost} · ⚠️ ทุกคนจะรู้ชื่อจริงเธอ` : `มานาไม่พอ (ต้อง ${t.npCost} มี ${t.mana})`,
      off: !canNp,
    },
    { k: "defend", icon: "🛡️", title: "ป้องกัน", desc: "ป้องกัน +4 คุ้มกันมาสเตอร์ด้วย มานา +2" },
    { k: "flee", icon: "🏃", title: "หนี", desc: "ทอยว่องไวแข่งกับศัตรู สำเร็จ = ทั้งทีมออกจากฉาก" },
    { k: "hold", icon: "💬", title: "รอ / เจรจา", desc: "ไม่ลงมือ ถ้าทุกฝ่ายไม่ลงมือ จะแยกย้ายกัน" },
  ];
  const needTarget = move === "attack" || (move === "np" && npType === "strike");
  const pick: Pick | null = !move
    ? null
    : move === "attack"
      ? (() => {
          const x = atkTargets.find((y) => y.key === tgt);
          return x ? { kind: "attack", teamId: x.teamId, role: x.role } : null;
        })()
      : move === "np"
        ? npType === "strike"
          ? tgt
            ? { kind: "np", teamId: tgt }
            : null
          : { kind: "np" }
        : { kind: move };

  const send = () =>
    run(async () => {
      if (!pick) return;
      const action =
        pick.kind === "attack"
          ? { kind: "attack", targetTeam: pick.teamId, targetRole: pick.role }
          : pick.kind === "np"
            ? { kind: "np", targetTeam: pick.teamId ?? npTargets[0]?.teamId ?? "" }
            : { kind: pick.kind };
      await act({ type: "combat", sceneId: s.id, action });
    });

  return (
    <>
      <div className="step">
        <i>1</i> เลือกท่าของเซอร์แวนท์ <span className="small muted">· มานา {t.mana}/{t.maxMana}</span>
      </div>
      {s.submitted && (
        <div className="chosen">
          ✅ ส่งแล้ว: <b>{describeCombat(s.submitted as Record<string, unknown>, s)}</b>
          <div className="small muted">เปลี่ยนได้จนกว่ารอบจะคิดผล</div>
        </div>
      )}
      <div className="choices">
        {moves.map((m) => (
          <button
            key={m.k}
            disabled={m.off}
            className={`choice ${move === m.k ? "sel" : ""}`}
            onClick={() => {
              setMove(m.k);
              setTgt(null);
            }}
          >
            <span className="ci">{m.icon}</span>
            <b>{m.title}</b>
            <span>{m.desc}</span>
          </button>
        ))}
      </div>
      {needTarget && (
        <>
          <div className="step">
            <i>2</i> เลือกเป้าหมาย
          </div>
          <div className="chips">
            {(move === "attack" ? atkTargets : npTargets.map((p) => ({ key: p.teamId, label: `⚔️ ${p.servantLabel}` }))).map((x) => (
              <button key={x.key} className={`chip ${tgt === x.key ? "sel" : ""}`} onClick={() => setTgt(x.key)}>
                {x.label}
              </button>
            ))}
          </div>
          {move === "attack" && <p className="hint">โจมตีมาสเตอร์ได้ ถ้ามาสเตอร์ตาย เซอร์แวนท์ศัตรูจะค่อย ๆ หายไปใน 2 เฟส</p>}
        </>
      )}
      {move && (
        <button className="wide" style={{ marginTop: 12 }} disabled={busy || !pick || sameAs(s.submitted, pick)} onClick={send}>
          {sameAs(s.submitted, pick) ? "✅ ส่งท่านี้แล้ว" : s.submitted ? "เปลี่ยนเป็นท่านี้" : "ส่งท่า"}
        </button>
      )}
      {err && <div className="err">{err}</div>}
    </>
  );
}

function MasterActions({ view, scene: s, act, remote }: { view: GameView; scene: SceneV; act: Act; remote: boolean }) {
  const t = view.myTeam!;
  const { busy, err, run } = useRunner();
  const [move, setMove] = useState<string | null>(null);
  const [tgt, setTgt] = useState<string | null>(null);
  const enemies = s.participants.filter((p) => !p.own && !p.fled && p.servantPresent);

  const moves = [
    { k: "boost", icon: "✨", title: "เสริมพลัง", desc: "เซอร์แวนท์ตีโดน +2 ดาเมจ +2 รอบนี้" },
    { k: "heal", icon: "💚", title: "รักษา", desc: "ฟื้น HP เซอร์แวนท์ 4–9" },
    { k: "analyze", icon: "🔍", title: "วิเคราะห์", desc: "ดูคลาส ค่าพลัง หรือจุดอ่อนศัตรู (รู้คนเดียว)", off: !enemies.length },
    { k: "hide", icon: "🫥", title: "หลบซ่อน", desc: "ตัวเองป้องกัน +5 รอบนี้" },
    { k: "wait", icon: "⏸️", title: "รอ", desc: "ไม่ทำอะไร" },
  ];
  const cmds = [
    { order: "power", title: "ใช้พลังทั้งหมด!", desc: "โจมตีโดนแน่นอน +5 ดาเมจ / ไม้ตายไม่ใช้มานา" },
    { order: "restore", title: "จงฟื้นคืน!", desc: "ฟื้น HP เซอร์แวนท์ 50% มานา +8" },
    {
      order: "recall",
      title: remote ? "กลับมาหาข้า!" : "หนีไปเดี๋ยวนี้!",
      desc: remote ? "ดึงเซอร์แวนท์ออกจากการต่อสู้ทันที" : "เซอร์แวนท์ออกจากฉากทันที (หรือวาร์ปมาช่วยถ้าเธอโดนบุก)",
    },
  ];
  const pick: Pick | null = !move
    ? null
    : move.startsWith("cmd:")
      ? { kind: "command", order: move.slice(4) }
      : move === "analyze"
        ? tgt
          ? { kind: "analyze", teamId: tgt }
          : null
        : { kind: move };

  const send = () =>
    run(async () => {
      if (!pick) return;
      if (pick.kind === "command" && !confirm(`ใช้คาถาบัญชา? เหลือ ${t.commandSpells} ขีด ใช้แล้วไม่คืน`)) return;
      const action =
        pick.kind === "command"
          ? { kind: "command", order: pick.order }
          : pick.kind === "analyze"
            ? { kind: "analyze", targetTeam: pick.teamId }
            : { kind: pick.kind };
      await act({ type: "combat", sceneId: s.id, action });
    });

  return (
    <>
      {s.submitted && (
        <div className="chosen" style={{ marginTop: 12 }}>
          ✅ ส่งแล้ว: <b>{describeCombat(s.submitted as Record<string, unknown>, s)}</b>
          <div className="small muted">เปลี่ยนได้จนกว่ารอบจะคิดผล</div>
        </div>
      )}
      {!remote && (
        <>
          <div className="step">
            <i>1</i> เลือกสิ่งที่มาสเตอร์จะทำ
          </div>
          <div className="choices">
            {moves.map((m) => (
              <button
                key={m.k}
                disabled={m.off}
                className={`choice ${move === m.k ? "sel" : ""}`}
                onClick={() => {
                  setMove(m.k);
                  setTgt(null);
                }}
              >
                <span className="ci">{m.icon}</span>
                <b>{m.title}</b>
                <span>{m.desc}</span>
              </button>
            ))}
          </div>
          {move === "analyze" && (
            <>
              <div className="step">
                <i>2</i> วิเคราะห์ใคร?
              </div>
              <div className="chips">
                {enemies.map((p) => (
                  <button key={p.teamId} className={`chip ${tgt === p.teamId ? "sel" : ""}`} onClick={() => setTgt(p.teamId)}>
                    {p.servantLabel}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
      <div className="cmdbox">
        <div className="row" style={{ marginBottom: 8 }}>
          <b style={{ color: "#ffb3b1", flex: 1 }}>🔴 คาถาบัญชา (ใช้ได้แม้อยู่ไกล)</b>
          <span className="spells">
            {[0, 1, 2].map((i) => (
              <i key={i} className={i < t.commandSpells ? "on" : ""} />
            ))}
          </span>
        </div>
        <div className="choices">
          {cmds.map((c) => (
            <button
              key={c.order}
              disabled={t.commandSpells <= 0}
              className={`choice red ${move === `cmd:${c.order}` ? "sel" : ""}`}
              onClick={() => setMove(`cmd:${c.order}`)}
            >
              <b>{c.title}</b>
              <span>{c.desc}</span>
            </button>
          ))}
        </div>
        {remote && <p className="hint">เธออยู่ไกล รอบจะไม่รอเธอ ไม่ใช้ก็ได้</p>}
      </div>
      {move && (
        <button
          className={`wide ${pick?.kind === "command" ? "danger" : ""}`}
          style={{ marginTop: 12 }}
          disabled={busy || !pick || sameAs(s.submitted, pick)}
          onClick={send}
        >
          {sameAs(s.submitted, pick) ? "✅ ส่งแล้ว" : pick?.kind === "command" ? "ใช้คาถาบัญชา" : s.submitted ? "เปลี่ยนเป็นอันนี้" : "ยืนยัน"}
        </button>
      )}
      {err && <div className="err">{err}</div>}
    </>
  );
}

function LatestLog({ view, openLog }: { view: GameView; openLog?: () => void }) {
  // skip combat rounds already shown in the scene cards
  const last = view.log
    .filter((e) => !e.sceneId)
    .slice(-3)
    .reverse();
  if (!last.length) return null;
  return (
    <div className="card">
      <div className="row">
        <h3 style={{ margin: 0, flex: 1 }}>📜 เรื่องราวล่าสุด</h3>
        {openLog && (
          <button className="ghost small" onClick={openLog}>
            ดูทั้งหมด
          </button>
        )}
      </div>
      <div style={{ marginTop: 10 }}>
        {last.map((e) => (
          <LogItem key={e.id} e={e} />
        ))}
      </div>
    </div>
  );
}

// ============================ CHAT ============================

function ChatTab({
  view,
  act,
  code,
  chatId,
  setChatId,
  onSeen,
}: {
  view: GameView;
  act: Act;
  code: string;
  chatId: string | null;
  setChatId: (id: string) => void;
  onSeen: () => void;
}) {
  const chats = view.chats.slice().sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "team" ? -1 : 1;
    if (a.open !== b.open) return a.open ? -1 : 1;
    return b.id.localeCompare(a.id, undefined, { numeric: true });
  });
  const current = chats.find((c) => c.id === chatId) ?? chats[0];
  const [text, setText] = useState("");
  const { busy, err, run } = useRunner();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!current) return;
    const last = current.messages.at(-1)?.at ?? 0;
    localStorage.setItem(seenKey(code, current.id), String(last));
    onSeen();
    box.current?.scrollTo({ top: box.current.scrollHeight });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, current?.messages.length]);

  if (!current) return <div className="card muted">ยังไม่มีห้องแชท</div>;

  const send = () =>
    run(async () => {
      if (!text.trim()) return;
      await act({ type: "chat", chatId: current.id, text });
      setText("");
    });

  return (
    <div className="card">
      <div className="chatlist">
        {chats.map((c) => {
          const seen = typeof window === "undefined" ? 0 : Number(localStorage.getItem(seenKey(code, c.id)) ?? 0);
          const unread = c.messages.filter((m) => !m.mine && m.at > seen).length;
          return (
            <button key={c.id} className={`small ${c.id === current.id ? "" : "ghost"}`} onClick={() => setChatId(c.id)}>
              {c.kind === "team" ? "🔒 แชทลับทีม" : `${c.open ? "⚔️" : "📁"} ${c.title}`}
              {unread ? <span className="badge">{unread}</span> : null}
            </button>
          );
        })}
      </div>
      <p className="small muted">
        {current.kind === "team"
          ? "คุยลับระหว่างมาสเตอร์กับเซอร์แวนท์ — ไม่มีใครอื่นเห็น"
          : current.open
            ? "ทุกคนที่อยู่ในฉากเห็นข้อความนี้ (ห้องจะปิดเมื่อจบเฟส)"
            : "ห้องนี้ปิดแล้ว (อ่านได้อย่างเดียว)"}
      </p>
      <div className="msgs" ref={box}>
        {current.messages.length === 0 && <div className="muted small">ยังไม่มีข้อความ</div>}
        {current.messages.map((m) => (
          <div key={m.id} className={`msg ${m.mine ? "mine" : ""}`}>
            {!m.mine && <span className="who">{m.from}</span>}
            {m.text}
          </div>
        ))}
      </div>
      {current.open && (
        <div className="row" style={{ marginTop: 8 }}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && send()}
            placeholder="พิมพ์ข้อความ..."
            maxLength={1000}
            style={{ flex: 1 }}
          />
          <button disabled={busy || !text.trim()} onClick={send}>
            ส่ง
          </button>
        </div>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}

// ============================ TEAM ============================

function TeamTab({ view, act }: { view: GameView; act: Act }) {
  const t = view.myTeam!;
  const isServant = view.me.role === "servant";
  const { busy, err, run } = useRunner();
  const sv = t.servant;
  const m = t.master;
  const unknown = <span className="unknown">ยังไม่รู้ (เซอร์แวนท์ยังไม่บอก)</span>;
  return (
    <>
      <div className="card">
        <div className="row">
          <h2 style={{ margin: 0 }}>
            {isServant ? `เธอคือ ${sv?.trueName}` : `เธอคือมาสเตอร์ ${m?.name}`}
          </h2>
          <span className="spacer" />
          <span className="pill gold">
            {t.cls} · {t.classInfo.th}
          </span>
        </div>
        <p className="small muted">
          คู่หู: {t.partner?.name ?? "-"} · ฐาน: {m?.homeName} · เขตป้องกันขั้น {t.workshop}
        </p>
        <div className="grid2" style={{ gap: 10 }}>
          <div>
            <div className="small">
              ⚔️ HP เซอร์แวนท์ {Math.max(0, t.servantHp)}/{t.servantMaxHp} {!t.servantAlive && "☠️"}
            </div>
            <Bar v={t.servantHp} max={t.servantMaxHp} />
            <div className="small" style={{ marginTop: 6 }}>
              🔷 มานา {t.mana}/{t.maxMana}
            </div>
            <Bar v={t.mana} max={t.maxMana} kind="mana" />
          </div>
          <div>
            <div className="small">
              🧙 HP มาสเตอร์ {Math.max(0, t.masterHp)}/{t.masterMaxHp} {!t.masterAlive && "☠️"}
            </div>
            <Bar v={t.masterHp} max={t.masterMaxHp} kind="master" />
            <div className="small" style={{ marginTop: 6 }}>
              🔴 คาถาบัญชา{" "}
              <span className="spells">
                {[0, 1, 2].map((i) => (
                  <i key={i} className={i < t.commandSpells ? "on" : ""} />
                ))}
              </span>
            </div>
          </div>
        </div>
        {t.fading !== null && <p className="err">⏳ ไม่มีมาสเตอร์ เซอร์แวนท์จะอยู่ได้อีก {t.fading} เฟส</p>}
        <div className="stats" style={{ marginTop: 12 }}>
          {(Object.keys(STAT_LABEL) as StatKey[]).map((k) => (
            <div key={k}>
              <span>{STAT_LABEL[k]}</span>
              <b>{rank(t.stats[k])}</b>
            </div>
          ))}
        </div>
        <p className="small" style={{ marginTop: 10 }}>
          <b>{t.classInfo.passive}</b>: {t.classInfo.passiveDesc}
        </p>
      </div>

      <div className="grid2">
        <div className="card">
          <h3>เซอร์แวนท์</h3>
          <div className="intel">
            <dl>
              <dt>ฉายา</dt>
              <dd>{sv?.alias}</dd>
              <dt>ชื่อจริง</dt>
              <dd>{sv?.trueName ?? unknown}</dd>
              <dt>รูปลักษณ์</dt>
              <dd>{sv?.appearance}</dd>
              <dt>นิสัย</dt>
              <dd>{sv?.personality}</dd>
              <dt>ตำนาน</dt>
              <dd>{sv?.legend ?? unknown}</dd>
              <dt>จุดอ่อน</dt>
              <dd>{sv?.weakness ?? unknown}</dd>
              <dt>ไม้ตาย</dt>
              <dd>
                {sv?.npName ? `${sv.npName} — ${sv.npDesc}` : unknown} <span className="pill">{sv?.npTypeName}</span>
              </dd>
            </dl>
          </div>
          {isServant && t.masterAlive && !t.revealedToMaster && (
            <>
              <button
                disabled={busy}
                className="ghost"
                onClick={() => {
                  if (confirm("บอกชื่อจริง ไม้ตาย และจุดอ่อนให้มาสเตอร์รู้?")) run(() => act({ type: "reveal" }));
                }}
              >
                🤝 เปิดเผยตัวตนให้มาสเตอร์
              </button>
              <p className="small muted">มาสเตอร์ยังไม่รู้ชื่อจริงของเธอ จะบอกตอนไหนก็ได้ หรือไม่บอกเลยก็ได้</p>
            </>
          )}
          {isServant && t.revealedToMaster && <p className="small ok">มาสเตอร์รู้ตัวตนของเธอแล้ว</p>}
          {err && <div className="err">{err}</div>}
        </div>
        <div className="card">
          <h3>มาสเตอร์</h3>
          <div className="intel">
            <dl>
              <dt>ชื่อ</dt>
              <dd>{m?.name}</dd>
              <dt>รูปลักษณ์</dt>
              <dd>{m?.appearance}</dd>
              <dt>สายเวท</dt>
              <dd>{m?.magecraft}</dd>
              <dt>ฐาน</dt>
              <dd>{m?.homeName}</dd>
              {!isServant && (
                <>
                  <dt>คำขอ</dt>
                  <dd>{m?.wish}</dd>
                </>
              )}
            </dl>
          </div>
        </div>
      </div>
    </>
  );
}

// ============================ INTEL ============================

function IntelTab({ view }: { view: GameView }) {
  const u = <span className="unknown">ไม่ทราบ</span>;
  return (
    <div className="card">
      <h2>🗂️ สมุดข้อมูลศัตรู</h2>
      <p className="small muted">
        สิ่งที่เธอรู้ด้วยตัวเอง (จากการเจอ สู้ สืบ หรือวิเคราะห์) — ข้อมูลที่คู่หูรู้ ต้องถามกันในแชทลับเอง
      </p>
      {view.others.length === 0 && <p className="muted">ยังไม่เคยพบใครเลย... ลองออกไปสำรวจดูสิ</p>}
      {view.others.map((o) => (
        <div key={o.teamId} className="intel">
          <b className="title" style={{ fontSize: 16 }}>
            {o.servant?.trueName ?? o.servant?.alias ?? o.master?.name ?? "ทีมปริศนา"}
          </b>{" "}
          {o.servant?.cls && <span className="pill gold">{o.servant.cls}</span>}{" "}
          {o.canRaid && <span className="pill red">รู้ที่ตั้งฐาน</span>}
          <dl>
            <dt>เซอร์แวนท์</dt>
            <dd>{o.servant?.alias ? `${o.servant.alias} — ${o.servant.appearance}` : u}</dd>
            <dt>คลาส</dt>
            <dd>{o.servant?.cls ? `${o.servant.cls} (${o.servant.classHint})` : u}</dd>
            <dt>ชื่อจริง</dt>
            <dd>{o.servant?.trueName ?? u}</dd>
            {o.servant?.legend && (
              <>
                <dt>ตำนาน</dt>
                <dd>{o.servant.legend}</dd>
              </>
            )}
            <dt>ไม้ตาย</dt>
            <dd>{o.servant?.npName ?? u}</dd>
            <dt>จุดอ่อน</dt>
            <dd>{o.servant?.weakness ?? u}</dd>
            <dt>มาสเตอร์</dt>
            <dd>{o.master ? `${o.master.name} — ${o.master.appearance}` : u}</dd>
            <dt>คู่กัน?</dt>
            <dd>{o.paired ? "เคยเห็นอยู่ด้วยกัน" : u}</dd>
            <dt>ฐาน</dt>
            <dd>{o.homeName ?? u}</dd>
          </dl>
        </div>
      ))}
    </div>
  );
}

// ============================ LOG ============================

function LogItem({ e }: { e: GameView["log"][number] }) {
  return (
    <div className="log-entry">
      <h4>{e.title}</h4>
      {e.narration ? (
        <>
          <div className="narration">{e.narration}</div>
          <details>
            <summary>ดูรายละเอียดตามกฎ</summary>
            <RulesText text={e.text} />
          </details>
        </>
      ) : (
        <>
          <RulesText text={e.text} />
          {e.pending && <div className="small muted">🪶 ผู้คุมเกมกำลังเล่าเรื่อง...</div>}
        </>
      )}
    </div>
  );
}

function LogTab({ view }: { view: GameView }) {
  const groups = new Map<string, GameView["log"]>();
  for (const e of view.log.slice().reverse()) {
    const k = `วันที่ ${e.day} · ${e.phase === "day" ? "กลางวัน ☀️" : "กลางคืน 🌙"}`;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  return (
    <>
      {[...groups.entries()].map(([k, list]) => (
        <div key={k} className="card">
          <h3>{k}</h3>
          {list.map((e) => (
            <LogItem key={e.id} e={e} />
          ))}
        </div>
      ))}
    </>
  );
}

// ============================ END ============================

function EndScreen({ view }: { view: GameView }) {
  const r = view.reveal ?? [];
  const w = r.find((x) => x.winner);
  return (
    <>
      <div className="reveal">
        <div className="muted">จอกศักดิ์สิทธิ์เต็มแล้ว</div>
        <div className="big">{w ? `${w.trueName}` : "ไม่มีผู้ชนะ"}</div>
        {w && (
          <div className="muted">
            {w.cls} · มาสเตอร์ {w.master} · คำขอ: “{w.wish}”
          </div>
        )}
      </div>
      <div className="card">
        <h2>เฉลยทุกทีม</h2>
        <div style={{ overflowX: "auto" }}>
          <table className="reveal-table">
            <thead>
              <tr>
                <th>คลาส</th>
                <th>เซอร์แวนท์</th>
                <th>ผู้เล่น</th>
                <th>มาสเตอร์</th>
                <th>ผู้เล่น</th>
              </tr>
            </thead>
            <tbody>
              {r.map((x) => (
                <tr key={x.teamId}>
                  <td>
                    {x.winner ? "🏆 " : ""}
                    {x.cls}
                  </td>
                  <td>
                    {x.trueName}
                    <div className="small muted">{x.alias}</div>
                  </td>
                  <td>{x.servantPlayer}</td>
                  <td>{x.master}</td>
                  <td>{x.masterPlayer}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <LatestLog view={view} />
    </>
  );
}
