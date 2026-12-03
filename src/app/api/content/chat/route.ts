import { NextResponse } from "next/server";
import { handle, UserError } from "@/lib/api";
import { claudeTrouble } from "@/lib/film/anthropic";
import { requireContentUser } from "@/lib/content/access";
import { say } from "@/lib/content/chat";
import { robotTurn } from "@/lib/claude-run";
import { addChatSpent } from "@/lib/chat-spend";
import { contentSpent } from "@/lib/content/spent";
import { CONTENT } from "@config/content";
import { isAdmin } from "@config/site";
import { CONTENT_CLAUDE_MODEL, findClaudeModel } from "@config/claude-models";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const UUID = /^[0-9a-f-]{36}$/i;

/** «صانع المحتوى» · a message to «محمد باقر» (with the ids of the person's uploads attached to it). */
export const POST = handle(async (req: Request) => {
  const { user } = await requireContentUser();
  const b = (await req.json().catch(() => ({}))) as { chatId?: unknown; message?: unknown; attachments?: unknown; model?: unknown; verbose?: unknown; from?: unknown; thread?: unknown };
  const message = String(b.message ?? "").trim();
  const attachments = Array.isArray(b.attachments) ? b.attachments : [];
  if (!message && !attachments.length) throw new UserError("اكتب رسالتك.");
  if (message.length > CONTENT.messageMax) throw new UserError(`الرسالة أطول من ${CONTENT.messageMax} حرف.`);
  const chatId = typeof b.chatId === "string" && UUID.test(b.chatId) ? b.chatId : null;
  try {
    const r = await robotTurn(user, findClaudeModel(b.model) ? b.model : CONTENT_CLAUDE_MODEL, "محادثة محمد باقر", () => say(user.id, chatId, message, attachments, user.email, { verbose: b.verbose === true, from: typeof b.from === "number" ? b.from : undefined, thread: b.thread === "design" ? "design" : "pictures" }), { said: message, reply: (r) => r.text }, { scope: "content" });
    // exactly what this conversation has taken from the wallet now, this reply's real charge included (never an estimate)
    const replies = await addChatSpent("content_chats", "id", r.chatId, r.spentHalalas, r.worth);
    // the whole conversation: the replies, GPT Image 2's pictures, «حيدرا ماكس»'s code — before this was counted too
    const spent = (await contentSpent(user.id, r.chatId).catch(() => null)) ?? replies;
    return NextResponse.json({ ...r, spent });
  } catch (e) {
    if (e instanceof UserError) throw e;
    const why = claudeTrouble(e);
    if (why) throw new UserError(why, 503);
    if (e instanceof Error && e.message === "chat not found") throw new UserError("ما لقينا هذي المحادثة.", 404);
    if (e instanceof Error && e.message === "empty message") throw new UserError("اكتب رسالتك.");
    console.error("content chat", e);
    const raw = e instanceof Error ? e.message : String(e);
    throw new UserError(`محمد باقر ما قدر يرد الحين؛ جرّب بعد شوي.${isAdmin(user.email) ? ` (تفصيل للرئيس: ${raw.slice(0, 300)})` : ""}`, 502);
  }
});
