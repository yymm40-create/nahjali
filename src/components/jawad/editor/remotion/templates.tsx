"use client";

// «قوالب الموشن» — motion graphics as Remotion templates (the owner, 15 Dec 2026: «ريموشن… لما يسوي موشن جرافكس يطلع
// فالتايم لاين كذا»). Each template is a React component drawn frame by frame from its settings; the person edits the
// settings in a window with a live preview, and the piece is rendered in their own browser (@remotion/web-renderer,
// WebCodecs — no server) into a see-through WebM that sits on the timeline over the video like any clip. The same
// templates serve «حيدرة كت» and «صانع المحتوى». The first ones follow «مونتاج الموشن», the owner's approved reel style:
// small code-written words under the face, no darkening, an entrance and an exit, solid colours only (a gradient on
// Arabic text drops the dots).

import { useEffect, useState, type CSSProperties, type FC } from "react";
import { AbsoluteFill, continueRender, delayRender, Easing, Img, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

export type FieldType = "text" | "color" | "number";
export interface Field {
  key: string;
  label: string;
  type: FieldType;
  min?: number;
  max?: number;
  step?: number;
}
export type TplProps = Record<string, string | number>;
export interface MotionTemplate {
  id: string;
  name: string;
  icon: string;
  hint: string;
  /** default length in seconds */
  seconds: number;
  fields: Field[];
  defaults: TplProps;
  Component: FC<TplProps>;
}

const FONT = "jw-rmt-plex";
const FONT_URL = "https://cdn.jsdelivr.net/fontsource/fonts/ibm-plex-sans-arabic@latest/arabic-700-normal.woff2";
let fontReady: Promise<void> | null = null;
/** IBM Plex Sans Arabic (the owner's pick for this style), loaded once before the first frame is drawn */
function useFont() {
  const [handle] = useState(() => delayRender("font"));
  useEffect(() => {
    fontReady ??= new FontFace(FONT, `url(${FONT_URL})`, { weight: "700" })
      .load()
      .then((f) => void document.fonts.add(f))
      .catch(() => undefined);
    void fontReady.then(() => continueRender(handle));
  }, [handle]);
}

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const S = (v: string | number | undefined, d = "") => (v == null ? d : String(v));
const N = (v: string | number | undefined, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const shadow = "0 6px 0 rgba(0,0,0,.45), 0 0 30px rgba(0,0,0,.7)";

/** the shared frame: right-to-left, the template's font, see-through */
const Frame: FC<{ children: React.ReactNode; style?: CSSProperties }> = ({ children, style }) => {
  useFont();
  return (
    <div dir="rtl" style={{ position: "absolute", inset: 0, fontFamily: `${FONT}, Tahoma, sans-serif`, fontWeight: 700, ...style }}>
      {children}
    </div>
  );
};

/** in: a pop from big with a little overshoot; out: grows and fades (frames) */
const popIn = (f: number, at: number, from: number, dur = 8) => interpolate(f, [at, at + dur], [from, 1], { ...clamp, easing: Easing.out(Easing.back(2)) });
const fadeIn = (f: number, at: number, dur = 4) => interpolate(f, [at, at + dur], [0, 1], clamp);

// ───────── 1. «هوك مونتاج الموشن»: words arrive one by one under the face, the last one hits with a shake ─────────
const HookWords: FC<TplProps> = (p) => {
  const f = useCurrentFrame();
  const { fps, durationInFrames: D, width } = useVideoConfig();
  const k = width / 1080;
  const hit = Math.round(N(p.punchAt, 3) * fps);
  const out = interpolate(f, [D - 10, D], [0, 1], clamp);
  const shake = f >= hit && f < hit + 10 ? (1 - (f - hit) / 10) * 16 * k : 0;
  const beat = interpolate(f, [Math.round(fps * 2), Math.round(fps * 2) + 5, Math.round(fps * 2) + 10], [1, 1.08, 1], clamp);
  return (
    <Frame>
      <div style={{ position: "absolute", left: 0, right: 0, top: `${N(p.y, 52)}%`, display: "flex", flexDirection: "column", alignItems: "center", opacity: 1 - out, scale: String(1 + 0.35 * out * out), translate: `${shake * Math.sin(f * 3.1)}px ${shake * Math.cos(f * 2.3)}px` }}>
        <div style={{ fontSize: 92 * k * N(p.size, 1), color: S(p.topColor, "#ffffff"), lineHeight: 1.15, textShadow: shadow, opacity: fadeIn(f, 1), scale: String(popIn(f, 1, 1.8)) }}>{S(p.top)}</div>
        <div style={{ fontSize: 168 * k * N(p.size, 1), color: S(p.mainColor, "#ffc93c"), lineHeight: 1.15, letterSpacing: -2 * k, textShadow: `0 ${8 * k}px 0 rgba(90,55,0,.9), 0 ${14 * k}px ${30 * k}px rgba(0,0,0,.75)`, opacity: fadeIn(f, 13), scale: String(popIn(f, 13, 2.3, 10) * beat) }}>{S(p.main)}</div>
        <div style={{ width: 620 * k * N(p.size, 1), height: 12 * k, borderRadius: 12 * k, background: S(p.glow, "#3d5cff"), boxShadow: `0 0 ${30 * k}px ${S(p.glow, "#3d5cff")}`, opacity: fadeIn(f, 21, 2), scale: `${interpolate(f, [21, 31], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) })} 1` }} />
        <div style={{ fontSize: 200 * k * N(p.size, 1), color: S(p.punchColor, "#ffffff"), lineHeight: 1.05, textShadow: `0 ${8 * k}px 0 rgba(20,30,120,.9), 0 0 ${40 * k}px ${S(p.glow, "#3d5cff")}, 0 ${12 * k}px ${24 * k}px rgba(0,0,0,.7)`, opacity: fadeIn(f, hit, 3), scale: String(popIn(f, hit, 2.6, 7)) }}>{S(p.punch)}</div>
      </div>
    </Frame>
  );
};

// ───────── 2. «بطاقات العروض»: up to three cards, each in its own place, one after another ─────────
const Card: FC<{ f: number; at: number; out: number; k: number; x: number; y: number; from: [number, number]; tilt: number; pill: string; title: string; price: string; note: string; color: string; accent: string }> = ({ f, at, out, k, x, y, from, tilt, pill, title, price, note, color, accent }) => {
  if (!title && !price) return null;
  const a = interpolate(f, [at, at + 16], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.5)) });
  const o = interpolate(f, [out, out + 10], [0, 1], clamp);
  return (
    <div
      style={{
        position: "absolute",
        left: `${x}%`,
        top: `${y}%`,
        width: 480 * k,
        marginLeft: -240 * k,
        padding: `${34 * k}px ${30 * k}px`,
        borderRadius: 40 * k,
        background: color,
        border: `${4 * k}px solid ${accent}`,
        boxShadow: `0 0 ${50 * k}px ${accent}, 0 ${20 * k}px ${50 * k}px rgba(0,0,0,.5)`,
        textAlign: "center",
        color: "#ffffff",
        opacity: interpolate(f, [at, at + 6], [0, 1], clamp) * (1 - o),
        scale: String((0.55 + 0.45 * a) * (1 - 0.35 * o)),
        rotate: `${interpolate(f, [at, at + 14], [tilt * 3, tilt], clamp)}deg`,
        translate: `${(1 - a) * from[0] * k}px ${(1 - a) * from[1] * k - 60 * k * o}px`,
      }}
    >
      {pill && <div style={{ display: "inline-block", padding: `${6 * k}px ${26 * k}px`, borderRadius: 40 * k, background: accent, color: "#1a1200", fontSize: 30 * k, marginBottom: 14 * k }}>{pill}</div>}
      <div style={{ fontSize: 52 * k, lineHeight: 1.25 }}>{title}</div>
      {price && <div style={{ fontSize: 64 * k, lineHeight: 1.3, marginTop: 10 * k }}>{price}</div>}
      {note && <div style={{ fontSize: 28 * k, lineHeight: 1.4, marginTop: 8 * k, opacity: 0.85 }}>{note}</div>}
    </div>
  );
};
const OfferCards: FC<TplProps> = (p) => {
  const f = useCurrentFrame();
  const { fps, durationInFrames: D, width } = useVideoConfig();
  const k = width / 1080;
  const gap = Math.round(N(p.gap, 1.1) * fps);
  const out = D - 14;
  const c = (i: number) => ({ pill: S(p[`pill${i}`]), title: S(p[`title${i}`]), price: S(p[`price${i}`]), note: S(p[`note${i}`]) });
  return (
    <Frame>
      <Card f={f} at={4} out={out} k={k} x={30} y={10} from={[-260, 0]} tilt={3} color={S(p.color, "#1c2fb8")} accent={S(p.accent, "#4f7bff")} {...c(1)} />
      <Card f={f} at={4 + gap} out={out + 3} k={k} x={70} y={33} from={[260, 0]} tilt={-3} color={S(p.color, "#1c2fb8")} accent={S(p.accent, "#4f7bff")} {...c(2)} />
      <Card f={f} at={4 + gap * 2} out={out + 6} k={k} x={34} y={58} from={[0, 260]} tilt={2} color={S(p.color, "#1c2fb8")} accent={S(p.gold, "#ffc93c")} {...c(3)} />
    </Frame>
  );
};

