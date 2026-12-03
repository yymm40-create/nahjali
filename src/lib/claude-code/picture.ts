// «Claude Code» in the image studio — a picture DRAWN IN CODE: Claude writes a scene program for one still on the motion
// lab's kit (the same sandboxed scene page, src/lib/editor/scene/runtime.ts, so every effect of the kit is there:
// particles, glass, light sweeps, depth of field, bloom, grain, real Arabic type in the catalogue's fonts), the person's
// browser renders it at full size, he LOOKS at it, scores it like a harsh art director and rewrites it until every score
// passes; the final picture is saved as an ordinary work of «أعمالي». Exact Arabic text, crisp shapes, no picture model.
// Paid by real use like every robot turn (robotTurn). Server only.

import { UserError } from "@/lib/api";
import { robotTurn, type RobotUser } from "@/lib/claude-run";
import { callClaudeJson, claudeCost, claudeWhy, type ClaudePart } from "@/lib/film/anthropic";
import { FONT_BY_ID } from "@/lib/editor/fonts";
import { pinnedFont } from "@config/content-fonts";
import { checkScene, LAB_FONTS } from "@/lib/editor/scene/contract";
import { MILLION_DOLLAR, SCENE_CONTRACT } from "@/lib/editor/scene/skill";
import { applyEdits, readEdits } from "@/lib/patch";
import { CLAUDE_CODE_WAY, CODE_PASS, CODE_ROUNDS, lastRound } from "./skill";
import { motionSize, PICTURE_RUBRIC, pictureSize } from "./picture-rubric";

export { PICTURE_RUBRIC, PICTURE_SIZES, pictureSize } from "./picture-rubric";

const SYSTEM = `You are «جواد»'s creative coder at JAWAD AI, drawing a PICTURE IN CODE — «حيدرا ماكس» (never call yourself Claude). You design and code the picture yourself, new for this request: there is no image model, only your program.

${CLAUDE_CODE_WAY}

THIS IS A STILL PICTURE, NOT A FILM: write the scene with duration: 1 and blur: 0; the picture is the frame at t = 0 (draw everything finished at t = 0: no entrances, nothing half-way). Cues: none. Everything about motion in the text below applies only as composition, light and finish.

${MILLION_DOLLAR}

${SCENE_CONTRACT}`;

/** A motion carousel's slide: a short moving scene, made with full judgment (the owner: «حيدرا ماكس» is Claude, like an open Claude Code). */
const MOTION_SYSTEM = `You are «جواد»'s creative coder at JAWAD AI making ONE SLIDE OF A MOTION CAROUSEL IN CODE — «حيدرا ماكس» (never call yourself Claude). A motion carousel is an Instagram carousel whose every slide is a short video: the words enter with motion, a soft sound marks each entry, sometimes the background lives. You design and code the slide yourself, new for this request.

YOUR FREEDOM: you work exactly as you would in an open Claude Code session, with your full judgment. The motion style, the carousel's look, the craft notes and the kit below are a LIBRARY and a quality bar you consult, not a cage: you decide the idea, the motion, the timing and the sound of this slide, and when your judgment says a guideline makes the slide worse, you overrule it. Only these bind: every word the person wants written appears EXACTLY as given (Arabic right to left), and the frame size.

${CLAUDE_CODE_WAY}

THE SLIDE AS A FILM: set duration to the slide's seconds and blur 0–0.5. Each slide loops on the phone and many watch without sound, so:
- the slide is understood fully with the sound off;
- by 40% of the slide every word has landed, then the words hold still and readable to the end (≥ 1.5 s), and the last frame is a calm, finished state (or equals the first frame, for a seamless loop);
- SLIDE 1 IS THE COVER: its frame at t = 0 is already a complete, readable design (the title fully there); only secondary things move in;
- one or two things move at a time, never everything; motion follows the reading order;
- keep every word and key shape inside the centre 3:4 of the frame and ~150 px off the edges (the profile grid crops to 3:4);
- sound: ONLY the library's effects (made with ElevenLabs), placed with cues — one soft, short effect for each entry (a tick, a breath of air, a soft pop, a gentle whoosh); NEVER write sound(K, S) or any sound made in code (the owner: code-made sound is annoying — it is not played); never music, never an ambient bed, never loud.

${MILLION_DOLLAR}

${SCENE_CONTRACT}`;

