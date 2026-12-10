import { NextResponse } from "next/server";
import { handle, requireApiUser } from "@/lib/api";
import { startSubscription, subsToday } from "@/lib/jawad/server/subscriptions";
import { subPlan } from "@config/jawad/subscriptions";
import { countUse } from "@/lib/feature-use";

export const dynamic = "force-dynamic";

/** «الاشتراكات»: POST { plan, period } → { url } of our checkout page (signed in). GET → the person's plans with today's share left. */
export const POST = handle(async (req: Request) => {
  const user = await requireApiUser();
  const b = (await req.json().catch(() => ({}))) as { plan?: unknown; period?: unknown };
  const out = await startSubscription(user, new URL(req.url).origin, b.plan, b.period);
  if (subPlan(String(b.plan ?? ""))?.group === "film") await countUse(user.id, "film.plan_checkout");
  return NextResponse.json(out);
});

export const GET = handle(async () => {
  const user = await requireApiUser().catch(() => null);
  if (!user) return NextResponse.json({ subs: [] }, { headers: { "Cache-Control": "private, no-store" } });
  return NextResponse.json({ subs: await subsToday(user.id) }, { headers: { "Cache-Control": "private, no-store" } });
});
