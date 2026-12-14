import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { requireFilmApiUser } from "@/lib/film/access";
import { readProductLink } from "@/lib/film/product-link";

export const maxDuration = 120;

/**
 * «🔗 رابط المنتج» (the new ad, «🎬 استوديو الإعلانات»): `{ url }` → the product page's facts (name, brand, price,
 * description) and up to 4 of its pictures, kept as the person's own uploads for «صور براندك». Free.
 */
export const POST = handle(async (req: Request) => {
  const user = await requireFilmApiUser();
  const body = (await req.json().catch(() => ({}))) as { url?: unknown };
  return NextResponse.json(await readProductLink(user.id, body.url));
});
