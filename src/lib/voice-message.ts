// A spoken message written out (ElevenLabs Scribe): the microphone of every robot's chat (/api/voice) and of a visitor
// of «الطالب الذكي» (/api/jawad/student/guest/voice). Nothing is stored. Server only.

import { UserError } from "@/lib/api";
import { ProviderError } from "@/lib/jawad/server/providers/common";
import { elevenTranscribe } from "@/lib/jawad/server/providers/elevenlabs";

/** A spoken message is short: up to two minutes, sent with the request. */
const MAX_BYTES = 3_000_000;
const TYPES: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav" };

/** The recording of a request (`{ audio: base64, mime }`), checked. */
export function voiceOf(b: { audio?: unknown; mime?: unknown }) {
  const mime = String(b.mime ?? "").split(";")[0];
  const ext = TYPES[mime];
  if (!ext || typeof b.audio !== "string") throw new UserError("صيغة التسجيل غير مقبولة.", 400);
  const buf = Buffer.from(b.audio, "base64");
  if (!buf.length) throw new UserError("ما وصل صوت.", 400);
  if (buf.length > MAX_BYTES) throw new UserError("التسجيل طويل؛ خلّه أقل من دقيقتين.", 400);
  return { buf, mime, ext };
}

export async function hearVoice({ buf, mime, ext }: ReturnType<typeof voiceOf>): Promise<string> {
  const heard = await elevenTranscribe({ file: new Blob([new Uint8Array(buf)], { type: mime }), name: `voice.${ext}` }).catch((err) => {
    if (err instanceof ProviderError) {
      console.error("voice", err.detail);
      throw new UserError(err.userMessage, 502);
    }
    throw err;
  });
  const text = heard.words.map((w) => w.text).join(" ").replace(/\s+([،,.؟?!:])/g, "$1").trim();
  if (!text) throw new UserError("سجّلت بس ما فهمت كلام في التسجيل. تأكد إن المايك الصحيح مختار وقرّب منه، وجرّب مرة ثانية.", 422);
  return text;
}
