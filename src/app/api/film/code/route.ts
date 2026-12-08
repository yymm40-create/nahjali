import { NextResponse } from "next/server";
import { handle, requireApiUser, UserError } from "@/lib/api";
import { redeemFilmTrial } from "@/lib/jawad/server/subscriptions";

/** «🎁 عندك كود؟» in the film maker: a trial code («ali14») starts the one free attempt for this account. */
export const POST = handle(async (req: Request) => {
  const user = await requireApiUser();
  const b = (await req.json().catch(() => ({}))) as { code?: unknown };
  const code = String(b.code ?? "").trim();
  if (!code || code.length > 32) throw new UserError("اكتب الكود.", 400);
  return NextResponse.json({ ok: true, ...(await redeemFilmTrial(user.id, code)) });
});
