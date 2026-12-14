// «✨ لمسات الإعلان»: the ad path's last, OPTIONAL step (the owner, 14 December 2026: «مب اجبارية… يختار اللي يبي»). On the
// finished ad the person may add, each part on its own and nothing preselected: a voice-over (ElevenLabs, with a
// pronunciation field for brand names), a music bed ducked under the voice, sound touches (whoosh on cuts, pop when an
// element appears, glint), and code layers placed where they like (the brand's logo as its real file, a price badge,
// Tabby/Tamara with their official marks, a contact strip, a call to action, free text, their own pictures or ones made
// here), plus an «end card» preset. The page renders it in the browser (Mediabunny, like «حيدرة كت»'s export) and the
// result is kept as the ad's final video; the original stays. Pure: shared by the page, the server and the tests.

export const AD_FINISH = {
  /** the voice-over's lines */
  linesMax: 12,
  lineMax: 300,
  layersMax: 24,
  textMax: 120,
  /** music made here: its length follows the ad, within these */
  musicSec: { min: 5, max: 120 },
  /** loudness of the final mix (social platforms normalise to about this) and its true-peak ceiling */
  targetLufs: -14,
  ceilingDb: -1,
  /** an element's entrance and exit */
  enterSec: 0.55,
  exitSec: 0.25,
  endCardSec: { min: 2, max: 8, default: 3.5 },
  /** the voice-over is placed this far from the start and between lines */
  leadSec: 0.3,
  gapSec: 0.25,
} as const;

export type LayerKind = "logo" | "price" | "bnpl" | "contact" | "cta" | "text" | "image";
export type Enter = "none" | "pop" | "slide" | "drop" | "fade";
export const ENTERS: { id: Enter; ar: string }[] = [
  { id: "none", ar: "بدون" },
  { id: "pop", ar: "نطّة" },
  { id: "slide", ar: "انزلاق" },
  { id: "drop", ar: "سقوط" },
  { id: "fade", ar: "ظهور" },
];
export const LAYER_KINDS: { id: LayerKind; icon: string; ar: string }[] = [
  { id: "logo", icon: "🏷️", ar: "الشعار" },
  { id: "price", icon: "💰", ar: "السعر" },
  { id: "bnpl", icon: "💳", ar: "تابي وتمارا" },
  { id: "contact", icon: "📍", ar: "الفرع والرقم" },
  { id: "cta", icon: "👉", ar: "دعوة للفعل" },
  { id: "text", icon: "🔤", ar: "نص حر" },
  { id: "image", icon: "🖼️", ar: "صورة" },
];

/** Where a layer's picture (or a sound) comes from: the film's files, the person's uploads, or the site's own files. */
export type MediaRef = { src: "film"; path: string } | { src: "upload"; id: string } | { src: "static"; url: string };

/** The official BNPL marks, kept as files in the repo (never drawn by an image model). */
export const BNPL_MARKS = {
  tamaraIcon: "/brand/bnpl/tamara-icon.png",
  tamaraWord: "/brand/bnpl/tamara-wordmark-black.svg",
  /** Tabby's official mint-green wordmark: added as a file when the owner provides it; until then the Tabby badge is off */
  tabby: "/brand/bnpl/tabby.svg",
} as const;

export interface Layer {
  id: string;
  kind: LayerKind;
  /** centre, as a share of the frame (0–1) */
  x: number;
  y: number;
  /** width as a share of the frame's width */
  w: number;
  from: number;
  to: number;
  enter: Enter;
  float: boolean;
  glint: boolean;
  /** part of the «end card» preset */
  endCard?: boolean;
  text?: string;
  price?: string;
  oldPrice?: string;
  currency?: string;
  branch?: string;
  phone?: string;
  tabby?: boolean;
  tamara?: boolean;
  color?: string;
  media?: MediaRef;
}

export interface VoLine {
  id: string;
  /** what is shown and kept */
  text: string;
  /** what the voice reads: the same words with brand names spelled for the voice (e.g. «البُو خِضِرْ») */
  say: string;
  /** seconds from the ad's start; null = placed by itself along the shots */
  at: number | null;
  audio?: MediaRef;
  durationSec?: number;
}

