import { NextResponse } from "next/server";
import { jawadLogin, jawadSession } from "@/lib/jawad/server/access";
import { claimTry, readTryHandoff, tryGuestId } from "@/lib/jawad/server/guest-try";
import { GUEST_TRY } from "@config/jawad/guest-try";
import { JAWAD } from "@config/jawad/brand";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Back from signing in with «احفظها وكمّل»: the visitor's picture goes into «أعمالي» and opens there. */
export async function GET(req: Request) {
  // (a path alone: the browser stays on the address it came by, where its cookies are)
  const to = (path: string) => new NextResponse(null, { status: 307, headers: { Location: path, "Cache-Control": "no-store" } });
  const c = new URL(req.url).searchParams.get("c");
  const id = readTryHandoff(c) ?? (await tryGuestId());
  if (!id) return to(JAWAD.base);
  const { user, owner } = await jawadSession();
  if (!user) return to(jawadLogin(c ? `${GUEST_TRY.keep}?c=${encodeURIComponent(c)}` : GUEST_TRY.keep));
  try {
    return to((await claimTry(user, owner, id)) ?? JAWAD.base);
  } catch (e) {
    // the picture stays where it is: opening the link again finishes it
    console.error("guest try claim", e);
    return to(JAWAD.base);
  }
}
