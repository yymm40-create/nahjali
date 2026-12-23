import { NextResponse } from "next/server";
import { can } from "@/lib/access";
import { jawadSession } from "@/lib/jawad/server/access";
import { claimGuest, forkGuest, guestCookie, guestCookieOptions, guestId, readHandoff } from "@/lib/jawad/student/guest";
import { STUDENT } from "@config/jawad/student";
import { GUEST } from "@config/jawad/student-guest";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Back from signing in: the visitor's conversation moves into the account and opens there. Opened in another browser with
 * its link (`?c=`: Instagram's own browser refuses Google's sign-in), the same conversation goes on in that browser.
 */
export async function GET(req: Request) {
  // (a path alone: the browser stays on the address it came by, where its cookies are)
  const to = (path: string) => new NextResponse(null, { status: 307, headers: { Location: path, "Cache-Control": "no-store" } });
  const mine = await guestId();
  const gid = readHandoff(new URL(req.url).searchParams.get("c")) ?? mine;
  if (!gid) return to(STUDENT.base);
  const { user } = await jawadSession();
  if (!user) {
    const out = to(STUDENT.base);
    const copy = gid === mine ? null : await forkGuest(gid).catch(() => null);
    if (copy) out.cookies.set(GUEST.cookie, guestCookie(copy), guestCookieOptions);
    return out;
  }
  if (!(await can(user.email, "student"))) return to(STUDENT.base);
  try {
    const id = await claimGuest(user, gid);
    return to(id ? `${STUDENT.base}/${id}` : STUDENT.base);
  } catch (e) {
    console.error("student guest claim", e);
    // the conversation stays where it is: the section opens as usual, and its next opening tries again
    return to(`${STUDENT.base}?later=1`);
  }
}
