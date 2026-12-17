import Anthropic from "@anthropic-ai/sdk";
import { CLASS_INFO } from "./game/data";
import { flushCannedBotReplies } from "./game/engine";
import { getPlayer, getTeam, knows, nextId, servantLabel } from "./game/helpers";
import type { Game } from "./game/types";
import { getStore } from "./store";

/**
 * The AI game master. The rules engine decides every outcome; Claude only
 * turns the (already filtered) rules text into narration, and voices bots in
 * chat. It never receives information the readers are not allowed to see.
 */

export function aiAvailable(): boolean {
  return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

const MODEL = "claude-opus-5-5";

let client: Anthropic | null = null;
function ai(): Anthropic {
  return (client ??= new Anthropic());
}

const GM_SYSTEM = `คุณคือผู้คุมเกม (Game Master) ของเกมเล่นตามบทบาท "สงครามจอกศักดิ์สิทธิ์" ที่เกิดขึ้นในกรุงเทพมหานคร ประเทศไทย ยุคปัจจุบัน
มาสเตอร์ (ผู้ใช้เวท) อัญเชิญเซอร์แวนท์ (วิญญาณวีรชนจากประวัติศาสตร์ ตำนาน และวรรณคดี) มาต่อสู้แย่งชิงจอกที่จะทำให้คำขอเป็นจริง

หน้าที่ของคุณ: เปลี่ยน "เหตุการณ์ตามกฎ" ที่ได้รับให้เป็นบทบรรยายภาษาไทยที่มีบรรยากาศ
- เขียน 2-5 ประโยค ไม่เกินราว 120 คำ ภาษาสละสลวยแบบนิยายแฟนตาซี มีกลิ่นอายไทย (สถานที่ อากาศ เสียง กลิ่น)
- ห้ามเปลี่ยนผลลัพธ์: ใครโดน ใครพลาด ใครหนีได้ ใครตาย ต้องตรงตามเหตุการณ์ตามกฎทุกประการ
- ห้ามเพิ่มข้อมูลลับที่ไม่ได้ระบุ ห้ามเดาชื่อจริงของเซอร์แวนท์ ให้เรียกตามฉายาหรือคลาสตามที่เหตุการณ์ระบุเท่านั้น
- ไม่ต้องพูดถึงตัวเลขทอยเต๋าหรือค่าสถานะ
- ตอบเป็นบทบรรยายอย่างเดียว ไม่มีหัวข้อ ไม่มีคำอธิบายเพิ่ม`;

async function callClaude(system: string, user: string): Promise<string | null> {
  try {
    const res = await ai().beta.messages.create({
      model: MODEL,
      max_tokens: 4096,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      // flavour text: low effort keeps it quick and cheap
      output_config: { effort: "low" },
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
    });
    if (res.stop_reason === "refusal") return null;
    const text = res.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();
    return text || null;
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) console.warn("[narrator] rate limited");
    else if (err instanceof Anthropic.APIError) console.warn("[narrator] API error", err.status, err.message);
    else console.warn("[narrator] failed", err);
    return null;
  }
}

function botSystem(g: Game, botId: string, kind: "team" | "scene"): string {
  const p = getPlayer(g, botId);
  const t = getTeam(g, p.teamId);
  const s = t.servant!;
  const m = t.master!;
  if (p.role === "servant") {
    return `คุณกำลังสวมบทบาทเป็นเซอร์แวนท์ในเกมสงครามจอกศักดิ์สิทธิ์ที่กรุงเทพฯ
ชื่อจริง: ${s.trueName} (ความลับ) · คลาส: ${t.cls} (${CLASS_INFO[t.cls].th})
ฉายาที่คนอื่นเห็น: ${s.alias} · รูปลักษณ์: ${s.appearance}
ตำนาน: ${s.legend} · นิสัย: ${s.personality} · จุดอ่อน (ความลับ): ${s.weakness}
ไม้ตาย (ความลับ): ${s.npName} — ${s.npDesc}
มาสเตอร์ของคุณ: ${m.name}
สถานการณ์: ${kind === "team" ? "คุยลับกับมาสเตอร์ของตัวเอง (ยังไม่ต้องบอกชื่อจริงทันที ให้บอกเมื่อมาสเตอร์ได้รับความไว้ใจหรือถามอย่างจริงใจ)" : "เผชิญหน้ากับทีมศัตรู ห้ามเปิดเผยชื่อจริง จุดอ่อน หรือชื่อไม้ตายเด็ดขาด"}
${t.cls === "Berserker" && kind === "scene" ? "คุณเป็น Berserker พูดได้แค่คำสั้น ๆ ปนเสียงคำราม\n" : ""}ตอบเป็นภาษาไทย 1-3 ประโยค ตามบุคลิกตัวละคร พูดเป็นบทพูดอย่างเดียว ไม่ต้องใส่ชื่อผู้พูดนำหน้า`;
  }
  return `คุณกำลังสวมบทบาทเป็นมาสเตอร์ (ผู้ใช้เวท) ในเกมสงครามจอกศักดิ์สิทธิ์ที่กรุงเทพฯ
ชื่อ: ${m.name} · รูปลักษณ์: ${m.appearance} · สายเวท: ${m.magecraft}
คำขอต่อจอก (ความลับ): ${m.wish}
เซอร์แวนท์ของคุณคือคลาส ${t.cls} ฉายา "${servantLabel(t)}"${knows(g, botId, t.id).trueName ? ` ชื่อจริง ${s.trueName}` : " (ยังไม่รู้ชื่อจริง)"}
สถานการณ์: ${kind === "team" ? "คุยลับกับเซอร์แวนท์ของตัวเอง" : "เผชิญหน้ากับทีมศัตรู ห้ามเปิดเผยคลาสหรือข้อมูลของเซอร์แวนท์ตัวเอง"}
ตอบเป็นภาษาไทย 1-3 ประโยค เป็นบทพูดอย่างเดียว ไม่ต้องใส่ชื่อผู้พูดนำหน้า`;
}

