import { NextResponse } from "next/server";
import { handle, requireApiUser, UserError } from "@/lib/api";
import { namesOf } from "@/lib/contest/server";
import { allReferrers, referralSettings, saveReferralSettings } from "@/lib/referral/server";
import { isAdmin } from "@config/site";

export const dynamic = "force-dynamic";

/** The table shows this many inviters (the most earned first). */
const SHOWN = 200;

async function owner() {
  const user = await requireApiUser();
  if (!isAdmin(user.email)) throw new UserError("غير مسموح.", 404);
  return user;
}

/** «ادعُ واربح» for the owner: the settings and the inviters with their numbers. */
export const GET = handle(async () => {
  await owner();
  const [settings, all] = await Promise.all([referralSettings(), allReferrers()]);
  const rows = all.slice(0, SHOWN);
  const names = await namesOf(rows.map((r) => r.by));
  return NextResponse.json({ settings, total: all.length, rows: rows.map((r) => ({ ...r, name: names.get(r.by)?.name ?? "حساب محذوف", email: names.get(r.by)?.email ?? "" })) });
});

export const POST = handle(async (req: Request) => {
  const user = await owner();
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  return NextResponse.json({ settings: await saveReferralSettings({ on: b.on, percent: b.percent, windowDays: b.windowDays }, user.email ?? "owner") });
});
