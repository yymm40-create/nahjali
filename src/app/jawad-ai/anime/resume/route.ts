import { NextResponse } from "next/server";
import { DRAFT_COOKIE, DRAFT_MS } from "@/lib/film/anime-draft";
import { ANIME_PATH } from "@config/film-anime";
import { SOURCE_KEYS } from "@/lib/track";

export const dynamic = "force-dynamic";

/** The studio in the phone's own browser with what was written in Instagram's: the link's token becomes a cookie, so the
 *  page's address carries only where the visitor came from. */
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const keep = new URLSearchParams(SOURCE_KEYS.flatMap((k) => (q.get(k) ? [[k, q.get(k)!.slice(0, 200)]] : [])));
  const out = new NextResponse(null, { status: 307, headers: { Location: keep.size ? `${ANIME_PATH}?${keep}` : ANIME_PATH, "Cache-Control": "no-store" } });
  const d = q.get("d");
  if (d) out.cookies.set(DRAFT_COOKIE, d.slice(0, 80), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DRAFT_MS / 1000 });
  return out;
}