export interface AdFinish {
  vo: { on: boolean; voice: string; lines: VoLine[]; volume: number; /** the person's own recording instead */ own?: (MediaRef & { durationSec: number }) | null };
  music: { on: boolean; prompt: string; audio?: MediaRef | null; volume: number; duck: boolean };
  sfx: { on: boolean; whoosh: boolean; pop: boolean; glint: boolean; volume: number };
  layers: Layer[];
  endCard: { on: boolean; seconds: number };
  /** the ad's own sound under everything (0 = off) */
  original: number;
}

export const EMPTY_FINISH: AdFinish = {
  vo: { on: false, voice: "", lines: [], volume: 1, own: null },
  music: { on: false, prompt: "", audio: null, volume: 0.35, duck: true },
  sfx: { on: false, whoosh: false, pop: false, glint: false, volume: 0.6 },
  layers: [],
  endCard: { on: false, seconds: AD_FINISH.endCardSec.default },
  original: 1,
};

const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const str = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").slice(0, max);
const r2 = (n: number) => Math.round(n * 100) / 100;

function readMedia(v: unknown): MediaRef | undefined {
  const m = v as Record<string, unknown> | null;
  if (!m || typeof m !== "object") return undefined;
  if (m.src === "film" && typeof m.path === "string" && !m.path.includes("..")) return { src: "film", path: m.path.slice(0, 400) };
  if (m.src === "upload" && typeof m.id === "string" && /^[0-9a-f-]{36}$/i.test(m.id)) return { src: "upload", id: m.id };
  if (m.src === "static" && typeof m.url === "string" && Object.values(BNPL_MARKS).includes(m.url as never)) return { src: "static", url: m.url };
  return undefined;
}

