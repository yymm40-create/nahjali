import { NextResponse } from "next/server";
import { isPublicOpen } from "@/lib/launch";
import { handle, requireApiUser } from "@/lib/api";
import { hasAnyAccess } from "@/lib/access";
import { redeemCode } from "@/lib/redeem-code";

/** «الكود السري»: a signed-in person enters it (so the owner knows who used it) → everything opens while it stays on. */
export const POST = handle(async (req: Request) => {
  const user = await requireApiUser();
  const b = (await req.json().catch(() => ({}))) as { code?: unknown };
  return NextResponse.json(await redeemCode(user, b.code));
});

/** Whether this visitor already has something open (so the question isn't asked again). */
export const GET = handle(async () => {
  const user = await requireApiUser().catch(() => null);
  // the site open to everyone (the owner's launch switch): nobody is asked for the code
  const everyone = await isPublicOpen().catch(() => false);
  return NextResponse.json({ signedIn: Boolean(user), open: everyone || (user ? await hasAnyAccess(user.email) : false) });
});
