import { NextResponse } from "next/server";
import { handle, UserError } from "@/lib/api";
import { jawadSession } from "@/lib/jawad/server/access";
import { guestAction, guestCookie, guestCookieOptions, guestId, guestsWelcome, openGuest } from "@/lib/jawad/student/guest";
import { clientIp } from "@/lib/rate-limit";
import { GUEST } from "@config/jawad/student-guest";

// a reply of صادق is written within the request
export const maxDuration = 300;

/** «الطالب الذكي» before signing in: `{ action, … }` → the visitor's whole conversation (src/lib/jawad/student/guest.ts). */
export const POST = handle(async (req: Request) => {
  const { user } = await jawadSession();
  // signed in meanwhile (another tab): the conversation is on its way to the account
  if (user) return NextResponse.json({ go: GUEST.resume });
  if (!(await guestsWelcome())) throw new UserError("سجّل دخولك أول.", 401);
  const { gid, state } = await openGuest(await guestId());
  const out = NextResponse.json(await guestAction({ gid, state }, clientIp(req.headers), (await req.json().catch(() => ({}))) as Record<string, unknown>));
  out.cookies.set(GUEST.cookie, guestCookie(gid), guestCookieOptions);
  return out;
});
