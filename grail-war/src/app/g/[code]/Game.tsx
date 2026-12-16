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

  // unread counters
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

  const activeScenes = view.scenes.filter((s) => !s.ended);
  const needsMyCombat = activeScenes.some((s) => s.canAct && !s.submitted && (s.myRolePresent || s.masterRemote));
  const needsMyPhase = g.status === "running" && g.stage === "planning" && view.myTeam?.servantAlive && !view.myTeam?.pendingAction;

  return (
    <>
      <div className="topbar">
        <div className="wrap">
          <div className="row">
            <Link href="/" className="small">
              ←
            </Link>
            <b className="title" style={{ fontSize: 18 }}>
              {g.status === "ended" ? "🏆 สงครามจบแล้ว" : g.phaseLabel}
            </b>
            <span className="spacer" />
            <span className="pill">เหลือ {g.teamsLeft}/{g.teamsTotal} ทีม</span>
            <span className="pill gold">{code}</span>
          </div>
          {g.status === "running" && (
            <div className="small muted">
              {g.stage === "planning"
                ? `เลือกการกระทำแล้ว ${g.submittedTeams}/${g.teamsLeft} ทีม · หมดเวลาใน ${fmtLeft(g.phaseDeadline - now)}`
                : "กำลังเกิดการปะทะ — รอทุกฉากจบก่อนขึ้นเฟสใหม่"}
            </div>
          )}
          <div className="tabs">
            <TabBtn t="phase" tab={tab} setTab={setTab} badge={needsMyPhase || needsMyCombat ? "!" : ""}>
              ⚔️ เฟส
            </TabBtn>
            <TabBtn t="chat" tab={tab} setTab={setTab} badge={unreadChat || ""}>
              💬 แชท
            </TabBtn>
            <TabBtn t="team" tab={tab} setTab={setTab}>
              🛡️ ทีมฉัน
            </TabBtn>
            <TabBtn t="intel" tab={tab} setTab={setTab}>
              🗂️ ข้อมูลศัตรู
            </TabBtn>
            <TabBtn t="log" tab={tab} setTab={setTab} badge={unreadLog || ""}>
              📜 บันทึก
            </TabBtn>
          </div>
        </div>
      </div>
      <main className="wrap">
        {tab === "phase" && (
          <PhaseTab
            view={view}
            act={act}
            now={now}
            openChat={(id) => {
              setChatId(id);
              setTab("chat");
            }}
          />
        )}
        {tab === "chat" && (
          <ChatTab
            view={view}
            act={act}
            code={code}
            chatId={chatId}
            setChatId={setChatId}
            onSeen={() => setSeenTick((x) => x + 1)}
          />
        )}
        {tab === "team" && <TeamTab view={view} act={act} />}
        {tab === "intel" && <IntelTab view={view} />}
        {tab === "log" && <LogTab view={view} />}
      </main>
    </>
  );
}