// ───────── 3. «كابشن ذهبي»: a line under the face, its key words in gold, a small pop ─────────
const GoldCaption: FC<TplProps> = (p) => {
  const f = useCurrentFrame();
  const { width } = useVideoConfig();
  const k = width / 1080;
  const golds = S(p.gold).split(/[،,]/).map((w) => w.trim()).filter(Boolean);
  const parts: { t: string; g: boolean }[] = [];
  let rest = S(p.text);
  while (rest) {
    const hit = golds.map((w) => ({ w, i: rest.indexOf(w) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i)[0];
    if (!hit) {
      parts.push({ t: rest, g: false });
      break;
    }
    if (hit.i) parts.push({ t: rest.slice(0, hit.i), g: false });
    parts.push({ t: hit.w, g: true });
    rest = rest.slice(hit.i + hit.w.length);
  }
  return (
    <Frame>
      <div style={{ position: "absolute", left: 60 * k, right: 60 * k, top: `${N(p.y, 74)}%`, textAlign: "center", fontSize: 74 * k * N(p.size, 1), lineHeight: 1.3, color: S(p.color, "#ffffff"), textShadow: `0 ${5 * k}px 0 rgba(0,0,0,.45), 0 0 ${28 * k}px rgba(0,0,10,.85)`, opacity: fadeIn(f, 0, 3), scale: String(popIn(f, 0, 0.82, 5)) }}>
        {parts.map((x, i) => (
          <span key={i} style={{ color: x.g ? S(p.goldColor, "#ffc93c") : undefined }}>
            {x.t}
          </span>
        ))}
      </div>
    </Frame>
  );
};

// ───────── 4. «عدّاد»: a number counting up to its value, with a word under it ─────────
const Counter: FC<TplProps> = (p) => {
  const f = useCurrentFrame();
  const { durationInFrames: D, width } = useVideoConfig();
  const k = width / 1080;
  const v = interpolate(f, [4, Math.max(5, D - 16)], [N(p.from, 0), N(p.to, 100)], { ...clamp, easing: Easing.out(Easing.cubic) });
  const out = interpolate(f, [D - 8, D], [0, 1], clamp);
  return (
    <Frame>
      <div style={{ position: "absolute", left: 0, right: 0, top: `${N(p.y, 40)}%`, textAlign: "center", opacity: fadeIn(f, 0) * (1 - out), scale: String(popIn(f, 0, 1.6)) }}>
        <div style={{ fontSize: 220 * k, lineHeight: 1, color: S(p.color, "#ffc93c"), textShadow: shadow }} dir="ltr">
          {S(p.prefix)}
          {Math.round(v).toLocaleString("en")}
          {S(p.suffix)}
        </div>
        <div style={{ fontSize: 60 * k, color: "#ffffff", textShadow: shadow, marginTop: 10 * k }}>{S(p.label)}</div>
      </div>
    </Frame>
  );
};

// ───────── 5. «اسم وصفة»: a name and a title slide in at the side ─────────
const NameTitle: FC<TplProps> = (p) => {
  const f = useCurrentFrame();
  const { durationInFrames: D, width } = useVideoConfig();
  const k = width / 1080;
  const a = interpolate(f, [0, 12], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const o = interpolate(f, [D - 10, D], [0, 1], clamp);
  return (
    <Frame>
      <div style={{ position: "absolute", right: 60 * k, top: `${N(p.y, 70)}%`, opacity: a * (1 - o), translate: `${(1 - a + o) * 300 * k}px 0px` }}>
        <div style={{ display: "inline-block", padding: `${10 * k}px ${30 * k}px`, borderRadius: 18 * k, background: S(p.color, "#3d5cff"), color: "#ffffff", fontSize: 64 * k }}>{S(p.name)}</div>
        <div style={{ marginTop: 10 * k, fontSize: 40 * k, color: "#ffffff", textShadow: shadow }}>{S(p.role)}</div>
      </div>
    </Frame>
  );
};

export const MOTION_TEMPLATES: MotionTemplate[] = [
  {
    id: "hook-words",
    name: "هوك مونتاج الموشن",
    icon: "🔥",
    hint: "كلمات تدخل وحدة وحدة تحت الوجه، وآخر كلمة تضرب",
    seconds: 3.8,
    fields: [
      { key: "top", label: "الكلمة الأولى", type: "text" },
      { key: "main", label: "الكلمة الكبيرة", type: "text" },
      { key: "punch", label: "كلمة الضربة", type: "text" },
      { key: "punchAt", label: "وقت الضربة (ثانية)", type: "number", min: 0.5, max: 10, step: 0.1 },
      { key: "y", label: "المكان من فوق (٪)", type: "number", min: 5, max: 85, step: 1 },
      { key: "size", label: "الحجم", type: "number", min: 0.4, max: 1.6, step: 0.05 },
      { key: "topColor", label: "لون الأولى", type: "color" },
      { key: "mainColor", label: "لون الكبيرة", type: "color" },
      { key: "punchColor", label: "لون الضربة", type: "color" },
      { key: "glow", label: "لون التوهج والخط", type: "color" },
    ],
    defaults: { top: "عرض", main: "اللامحدود", punch: "رجع", punchAt: 3, y: 52, size: 1, topColor: "#ffffff", mainColor: "#ffc93c", punchColor: "#ffffff", glow: "#3d5cff" },
    Component: HookWords,
  },
  {
    id: "offer-cards",
    name: "بطاقات العروض",
    icon: "💳",
    hint: "ثلاث بطاقات، كل وحدة في مكان، تدخل ورا بعض",
    seconds: 9,
    fields: [
      ...[1, 2, 3].flatMap((i) => [
        { key: `pill${i}`, label: `بطاقة ${i}: الشارة`, type: "text" as const },
        { key: `title${i}`, label: `بطاقة ${i}: العنوان`, type: "text" as const },
        { key: `price${i}`, label: `بطاقة ${i}: السعر`, type: "text" as const },
        { key: `note${i}`, label: `بطاقة ${i}: سطر صغير`, type: "text" as const },
      ]),
      { key: "gap", label: "الفرق بين البطاقات (ثانية)", type: "number", min: 0.2, max: 4, step: 0.1 },
      { key: "color", label: "لون البطاقة", type: "color" },
      { key: "accent", label: "لون الإطار", type: "color" },
      { key: "gold", label: "لون البطاقة الأقوى", type: "color" },
    ],
    defaults: {
      pill1: "لامحدود", title1: "صور بلا حدود", price1: "يوم كامل بـ19", note1: "GPT Image 2.6",
      pill2: "لامحدود", title2: "فيديو بلا حدود", price2: "يوم كامل بـ59", note2: "Wan 3.0 · 480p",
      pill3: "الأقوى", title3: "فيديو سينمائي", price3: "يوم كامل بـ119", note3: "Seedance 2.5 · 480p",
      gap: 1.1, color: "#1c2fb8", accent: "#4f7bff", gold: "#ffc93c",
    },
    Component: OfferCards,
  },
  {
    id: "gold-caption",
    name: "كابشن ذهبي",
    icon: "✨",
    hint: "سطر تحت الوجه، والكلمات المهمة بالذهبي",
    seconds: 2,
    fields: [
      { key: "text", label: "الكلام", type: "text" },
      { key: "gold", label: "الكلمات الذهبية (افصلها بفاصلة)", type: "text" },
      { key: "y", label: "المكان من فوق (٪)", type: "number", min: 5, max: 92, step: 1 },
      { key: "size", label: "الحجم", type: "number", min: 0.5, max: 1.6, step: 0.05 },
      { key: "color", label: "لون الكلام", type: "color" },
      { key: "goldColor", label: "لون الذهبي", type: "color" },
    ],
    defaults: { text: "جرّب، وقارن، وشوف", gold: "جرّب", y: 74, size: 1, color: "#ffffff", goldColor: "#ffc93c" },
    Component: GoldCaption,
  },
  {
    id: "counter",
    name: "عدّاد",
    icon: "🔢",
    hint: "رقم يعد لين قيمته، وتحته كلمة",
    seconds: 2.5,
    fields: [
      { key: "from", label: "من", type: "number", min: 0, max: 10000000, step: 1 },
      { key: "to", label: "إلى", type: "number", min: 0, max: 10000000, step: 1 },
      { key: "prefix", label: "قبل الرقم", type: "text" },
      { key: "suffix", label: "بعد الرقم", type: "text" },
      { key: "label", label: "الكلمة تحته", type: "text" },
      { key: "y", label: "المكان من فوق (٪)", type: "number", min: 5, max: 85, step: 1 },
      { key: "color", label: "لون الرقم", type: "color" },
    ],
    defaults: { from: 0, to: 200000, prefix: "+", suffix: "", label: "متابع", y: 40, color: "#ffc93c" },
    Component: Counter,
  },
  {
    id: "name-title",
    name: "اسم وصفة",
    icon: "🏷️",
    hint: "اسم المتكلم وصفته يدخلون من الجنب",
    seconds: 4,
    fields: [
      { key: "name", label: "الاسم", type: "text" },
      { key: "role", label: "الصفة", type: "text" },
      { key: "y", label: "المكان من فوق (٪)", type: "number", min: 5, max: 90, step: 1 },
      { key: "color", label: "لون الشريط", type: "color" },
    ],
    defaults: { name: "يوسف العويشير", role: "مؤسس منصة الجواد الذكي", y: 70, color: "#3d5cff" },
    Component: NameTitle,
  },
];

/** a template drawn over a picture (a carousel slide's still): the picture fills the frame, the motion on top */
const covers = new Map<string, FC<TplProps>>();
export function overPicture(C: FC<TplProps>, src: string): FC<TplProps> {
  const key = `${src}`;
  const hit = covers.get(key);
  if (hit && (hit as unknown as { inner?: FC<TplProps> }).inner === C) return hit;
  const W: FC<TplProps> = (p) => (
    <AbsoluteFill>
      <Img src={src} crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      <C {...p} />
    </AbsoluteFill>
  );
  (W as unknown as { inner: FC<TplProps> }).inner = C;
  covers.set(key, W);
  return W;
}

export const templateById = (id: string) => MOTION_TEMPLATES.find((t) => t.id === id) ?? null;
