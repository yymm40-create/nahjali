import { NextResponse } from "next/server";
import { countShare } from "@/lib/jawad/server/share-loop";
import { readShareEvent } from "@config/jawad/share-loop";

export const dynamic = "force-dynamic";

/** Open to everyone: a visitor opened a shared work, or pressed «اصنع مثلها» on it (two numbers a day for the owner's /admin/stats). */
export async function POST(req: Request) {
  const event = readShareEvent(await req.text().then((t) => JSON.parse(t)).catch(() => null));
  if (!event) return NextResponse.json({ ok: false }, { status: 400 });
  return NextResponse.json({ ok: await countShare(event).catch(() => false) });
}