/** The motion slide's score sheet: the picture's, and the motion and the sound. */
export const MOTION_RUBRIC = [
  ...PICTURE_RUBRIC,
  { id: "motion", ar: "الحركة", en: "The motion serves the meaning: entrances in reading order, one or two moves at a time, every word lands by 40% and holds still and readable, slide 1's first frame is a complete cover, the last frame is a finished state" },
  { id: "sound", ar: "الصوت", en: "Sound (read the program's cues against the frames — only library effects, never sound() made in code): one soft short effect per entry, on the landing frames, nothing loud, no music or ambient bed" },
] as const;

const WRITE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["code", "fonts", "notes"],
  properties: {
    code: { type: "string", description: "the COMPLETE scene program for the still" },
    fonts: { type: "object", additionalProperties: false, required: ["head", "body"], properties: { head: { type: "string" }, body: { type: "string" } } },
    notes: { type: "string", description: "to the person, Gulf Arabic, one sentence on the picture you built (or fixed)" },
  },
};
const reviewSchema = (rubric: readonly { id: string; en: string }[]) => ({
  type: "object",
  additionalProperties: false,
  required: ["scores", "worst", "verdict", "code"],
  properties: {
    scores: { type: "object", additionalProperties: false, required: rubric.map((r) => r.id), properties: Object.fromEntries(rubric.map((r) => [r.id, { type: "integer", description: r.en }])) },
    worst: { type: "array", items: { type: "object", additionalProperties: false, required: ["problem", "fix"], properties: { problem: { type: "string" }, fix: { type: "string" } } } },
    verdict: { type: "string", description: "to the person, Gulf Arabic, 1–2 sentences: what you saw and what you changed" },
    code: { type: "string", description: `the COMPLETE revised program when any score is below ${CODE_PASS}; empty when every score is ≥ ${CODE_PASS}` },
  },
});
const REVIEW_SCHEMA = reviewSchema(PICTURE_RUBRIC);
const MOTION_REVIEW_SCHEMA = reviewSchema(MOTION_RUBRIC);

// A CHANGE to a picture drawn before (opt-in: b.edit / b.patch, sent only by «المصمم الذكي») comes back as a PATCH —
// exact search/replace edits on its program (src/lib/patch.ts), a few hundred tokens instead of a whole program.
const EDITS = {
  type: "array",
  description: "exact search/replace edits on THE PROGRAM, applied in order (each on the program as the edits before it left it): `old` is copied character for character from it (same spaces and indentation) and occurs in it EXACTLY ONCE — take a line or two around the spot when needed; `new` replaces it",
  items: { type: "object", additionalProperties: false, required: ["old", "new"], properties: { old: { type: "string" }, new: { type: "string" } } },
};
const EDIT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["edits", "code", "fonts", "notes"],
  properties: {
    edits: EDITS,
    code: { type: "string", description: "ONLY when the change rewrites most of the program: the COMPLETE program, with edits []; else empty" },
    fonts: WRITE_SCHEMA.properties.fonts,
    notes: WRITE_SCHEMA.properties.notes,
  },
};
const REVIEW_EDIT_SCHEMA = {
  ...REVIEW_SCHEMA,
  required: [...REVIEW_SCHEMA.required, "edits"],
  properties: {
    ...REVIEW_SCHEMA.properties,
    edits: { ...EDITS, description: `when any score is below ${CODE_PASS}: ${EDITS.description}; else []` },
    code: { type: "string", description: "ONLY when the fix rewrites most of the program: the COMPLETE revised program, with edits []; else empty" },
  },
};

