"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { post, type GameView } from "./api";
import { GameScreen } from "./Game";
import { Lobby } from "./Lobby";

export default function GamePage({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = use(params);
  const code = raw.toUpperCase();
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<GameView | null>(null);
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setToken(localStorage.getItem(`gw:${code}`));
    setReady(true);
  }, [code]);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const r = await fetch(`/api/games/${code}`, { cache: "no-store", headers: { "x-player-token": token } });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setView(d);
      setErr("");
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [code, token]);

  // polling: faster while something is happening
  useEffect(() => {
    if (!token) return;
    let stop = false;
    const loop = async () => {
      await refresh();
      if (stop) return;
      const hidden = typeof document !== "undefined" && document.hidden;
      timer.current = setTimeout(loop, hidden ? 20000 : 4000);
    };
    loop();
    const onVis = () => !document.hidden && refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop = true;
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [token, refresh]);

  const act = useCallback(
    async (body: Record<string, unknown>) => {
      if (!token) return;
      const d = await post(code, { ...body, t: token });
      if (d.view) setView(d.view);
    },
    [code, token],
  );

  async function join() {
    setBusy(true);
    setErr("");
    try {
      const d = await post(code, { type: "join", name });
      localStorage.setItem(`gw:${code}`, d.token!);
      setToken(d.token!);
      setView(d.view!);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return null;

  if (!token) {
    return (
      <main className="wrap">
        <div className="hero">
          <h1 className="title">🏆 ห้อง {code}</h1>
          <p>เข้าร่วมสงครามจอกศักดิ์สิทธิ์</p>
        </div>
        <div className="card" style={{ maxWidth: 460, margin: "0 auto" }}>
          <label>ชื่อของเธอ (เพื่อนจะเห็นชื่อนี้ในล็อบบี้ แต่ไม่รู้ว่าเธอได้บทอะไร)</label>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} placeholder="ชื่อเล่น" />
          {err && <div className="err">{err}</div>}
          <div className="row" style={{ marginTop: 12 }}>
            <button disabled={busy || !name.trim()} onClick={join}>
              {busy ? "กำลังสุ่มบทบาท..." : "เข้าร่วม & สุ่มบทบาท"}
            </button>
            <Link href="/">กลับหน้าแรก</Link>
          </div>
        </div>
      </main>
    );
  }

  if (!view) {
    return (
      <main className="wrap">
        <div className="hero">
          <p>{err ? <span className="err">{err}</span> : "กำลังโหลด..."}</p>
          {err && (
            <button
              className="ghost"
              onClick={() => {
                localStorage.removeItem(`gw:${code}`);
                setToken(null);
              }}
            >
              เข้าห้องใหม่
            </button>
          )}
        </div>
      </main>
    );
  }

  return view.game.status === "lobby" ? (
    <Lobby view={view} act={act} code={code} />
  ) : (
    <GameScreen view={view} act={act} code={code} />
  );
}