function chatTranscript(g: Game, chatId: string, botId: string): string {
  const c = g.chats.find((x) => x.id === chatId)!;
  const me = getPlayer(g, botId);
  return c.messages
    .slice(-14)
    .map((m) => {
      if (m.from === botId) return `คุณ: ${m.text}`;
      const sp = g.players.find((p) => p.id === m.from);
      if (!sp) return `?: ${m.text}`;
      const t = getTeam(g, sp.teamId);
      let label: string;
      if (sp.teamId === me.teamId) label = sp.role === "master" ? "มาสเตอร์ของคุณ" : "เซอร์แวนท์ของคุณ";
      else if (sp.role === "master") label = knows(g, botId, t.id).seenMaster ? t.master!.name : "ผู้ใช้เวทนิรนาม";
      else label = knows(g, botId, t.id).trueName ? t.servant!.trueName : `«${servantLabel(t)}»`;
      return `${label}: ${m.text}`;
    })
    .join("\n");
}

const CLAIM_MS = 90_000;

/** Fill in pending narrations and bot replies. Safe to call from many requests at once. */
export async function runNarrator(code: string): Promise<void> {
  const store = getStore();
  const st = await store.get(code);
  if (!st) return;
  const g = st.game;
  const now = Date.now();

  if (!g.settings.aiNarration || !aiAvailable()) {
    // no AI: answer bot chats with canned lines, drop pending narration flags
    const pending = g.log.some((e) => e.narrationPending) || g.botQueue.length;
    if (!pending) return;
    flushCannedBotReplies(g, now);
    for (const e of g.log) e.narrationPending = false;
    await store.put(code, g, st.version);
    return;
  }

  const logs = g.log.filter((e) => e.narrationPending && (!e.claimAt || now - e.claimAt > CLAIM_MS)).slice(-6);
  const bots = g.botQueue.filter((q) => !q.claimAt || now - q.claimAt > CLAIM_MS).slice(0, 4);
  if (!logs.length && !bots.length) return;
  for (const e of logs) e.claimAt = now;
  for (const q of bots) q.claimAt = now;
  if (!(await store.put(code, g, st.version))) return; // someone else claimed

  const logJobs = logs.map(async (e) => ({ id: e.id, text: await callClaude(GM_SYSTEM, e.narrationContext ?? e.text) }));
  const botJobs = bots.map(async (q) => {
    const c = g.chats.find((x) => x.id === q.chatId);
    if (!c) return { q, text: null };
    const text = await callClaude(
      botSystem(g, q.botId, c.kind),
      `บทสนทนาล่าสุด:\n${chatTranscript(g, q.chatId, q.botId)}\n\nตอบกลับในฐานะตัวละครของคุณ`,
    );
    return { q, text };
  });
  const [logRes, botRes] = await Promise.all([Promise.all(logJobs), Promise.all(botJobs)]);

  // apply with retry (other players may have written meanwhile)
  for (let attempt = 0; attempt < 6; attempt++) {
    const cur = await store.get(code);
    if (!cur) return;
    const gg = cur.game;
    const t = Date.now();
    for (const r of logRes) {
      const e = gg.log.find((x) => x.id === r.id);
      if (!e || !e.narrationPending) continue;
      if (r.text) e.narration = r.text;
      e.narrationPending = false;
    }
    for (const r of botRes) {
      const idx = gg.botQueue.findIndex((x) => x.chatId === r.q.chatId && x.botId === r.q.botId);
      if (idx < 0) continue;
      gg.botQueue.splice(idx, 1);
      const c = gg.chats.find((x) => x.id === r.q.chatId);
      if (c && c.open && r.text) c.messages.push({ id: nextId(gg, "m"), at: t, from: r.q.botId, text: r.text.slice(0, 600) });
    }
    if (await store.put(code, gg, cur.version)) return;
  }
}
