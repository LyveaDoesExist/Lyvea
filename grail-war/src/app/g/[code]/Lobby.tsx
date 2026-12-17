"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ALL_PRESETS,
  BONUS_POINTS,
  BOT_MAGECRAFT,
  BOT_MASTER_NAMES,
  BOT_WISHES,
  LOCATIONS,
  MASTER_APPEARANCES,
  MASTER_BIOS,
  MAX_STAT,
  MORE_MASTER_NAMES,
  MORE_WISHES,
  NP_TYPES,
  STAT_LABEL,
  rank,
  type BotServantTemplate,
} from "@/lib/game/data";
import type { ServantClass } from "@/lib/game/types";
import type { StatKey } from "@/lib/game/types";
import type { GameView } from "./api";

type Act = (body: Record<string, unknown>) => Promise<void>;

export function Lobby({ view, act, code }: { view: GameView; act: Act; code: string }) {
  const lobby = view.lobby!;
  const isServant = view.me.role === "servant";
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");

  useEffect(() => setLink(`${window.location.origin}/g/${code}`), [code]);

  async function run(body: Record<string, unknown>, ok: string) {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await act(body);
      setMsg(ok);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="wrap">
      <div className="row" style={{ paddingTop: 10 }}>
        <Link href="/">← หน้าแรก</Link>
        <span className="spacer" />
        <span className="pill gold">ห้อง {code}</span>
      </div>

      <div className="reveal" style={{ marginTop: 14 }}>
        <div className="muted">ชะตาได้เลือกเธอให้เป็น...</div>
        {isServant ? (
          <>
            <div className="big">SERVANT · {lobby.myClass}</div>
            <div className="muted">
              {lobby.myClassInfo?.th} — {lobby.myClassInfo?.passive}: {lobby.myClassInfo?.passiveDesc}
            </div>
          </>
        ) : (
          <>
            <div className="big">MASTER</div>
            <div className="muted">ผู้ใช้เวทผู้ได้รับคาถาบัญชา 3 ขีด — ยังไม่รู้ว่าจะอัญเชิญเซอร์แวนท์คลาสใดมา</div>
          </>
        )}
        <div className="small muted" style={{ marginTop: 8 }}>
          🤫 อย่าบอกใครนะ ทุกคนจะรู้ได้ก็ต่อเมื่อได้เจอกันในเกม
        </div>
      </div>

      <div className="grid2">
        <div>
          {isServant ? (
            <ServantForm view={view} busy={busy} onSave={(sheet) => run({ type: "sheet", sheet }, "บันทึกชีทแล้ว ✓")} />
          ) : (
            <MasterForm view={view} busy={busy} onSave={(sheet) => run({ type: "sheet", sheet }, "บันทึกชีทแล้ว ✓")} />
          )}
          {err && <div className="err">{err}</div>}
          {msg && <p className="ok">{msg}</p>}
        </div>
        <div>
          <div className="card">
            <h2>ผู้เล่นในห้อง</h2>
            <p className="small muted">เห็นแค่ชื่อ ไม่มีใครรู้ว่าใครได้บทอะไร</p>
            {lobby.players.map((p, i) => (
              <div key={i} className="row" style={{ padding: "4px 0" }}>
                <span>
                  {p.name} {p.me && <span className="pill gold">ฉัน</span>}
                </span>
                <span className="spacer" />
                {p.ready ? <span className="pill green">พร้อม</span> : <span className="pill">กำลังกรอกชีท</span>}
              </div>
            ))}
            <p className="small muted">
              ที่ว่าง {lobby.freeSlots} ตำแหน่ง — ถ้าเริ่มเกมตอนนี้ บอทจะเล่นแทนที่ว่าง
            </p>
          </div>
          <div className="card">
            <h3>ชวนเพื่อน</h3>
            <p className="small muted">ส่งลิงก์นี้หรือรหัสห้อง {code} ให้เพื่อน</p>
            <div className="row">
              <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              <button className="small ghost" onClick={() => navigator.clipboard?.writeText(link)}>
                คัดลอก
              </button>
            </div>
          </div>
          {view.me.isHost && (
            <div className="card">
              <h3>เจ้าของห้อง</h3>
              <p className="small muted">
                {view.game.settings.teamCount} ทีม · เฟสละ {view.game.settings.phaseHours} ชม. · รอบสู้ละ{" "}
                {view.game.settings.roundMinutes} นาที · คืนสุดท้ายวันที่ {view.game.settings.maxDays} · AI{" "}
                {view.game.settings.aiNarration ? "เปิด" : "ปิด"}
              </p>
              <button disabled={busy} onClick={() => run({ type: "start" }, "เริ่มเกมแล้ว!")}>
                ⚔️ เริ่มสงคราม (เติมบอทที่ว่าง)
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

function useSheet<T extends Record<string, unknown>>(initial: T, existing: unknown) {
  const [s, setS] = useState<T>({ ...initial, ...((existing as T) ?? {}) });
  const set = (k: keyof T) => (e: { target: { value: string } }) => setS((x) => ({ ...x, [k]: e.target.value }));
  return [s, set, setS] as const;
}

const pickOne = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

/** a label with an optional 🔒 tag, a 🎲 button, and a hint under the input */
function Field({
  label,
  secret,
  hint,
  onRoll,
  children,
}: {
  label: string;
  secret?: boolean;
  hint?: string;
  onRoll?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div style={{ marginTop: 12 }}>
      <div className="row" style={{ marginBottom: 4, gap: 6 }}>
        <span style={{ fontSize: 14.5, fontWeight: 600, flex: 1 }}>
          {label} {secret && <span className="pill red">🔒 ลับ</span>}
        </span>
        {onRoll && (
          <button type="button" className="small ghost" title="สุ่มช่องนี้" onClick={onRoll} style={{ padding: "2px 8px" }}>
            🎲
          </button>
        )}
      </div>
      {children}
      {hint && <div className="hint" style={{ marginTop: 3 }}>{hint}</div>}
    </div>
  );
}

function Section({ n, title }: { n: number; title: string }) {
  return (
    <div className="step" style={{ marginTop: 22 }}>
      <i>{n}</i> {title}
    </div>
  );
}

const MASTER_POOLS = {
  name: [...BOT_MASTER_NAMES, ...MORE_MASTER_NAMES],
  appearance: MASTER_APPEARANCES,
  magecraft: BOT_MAGECRAFT,
  wish: [...BOT_WISHES, ...MORE_WISHES],
  bio: MASTER_BIOS,
  home: LOCATIONS.map((l) => l.id),
};

function MasterForm({ view, busy, onSave }: { view: GameView; busy: boolean; onSave: (s: unknown) => void }) {
  const [s, set, setS] = useSheet(
    { name: "", appearance: "", magecraft: "", wish: "", bio: "", home: LOCATIONS[0].id },
    view.lobby?.mySheet,
  );
  const roll = (k: keyof typeof MASTER_POOLS) => () => setS((x) => ({ ...x, [k]: pickOne(MASTER_POOLS[k]) }));
  const rollAll = () =>
    setS((x) => {
      const out = { ...x };
      for (const k of Object.keys(MASTER_POOLS) as (keyof typeof MASTER_POOLS)[]) out[k] = pickOne(MASTER_POOLS[k]);
      return out;
    });
  return (
    <div className="card">
      <div className="row">
        <h2 style={{ margin: 0, flex: 1 }}>ชีทมาสเตอร์</h2>
        <button type="button" className="small ghost" onClick={rollAll}>
          🎲 สุ่มทั้งชีท
        </button>
      </div>
      <Section n={1} title="ตัวตนที่คนอื่นเห็น" />
      <Field label="ชื่อตัวละคร" onRoll={roll("name")}>
        <input value={s.name} onChange={set("name")} maxLength={40} placeholder="เช่น ภูริ วงศ์เวทย์" />
      </Field>
      <Field label="รูปลักษณ์" hint="คนที่เจอเธอจะเห็นข้อนี้" onRoll={roll("appearance")}>
        <textarea value={s.appearance} onChange={set("appearance")} maxLength={300} placeholder="ผมยาว ใส่แว่น สวมชุดนักศึกษา..." />
      </Field>
      <Field label="สายเวท" onRoll={roll("magecraft")}>
        <input value={s.magecraft} onChange={set("magecraft")} maxLength={200} placeholder="เช่น ไสยศาสตร์ ลงยันต์ / เวทธาตุไฟ" />
      </Field>
      <Section n={2} title="ความลับ" />
      <Field label="คำขอต่อจอกศักดิ์สิทธิ์" secret hint="แม้แต่เซอร์แวนท์ของเธอก็ไม่เห็น" onRoll={roll("wish")}>
        <textarea value={s.wish} onChange={set("wish")} maxLength={300} />
      </Field>
      <Field label="ประวัติ" hint="ไม่บังคับ" onRoll={roll("bio")}>
        <textarea value={s.bio} onChange={set("bio")} maxLength={1000} />
      </Field>
      <Field label="ที่ตั้งฐาน (บ้าน)" secret hint="ศัตรูที่รู้ที่ตั้งจะบุกมาได้" onRoll={roll("home")}>
        <select value={s.home} onChange={set("home")}>
          {LOCATIONS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.icon} {l.name}
            </option>
          ))}
        </select>
      </Field>
      <div style={{ marginTop: 18 }}>
        <button className="wide" disabled={busy} onClick={() => onSave(s)}>
          {view.me.sheetDone ? "บันทึกการแก้ไข" : "บันทึกชีท"}
        </button>
      </div>
    </div>
  );
}

const PRESET_LIST: BotServantTemplate[] = ALL_PRESETS.flatMap((g) => g.list);
type TextKey = "trueName" | "alias" | "appearance" | "legend" | "weakness" | "personality" | "npName" | "npDesc";

function randomBonus(base: Record<StatKey, number>): Partial<Record<StatKey, number>> {
  const b: Partial<Record<StatKey, number>> = {};
  const keys = Object.keys(STAT_LABEL) as StatKey[];
  for (let i = 0; i < BONUS_POINTS; i++) {
    const open = keys.filter((k) => base[k] + (b[k] ?? 0) < MAX_STAT);
    if (!open.length) break;
    const k = pickOne(open);
    b[k] = (b[k] ?? 0) + 1;
  }
  return b;
}

function ServantForm({ view, busy, onSave }: { view: GameView; busy: boolean; onSave: (s: unknown) => void }) {
  const info = view.lobby!.myClassInfo!;
  const myClass = view.lobby!.myClass as ServantClass;
  const [s, set, setS] = useSheet(
    {
      trueName: "",
      alias: "",
      appearance: "",
      legend: "",
      weakness: "",
      personality: "",
      npName: "",
      npDesc: "",
      npType: "strike",
      bonus: {} as Partial<Record<StatKey, number>>,
    },
    view.lobby?.mySheet,
  );
  const [preset, setPreset] = useState("");
  const bonus = s.bonus as Partial<Record<StatKey, number>>;
  const used = Object.values(bonus).reduce((a, b) => a + (b ?? 0), 0);
  const bump = (k: StatKey, d: number) =>
    setS((x) => {
      const b = { ...(x.bonus as Partial<Record<StatKey, number>>) };
      const next = (b[k] ?? 0) + d;
      if (next < 0 || info.base[k] + next > MAX_STAT || used + d > BONUS_POINTS) return x;
      b[k] = next;
      return { ...x, bonus: b };
    });

  const fitting = PRESET_LIST.filter((p) => p.classes.includes(myClass));
  const applyPreset = (p: BotServantTemplate) =>
    setS((x) => ({
      ...x,
      trueName: p.trueName,
      alias: p.alias,
      appearance: p.appearance,
      legend: p.legend,
      weakness: p.weakness,
      personality: p.personality,
      npName: p.npName,
      npDesc: p.npDesc,
      npType: p.npType,
    }));
  const roll = (k: TextKey) => () => setS((x) => ({ ...x, [k]: pickOne(PRESET_LIST)[k] }));
  const rollAll = () => {
    applyPreset(pickOne(fitting.length ? fitting : PRESET_LIST));
    setS((x) => ({ ...x, bonus: randomBonus(info.base) }));
    setPreset("");
  };

  return (
    <div className="card">
      <div className="row">
        <h2 style={{ margin: 0, flex: 1 }}>ชีทเซอร์แวนท์ · {myClass}</h2>
        <button type="button" className="small ghost" onClick={rollAll} title="สุ่มตัวละครที่เข้ากับคลาสนี้">
          🎲 สุ่มทั้งชีท
        </button>
      </div>

      <Field label="เริ่มจากตัวสำเร็จรูป" hint="เลือกแล้วแก้ต่อได้ทุกช่อง หรือจะเขียนเองทั้งหมดก็ได้">
        <select
          value={preset}
          onChange={(e) => {
            setPreset(e.target.value);
            const p = PRESET_LIST.find((x) => x.trueName === e.target.value);
            if (p) applyPreset(p);
          }}
        >
          <option value="">— เขียนเอง / ไม่ใช้ตัวสำเร็จรูป —</option>
          {fitting.length > 0 && (
            <optgroup label={`⭐ เหมาะกับคลาส ${myClass}`}>
              {fitting.map((p) => (
                <option key={p.trueName} value={p.trueName}>
                  {p.trueName}
                </option>
              ))}
            </optgroup>
          )}
          {ALL_PRESETS.map((g) => (
            <optgroup key={g.group} label={g.group}>
              {g.list
                .filter((p) => !fitting.includes(p))
                .map((p) => (
                  <option key={p.trueName} value={p.trueName}>
                    {p.trueName} ({p.classes.join("/")})
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </Field>

      <Section n={1} title="ตัวตนที่คนอื่นเห็น" />
      <Field label="ฉายา" hint="ชื่อที่คนอื่นเรียกเธอก่อนรู้ชื่อจริง" onRoll={roll("alias")}>
        <input value={s.alias} onChange={set("alias")} maxLength={60} placeholder="เช่น หญิงสาวในชุดไทยโบราณ" />
      </Field>
      <Field label="รูปลักษณ์" onRoll={roll("appearance")}>
        <textarea value={s.appearance} onChange={set("appearance")} maxLength={300} />
      </Field>
      <Field label="นิสัย" onRoll={roll("personality")}>
        <input value={s.personality} onChange={set("personality")} maxLength={200} />
      </Field>

      <Section n={2} title="ความลับ" />
      <Field label="ชื่อจริง" secret hint="ถ้าศัตรูรู้ จะโจมตีเธอแรงขึ้น · แม้แต่มาสเตอร์ก็ไม่รู้จนกว่าเธอจะบอก" onRoll={roll("trueName")}>
        <input value={s.trueName} onChange={set("trueName")} maxLength={60} placeholder="เช่น ขุนแผน, แม่นาก, สุนทรภู่ ..." />
      </Field>
      <Field label="ตำนาน / ประวัติ" secret onRoll={roll("legend")}>
        <textarea value={s.legend} onChange={set("legend")} maxLength={1000} />
      </Field>
      <Field label="จุดอ่อน" secret onRoll={roll("weakness")}>
        <input value={s.weakness} onChange={set("weakness")} maxLength={200} />
      </Field>

      <div className="row" style={{ marginTop: 22 }}>
        <div className="step" style={{ margin: 0, flex: 1 }}>
          <i>3</i> ค่าสถานะ <span className="small muted">· แจกได้อีก {BONUS_POINTS - used} แต้ม</span>
        </div>
        <button type="button" className="small ghost" onClick={() => setS((x) => ({ ...x, bonus: randomBonus(info.base) }))}>
          🎲
        </button>
      </div>
      <div className="stats" style={{ marginTop: 8 }}>
        {(Object.keys(STAT_LABEL) as StatKey[]).map((k) => (
          <div key={k}>
            <span>{STAT_LABEL[k]}</span>
            <b>{rank(info.base[k] + (bonus[k] ?? 0))}</b>
            <div className="row" style={{ justifyContent: "center", gap: 4 }}>
              <button className="small ghost" onClick={() => bump(k, -1)}>
                −
              </button>
              <button className="small ghost" onClick={() => bump(k, 1)}>
                +
              </button>
            </div>
          </div>
        ))}
      </div>

      <Section n={4} title={`ไม้ตาย · อันดับ ${rank(info.np)}`} />
      <Field label="ชื่อไม้ตาย" secret hint="ใช้ไม้ตายเมื่อไหร่ ทุกคนในฉากจะรู้ชื่อจริงของเธอ" onRoll={roll("npName")}>
        <input value={s.npName} onChange={set("npName")} maxLength={80} />
      </Field>
      <Field label="คำอธิบาย" onRoll={roll("npDesc")}>
        <textarea value={s.npDesc} onChange={set("npDesc")} maxLength={300} />
      </Field>
      <Field
        label="ประเภท"
        onRoll={() => setS((x) => ({ ...x, npType: pickOne(Object.keys(NP_TYPES)) }))}
      >
        <div className="opts">
          {Object.entries(NP_TYPES).map(([k, v]) => (
            <button key={k} type="button" className={`opt ${s.npType === k ? "sel" : ""}`} onClick={() => setS((x) => ({ ...x, npType: k }))}>
              <b>{v.th}</b>
              <span>{v.desc}</span>
            </button>
          ))}
        </div>
      </Field>
      <div style={{ marginTop: 18 }}>
        <button className="wide" disabled={busy} onClick={() => onSave(s)}>
          {view.me.sheetDone ? "บันทึกการแก้ไข" : "บันทึกชีท"}
        </button>
      </div>
    </div>
  );
}
