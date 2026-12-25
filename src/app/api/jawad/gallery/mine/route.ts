import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { requireJawadApiUser } from "@/lib/jawad/server/access";
import { myGallery } from "@/lib/jawad/server/gallery";
import { shareInviteOf } from "@/lib/referral/server";

export const dynamic = "force-dynamic";

/** The gallery and share-link state of some of the person's own results (?ids=<output>,<output>). */
export const GET = handle(async (req: Request) => {
  const { user } = await requireJawadApiUser();
  const ids = (new URL(req.url).searchParams.get("ids") ?? "").split(",").filter(Boolean);
  const [mine, invite] = await Promise.all([myGallery(user.id, ids), shareInviteOf(user.id)]);
  return NextResponse.json({ ...mine, invite });
});
