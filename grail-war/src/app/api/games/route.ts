import { createGame } from "@/lib/game/engine";
import { aiAvailable } from "@/lib/narrator";
import { errorResponse, json, newCode } from "@/lib/server";
import { getStore, storageKind } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET() {
  return json({ ai: aiAvailable(), storage: storageKind() });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const s = body.settings ?? {};
    const store = getStore();
    for (let i = 0; i < 5; i++) {
      const code = newCode();
      if (await store.get(code)) continue;
      const { game, player } = createGame(
        code,
        {
          teamCount: Number(s.teamCount) || 4,
          phaseHours: Number(s.phaseHours) || 24,
          roundMinutes: Number(s.roundMinutes) || 120,
          aiNarration: !!s.aiNarration && aiAvailable(),
          maxDays: Number(s.maxDays) || 7,
        },
        String(body.name ?? ""),
        Date.now(),
        globalThis.crypto.getRandomValues(new Uint32Array(1))[0],
      );
      if (await store.put(code, game, 0)) return json({ code, token: player.token });
    }
    return json({ error: "สร้างห้องไม่สำเร็จ ลองใหม่" }, 500);
  } catch (e) {
    return errorResponse(e);
  }
}
