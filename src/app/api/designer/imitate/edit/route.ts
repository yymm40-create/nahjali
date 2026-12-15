import { NextResponse } from "next/server";
import { handle, UserError } from "@/lib/api";
import { requireDesignerUser } from "@/lib/designer/access";
import { imitateEdit, type EditAsk } from "@/lib/designer/imitate";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * «المصمم الذكي» · «🎯 قلّد تصميم»: one change to one layer. Body: `chatId`, `layer` (a layer's id, or "bg" for the
 * background) and `op`: "hide" / "show" (free), "retext" with `words` (the words in the layer's own typeface) or "replace"
 * with `ask` (what stands there instead), "swap" with `uploadId` (the person\'s own picture takes the layer\'s place, free).
 */
export const POST = handle(async (req: Request) => {
  const { user } = await requireDesignerUser();
  const b = (await req.json().catch(() => ({}))) as { chatId?: unknown; layer?: unknown; op?: unknown; words?: unknown; ask?: unknown; uploadId?: unknown; step?: unknown };
  const chatId = typeof b.chatId === "string" && UUID.test(b.chatId) ? b.chatId : null;
  const layer = typeof b.layer === "string" && /^[\w-]{1,40}$/.test(b.layer) ? b.layer : null;
  if (!chatId || !layer) throw new UserError("طلب غير صحيح.", 400);
  let ask: EditAsk;
  if (b.op === "hide" || b.op === "show") ask = { op: b.op };
  else if (b.op === "retext" && typeof b.words === "string") ask = { op: "retext", words: b.words };
  else if (b.op === "replace" && typeof b.ask === "string") ask = { op: "replace", ask: b.ask };
  else if (b.op === "swap" && typeof b.uploadId === "string" && UUID.test(b.uploadId)) ask = { op: "swap", uploadId: b.uploadId };
  else if (b.op === "place" && b.step && typeof b.step === "object") {
    const t = b.step as Record<string, unknown>;
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
    ask = { op: "place", step: { dx: n(t.dx), dy: n(t.dy), scale: n(t.scale) } };
  } else throw new UserError("طلب غير صحيح.", 400);
  const design = await imitateEdit(user, chatId, layer, ask);
  return NextResponse.json({ design });
});
