// «حيدرة كت» — sound a browser's WebCodecs can't read (Safari on iPhone and AAC, for one) is decoded whole by the
// Web Audio API instead, which every browser can. Kept per file for the session (a few files at most).

const cache = new Map<string, Promise<AudioBuffer>>();
const KEEP = 10;
/** Read whole only up to this; a bigger file would not fit in the browser's memory. */
const WHOLE_MAX = 1024 ** 3;

/** The file's size from its first byte's answer (Content-Range), or null when the server doesn't say. */
async function sizeOf(url: string) {
  const r = await fetch(url, { headers: { range: "bytes=0-0" } }).catch(() => null);
  const total = Number(r?.headers.get("content-range")?.split("/")[1]);
  await r?.body?.cancel().catch(() => {});
  return Number.isFinite(total) && total > 0 ? total : null;
}

/** The whole sound of a file at 48 kHz (its own channels). */
export function decodeWhole(url: string): Promise<AudioBuffer> {
  let p = cache.get(url);
  if (!p) {
    p = (async () => {
      if (((await sizeOf(url)) ?? 0) > WHOLE_MAX) throw new Error("صوت هذا الملف ما يُقرأ في هذا المتصفح لأن الملف كبير جدًا؛ افتح حيدرة كت في Chrome.");
      const r = await fetch(url);
      if (!r.ok) throw new Error("تعذّر تحميل الملف.");
      const data = await r.arrayBuffer();
      const ctx = new OfflineAudioContext(1, 1, 48000);
      return await ctx.decodeAudioData(data);
    })();
    p.catch(() => cache.delete(url));
    cache.set(url, p);
    while (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  }
  return p;
}

/** `[from, to)` seconds of a decoded sound, mixed to mono at `rate`. */
export async function sliceMono(buf: AudioBuffer, from: number, to: number, rate: number) {
  const len = Math.max(1, Math.round((to - from) * rate));
  const ctx = new OfflineAudioContext(1, len, rate);
  const node = ctx.createBufferSource();
  node.buffer = buf;
  node.connect(ctx.destination);
  node.start(0, Math.max(0, from), Math.max(0, to - from));
  return ctx.startRendering();
}

/** Samples as a 16-bit WAV file. */
export function wavBlob(chans: Float32Array[], rate: number) {
  const ch = chans.length;
  const n = chans[0]?.length ?? 0;
  const v = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + n * ch * 2, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * ch * 2, true);
  v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, n * ch * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++)
    for (const d of chans) {
      const x = Math.max(-1, Math.min(1, d[i]));
      v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      o += 2;
    }
  return new Blob([v.buffer], { type: "audio/wav" });
}

/** A WAV file (16-bit, the file's own channels up to two) of `[fromMs, toMs)` of a file's sound: «احفظ الصوت». */
export async function soundFile(url: string, fromMs: number, toMs: number) {
  const buf = await decodeWhole(url);
  const rate = buf.sampleRate;
  const a = Math.max(0, Math.floor((fromMs / 1000) * rate));
  const b = Math.max(a, Math.min(buf.length, Math.ceil((toMs / 1000) * rate)));
  return wavBlob(
    Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i).subarray(a, b)),
    rate,
  );
}
