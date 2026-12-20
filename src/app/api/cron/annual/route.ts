import { NextResponse } from "next/server";
import { settleAllAnnual } from "@/lib/jawad/server/annual";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Every hour (vercel.json): «الخطة السنوية» — the month's balance lands on the day of the purchase, and what is left of the month
 * before is taken back. Every balance moved carries its own ref, so an extra call changes nothing.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return new Response(null, { status: 404 });
  const people = await settleAllAnnual().catch((e) => {
    console.error("annual sweep failed", e);
    return -1;
  });
  return NextResponse.json({ ok: people >= 0, people });
}
