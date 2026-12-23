import { NextResponse } from "next/server";
import { handle, requireApiUser } from "@/lib/api";
import { hearVoice, voiceOf } from "@/lib/voice-message";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The microphone of every robot's chat: `{ audio: base64, mime }` → `{ text }` (ElevenLabs Scribe). A signed-in person only;
 * the platform carries this small cost, so a message takes nothing from the balance.
 */
export const POST = handle(async (req: Request) => {
  await requireApiUser();
  return NextResponse.json({ text: await hearVoice(voiceOf(await req.json().catch(() => ({})))) });
});