/**
 * A patch answer on `program`: its edits applied in order (each old text exactly once), or — only when he wrote the whole
 * program instead — that program; `patchFailed` (why) when neither can be used.
 */
export function patchProgram(program: string, d: { code?: unknown; edits?: unknown }): { code: string } | { patchFailed: string } {
  const edits = readEdits(d.edits);
  const all = typeof d.code === "string" ? d.code.trim() : "";
  if (!edits.length) return all ? { code: all } : { patchFailed: "the patch has no edits" };
  const done = applyEdits(program, edits);
  return done.ok ? { code: done.text } : all ? { code: all } : { patchFailed: done.why };
}

const text = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

/** A motion carousel's slide, as the page sends it: its seconds, its motion style, whether it is the cover, how many slides. */
export function readMotionSlide(v: unknown): { seconds: number; style: string; first: boolean; total: number } | null {
  if (!v || typeof v !== "object") return null;
  const m = v as Record<string, unknown>;
  // a slide over the person's own sound is as long as its part of it (lib/content/sound), up to 40 s
  return { seconds: Math.max(m.voiced === true ? 1 : 3, Math.min(m.voiced === true ? 40 : 8, Number(m.seconds) || 5)), style: text(m.style, 3000), first: m.first === true, total: Math.max(1, Math.min(20, Math.round(Number(m.total) || 1))) };
}
const motionLines = (m: { seconds: number; style: string; first: boolean; total: number }, n?: unknown) =>
  `THIS IS A MOTION SLIDE${Number(n) ? ` (slide ${Number(n)} of ${m.total})` : ""}: duration ${m.seconds} s${m.first ? " — THE COVER: its frame at t = 0 is already the complete, readable design" : ""}.\n${m.style}`;
const jpeg = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9+/=]+$/.test(v) && v.length < 1_400_000 ? v : null);
const font = (v: unknown, d: string) => (typeof v === "string" && LAB_FONTS.includes(v) ? v : d);
const fontMenu = () => LAB_FONTS.map((id) => `${id} (${FONT_BY_ID.get(id)?.kind})`).join(", ");

/** how long one answer may take: 5 minutes; a motion carousel's slide 9 — each piece of work ends under 10 minutes (the owner,
 * 17 Nov 2026: «يخلص في أقل من 10 دقائق، بعدين يسوي الباقي»); a slide that runs past it is set aside and done after the rest */
export const PICTURE_MS = 300_000;
export const MOTION_MS = 540_000;
/** the message a timed-out answer carries: the page reads it to try the slide once more with lighter thinking */
export const LATE = "خدمة الذكاء الاصطناعي تأخرت. أعد المحاولة.";

async function ask<T>(user: RobotUser, model: unknown, label: string, parts: ClaudePart[], schema: object, maxTokens: number, effort: "medium" | "high" = "high", system = SYSTEM, ms = PICTURE_MS, scope?: string) {
  if (!process.env.ANTHROPIC_API_KEY) throw new UserError("حيدرا ماكس غير مفعّل على الخادم.", 503);
  const deadline = AbortSignal.timeout(ms);
  return robotTurn(user, model, label, async () => {
    const r = await callClaudeJson<T>({ system, turns: [{ role: "user", content: parts }], schema, maxTokens, effort, fallback: true, signal: deadline }).catch((e) => {
      console.error("claude code picture", label, e);
      if (deadline.aborted) throw new UserError(LATE, 504);
      throw new UserError(claudeWhy(e, "ما قدر حيدرا ماكس يكمل الصورة الحين. جرّب مرة ثانية.", user.email), 502);
    });
    return { ...r, usd: claudeCost(r.usage) };
  }, undefined, { price: "max", scope });
}

/** The part of the site a call comes from: «صانع المحتوى» draws its slides here, and a plan that works only there (the carousel plan) covers them. */
const scopeOf = (b: Record<string, unknown>) => (b.from === "content" ? "content" : undefined);

