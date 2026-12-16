"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [teamCount, setTeamCount] = useState(5);
  const [phaseHours, setPhaseHours] = useState(24);
  const [roundMinutes, setRoundMinutes] = useState(120);
  const [maxDays, setMaxDays] = useState(7);
  const [aiNarration, setAi] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [server, setServer] = useState<{ ai: boolean; storage: string } | null>(null);
  const [mine, setMine] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/games").then((r) => r.json()).then(setServer).catch(() => undefined);
    const codes = Object.keys(localStorage)
      .filter((k) => k.startsWith("gw:"))
      .map((k) => k.slice(3));
    setMine(codes);
  }, []);

  async function create() {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/games", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, settings: { teamCount, phaseHours, roundMinutes, aiNarration, maxDays } }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      localStorage.setItem(`gw:${d.code}`, d.token);
      router.push(`/g/${d.code}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="wrap">
      <div className="hero">
        <h1 className="title">🏆 สงครามจอกศักดิ์สิทธิ์</h1>
        <p>กรุงเทพมหานคร · เล่นกับเพื่อนแบบเฟสละวัน · มี AI เป็นผู้คุมเกม</p>
        <p className="small" style={{ marginTop: 10 }}>
          <Link href="/rules">📖 อ่านวิธีเล่น</Link>
        </p>
      </div>

      {mine.length > 0 && (
        <div className="card">
          <h3>ห้องของเธอ</h3>
          <div className="row">
            {mine.map((c) => (
              <Link key={c} className="pill gold" href={`/g/${c}`}>
                {c}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="grid2">
        <div className="card">
          <h2>สร้างห้องใหม่</h2>
          <label>ชื่อของเธอ (ชื่อจริงที่เพื่อนเห็นในล็อบบี้)</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น เอิร์น" maxLength={30} />
          <label>จำนวนทีม (มาสเตอร์ + เซอร์แวนท์ ทีมละ 2 คน) — ที่ว่างจะเป็นบอท</label>
          <select value={teamCount} onChange={(e) => setTeamCount(Number(e.target.value))}>
            {[2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {n} ทีม (สูงสุด {n * 2} คน)
              </option>
            ))}
          </select>
          <div className="grid2" style={{ gap: 10 }}>
            <div>
              <label>เวลาเลือกการกระทำต่อเฟส</label>
              <select value={phaseHours} onChange={(e) => setPhaseHours(Number(e.target.value))}>
                <option value={0.1}>6 นาที (ทดสอบ)</option>
                <option value={1}>1 ชั่วโมง</option>
                <option value={6}>6 ชั่วโมง</option>
                <option value={12}>12 ชั่วโมง</option>
                <option value={24}>24 ชั่วโมง (เฟสละวัน)</option>
                <option value={48}>48 ชั่วโมง</option>
              </select>
            </div>
            <div>
              <label>เวลาต่อรอบการต่อสู้</label>
              <select value={roundMinutes} onChange={(e) => setRoundMinutes(Number(e.target.value))}>
                <option value={2}>2 นาที (ทดสอบ)</option>
                <option value={15}>15 นาที</option>
                <option value={60}>1 ชั่วโมง</option>
                <option value={120}>2 ชั่วโมง</option>
                <option value={360}>6 ชั่วโมง</option>
              </select>
            </div>
          </div>
          <label>คืนสุดท้าย (จอกเต็ม) คือคืนของวันที่</label>
          <select value={maxDays} onChange={(e) => setMaxDays(Number(e.target.value))}>
            {[3, 5, 7, 10, 14].map((n) => (
              <option key={n} value={n}>
                วันที่ {n} ({n * 2} เฟส)
              </option>
            ))}
          </select>
          <label className="row" style={{ color: "var(--text)" }}>
            <input type="checkbox" style={{ width: "auto" }} checked={aiNarration} onChange={(e) => setAi(e.target.checked)} />
            ให้ AI เล่าเรื่องและพากย์บอท {server && !server.ai && <span className="pill red">ยังไม่ได้ตั้ง API key</span>}
          </label>
          {err && <div className="err">{err}</div>}
          <div style={{ marginTop: 12 }}>
            <button disabled={busy || !name.trim()} onClick={create}>
              {busy ? "กำลังสร้าง..." : "สร้างห้อง"}
            </button>
          </div>
        </div>

        <div className="card">
          <h2>เข้าร่วมห้องของเพื่อน</h2>
          <label>รหัสห้อง</label>
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="เช่น K7QXA"
            maxLength={5}
          />
          <div style={{ marginTop: 12 }}>
            <button disabled={joinCode.length !== 5} onClick={() => router.push(`/g/${joinCode}`)}>
              ไปที่ห้อง
            </button>
          </div>
          <p className="muted small" style={{ marginTop: 16 }}>
            เข้าห้องแล้วระบบจะสุ่มว่าเธอได้เป็น <b>มาสเตอร์</b> หรือ <b>เซอร์แวนท์</b> และคลาสอะไร
            จากนั้นกรอกรายละเอียดตัวละคร — ไม่มีใครรู้ว่าใครเป็นใคร จนกว่าจะได้เจอกัน
          </p>
          {server && server.storage === "file" && (
            <p className="muted small">⚠️ เซิร์ฟเวอร์นี้เก็บข้อมูลแบบไฟล์ (เหมาะกับทดสอบในเครื่อง)</p>
          )}
        </div>
      </div>
      <div className="footer">แฟนเกมสร้างเพื่อเล่นกับเพื่อน · ตัวละครอิงประวัติศาสตร์และวรรณคดีไทย</div>
    </main>
  );
}
