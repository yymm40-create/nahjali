import { NextResponse } from "next/server";
import { handle, requireApiUser } from "@/lib/api";
import { takePlace } from "@/lib/course/friend";

export const dynamic = "force-dynamic";

/**
 * «افتح لي الدورة» on a link someone sent after paying for two. Body: { token } → { courseId }: the course opens on the account that is
 * signed in, once for one person (see src/lib/course/friend.ts).
 */
export const POST = handle(async (req: Request) => {
  const user = await requireApiUser();
  const b = (await req.json().catch(() => ({}))) as { token?: unknown };
  return NextResponse.json(await takePlace(b.token, { id: user.id, email: user.email }));
});