/** The person's photos to PUT IN the picture as they are (the scene has them as photo1…photo4). */
function photosParts(raw: unknown): ClaudePart[] {
  const list = (Array.isArray(raw) ? raw : []).map(jpeg).filter((x): x is string => !!x).slice(0, 10);
  if (!list.length) return [];
  return [
    { type: "text", text: `THE PERSON'S PHOTOS TO PLACE IN THE PICTURE (${list.length}): the scene has them as K.img("photo1")…K.img("photo${list.length}") — draw each one INTO the design with K.picture(ctx, "photoN", x, y, w, h, { fit: "cover", radius }) or ctx.drawImage(K.img("photoN"), …), as the request says (a speaker in a frame, a large hero portrait, a logo). Keep every face EXACTLY as photographed: never redraw, distort, stretch or cover a face with text or shapes. You may crop and scale (keeping the proportions), clip to a frame or a shape, fade the edges into the background with gradient masks (on an offscreen layer: K.layer(name) with globalCompositeOperation "destination-in"/"destination-out"), grade it (ctx.filter: grayscale, sepia, contrast, brightness) and blend it (a double exposure over the scene). Every photo given must appear.` },
    ...list.flatMap((d, i): ClaudePart[] => [{ type: "text", text: `PHOTO photo${i + 1}:` }, { type: "image64", data: d, mediaType: "image/jpeg" }]),
  ];
}

function refsParts(raw: unknown): ClaudePart[] {
  const list = (Array.isArray(raw) ? raw : []).map(jpeg).filter((x): x is string => !!x).slice(0, 4);
  return list.flatMap((d, i): ClaudePart[] => [{ type: "text", text: `REFERENCE ${i + 1} (take its colours, type and finish — never copy its content unless asked):` }, { type: "image64", data: d, mediaType: "image/jpeg" }]);
}

