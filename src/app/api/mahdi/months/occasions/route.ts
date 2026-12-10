import { NextResponse } from "next/server";
import { occasionsOfMonth } from "@/lib/mahdi/months/content";
import { cleanAdjust, CURRENT } from "@/lib/mahdi/months/season";

/** The occasions of the month by day (night/day) — for the home strip, which must not carry the whole content file. */
export function GET(req: Request) {
  const raw = Number(new URL(req.url).searchParams.get("adjust"));
  return NextResponse.json({ season: CURRENT.id, occasions: occasionsOfMonth(CURRENT, cleanAdjust(raw)) }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
