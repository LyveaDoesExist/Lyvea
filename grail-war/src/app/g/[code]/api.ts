import type { GameView } from "@/lib/game/view";

export type { GameView };

export async function post(code: string, body: Record<string, unknown>): Promise<{ view?: GameView; token?: string }> {
  const r = await fetch(`/api/games/${code}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error ?? "ผิดพลาด");
  return d;
}

export function fmtLeft(ms: number): string {
  if (ms <= 0) return "หมดเวลา";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d) return `${d} วัน ${h} ชม.`;
  if (h) return `${h} ชม. ${m} นาที`;
  if (m) return `${m} นาที ${sec} วิ`;
  return `${sec} วินาที`;
}