function TabBtn({
  t,
  tab,
  setTab,
  badge,
  children,
}: {
  t: Tab;
  tab: Tab;
  setTab: (t: Tab) => void;
  badge?: string | number;
  children: React.ReactNode;
}) {
  return (
    <button className={`tab ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>
      {children}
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
      return `🗺️ สำรวจ${loc(a.location)}${a.masterComes ? " (มาสเตอร์ไปด้วย)" : " (มาสเตอร์เฝ้าบ้าน)"}`;
    case "scout":
      return `🕵️ สืบข่าว ${other(a.targetTeam)}`;
    case "raid":
      return `⚔️ บุกฐานของ ${other(a.targetTeam)}${a.masterComes ? " (มาสเตอร์ไปด้วย)" : ""}`;
  }
}

function PhaseTab({ view, act, now, openChat }: { view: GameView; act: Act; now: number; openChat: (id: string) => void }) {
  const g = view.game;
  const t = view.myTeam!;
  if (g.status === "ended") return <EndScreen view={view} />;
  if (!t.servantAlive) {
    return (
      <div className="card">
        <h2>💔 ทีมของเธอออกจากสงครามแล้ว</h2>
        <p className="muted">เธอยังติดตามบันทึกและแชทที่ยังเปิดอยู่ได้ จนกว่าสงครามจะจบ</p>
      </div>
    );
  }
  return (
    <>
      {g.stage === "planning" ? (
        <PlanningCard view={view} act={act} />
      ) : (
        <>
          {view.scenes.filter((s) => !s.ended).length === 0 && (
            <div className="card">
              <h2>⏳ รอฉากอื่นจบ</h2>
              <p className="muted">ทีมเธอไม่ได้อยู่ในการปะทะใด ๆ ในเฟสนี้ ทีมอื่นกำลังสู้กันอยู่ที่ไหนสักแห่ง...</p>
            </div>
          )}
        </>
      )}
      {view.scenes.map((s) => (
        <SceneCard key={s.id} view={view} scene={s} act={act} now={now} openChat={openChat} />
      ))}
      <LatestLog view={view} />
    </>
  );
}

function PlanningCard({ view, act }: { view: GameView; act: Act }) {
  const t = view.myTeam!;
  const [kind, setKind] = useState<"explore" | "home" | "scout" | "raid">("explore");
  const [loc, setLoc] = useState(view.locations[0].id);
  const [target, setTarget] = useState("");
  const [masterComes, setMasterComes] = useState(false);
  const { busy, err, run } = useRunner();
  const scoutable = view.others.filter((o) => o.canScout);
  const raidable = view.others.filter((o) => o.canRaid);
  const label = (o: GameView["others"][number]) =>
    o.servant?.trueName ?? (o.servant?.cls ? `${o.servant.cls} «${o.servant.alias ?? "?"}»` : o.servant?.alias) ?? o.master?.name ?? "ทีมปริศนา";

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
    });

  const opts: { k: typeof kind; title: string; desc: string; disabled?: boolean }[] = [
    { k: "explore", title: "🗺️ สำรวจ", desc: "ออกไปยังย่านหนึ่ง อาจเจอทีมอื่น" },
    { k: "home", title: "🏠 อยู่ฐาน", desc: "ฟื้นพลัง เสริมเขตป้องกัน" },
    { k: "scout", title: "🕵️ สืบข่าว", desc: scoutable.length ? "สืบทีมที่เคยเห็น" : "ยังไม่เคยเห็นใคร", disabled: !scoutable.length },
    { k: "raid", title: "⚔️ บุกฐาน", desc: raidable.length ? "บุกบ้านศัตรู" : "ยังไม่รู้ที่ตั้งฐานใคร", disabled: !raidable.length },
  ];

  return (
    <div className="card">
      <h2>เลือกการกระทำของทีม · {view.game.phase === "day" ? "☀️ กลางวัน" : "🌙 กลางคืน"}</h2>
      {t.pendingAction ? (
        <p>
          ✅ ทีมเลือกแล้ว: <b>{describeAction(view, t.pendingAction)}</b> <span className="muted small">(โดย {t.actionBy})</span>
          <br />
          <span className="small muted">เปลี่ยนใจได้จนกว่าทุกทีมจะเลือกครบ หรือหมดเวลา</span>
        </p>
      ) : (
        <p className="muted small">มาสเตอร์หรือเซอร์แวนท์เลือกก็ได้ ใครกดหลังสุดคือคำตอบของทีม — ปรึกษากันในแชทลับก่อนนะ</p>
      )}
      <div className="opts">
        {opts.map((o) => (
          <button
            key={o.k}
            className={`opt ${kind === o.k ? "sel" : ""}`}
            disabled={o.disabled}
            onClick={() => {
              setKind(o.k);
              const list = o.k === "scout" ? scoutable : raidable;
              setTarget(list[0]?.teamId ?? "");
            }}
          >
            <b>{o.title}</b>
            <span>{o.desc}</span>
          </button>
        ))}
      </div>

      {kind === "explore" && (
        <>
          <label>ไปที่ไหน</label>
          <div className="opts">
            {view.locations.map((l) => (
              <button key={l.id} className={`opt ${loc === l.id ? "sel" : ""}`} onClick={() => setLoc(l.id)}>
                <b>
                  {l.icon} {l.name}
                </b>
                <span>{l.desc}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {(kind === "scout" || kind === "raid") && (
        <>
          <label>เป้าหมาย</label>
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            {(kind === "scout" ? scoutable : raidable).map((o) => (
              <option key={o.teamId} value={o.teamId}>
                {label(o)} {o.homeName ? `· ฐานที่${o.homeName}` : ""}
              </option>
            ))}
          </select>
        </>
      )}
      {(kind === "explore" || kind === "raid") && (
        <label className="row" style={{ color: "var(--text)" }}>
          <input
            type="checkbox"
            style={{ width: "auto" }}
            disabled={!t.masterAlive}
            checked={masterComes}
            onChange={(e) => setMasterComes(e.target.checked)}
          />
          มาสเตอร์ไปด้วย (ช่วยสู้ได้ แต่เสี่ยงโดนโจมตี / ถ้าไม่ไป มาสเตอร์อยู่บ้านคนเดียว)
        </label>
      )}
      {err && <div className="err">{err}</div>}
      <div style={{ marginTop: 12 }}>
        <button disabled={busy || ((kind === "scout" || kind === "raid") && !target)} onClick={submit}>
          {t.pendingAction ? "เปลี่ยนเป็นอันนี้" : "ยืนยัน"}
        </button>
      </div>
    </div>
  );
}

type SceneV = GameView["scenes"][number];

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
    // master far away: feels the fight through the contract
    return (
      <div className="card">
        <h2>🔗 เซอร์แวนท์ของเธอกำลังต่อสู้ที่{s.locationName}</h2>
        <p className="muted">
          เธอไม่ได้อยู่ที่นั่น แต่รับรู้ได้ผ่านสายสัมพันธ์ · HP เซอร์แวนท์ {Math.max(0, t.servantHp)}/{t.servantMaxHp}
        </p>
        <Bar v={t.servantHp} max={t.servantMaxHp} />
        {!s.ended && s.canAct && <MasterActions view={view} scene={s} act={act} remote />}
      </div>
    );
  }
  const enemies = s.participants.filter((p) => !p.own && !p.fled);
  return (
    <div className="card">
      <div className="row">
        <h2 style={{ margin: 0 }}>
          {s.kind === "raid" ? "🚨 บุกฐาน" : "👁️ เผชิญหน้า"} · {s.locationName}
        </h2>
        <span className="spacer" />
        {s.ended ? <span className="pill">จบแล้ว</span> : <span className="pill red">รอบ {s.round}/{s.maxRounds}</span>}
      </div>
      {!s.ended && (
        <p className="small muted">
          หมดเวลารอบนี้ใน {fmtLeft(s.roundDeadline - now)} · รออีก {s.waitingFor} คน
        </p>
      )}
      {s.participants.map((p) => (
        <div key={p.teamId} className={`participant ${p.own ? "own" : ""}`}>
          <div className={p.servantPresent && !p.fled ? "" : "gone"}>
            <div className="small">⚔️ {p.servantLabel}</div>
            {p.servantPresent ? <Bar v={p.servantHpPct} max={100} /> : <span className="small muted">ไม่อยู่ในสนาม</span>}
          </div>
          <div className={p.masterPresent && !p.fled ? "" : "gone"}>
            <div className="small">🧙 {p.masterLabel}</div>
            {p.masterPresent ? <Bar v={p.masterHpPct} max={100} kind="master" /> : <span className="small muted">ไม่อยู่ในสนาม</span>}
          </div>
          {p.fled && <div className="small muted">🏃 ถอนตัวไปแล้ว</div>}
        </div>
      ))}
      {s.chatId && (
        <button className="ghost small" onClick={() => openChat(s.chatId!)}>
          💬 คุยกับคนในฉากนี้
        </button>
      )}
      {!s.ended && s.canAct && (
        <div style={{ marginTop: 12 }}>
          {s.submitted && (
            <p className="ok small">✅ ส่งการกระทำแล้ว (เปลี่ยนได้จนกว่ารอบจะคิดผล)</p>
          )}
          {isServant ? (
            <ServantActions view={view} scene={s} act={act} enemies={enemies} />
          ) : (
            <MasterActions view={view} scene={s} act={act} remote={s.masterRemote} />
          )}
        </div>
      )}
      {s.summary.length > 0 && (
        <details style={{ marginTop: 12 }} open={!s.ended}>
          <summary>บันทึกการต่อสู้ ({s.summary.length})</summary>
          {s.summary
            .slice()
            .reverse()
            .map((x, i) => (
              <div key={i} className="rules" style={{ borderTop: "1px solid var(--line)", padding: "8px 0" }}>
                {x}
              </div>
            ))}
        </details>
      )}
    </div>
  );
}

function ServantActions({
  view,
  scene: s,
  act,
  enemies,
}: {
  view: GameView;
  scene: SceneV;
  act: Act;
  enemies: SceneV["participants"];
}) {
  const t = view.myTeam!;
  const { busy, err, run } = useRunner();
  const targets = enemies.flatMap((p) => [
    ...(p.servantPresent ? [{ key: `${p.teamId}:servant`, teamId: p.teamId, role: "servant", label: `⚔️ ${p.servantLabel}` }] : []),
    ...(p.masterPresent ? [{ key: `${p.teamId}:master`, teamId: p.teamId, role: "master", label: `🧙 มาสเตอร์ ${p.masterLabel}` }] : []),
  ]);
  const npTargets = enemies.filter((p) => p.servantPresent);
  const [target, setTarget] = useState(targets[0]?.key ?? "");
  const [npTarget, setNpTarget] = useState(npTargets[0]?.teamId ?? "");
  const send = (action: Record<string, unknown>) => run(() => act({ type: "combat", sceneId: s.id, action }));
  const sel = s.submitted as { kind?: string } | null;
  const canNp = t.mana >= t.npCost;
  const npType = t.servant?.npType;

  return (
    <>
      <h3>การกระทำของเซอร์แวนท์ · มานา {t.mana}/{t.maxMana}</h3>
      {targets.length > 0 && (
        <div className="row">
          <select value={target} onChange={(e) => setTarget(e.target.value)} style={{ flex: 1, minWidth: 180 }}>
            {targets.map((x) => (
              <option key={x.key} value={x.key}>
                {x.label}
              </option>
            ))}
          </select>
          <button
            disabled={busy || !target}
            className={sel?.kind === "attack" ? "" : "ghost"}
            onClick={() => {
              const x = targets.find((y) => y.key === target)!;
              send({ kind: "attack", targetTeam: x.teamId, targetRole: x.role });
            }}
          >
            ⚔️ โจมตี
          </button>
        </div>
      )}
      <div className="row" style={{ marginTop: 8 }}>
        {npType === "strike" && npTargets.length > 0 && (
          <select value={npTarget} onChange={(e) => setNpTarget(e.target.value)} style={{ flex: 1, minWidth: 160 }}>
            {npTargets.map((p) => (
              <option key={p.teamId} value={p.teamId}>
                เป้าไม้ตาย: {p.servantLabel}
              </option>
            ))}
          </select>
        )}
        <button
          disabled={busy || !canNp}
          className={sel?.kind === "np" ? "" : "ghost"}
          title={canNp ? "" : `ต้องใช้มานา ${t.npCost}`}
          onClick={() => send({ kind: "np", targetTeam: npType === "strike" ? npTarget : npTargets[0]?.teamId ?? "" })}
        >
          🌟 ไม้ตาย「{t.servant?.npName}」({t.npCost} มานา)
        </button>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <button disabled={busy} className={sel?.kind === "defend" ? "" : "ghost"} onClick={() => send({ kind: "defend" })}>
          🛡️ ป้องกัน
        </button>
        <button disabled={busy} className={sel?.kind === "flee" ? "" : "ghost"} onClick={() => send({ kind: "flee" })}>
          🏃 หนี
        </button>
        <button disabled={busy} className={sel?.kind === "hold" ? "" : "ghost"} onClick={() => send({ kind: "hold" })}>
          💬 รอ / เจรจา
        </button>
      </div>
      <p className="small muted">⚠️ ใช้ไม้ตาย = ทุกคนในฉากจะรู้ชื่อจริงของเธอทันที</p>
      {err && <div className="err">{err}</div>}
    </>
  );
}

function MasterActions({ view, scene: s, act, remote }: { view: GameView; scene: SceneV; act: Act; remote: boolean }) {
  const t = view.myTeam!;
  const { busy, err, run } = useRunner();
  const enemies = s.participants.filter((p) => !p.own && !p.fled && p.servantPresent);
  const [target, setTarget] = useState(enemies[0]?.teamId ?? "");
  const send = (action: Record<string, unknown>) => run(() => act({ type: "combat", sceneId: s.id, action }));
  const sel = s.submitted as { kind?: string; order?: string } | null;
  const cmd = (order: string, label: string) => (
    <button
      disabled={busy || t.commandSpells <= 0}
      className={sel?.kind === "command" && sel.order === order ? "danger" : "ghost"}
      onClick={() => {
        if (confirm(`ใช้คาถาบัญชา "${label}"? (เหลือ ${t.commandSpells} ขีด)`)) send({ kind: "command", order });
      }}
    >
      🔴 {label}
    </button>
  );
  return (
    <>
      <h3>
        การกระทำของมาสเตอร์ · คาถาบัญชา{" "}
        <span className="spells">
          {[0, 1, 2].map((i) => (
            <i key={i} className={i < t.commandSpells ? "on" : ""} />
          ))}
        </span>
      </h3>
      {!remote && (
        <>
          <div className="row">
            <button disabled={busy} className={sel?.kind === "boost" ? "" : "ghost"} onClick={() => send({ kind: "boost" })}>
              ✨ เสริมพลัง
            </button>
            <button disabled={busy} className={sel?.kind === "heal" ? "" : "ghost"} onClick={() => send({ kind: "heal" })}>
              💚 รักษา
            </button>
            <button disabled={busy} className={sel?.kind === "hide" ? "" : "ghost"} onClick={() => send({ kind: "hide" })}>
              🫥 หลบซ่อน
            </button>
            <button disabled={busy} className={sel?.kind === "wait" ? "" : "ghost"} onClick={() => send({ kind: "wait" })}>
              ⏸️ รอ
            </button>
          </div>
          {enemies.length > 0 && (
            <div className="row" style={{ marginTop: 8 }}>
              <select value={target} onChange={(e) => setTarget(e.target.value)} style={{ flex: 1, minWidth: 160 }}>
                {enemies.map((p) => (
                  <option key={p.teamId} value={p.teamId}>
                    {p.servantLabel}
                  </option>
                ))}
              </select>
              <button
                disabled={busy || !target}
                className={sel?.kind === "analyze" ? "" : "ghost"}
                onClick={() => send({ kind: "analyze", targetTeam: target })}
              >
                🔍 วิเคราะห์
              </button>
            </div>
          )}
        </>
      )}
      <div className="row" style={{ marginTop: 8 }}>
        {cmd("power", "ใช้พลังทั้งหมด!")}
        {cmd("restore", "จงฟื้นคืน!")}
        {cmd("recall", remote ? "กลับมาหาข้า!" : "เรียกตัว / หนี!")}
      </div>
      {remote && <p className="small muted">เธออยู่ไกล ใช้ได้เฉพาะคาถาบัญชา (ไม่ต้องกดก็ได้ รอบจะไม่รอเธอ)</p>}
      {err && <div className="err">{err}</div>}
    </>
  );
}

function LatestLog({ view }: { view: GameView }) {
  const last = view.log.slice(-4).reverse();
  return (
    <div className="card">
      <h3>เหตุการณ์ล่าสุด</h3>
      {last.map((e) => (
        <LogItem key={e.id} e={e} />
      ))}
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
            <div className="rules">{e.text}</div>
          </details>
        </>
      ) : (
        <>
          <div className="rules">{e.text}</div>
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