/** The saved state, checked (anything unknown dropped, numbers kept in range). `total` = the ad's seconds. */
export function readFinish(raw: unknown, total: number): AdFinish {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, Record<string, unknown> | unknown[] | number>;
  const vo = (r.vo ?? {}) as Record<string, unknown>;
  const music = (r.music ?? {}) as Record<string, unknown>;
  const sfx = (r.sfx ?? {}) as Record<string, unknown>;
  const end = (r.endCard ?? {}) as Record<string, unknown>;
  const ownRaw = vo.own as Record<string, unknown> | null | undefined;
  const own = ownRaw ? readMedia(ownRaw) : undefined;
  const t = Math.max(0.1, total);
  return {
    vo: {
      on: vo.on === true,
      voice: str(vo.voice, 80),
      volume: num(vo.volume, 0, 2, 1),
      own: own ? { ...own, durationSec: num(ownRaw?.durationSec, 0, 600, 0) } : null,
      lines: (Array.isArray(vo.lines) ? vo.lines : []).slice(0, AD_FINISH.linesMax).map((x, i) => {
        const l = (x ?? {}) as Record<string, unknown>;
        const audio = readMedia(l.audio);
        return {
          id: str(l.id, 40) || `l${i}`,
          text: str(l.text, AD_FINISH.lineMax),
          say: str(l.say, AD_FINISH.lineMax * 2),
          at: l.at === null || l.at === undefined || l.at === "" ? null : num(l.at, 0, t, 0),
          ...(audio ? { audio, durationSec: num(l.durationSec, 0, 120, 0) } : {}),
        };
      }),
    },
    music: { on: music.on === true, prompt: str(music.prompt, 400), audio: readMedia(music.audio) ?? null, volume: num(music.volume, 0, 1.5, 0.35), duck: music.duck !== false },
    sfx: { on: sfx.on === true, whoosh: sfx.whoosh === true, pop: sfx.pop === true, glint: sfx.glint === true, volume: num(sfx.volume, 0, 1.5, 0.6) },
    layers: (Array.isArray(r.layers) ? r.layers : []).slice(0, AD_FINISH.layersMax).flatMap((x, i): Layer[] => {
      const l = (x ?? {}) as Record<string, unknown>;
      const kind = LAYER_KINDS.find((k) => k.id === l.kind)?.id;
      if (!kind) return [];
      const from = num(l.from, 0, t, 0);
      const media = readMedia(l.media);
      return [{
        id: str(l.id, 40) || `x${i}`,
        kind,
        x: num(l.x, 0, 1, 0.5),
        y: num(l.y, 0, 1, 0.5),
        w: num(l.w, 0.04, 1, 0.4),
        from,
        to: Math.max(from + 0.2, num(l.to, 0, t, t)),
        enter: ENTERS.find((e) => e.id === l.enter)?.id ?? "pop",
        float: l.float === true,
        glint: l.glint === true,
        ...(l.endCard === true ? { endCard: true } : {}),
        ...(l.text !== undefined ? { text: str(l.text, AD_FINISH.textMax) } : {}),
        ...(l.price !== undefined ? { price: str(l.price, 20) } : {}),
        ...(l.oldPrice !== undefined ? { oldPrice: str(l.oldPrice, 20) } : {}),
        ...(l.currency !== undefined ? { currency: str(l.currency, 12) } : {}),
        ...(l.branch !== undefined ? { branch: str(l.branch, 60) } : {}),
        ...(l.phone !== undefined ? { phone: str(l.phone, 24) } : {}),
        ...(l.tabby !== undefined ? { tabby: l.tabby === true } : {}),
        ...(l.tamara !== undefined ? { tamara: l.tamara === true } : {}),
        ...(typeof l.color === "string" && /^#[0-9a-f]{6}$/i.test(l.color) ? { color: l.color } : {}),
        ...(media ? { media } : {}),
      }];
    }),
    endCard: { on: end.on === true, seconds: num(end.seconds, AD_FINISH.endCardSec.min, AD_FINISH.endCardSec.max, AD_FINISH.endCardSec.default) },
    original: num(r.original, 0, 1.5, 1),
  };
}

/** Whether anything at all was chosen (nothing chosen = the step is skipped and the ad stays as it is). */
export const finishChosen = (f: AdFinish) =>
  (f.vo.on && (f.vo.lines.some((l) => l.audio) || !!f.vo.own)) || (f.music.on && !!f.music.audio) || (f.sfx.on && (f.sfx.whoosh || f.sfx.pop || f.sfx.glint)) || f.layers.length > 0 || f.original !== 1;

// ───────────── the voice-over on the timeline ─────────────

/**
 * Each made line's start: a line with its own time keeps it; the others follow one after the other from the start,
 * each starting on the next cut when one comes within a second and a half (so a sentence begins with its shot), never
 * overlapping, and pulled back so it ends inside the ad.
 */
export function placeLines(lines: { at: number | null; durationSec?: number }[], cuts: number[], total: number): number[] {
  const out: number[] = [];
  let cursor: number = AD_FINISH.leadSec;
  const starts = [...cuts].filter((c) => c > 0 && c < total).sort((a, b) => a - b);
  for (const l of lines) {
    const d = Math.max(0, l.durationSec ?? 0);
    let at: number;
    if (l.at !== null && Number.isFinite(l.at)) at = l.at;
    else {
      const cut = starts.find((c) => c >= cursor - 1e-9);
      at = cut !== undefined && cut - cursor <= 1.5 ? cut : cursor;
    }
    at = Math.max(0, Math.min(at, total - d));
    out.push(r2(at));
    cursor = at + d + AD_FINISH.gapSec;
  }
  return out;
}

/** Where the voice speaks (merged when two lines nearly touch). */
export function voiceSpans(lines: { at: number; durationSec: number }[], join = 0.4): { from: number; to: number }[] {
  const s = lines.filter((l) => l.durationSec > 0).map((l) => ({ from: l.at, to: l.at + l.durationSec })).sort((a, b) => a.from - b.from);
  const out: { from: number; to: number }[] = [];
  for (const x of s) {
    const last = out.at(-1);
    if (last && x.from - last.to <= join) last.to = Math.max(last.to, x.to);
    else out.push({ ...x });
  }
  return out;
}

/**
 * The music's volume over time: its own level, dipped under every stretch of voice (down a little before the voice
 * starts, back up a little after it ends) — the points of a linear ramp, in time order.
 */
export function duckPlan(spans: { from: number; to: number }[], total: number, o: { bed: number; duck?: number; attack?: number; release?: number }): { t: number; g: number }[] {
  const duck = o.duck ?? o.bed * 0.3;
  const attack = o.attack ?? 0.2;
  const release = o.release ?? 0.4;
  // stretches closer than a dip and a rise stay down in between
  const merged: { from: number; to: number }[] = [];
  for (const x of [...spans].sort((p, q) => p.from - q.from)) {
    const last = merged.at(-1);
    if (last && x.from - last.to <= attack + release) last.to = Math.max(last.to, x.to);
    else merged.push({ ...x });
  }
  const pts: { t: number; g: number }[] = [{ t: 0, g: o.bed }];
  for (const s of merged) {
    const from = Math.max(0, Math.min(total, s.from));
    const to = Math.max(from, Math.min(total, s.to));
    const down = Math.max(pts.at(-1)!.t, from - attack);
    if (down > pts.at(-1)!.t) pts.push({ t: r2(down), g: o.bed });
    pts.push({ t: r2(from), g: duck });
    pts.push({ t: r2(to), g: duck });
    if (to < total) pts.push({ t: r2(Math.min(total, to + release)), g: o.bed });
  }
  if (pts.at(-1)!.t < total) pts.push({ t: r2(total), g: pts.at(-1)!.g });
  return pts;
}

// ───────────── the layers' motion ─────────────

const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

/** How a layer looks `into` seconds after it appears (and as it leaves): opacity, scale and offset (share of the frame). */
export function layerPose(l: Pick<Layer, "from" | "to" | "enter" | "float">, t: number): { visible: boolean; alpha: number; scale: number; dx: number; dy: number } {
  if (t < l.from || t > l.to) return { visible: false, alpha: 0, scale: 1, dx: 0, dy: 0 };
  const into = t - l.from;
  const left = l.to - t;
  const p = Math.min(1, into / AD_FINISH.enterSec);
  let alpha = 1;
  let scale = 1;
  let dx = 0;
  let dy = 0;
  if (l.enter === "pop") {
    scale = Math.max(0, easeOutBack(p));
    alpha = Math.min(1, p * 3);
  } else if (l.enter === "slide") {
    dx = (1 - easeOutBack(p)) * 0.35;
    alpha = Math.min(1, p * 2);
  } else if (l.enter === "drop") {
    dy = -(1 - easeOutBack(p)) * 0.3;
    alpha = Math.min(1, p * 2);
  } else if (l.enter === "fade") alpha = easeOut(p);
  // a soft fade out at the end (not at the ad's very end: the end card stays)
  if (left < AD_FINISH.exitSec && l.enter !== "none") alpha *= Math.max(0, left / AD_FINISH.exitSec);
  if (l.float && p >= 1) dy += Math.sin((into - AD_FINISH.enterSec) * 2.2) * 0.006;
  return { visible: alpha > 0.001, alpha, scale, dx, dy };
}

/** The glass glint's sweep across a layer (0 → 1), every 2.8 s after it lands; null between sweeps. */
export function glintAt(l: Pick<Layer, "from" | "glint">, t: number): number | null {
  if (!l.glint) return null;
  const into = t - l.from - AD_FINISH.enterSec - 0.15;
  if (into < 0) return null;
  const phase = into % 2.8;
  return phase <= 0.7 ? phase / 0.7 : null;
}

/** The end card's frame effect: 0 before it, rising to 1 over 0.4 s (blur and brighten the last seconds). */
export const endCardAmount = (f: Pick<AdFinish, "endCard">, t: number, total: number) => {
  if (!f.endCard.on) return 0;
  const start = total - f.endCard.seconds;
  return t < start ? 0 : Math.min(1, (t - start) / 0.4);
};

/**
 * The «end card» preset (the BK Pure ad's layout): the logo on top, the price, «قسّطها مع tabby tamara», «فرع … · رقم»,
 * stacked in the middle of the frame, each a little after the one before. `aspect` = width ÷ height.
 */
export function endCardLayout(aspect: number, kinds: ("logo" | "price" | "bnpl" | "contact" | "cta")[]): Record<string, { x: number; y: number; w: number; delay: number }> {
  const tall = aspect < 1;
  const W: Record<string, number> = tall ? { logo: 0.42, price: 0.62, bnpl: 0.78, contact: 0.8, cta: 0.7 } : { logo: 0.2, price: 0.32, bnpl: 0.42, contact: 0.46, cta: 0.4 };
  // the height each takes (share of the frame's height), from its width and its shape
  const H: Record<string, number> = { logo: 1, price: 0.42, bnpl: 0.2, contact: 0.14, cta: 0.16 };
  const order = (["logo", "price", "bnpl", "cta", "contact"] as const).filter((k) => kinds.includes(k));
  const heights = order.map((k) => W[k] * H[k] * aspect);
  const gap = 0.025;
  const total = heights.reduce((a, b) => a + b, 0) + gap * Math.max(0, order.length - 1);
  let y = 0.5 - total / 2;
  const out: Record<string, { x: number; y: number; w: number; delay: number }> = {};
  order.forEach((k, i) => {
    out[k] = { x: 0.5, y: r2(y + heights[i] / 2), w: W[k], delay: r2(i * 0.18) };
    y += heights[i] + gap;
  });
  return out;
}

/** Sound touches: a whoosh on each cut, a pop when an element appears, a glint as a glinting element first shines. */
export function sfxCues(f: Pick<AdFinish, "sfx" | "layers">, cuts: number[], total: number): { t: number; id: "whoosh" | "pop" | "glint" }[] {
  if (!f.sfx.on) return [];
  const out: { t: number; id: "whoosh" | "pop" | "glint" }[] = [];
  if (f.sfx.whoosh) for (const c of cuts) if (c > 0.05 && c < total - 0.05) out.push({ t: r2(Math.max(0, c - 0.15)), id: "whoosh" });
  for (const l of f.layers) {
    if (f.sfx.pop && l.enter !== "none") out.push({ t: r2(l.from), id: "pop" });
    if (f.sfx.glint && l.glint) out.push({ t: r2(l.from + AD_FINISH.enterSec + 0.15), id: "glint" });
  }
  out.sort((a, b) => a.t - b.t);
  // never two of the same sound on top of each other
  return out.filter((c, i) => c.t <= total && !out.slice(0, i).some((p) => p.id === c.id && Math.abs(p.t - c.t) < 0.15));
}

// ───────────── loudness (ITU-R BS.1770-4) ─────────────

/** K-weighting's two filters (pre-filter shelf + RLB high-pass), for any sample rate. */
function kCoefs(rate: number) {
  // the standard's analogue prototypes, re-derived for the rate (as libebur128 does)
  const G = 3.999843853973347;
  let f0 = 1681.974450955533, Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / rate);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf = { b: [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0], a: [(2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / rate);
  a0 = 1 + K / Q + K * K;
  const hp = { b: [1, -2, 1], a: [(2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  return [shelf, hp];
}

function biquad(x: Float32Array, c: { b: number[]; a: number[] }) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = c.b[0] * x[i] + c.b[1] * x1 + c.b[2] * x2 - c.a[0] * y1 - c.a[1] * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/** Integrated loudness (LUFS) of a mix: 400 ms blocks, 75 % overlap, the absolute (-70) and relative (-10 LU) gates. */
export function integratedLufs(channels: Float32Array[], rate: number): number {
  if (!channels.length || !channels[0].length) return -Infinity;
  const [shelf, hp] = kCoefs(rate);
  const weighted = channels.map((c) => biquad(biquad(c, shelf), hp));
  const block = Math.round(rate * 0.4);
  const step = Math.round(rate * 0.1);
  const powers: number[] = [];
  for (let s = 0; s + block <= weighted[0].length; s += step) {
    let sum = 0;
    for (const ch of weighted) {
      let e = 0;
      for (let i = s; i < s + block; i++) e += ch[i] * ch[i];
      sum += e / block;
    }
    powers.push(sum);
  }
  const lk = (p: number) => -0.691 + 10 * Math.log10(p);
  const abs = powers.filter((p) => lk(p) > -70);
  if (!abs.length) return -Infinity;
  const rel = lk(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
  const gated = abs.filter((p) => lk(p) > rel);
  return lk(gated.reduce((a, b) => a + b, 0) / gated.length);
}

/** The gain (linear) that brings a mix to the target loudness without its peak going over the ceiling. */
export function loudnessGain(lufs: number, peak: number, target: number = AD_FINISH.targetLufs, ceilingDb: number = AD_FINISH.ceilingDb): number {
  if (!Number.isFinite(lufs) || !(peak > 0)) return 1;
  const want = Math.pow(10, (target - lufs) / 20);
  const ceiling = Math.pow(10, ceilingDb / 20) / peak;
  return Math.min(want, ceiling);
}

/** The price badge's words: «٩٩ <currency>» and the old price struck through beside it (as typed by the person). */
export const priceWords = (l: Pick<Layer, "price" | "oldPrice" | "currency">) => ({
  now: [l.price?.trim(), l.currency?.trim()].filter(Boolean).join(" "),
  was: l.oldPrice?.trim() ? [l.oldPrice.trim(), l.currency?.trim()].filter(Boolean).join(" ") : "",
});
