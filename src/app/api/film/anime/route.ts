import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { requireFilmApiUser } from "@/lib/film/access";
import { DRAFT_COOKIE } from "@/lib/film/anime-draft";
import { createAnimeProject, type QuickAnime } from "@/lib/film/anime-studio";
import { clientIp } from "@/lib/rate-limit";
import { ANIME_GIFT } from "@config/anime-gift";

/** «ستوديو الأنمي»: a new anime project (its name and idea; with `quick`, the chat's look and length) → `{ id }`; nothing is generated.
 *  `gift`: as the person's one free film («هدية ستوديو الأنمي»), refused with its reason when they can't have it. */
export const POST = handle(async (req: Request) => {
  const user = await requireFilmApiUser();
  const body = (await req.json().catch(() => ({}))) as { title?: unknown; idea?: unknown; style?: unknown; ratio?: unknown; quick?: unknown; gift?: unknown };
  const q = body.quick && typeof body.quick === "object" ? (body.quick as QuickAnime) : undefined;
  const jar = await cookies();
  const known = jar.get(ANIME_GIFT.cookie)?.value ?? "";
  const device = /^[0-9a-f]{32}$/.test(known) ? known : randomBytes(16).toString("hex");
  const opts = {
    style: typeof body.style === "string" ? body.style : undefined,
    ratio: typeof body.ratio === "string" ? body.ratio : undefined,
    quick: q,
    ...(body.gift === true ? { gift: { device, ip: clientIp(req.headers) } } : {}),
  };
  // «quick»: the studio's chat — the work opens and reads the idea into scenes and characters
  const out = NextResponse.json(await createAnimeProject(user, String(body.title ?? ""), String(body.idea ?? ""), opts));
  if (body.gift === true) out.cookies.set(ANIME_GIFT.cookie, device, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 });
  if (jar.has(DRAFT_COOKIE)) out.cookies.delete(DRAFT_COOKIE);
  return out;
});
