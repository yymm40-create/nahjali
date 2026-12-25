import { NextResponse } from "next/server";
import { morningBrief } from "@/lib/admin/brief";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Every day at 05:00 UTC, 8 in the morning in Riyadh (vercel.json): «☀️ تقرير الصباح» of yesterday to the owner's Telegram.
 * The day's key is claimed first, so an extra call sends nothing.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return new Response(null, { status: 404 });
  const state = await morningBrief();
  return NextResponse.json({ ok: state !== "failed", state });
}
