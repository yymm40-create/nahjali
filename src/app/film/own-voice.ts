// «من جهازي»: a sound file of the person's own (a shot's dialogue, a shouted line) made ready and sent up, for the film
// maker's generations and the anime studio's scenes alike.

import { postJson } from "@/lib/fetch";
import { putSigned } from "@/lib/r2-relay";

/** An MP3 or WAV goes up as it is. */
function isMp3OrWav(f: File) {
  const n = f.name.toLowerCase();
  return n.endsWith(".mp3") || n.endsWith(".wav") || ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave"].includes(f.type);
}

/** Any audio the browser can play (m4a, aac, ogg…) as a 16-bit PCM WAV file. */
async function toWav(f: File): Promise<File> {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(await f.arrayBuffer()).catch(() => {
      throw new Error("ما قدرنا نقرأ ملف الصوت؛ ارفعه MP3 أو WAV أو M4A.");
    });
    const ch = Math.min(2, buf.numberOfChannels), rate = buf.sampleRate, n = buf.length;
    const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
    const str = (o: number, t: string) => [...t].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
    str(0, "RIFF"); out.setUint32(4, 36 + n * ch * 2, true); str(8, "WAVE"); str(12, "fmt ");
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true); out.setUint32(24, rate, true);
    out.setUint32(28, rate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); str(36, "data"); out.setUint32(40, n * ch * 2, true);
    const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
    for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) out.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 0x7fff, true);
    return new File([out.buffer], f.name.replace(/\.[^.]+$/, "") + ".wav", { type: "audio/wav" });
  } finally {
    void ctx.close();
  }
}

/**
 * Sends a sound file up for `genId` through the studio's own endpoint and its two actions (where to upload it, then it is
 * in). m4a / aac / ogg… (the owner, 28 November 2026) become WAV here in the browser, so the server and the video models
 * keep receiving the MP3 or WAV they accept.
 */
export async function uploadOwnVoice(url: string, genId: string, original: File, actions: { url: string; confirm: string }) {
  const file = isMp3OrWav(original) ? original : await toWav(original);
  const mime = file.type || (file.name.toLowerCase().endsWith(".wav") ? "audio/wav" : "audio/mpeg");
  const { upload } = await postJson<{ upload: { path: string; token: string } }>(url, { action: actions.url, genId, mime });
  const put = await putSigned(upload.token, file, mime);
  if (!put?.ok) throw new Error("تعذّر رفع الملف؛ تأكد من الإنترنت وجرّب.");
  await postJson(url, { action: actions.confirm, genId, path: upload.path });
}
