import {
  joinGame,
  revealToMaster,
  sendChat,
  startGame,
  submitCombatAction,
  submitPhaseAction,
  submitSheet,
} from "@/lib/game/engine";
import { GameError } from "@/lib/game/helpers";
import { buildView } from "@/lib/game/view";
import { errorResponse, json, mutate, requirePlayer, viewFor } from "@/lib/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // room for the AI narrator running after the response

type Ctx = { params: Promise<{ code: string }> };

export async function GET(req: Request, ctx: Ctx) {
  try {
    const { code } = await ctx.params;
    const token = req.headers.get("x-player-token") ?? "";
    return json(await viewFor(code.toUpperCase(), token));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const { code: raw } = await ctx.params;
    const code = raw.toUpperCase();
    const body = await req.json();
    const type = String(body.type ?? "");

    if (type === "join") {
      const { game, result } = await mutate(code, (g, now) => joinGame(g, String(body.name ?? ""), now));
      return json({ token: result.token, view: buildView(game, result, Date.now()) });
    }

    const { game, result: me } = await mutate(code, (g, now) => {
      const me = requirePlayer(g, body.t);
      switch (type) {
        case "sheet":
          submitSheet(g, me.id, body.sheet ?? {});
          break;
        case "start":
          startGame(g, me.id, now);
          break;
        case "phase":
          submitPhaseAction(g, me.id, body.action);
          break;
        case "combat":
          submitCombatAction(g, me.id, String(body.sceneId ?? ""), body.action);
          break;
        case "chat":
          sendChat(g, me.id, String(body.chatId ?? ""), String(body.text ?? ""), now);
          break;
        case "reveal":
          revealToMaster(g, me.id, now);
          break;
        default:
          throw new GameError("คำสั่งไม่ถูกต้อง");
      }
      return me;
    });
    return json({ view: buildView(game, game.players.find((p) => p.id === me.id)!, Date.now()) });
  } catch (e) {
    return errorResponse(e);
  }
}
