import { NextResponse } from "next/server";
import { handle } from "@/lib/api";
import { keepDraft } from "@/lib/film/anime-draft";

/** A visitor's idea on its way from an app's own browser to the phone's (no sign-in there) → `{ token }`. */
export const POST = handle(async (req: Request) => {
  const body = (await req.json().catch(() => ({}))) as { draft?: unknown };
  return NextResponse.json({ token: await keepDraft(body.draft) });
});
