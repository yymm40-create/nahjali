import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { jawadSession } from "@/lib/jawad/server/access";
import { guestTryOpen, guestTryView, markSaved, startTry, tryCookie, tryCookieOptions, tryGuestId } from "@/lib/jawad/server/guest-try";
import { clientIp } from "@/lib/rate-limit";
import { GUEST_TRY } from "@config/jawad/guest-try";
import { JAWAD } from "@config/jawad/brand";

export const dynamic = "force-dynamic";
// the picture is made after the answer, within this time
export const maxDuration = 300;

/** «تجربة قبل التسجيل»: where this visitor's picture is (the front page asks until it is there). */
export const GET = handle(async () => NextResponse.json(await guestTryView(await tryGuestId()), { headers: { "Cache-Control": "no-store" } }));

/** `{ idea }` starts the visitor's one picture; `{ action: "save" }` counts the press on «احفظها وكمّل». */
export const POST = handle(async (req: Request) => {
  const b = (await req.json().catch(() => null)) as { action?: unknown; idea?: unknown } | null;
  const mine = await tryGuestId();
  if (b?.action === "save") {
    if (mine) await markSaved(mine);
    return NextResponse.json({ ok: true });
  }
  // signed in meanwhile (another tab): the workspace makes it
  if ((await jawadSession()).user) return NextResponse.json({ go: JAWAD.base });
  if (!(await guestTryOpen())) return NextResponse.json({ state: "over", why: "day" });
  const { id, view } = await startTry(mine, clientIp(req.headers), b?.idea);
  const out = NextResponse.json(view);
  if (id) out.cookies.set(GUEST_TRY.cookie, tryCookie(id), tryCookieOptions);
  return out;
});
