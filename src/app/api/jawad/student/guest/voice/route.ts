import { NextResponse } from "next/server";
import { handle, UserError } from "@/lib/api";
import { guestCookie, guestCookieOptions, guestId, guestsWelcome, newGuestId, spend } from "@/lib/jawad/student/guest";
import { clientIp } from "@/lib/rate-limit";
import { hearVoice, voiceOf } from "@/lib/voice-message";
import { GUEST } from "@config/jawad/student-guest";

export const maxDuration = 60;

/** A visitor's voice message written out into the box (`{ audio, mime }` → `{ text }`); sending it is what counts as a message. */
export const POST = handle(async (req: Request) => {
  if (!(await guestsWelcome())) throw new UserError("سجّل دخولك أول.", 401);
  const voice = voiceOf(await req.json().catch(() => ({})));
  const gid = (await guestId()) ?? newGuestId();
  const spent = await spend("voice", gid, clientIp(req.headers));
  if (!spent.ok) throw new UserError("وصلت لحد التسجيل بدون تسجيل دخول. اكتب رسالتك، أو سجّل دخولك وكمّل.", 403);
  const text = await hearVoice(voice).catch(async (e) => {
    await spent.undo();
    throw e;
  });
  const out = NextResponse.json({ text });
  out.cookies.set(GUEST.cookie, guestCookie(gid), guestCookieOptions);
  return out;
});