/** WRITE (or FIX after the scene page threw, or — with b.edit — CHANGE as a patch) the picture's program. */
type Asked = Awaited<ReturnType<typeof ask<unknown>>>;
interface Written { code: string; problems: string[]; fonts: { head: string; body: string }; notes: string; size: number[]; coins: Asked["coins"]; model: Asked["model"]; patchFailed?: string }
export async function pictureWrite(user: RobotUser, b: Record<string, unknown>): Promise<Written> {
  const prompt = text(b.prompt, 16000);
  if (prompt.length < 2) throw new UserError("اكتب وش تبي في الصورة.", 400);
  const motion = readMotionSlide(b.motion);
  // the still of a motion carousel's slide (stage 1) is drawn at the motion size, so stage 2 can animate it as it is
  const stillFor = b.stillFor === "motion" && !motion;
  const [w, h] = motion || stillFor ? motionSize(b.aspect) : pictureSize(b.aspect);
  const style = text(b.style, 2000);
  // stage 2: the approved still's program, to animate (not on a fix: the fix carries its own program)
  const still = motion && !text(b.code, 10) ? text(b.still, 160_000) : "";
  const stillFonts = (b.stillFonts && typeof b.stillFonts === "object" ? b.stillFonts : {}) as { head?: unknown; body?: unknown };
  // the font the person chose in «صانع المحتوى» (carried in the look): every word is set in it
  const pin = pinnedFont(style);
  const previous = text(b.code, 140_000);
  const errors = text(b.errors, 4000);
  if (b.edit === true && previous && !errors) return pictureEdit(user, b, prompt, previous, [w, h], style, motion ? { lines: motionLines(motion, b.n) } : null);
  // a moving slide whose program threw: the FIRST fix comes back as a PATCH (a few lines), not the whole program written a
  // second time (the owner, 17 Nov 2026: «ليش تكتب البرنامج مرتين؟»). A program that still throws after its patch is
  // written again whole (the page says which fix this is: fixRound), and so is one whose patch can't be applied — a
  // patch never uses up the slide's tries (17 Nov 2026: a cover slide failed after two patches)
  const patchFix = !!motion && !!previous && b.fixRound === 0;
  // a slide of the content maker over its painted, approved picture: the look is decided; he sets the words and the motion
  const overPicture = b.from === "content" && !!motion && Array.isArray(b.photos) && b.photos.length > 0;
  const parts: ClaudePart[] = [
    {
      type: "text",
      text: `${previous ? (motion ? "FIX the slide's program below." : "FIX the picture's program below.") : still ? "ANIMATE this slide: its STILL design below is finished and approved." : motion ? "MAKE this motion slide in code." : "DRAW this picture in code."}
${motion ? motionLines(motion, b.n) : ""}
${stillFor ? "THIS IS THE STILL DESIGN OF A MOTION SLIDE (stage 1 of 2): draw the slide's FINAL, complete frame — every word, picture and shape in place. In the next stage this exact program is animated, so build it in clean, separate layers (background, picture, each text block, decorations) that can each move on their own." : ""}
${still ? `THE STILL (the slide as it must look when its motion settles): keep its layout, every word exactly, its fonts, colours, picture placement and decorations exactly as they are — do NOT redesign. Turn this program into a moving scene: bring the parts in and move them as the motion style says (entrances, camera, light, the style's moves, sound cues), so the frame at the end equals this still${motion?.first ? ", and the frame at t = 0 already shows the complete design (it is the cover)" : ""}.\nTHE STILL'S PROGRAM:\n${still}` : ""}
THE REQUEST (the person's words — every word they want written appears EXACTLY as given, Arabic right to left): ${prompt}
FRAME: ${w}×${h} (${b.aspect ?? "1:1"}) · ${pin ? `THE FONT the person chose (catalogue id): ${pin} — set every Arabic word in it, and return it as both fonts` : `FONTS you may pick (catalogue ids): ${fontMenu()}`}
${style ? `THE LOOK the person chose («الستايل»), to follow in every shape, light and texture: ${style}` : "No look chosen: pick a bold, original one that fits the request (never the safe template look)."}
${previous ? `THE PROGRAM:\n${previous}\n\nWHAT WENT WRONG (from the scene page — fix exactly this):\n${errors || "(no error text)"}` : ""}
${patchFix ? 'Answer with "edits" on THE PROGRAM (exact search/replace) that fix exactly what went wrong, and code = ""; the COMPLETE program in "code" (edits []) only when the fix rewrites most of it. Return the two fonts it uses.' : "Return the COMPLETE program and the two fonts it uses."}`,
    },
    ...photosParts(b.photos),
    ...refsParts(b.references),
  ];
  const r = await ask<{ code: string; edits?: unknown; fonts: { head: string; body: string }; notes: string }>(user, b.model, motion ? (previous ? "حيدرا ماكس · تصليح الشريحة المتحركة" : "حيدرا ماكس · شريحة متحركة") : previous ? "حيدرا ماكس · تصليح الصورة" : "حيدرا ماكس · رسم الصورة", parts, patchFix ? EDIT_SCHEMA : WRITE_SCHEMA, 64_000, patchFix || overPicture || ((motion || stillFor) && (b.light === true || !!still)) ? "medium" : "high", motion ? MOTION_SYSTEM : SYSTEM, motion || stillFor ? MOTION_MS : PICTURE_MS, scopeOf(b));
  const fixed = patchFix ? patchProgram(previous, r.data) : null;
  // a patch that can't be applied: the program is written again whole, in this same call
  if (fixed && "patchFailed" in fixed) {
    console.warn("claude code picture: a fix's patch could not be applied, writing the program whole", fixed.patchFailed);
    const whole = await pictureWrite(user, { ...b, fixRound: 1 });
    return { ...whole, coins: (r.coins ?? 0) + (whole.coins ?? 0) };
  }
  const chk = checkScene(fixed ? fixed.code : r.data.code);
  // the animated still keeps the still's fonts
  const keep = still && LAB_FONTS.includes(String(stillFonts.head)) ? { head: String(stillFonts.head), body: font(stillFonts.body, String(stillFonts.head)) } : null;
  return { code: chk.code, problems: chk.problems, fonts: pin ? { head: pin, body: pin } : keep ? keep : { head: font(r.data.fonts?.head, LAB_FONTS[0]), body: font(r.data.fonts?.body, LAB_FONTS[0]) }, notes: text(r.data.notes, 600), size: [w, h], coins: r.coins, model: r.model };
}

/**
 * CHANGE a picture drawn before: its program, the brief it was drawn from, the new brief and the person's words go in,
 * EDITS on the program come out (applied here; the whole program only when the change rewrites most of it). The look is
 * in the program already, so no reference pictures go with it, and the photos only when they changed. `patchFailed`
 * when the patch can't be applied: the page then draws the picture from zero.
 */
async function pictureEdit(user: RobotUser, b: Record<string, unknown>, prompt: string, previous: string, [w, h]: [number, number], style: string, motion: { lines: string } | null = null) {
  const f = (b.fonts ?? {}) as Record<string, unknown>;
  const fonts = { head: font(f.head, LAB_FONTS[0]), body: font(f.body, LAB_FONTS[0]) };
  const brief = text(b.brief, 16000);
  const said = text(b.said, 4000);
  const photos = (Array.isArray(b.photos) ? b.photos : []).filter((x) => jpeg(x)).length;
  const changed = b.photosChanged === true && photos > 0;
  const parts: ClaudePart[] = [
    {
      type: "text",
      text: `${motion ? `THIS IS A MOTION SLIDE (a moving scene): keep its motion, timing, sound cues and the way it runs exactly as they are unless the change is about them.\n${motion.lines}\n` : ""}CHANGE the picture's program below. It drew THE PREVIOUS BRIEF and the picture was accepted; now the person asks for a change and the design has THE NEW BRIEF. Change ONLY what the change needs (a word, a typo, a line, a colour, a size, a place, an element added or removed) and keep everything else exactly as it is: the layout, the type, the light, the finish.
${said ? `THE PERSON'S WORDS (the change they asked for): ${said}\n` : ""}THE NEW BRIEF (every word they want written appears EXACTLY as given, Arabic right to left): ${prompt}
${brief ? `THE PREVIOUS BRIEF (what the program draws now): ${brief}\n` : ""}FRAME: ${w}×${h} (${b.aspect ?? "1:1"}) · FONTS now: head ${fonts.head}, body ${fonts.body} · FONTS you may pick (catalogue ids): ${fontMenu()}
${style ? `THE LOOK the person chose: ${style}` : ""}
${changed ? "THE PHOTOS TO PLACE CHANGED: they are given below (photo1… in this order); place each as the new brief says." : photos ? `The photos photo1…photo${photos} are the same ones the program already places.` : ""}
THE PROGRAM:
${previous}

Answer with "edits" on THE PROGRAM (exact search/replace) and code = ""; the COMPLETE program in "code" (edits []) only when the change rewrites most of it. Return the two fonts it uses (the same unless the change is the font).`,
    },
    ...(changed ? photosParts(b.photos) : []),
  ];
  // medium thought: the change is named and the answer is a patch
  const r = await ask<{ code: string; edits?: unknown; fonts: { head: string; body: string }; notes: string }>(user, b.model, motion ? "حيدرا ماكس · تعديل الشريحة المتحركة" : "حيدرا ماكس · تعديل الصورة", parts, EDIT_SCHEMA, 64_000, "medium", motion ? MOTION_SYSTEM : SYSTEM, motion ? MOTION_MS : PICTURE_MS, scopeOf(b));
  const out = patchProgram(previous, r.data);
  const base = { fonts: { head: font(r.data.fonts?.head, fonts.head), body: font(r.data.fonts?.body, fonts.body) }, notes: text(r.data.notes, 600), size: [w, h], coins: r.coins, model: r.model };
  if ("patchFailed" in out) return { ...base, code: "", problems: [], patchFailed: out.patchFailed };
  const chk = checkScene(out.code);
  return { ...base, code: chk.code, problems: chk.problems };
}

/**
 * REVIEW: he looks at the rendered picture, scores it, and rewrites the program below the bar — with b.patch, as EDITS on
 * the program (applied here; the revised program comes back whole all the same).
 */
export async function pictureReview(user: RobotUser, b: Record<string, unknown>) {
  const prompt = text(b.prompt, 16000);
  const code = checkScene(b.code).code;
  const still = jpeg(b.still);
  if (!code || !still) throw new UserError("ما وصلتني الصورة أو البرنامج.", 400);
  const motion = readMotionSlide(b.motion);
  const patch = b.patch === true && !motion;
  const rubric = motion ? MOTION_RUBRIC : PICTURE_RUBRIC;
  const round = Math.max(1, Math.min(CODE_ROUNDS, Math.round(Number(b.round) || 1)));
  const parts: ClaudePart[] = [
    {
      type: "text",
      text: `REVIEW ROUND ${round} of ${CODE_ROUNDS}.${lastRound(round)} Be a HARSH art director, not a proud author. Judge the ${motion ? "slide's frames" : "picture"} you SEE below (rendered from THE PROGRAM), not what the code intends.
${motion ? `${motionLines(motion, b.n)}\nTHE FRAMES: a sheet of frames across the whole slide, the time under each (the first cell is t = 0, the last is the final frame).\n` : ""}THE REQUEST: ${prompt}
${text(b.style, 2000) ? `THE LOOK chosen: ${text(b.style, 2000)}` : ""}
Score every criterion 1–10: ${rubric.map((r) => `${r.id}: ${r.en}`).join(" | ")}. Name the worst problems and the exact fix. ${patch ? `If ANY score is below ${CODE_PASS}, return "edits" on THE PROGRAM (exact search/replace) that fix them and code = "" (the complete program only when the fix rewrites most of it); otherwise edits [] and code = "".` : `If ANY score is below ${CODE_PASS}, return the COMPLETE revised program; otherwise code = "".`}
THE PROGRAM:
${code}`,
    },
    { type: "text", text: motion ? "THE FRAMES:" : "THE PICTURE:" },
    { type: "image64", data: still, mediaType: "image/jpeg" },
    ...photosParts(b.photos),
    ...refsParts(b.references),
  ];
  const r = await ask<Record<string, unknown>>(user, b.model, motion ? `حيدرا ماكس · مراجعة الشريحة المتحركة ${round}` : `حيدرا ماكس · مراجعة الصورة ${round}`, parts, motion ? MOTION_REVIEW_SCHEMA : patch ? REVIEW_EDIT_SCHEMA : REVIEW_SCHEMA, 64_000, motion && b.light === true ? "medium" : "high", motion ? MOTION_SYSTEM : SYSTEM, motion ? MOTION_MS : PICTURE_MS, scopeOf(b));
  const s = (r.data.scores ?? {}) as Record<string, unknown>;
  const scores = Object.fromEntries(rubric.map((x) => [x.id, Math.max(1, Math.min(10, Math.round(Number(s[x.id]) || 1)))])) as Record<string, number>;
  const pass = Object.values(scores).every((v) => v >= CODE_PASS);
  const fixed = pass ? null : patch ? patchProgram(code, r.data) : typeof r.data.code === "string" && r.data.code.trim() ? { code: r.data.code } : null;
  const revised = fixed && "code" in fixed ? checkScene(fixed.code) : null;
  return { review: { scores, pass, verdict: text(r.data.verdict, 600) }, code: revised?.ok ? revised.code : "", problems: revised && !revised.ok ? revised.problems : [], coins: r.coins, model: r.model };
}
