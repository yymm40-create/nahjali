// «📚 لقطات جاهزة» for «📐 تخطيط الفيديو» (config/film-plan.ts): ten classic camera-and-blocking patterns a person picks with
// one press instead of a paid director's reply. Each is a pure function from what the shot has — its characters, length,
// aspect, place and maybe one object — to a complete plan in the same format, passed through the same cleaner; it is then
// watched, nudged, corrected, approved and recorded exactly like a director's plan. Pure (server, page and tests alike).

import { actorPath, cleanPlan, isPlainActor, PLAN_COLORS, PLAN_NEW_LOOK, type PlanActor, type PlanActorKey, type PlanCamKey, type PlanFeature, type PlanPlace, type PlanPose, type PlanProp, type PlanShot, type VideoPlan } from "./film-plan";

/** A generation's character as its plan names him: the mark, sheet id, name and colour the director's plans use too. */
export interface PlanCast { mark: string; id: string; name: string; color: string }
export const planCast = (characters: { id: string; name: string }[]): PlanCast[] =>
  characters.slice(0, PLAN_COLORS.length).map((c, i) => ({ mark: String.fromCharCode(65 + i), id: c.id, name: c.name, color: PLAN_COLORS[i] }));

/** What the shot has. */
export interface TemplateShot {
  cast: PlanCast[];
  duration: number;
  ratio: string;
  /** the place's name as the film calls it: its kind is read from it when none was picked */
  placeName?: string;
  /** the place's kind the person picked (ignored when the template does not suit it) */
  place?: string;
  /** who the shot is about (a cast id); the first character otherwise */
  hero?: string;
  /** the object of the shot, when the generation has one */
  prop?: string;
}

export const PLACE_LABELS: Record<PlanPlace, string> = { pitch: "ملعب", room: "غرفة", street: "شارع", hall: "قاعة أو مسجد", open: "مكان مفتوح" };
const PLACE_WORDS: [PlanPlace, RegExp][] = [
  ["pitch", /ملعب|استاد|ستاد/],
  ["hall", /مسجد|جامع|حسيني|قاع[ةه]|مسرح|صال[ةه]|مأتم/],
  ["street", /شارع|حار[ةه]|سوق|طريق|زقاق|فريج/],
  ["room", /غرف|مجلس|بيت|مكتب|مطبخ|فصل|دكان|محل/],
  ["open", /صحرا|بر\b|حديق|مزرع|شاطئ|بحر|ساح[ةه]|جبل|حوش/],
];
/** The kind of place a name tells of, or null. */
export const placeKindOf = (name = ""): PlanPlace | null => PLACE_WORDS.find(([, re]) => re.test(name))?.[0] ?? null;

// ─────────────── what the patterns are written with ───────────────

type P3 = [number, number, number];
const r3 = (n: number) => Math.round(n * 1000) / 1000 + 0;
const RAD = Math.PI / 180;
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const AR = ["١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

interface Frame { /** the point looked at */ look: P3; /** where the camera is round it: 0 = from +z, 90 = from +x */ az: number; /** above (+) or below (−) it, degrees */ el: number; /** the size (metres) that must fit in the picture… */ fit?: [number, number]; /** …or the distance itself */ dist?: number; lens: number }

class Shot {
  readonly D: number;
  readonly tall: boolean;
  readonly cast: PlanCast[];
  readonly n: number;
  private readonly aspect: number;
  constructor(s: TemplateShot, readonly place: PlanPlace, readonly prop: string) {
    this.D = s.duration;
    const [a, b] = String(s.ratio || "16:9").split(":").map(Number);
    this.aspect = a > 0 && b > 0 ? a / b : 16 / 9;
    this.tall = this.aspect < 1;
    const hero = s.cast.find((c) => c.id === s.hero);
    this.cast = hero ? [hero, ...s.cast.filter((c) => c !== hero)] : s.cast;
    this.n = this.cast.length;
  }
  /** One value for a wide picture, another for a tall one. */
  pick<T>(wide: T, tall: T): T { return this.tall ? tall : wide; }
  /** The highest a camera goes: under a ceiling where there is one. */
  get roof() { return this.place === "room" ? 2.7 : this.place === "hall" ? 7.4 : 100; }
  /** How far a lens must stand for a size to fit (the stage's own lens: 36 × 24 mm, on its side for a tall picture). */
  far(w: number, h: number, lens: number) {
    const v = this.aspect >= 1 ? 12 : 18;
    return Math.max((w / 2) * (lens / (v * this.aspect)), (h / 2) * (lens / v));
  }
  cam(t: number, f: Frame): PlanCamKey {
    const d = f.dist ?? this.far(f.fit![0], f.fit![1], f.lens), up = Math.sin(f.el * RAD) * d, flat = Math.cos(f.el * RAD) * d;
    const y = Math.min(this.roof, Math.max(0.25, f.look[1] + up));
    return { t: r3(t), x: r3(f.look[0] + Math.sin(f.az * RAD) * flat), y: r3(y), z: r3(f.look[2] + Math.cos(f.az * RAD) * flat), lx: r3(f.look[0]), ly: r3(f.look[1]), lz: r3(f.look[2]), lens: f.lens };
  }
  /** A camera at a fixed spot. */
  put(t: number, at: P3, look: P3, lens: number): PlanCamKey {
    return { t: r3(t), x: r3(at[0]), y: r3(Math.min(this.roof, at[1])), z: r3(at[2]), lx: r3(look[0]), ly: r3(look[1]), lz: r3(look[2]), lens };
  }
  /** A move in `steps` even pieces, each key from `f(its second, 0…1)`. */
  move(from: number, to: number, steps: number, f: (t: number, u: number) => PlanCamKey): PlanCamKey[] {
    return Array.from({ length: steps + 1 }, (_, i) => f(mix(from, to, i / steps), i / steps));
  }
  actor(i: number, keys: PlanActorKey[]): PlanActor {
    // «plain: false» = a mannequin; the cleaner still turns a holy name into a capsule
    return { ...this.cast[i], height: 1.75, mounted: false, plain: false, hold: "none", keys };
  }
}
const key = (t: number, x: number, z: number, face: number, pose: PlanPose = "stand", y = 0): PlanActorKey => ({ t: r3(t), x: r3(x), y, z: r3(z), face: r3(face), pose });
const still = (x: number, z: number, face: number, D: number, pose: PlanPose = "stand", y = 0) => [key(0, x, z, face, pose, y), key(D, x, z, face, pose, y)];
/** Which way someone at (x, z) faces to look at a point. */
const facing = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z) / RAD;

/** A walk along z at an even pace from t0 to t1: its keys (one about every second) and where he is at any second. */
function walk(x: number, z0: number, z1: number, t0: number, t1: number, face: number, D: number) {
  const n = Math.max(2, Math.min(24, Math.round(t1 - t0)));
  const at = (t: number) => mix(z0, z1, Math.min(1, Math.max(0, (t - t0) / (t1 - t0))));
  const ts = Array.from({ length: n + 1 }, (_, i) => mix(t0, t1, i / n));
  const keys = ts.map((t, i) => key(t, x, at(t), face, i === n ? "stand" : "walk"));
  if (t0 > 0.01) keys.unshift(key(0, x, z0, face));
  if (t1 < D - 0.01) keys.push(key(D, x, z1, face));
  return { keys, at };
}

interface Draft { summary: string; actors: PlanActor[]; props?: PlanProp[]; features?: PlanFeature[]; shots: [from: number, to: number, name: string, keys: PlanCamKey[]][] }

const feature = (kind: PlanFeature["kind"], name: string, x: number, z: number, width: number, depth: number, height: number, rot = 0): PlanFeature => ({ kind, name, x: r3(x), z: r3(z), width: r3(width), depth: r3(depth), height, rot });

/** The place round the action: as large as the people and the camera need, never smaller than such a place really is. */
function placeOf(kind: PlanPlace, d: Draft): { place: VideoPlan["place"]; features: PlanFeature[] } {
  if (kind === "pitch") return { place: { kind, width: 68, depth: 105, goal: true }, features: [] };
  const pts = [...d.actors.flatMap((a) => a.keys), ...(d.props ?? []).flatMap((p) => p.keys), ...d.shots.flatMap((s) => s[3])];
  const edge = (f: (p: { x: number; z: number }) => number, g: (q: PlanFeature) => number) => Math.max(...pts.map((p) => Math.abs(f(p))), ...(d.features ?? []).map((q) => Math.abs(f(q)) + g(q) / 2));
  const size = (e: number, least: number, room: number) => Math.min(200, Math.max(least, Math.ceil(e * 2 + room)));
  const x = edge((p) => p.x, (q) => q.width), z = edge((p) => p.z, (q) => q.depth);
  const [w0, d0, room] = kind === "room" ? [6, 6, 1.2] : kind === "hall" ? [16, 20, 3] : kind === "street" ? [12, 40, 2] : [70, 70, 36];
  const width = size(x, w0, room), depth = size(z, d0, room);
  // low far hills give open ground a horizon, so the camera's move can be read (never a grid: a generator copies its lines)
  const features = kind !== "open" ? [] : ([[-0.28, -1, 30], [0.25, -1, 38], [-1, 0.1, 34], [1, -0.2, 34], [0.1, 1, 36]] as const).map(([sx, sz, w]) => {
    const side = Math.abs(sx) === 1;
    return feature("hill", "تل بعيد", side ? sx * (width / 2 - 4) : sx * width, side ? sz * depth : sz * (depth / 2 - 4), side ? 8 : w, side ? w : 8, 3);
  });
  return { place: { kind, width, depth, goal: false }, features };
}

// ─────────────── the ten ───────────────

export interface PlanTemplate {
  id: string;
  name: string;
  /** when to use it, one line */
  use: string;
  /** how many characters it holds */
  min: number;
  max: number;
  /** the places it suits, its own first */
  places: PlanPlace[];
  /** its key moment (0…1 of the length), for the small still */
  still: number;
  build: (s: Shot) => Draft;
}

/** «الكشف بالرافعة»: one take, from his face low and close up to the group behind him. */
function crane(s: Shot): Draft {
  const { D, n } = s, per = s.pick(4, 3), others = n - 1;
  const spots = Array.from({ length: others }, (_, i) => {
    const row = Math.floor(i / per), inRow = Math.min(per, others - row * per);
    // someone alone behind him stands to the side, not hidden by him
    return [others === 1 ? 0.9 : (i % per - (inRow - 1) / 2) * s.pick(1.5, 1.15), -3 - row * 1.5] as const;
  });
  const lens = s.pick(32, 40), deep = -1.5 - (spots.at(-1)![1] + 3) / -2;
  const wide = Math.max(2.6, Math.min(per, others) * s.pick(1.5, 1.15) + 0.8);
  const end = s.cam(0, { look: [0, 0.7, deep], az: 0, el: s.pick(40, 38), fit: [wide, spots.at(-1)![1] < -4 ? 6 : 4], lens });
  const start = s.put(0, [0.22, 0.72, 0.95], [0, 1.56, 0], lens);
  const at = (t: number, u: number): PlanCamKey => s.put(t, [mix(start.x, end.x, u), mix(start.y, end.y, u ** 1.15), mix(start.z, end.z, u)], [0, mix(start.ly, end.ly, u), mix(start.lz, end.lz, u)], lens);
  return {
    summary: "الكاميرا قريبة وواطية على البطل، ثم ترتفع كأنها رافعة وتميل للأسفل، فينكشف من يقف خلفه.",
    actors: [s.actor(0, still(0, 0, 0, D)), ...spots.map(([x, z], i) => s.actor(i + 1, still(x, z, 0, D)))],
    shots: [[0, D, "الكشف بالرافعة: من وجهه إلى من خلفه", [at(0, 0), at(D * 0.22, 0.02), at(D * 0.42, 0.33), at(D * 0.62, 0.7), at(D * 0.85, 1), at(D, 1)]]],
  };
}

/** «الدخول من الخلف»: behind him as he walks in, then his face. */
function enter(s: Shot): Draft {
  const { D, n, place } = s, L = Math.min(place === "room" ? 5 : 13, 1.3 * 0.8 * D), tw = L / 1.3;
  const w = walk(0, L / 2, -L / 2, 0, tw, 180, D), end = -L / 2, c1 = Math.min(0.5 * D, 0.72 * tw), long = D - c1 > 7;
  // he looks round once he has stopped
  const stop = w.keys.findIndex((k) => k.t >= tw - 0.01);
  const keys = [...w.keys.slice(0, stop + 1), ...(D - tw > 2.4 ? [key(tw + 1, 0, end, 155), key(Math.min(D - 0.4, tw + 2.2), 0, end, 200)] : []), key(D, 0, end, 180)];
  const spots = [[-1.9, -0.5], [-2.8, 0.6], [-1.5, -1.7]].slice(0, n - 1);
  const c2 = long ? mix(c1, D, 0.4) : D, c3 = long ? mix(c1, D, 0.72) : D;
  const back = s.pick(28, 32), shots: Draft["shots"] = [
    [0, c1, "نتبعه من الخلف وهو يدخل", s.move(0, c1, 4, (t, u) => s.put(t, [mix(0.75, 0.45, u), mix(2, 1.75, u), w.at(t) + s.pick(2.7, 3.1)], [0, 1.35, w.at(t) - 1], back))],
    [c1, c2, "وجهه من الأمام: يقبل علينا ويتوقف", s.move(c1, c2, 2, (t, u) => s.cam(t, { look: [0, mix(1.3, 1.45, u), mix(w.at(c1), end, Math.min(1, u * 1.2))], az: 172, el: -7, dist: mix(w.at(c1) - end + 2.3, 1.75, Math.min(1, u * 1.2)), lens: s.pick(40, 48) }))],
  ];
  if (long) shots.push(
    [c2, c3, "المكان كله حوله، من الجنب ومن فوق", s.move(c2, c3, 2, (t, u) => s.cam(t, { look: [0, 0.9, end], az: mix(118, 100, u), el: 20, fit: [n > 1 ? 5.4 : 3.4, 2.6], lens: s.pick(26, 26) }))],
    [c3, D, "قريبة على وجهه وهو ينظر", s.move(c3, D, 2, (t, u) => s.cam(t, { look: [0, 1.57, end], az: 145, el: 3, fit: [mix(0.95, 0.7, u), mix(0.8, 0.6, u)], lens: 85 }))],
  );
  return { summary: "نمشي خلف البطل وهو يدخل المكان، ثم قطع إلى وجهه من الأمام وهو يتوقف.", actors: [s.actor(0, keys), ...spots.map(([x, z], i) => s.actor(i + 1, still(x, end + z, facing(x, z, 0, 0), D)))], shots };
}

/** «حوار بين اثنين»: over one shoulder, over the other, closer on each in a longer one, then both. The camera keeps one side. */
function talk(s: Shot): Draft {
  const { D, n } = s, gap = 0.75;
  /** On speaker `who` (1 = the one at +x), past the other's shoulder or alone. */
  const over = (who: 1 | -1, from: number, to: number, close: boolean) => s.move(from, to, 2, (t, u) =>
    close
      ? s.cam(t, { look: [who * gap, 1.56, 0], az: who * -52, el: who > 0 ? 2 : -7, fit: [mix(0.8, 0.66, u), mix(0.72, 0.58, u)], lens: s.pick(85, 100) })
      : s.put(t, [-who * (gap + mix(1.15, 1, u)), who > 0 ? 1.72 : 1.5, mix(0.92, 0.8, u)], [who * mix(0.55, 0.6, u), 1.45, 0], s.pick(42, 40)));
  const beats: { w: number; name: string; keys: (a: number, b: number) => PlanCamKey[] }[] = [
    { w: 1, name: "من فوق كتف الأول على الثاني", keys: (a, b) => over(1, a, b, false) },
    { w: 1, name: "من فوق كتف الثاني على الأول", keys: (a, b) => over(-1, a, b, false) },
    ...(D >= 11 ? [{ w: 0.9, name: "قريبة على وجه الثاني", keys: (a: number, b: number) => over(1, a, b, true) }, { w: 0.9, name: "قريبة على وجه الأول", keys: (a: number, b: number) => over(-1, a, b, true) }] : []),
    { w: 1.05, name: "الاثنان معًا", keys: (a, b) => s.move(a, b, 2, (t, u) => s.cam(t, { look: [0, 1.05, 0], az: mix(12, -6, u), el: 6, fit: [mix(3, 2.5, u), mix(2.5, 2.2, u)], lens: s.pick(35, 35) })) },
  ];
  const sum = beats.reduce((a, b) => a + b.w, 0);
  let t = 0;
  const shots = beats.map((b): Draft["shots"][number] => { const from = t; t += (b.w / sum) * D; return [from, t, b.name, b.keys(from, t)]; });
  const listeners = (n === 3 ? [[0, -1.8]] : [[-0.4, -2.1], [0.4, -2.2]]).slice(0, n - 2);
  return { summary: "حوار: من فوق كتف كل واحد على الآخر، ثم الاثنان معًا؛ والكاميرا تبقى في جهة واحدة منهما.", actors: [s.actor(0, still(-gap, 0, 90, D)), s.actor(1, still(gap, 0, -90, D)), ...listeners.map(([x, z], i) => s.actor(i + 2, still(x, z, 0, D)))], shots };
}

/** «الدوران حول البطل»: half a circle round him, coming a little nearer. */
function orbit(s: Shot): Draft {
  const { D, n } = s, spots = [[-1.3, -2.3], [1.3, -2.4], [-2.6, -3], [2.6, -3.1]].slice(0, n - 1);
  const lens = s.pick(35, 42);
  return {
    summary: "نصف دورة حول البطل وهو واقف، والكاميرا تقترب منه قليلًا.",
    actors: [s.actor(0, still(0, 0, 0, D)), ...spots.map(([x, z], i) => s.actor(i + 1, still(x, z, 0, D)))],
    shots: [[0, D, "نصف دورة حول البطل", s.move(0, D, 10, (t, u) => s.cam(t, { look: [0, mix(1.05, 1.3, u), 0], az: mix(-90, 90, u), el: mix(-6, 8, u), fit: [mix(1.7, 1.2, u), mix(2.2, 1.45, u)], lens }))]],
  };
}

/** «انسرت على الشيء»: he puts it down; the hands and the thing close; back to him as he rises. */
function insert(s: Shot): Draft {
  const { D, n } = s, c1 = 0.34 * D, c2 = 0.66 * D, down = c1 + 0.28, up = c2 + Math.min(1.1, 0.16 * D);
  // where the mannequin's right hand is, standing and in «set_down» (mannequin.ts), the thing just before it
  const size = 0.18, rest: P3 = [-0.1, size / 2, 0.8], held: P3 = [-0.26, 0.72, 0.17];
  const from = Math.max(0.2, down - 0.7);
  const prop: PlanProp = { name: s.prop, kind: "box", size, keys: [{ t: 0, p: held }, { t: from, p: held }, { t: mix(from, down, 0.43), p: [-0.2, 0.66, 0.48] as P3 }, { t: mix(from, down, 0.72), p: [-0.13, 0.27, 0.71] as P3 }, { t: down, p: rest }, { t: D, p: rest }].map(({ t, p }) => ({ t: r3(t), x: p[0], y: p[1], z: p[2] })) };
  const spots = [[-1.5, -1.2], [1.5, -1.3]].slice(0, n - 1);
  return {
    summary: `البطل يضع ${s.prop} على الأرض: واسعة، ثم لقطة قريبة على اليد والشيء، ثم نعود إليه وهو يقوم.`,
    actors: [s.actor(0, [key(0, 0, 0, 0), key(down, 0, 0, 0, "set_down"), key(Math.max(down + 0.2, up - 0.9), 0, 0, 0, "set_down"), key(up, 0, 0, 0), key(D, 0, 0, 0)]), ...spots.map(([x, z], i) => s.actor(i + 1, still(x, z, facing(x, z, 0, 0.6), D)))],
    props: [prop],
    shots: [
      [0, c1, "واسعة: البطل وما يحمله", s.move(0, c1, 2, (t, u) => s.cam(t, { look: [0, 0.95, 0.2], az: mix(24, 14, u), el: 5, fit: [n > 1 ? s.pick(4.2, 3.6) : 2.2, mix(2.7, 2.4, u)], lens: s.pick(28, 28) }))],
      [c1, c2, "انسرت: اليد تضع الشيء", s.move(c1, c2, 2, (t, u) => s.cam(t, { look: [-0.1, mix(0.24, 0.13, Math.min(1, u * 2)), 0.72], az: mix(-52, -34, u), el: 30, fit: [mix(1, 0.68, u), mix(0.85, 0.56, u)], lens: s.pick(70, 85) }))],
      [c2, D, "نعود إليه وهو يقوم", s.move(c2, D, 3, (t, u) => s.cam(t, { look: [0, mix(0.75, 1.4, Math.min(1, u * 1.5)), mix(0.3, 0.05, u)], az: mix(38, 30, u), el: -10, fit: [mix(1.9, 1.3, u), mix(1.75, 1.35, u)], lens: s.pick(45, 55) }))],
    ],
  };
}

/** «المشي مع البطل»: beside him at his pace; longer shots come round to his front and then to his face. */
function track(s: Shot): Draft {
  const { D, n } = s, L = 1.35 * D, others = n - 1, w = walk(0, L / 2, -L / 2, 0, D, 180, D);
  const after = Array.from({ length: others }, (_, i) => ({ x: [0.35, -0.6, 0.5][i % 3], dz: 1.35 * (i + 1) }));
  const cuts = D < 8 ? [D] : D < 16 ? [0.56 * D, D] : [0.42 * D, 0.72 * D, D];
  // each piece at his own keys' seconds, so the camera keeps his pace exactly
  const side = (from: number, to: number, f: (u: number, z: number) => Omit<Frame, "look"> & { y: number; ahead: number }) =>
    s.move(from, to, Math.max(2, Math.min(12, Math.round(to - from))), (t, u) => { const z = w.at(t), { y, ahead, ...rest } = f(u, z); return s.cam(t, { ...rest, look: [0, y, z - ahead] }); });
  const shots: Draft["shots"] = [[0, cuts[0], "من جنبه وهو يمشي: كامل الجسم", side(0, cuts[0], (u) => ({ y: 0.98, ahead: s.pick(0.3, 0.1) - others * 0.66, az: mix(97, 84, u), el: 3, fit: [s.pick(3, 1.7) + others * 1.35, 2.3], lens: s.pick(35, 35) }))]];
  if (cuts.length > 1) shots.push([cuts[0], cuts[1], "ثلاثة أرباع من أمامه، واطية", side(cuts[0], cuts[1], (u) => ({ y: 1.3, ahead: 0, az: mix(142, 150, u), el: -10, fit: [1.35, mix(1.5, 1.3, u)], lens: s.pick(50, 55) }))]);
  if (cuts.length > 2) shots.push([cuts[1], D, "وجهه من الجنب، قريبة", side(cuts[1], D, (u) => ({ y: 1.55, ahead: 0.12, az: mix(100, 108, u), el: 3, fit: [mix(1, 0.8, u), mix(0.85, 0.7, u)], lens: 85 }))]);
  return { summary: "الكاميرا تمشي بجنب البطل بسرعته نفسها.", actors: [s.actor(0, w.keys), ...after.map((o, i) => s.actor(i + 1, w.keys.map((k) => ({ ...k, x: o.x, z: r3(k.z + o.dz) }))))], shots };
}

/** «من فوق»: straight down from high above, coming down to him. */
function above(s: Shot): Draft {
  const { D, n } = s, others = n - 1, ring = 2.1;
  const spots = Array.from({ length: others }, (_, i) => { const a = (35 + (360 / Math.max(1, others)) * i) * RAD; return [Math.sin(a) * ring * s.pick(1.25, 0.85), Math.cos(a) * ring * s.pick(0.85, 1.25)] as const; });
  // under a ceiling the same picture is taken from its height with a wider lens
  const see = (t: number, w: number, h: number) => { const lens = 32, d = s.far(w, h, lens), most = s.roof - 1.2, k = Math.min(1, most / d); return s.cam(t, { look: [0, 1.2, 0], az: 0, el: 86, dist: d * k, lens: r3(Math.max(14, lens * k)) }); };
  const [a, b] = s.pick([[15, 9.5], [2.6, 1.7]], [[7, 12], [1.6, 2.6]]);
  return {
    summary: "من فوق مباشرة: المكان والبطل صغير في وسطه، ثم تنزل الكاميرا إليه.",
    actors: [s.actor(0, still(0, 0, 0, D)), ...spots.map(([x, z], i) => s.actor(i + 1, still(x, z, facing(x, z, 0, 0), D)))],
    shots: [[0, D, "من فوق، تنزل إلى البطل", [0, 0.12, 0.35, 0.6, 0.85, 1].map((p) => { const u = Math.min(1, Math.max(0, (p - 0.06) / 0.86)), e = u * u * (3 - 2 * u); return see(p * D, a[0] * (b[0] / a[0]) ** e, a[1] * (b[1] / a[1]) ** e); })]],
  };
}

/** «المواجهة»: two walk towards each other; each from below, then the ground closing between them. */
function faceOff(s: Shot): Draft {
  const { D, n } = s, tw = 0.86 * D, far = Math.min(1.3 * tw, 22), near = 0.95;
  const a = walk(0, near + far, near, 0, tw, 180, D), b = walk(0, -near - far, -near, 0, tw, 0, D);
  // the others walk behind the two, half on each side
  const behind = Array.from({ length: n - 2 }, (_, i) => ({ side: i % 2, x: (i >> 1) % 2 ? -1.05 : 1.05, dz: 1.5 + (i >> 2) * 1.2 }));
  const low = (who: 1 | -1, from: number, to: number, close: boolean) => s.move(from, to, Math.max(2, Math.min(8, Math.round(to - from))), (t, u) => {
    const z = who > 0 ? a.at(t) : b.at(t);
    return s.cam(t, close
      ? { look: [0, 1.58, z], az: who > 0 ? 168 : 12, el: 2, fit: [mix(0.85, 0.7, u), mix(0.7, 0.55, u)], lens: 85 }
      : { look: [0, 1.25, z], az: who > 0 ? 160 : 14, el: who > 0 ? -22 : -26, fit: [1.3, mix(1.85, 1.6, u)], lens: s.pick(32, 40) });
  });
  const cuts = D < 14 ? [0.3, 0.6, 1] : [0.24, 0.47, 0.62, 0.78, 1];
  const names = D < 14 ? ["الأول يتقدم، من زاوية واطية", "الثاني يتقدم، من زاوية واطية"] : ["الأول يتقدم، من زاوية واطية", "الثاني يتقدم، من زاوية واطية", "نظرة الأول، قريبة", "نظرة الثاني، قريبة"];
  let from = 0;
  const shots: Draft["shots"] = cuts.slice(0, -1).map((c, i) => { const f = from, to = (from = c * D); return [f, to, names[i], low(i % 2 ? -1 : 1, f, to, i > 1)]; });
  const gap = (t: number) => a.at(t) - b.at(t);
  shots.push([from, D, "الواسعة: المسافة تضيق بينهما", s.move(from, D, 5, (t, u) => s.cam(t, { look: [0, 1, 0], az: mix(84, 92, u), el: mix(9, 4, u), fit: [gap(t) + s.pick(2, 1.8) + (n > 2 ? s.pick(3.2, 1.6) : 0), 2.7], lens: s.pick(28, 26) }))]);
  return {
    summary: "اثنان يتقدم كل واحد منهما نحو الآخر: كل واحد من زاوية واطية، ثم الواسعة وهما وجهًا لوجه.",
    actors: [s.actor(0, a.keys), s.actor(1, b.keys), ...behind.map((o, i) => s.actor(i + 2, (o.side ? b : a).keys.map((k) => ({ ...k, x: o.x, z: r3(k.z + (o.side ? -o.dz : o.dz)) }))))],
    shots,
  };
}

/** «الضربة»: the run-up, the foot meeting the ball at its key's second, and what follows. */
function strike(s: Shot): Draft {
  const { D, n, place } = s, pitch = place === "pitch";
  const tk = r3(D < 9 ? 0.5 * D : Math.min(0.5 * D, 0.36 * D + 1.4)), run = Math.min(1.5, tk * 0.6), L = run * 3.6, z0 = pitch ? 39.5 : -5, line = pitch ? 52.5 : z0 + 13;
  const ballX = -0.1, spot = z0 + 0.55, fly = 0.7, corner = -2.7, stop = z0 + 0.6, cheer = Math.min(D, tk + 1.7);
  const hero = [key(0, 0.5, z0 - L, 0), ...(tk - run > 0.4 ? [key(tk - run, 0.5, z0 - L, -3)] : []), key(tk - run / 2, 0.22, z0 - L * 0.48, -3, "run"), key(tk, 0, z0, 0, "kick"), key(tk + 0.75, 0, stop, 0), key(cheer, 0, stop, 0, "cheer"), key(D, 0, stop, 0, "cheer")];
  if (hero[1].t - hero[0].t < 0.5 && tk - run > 0.4) hero.splice(1, 1);
  const hit = tk + fly, p = (t: number, x: number, y: number, z: number) => ({ t: r3(Math.min(D, t)), x: r3(x), y, z: r3(z) });
  const ball: PlanProp = { name: "الكورة", kind: "ball", size: 0.22, keys: [p(0, ballX, 0.11, spot), p(tk, ballX, 0.15, spot), p(hit, corner, pitch ? 1.9 : 1.2, line), p(hit + 0.18, corner, pitch ? 1.4 : 0.8, line + 1), p(hit + 0.6, corner, 0.11, line + 1.1), p(D, corner, 0.11, line + 1.1)] };
  // the shot after the blow looks where the ball is, from behind him
  const ballAt = (t: number): P3 => { const u = Math.min(1, Math.max(0, (t - tk) / fly)), e = u * u * (3 - 2 * u); return [mix(ballX, corner, e), mix(0.15, 1.3, e), mix(spot, line, e)]; };
  // a second character meets it: the goalkeeper on a pitch, else someone who throws his arms up before it passes him
  const second: PlanActorKey[] = pitch
    ? [key(0, 0, line - 0.5, 180, "crouch"), key(tk, 0, line - 0.5, 180, "crouch"), key(Math.min(D, hit - 0.05), -0.55, line - 0.5, 180, "dive"), key(D, -0.9, line - 0.5, 180, "stand")]
    : [key(0, 1.4, line - 4, 180), key(tk + 0.35, 1.4, line - 4, 180, "block"), key(Math.min(D, hit + 0.8), 1.4, line - 4, 180), key(D, 1.4, line - 4, 180)];
  const mates = [[-2.7, -1.2], [-3.8, 0.3], [-3.6, -2.8], [-5, -1.3]].slice(0, Math.max(0, n - 2));
  const c1 = tk - Math.min(0.55, 0.11 * D), c2 = tk + Math.min(0.5, 0.09 * D), pre = c1 > 3.6 ? c1 * 0.45 : 0, rest = D - c2, c3 = c2 + Math.min(1.9, rest * 0.42), c4 = rest > 9 ? mix(c3, D, 0.45) : D;
  // it goes with him: a key at every moment his run changes
  const wide = (from: number, to: number) => [from, ...[tk - run, tk - run * 0.75, tk - run / 2].filter((t) => t > from + 0.1 && t < to - 0.1), to].map((t) => {
    const u = (t - from) / (to - from), me = actorPath(s.actor(0, hero), t);
    return s.cam(t, { look: [mix(0.2, 0, u), 0.95, me.z + mix(s.pick(1.9, 1), s.pick(1.1, 0.7), u)], az: mix(146, 124, u), el: mix(12, 8, u), fit: [s.pick(6.4, 3.9), 3.2], lens: s.pick(28, 28) });
  });
  const shots: Draft["shots"] = [
    ...(pre ? ([[0, pre, "وجهه قبل الانطلاق، قريبة", s.move(0, pre, 2, (t, u) => s.cam(t, { look: [0.5, 1.56, z0 - L], az: mix(-24, -16, u), el: -4, fit: [mix(1, 0.75, u), mix(0.85, 0.62, u)], lens: 85 }))]] as Draft["shots"]) : []),
    [pre, c1, "الركضة، واسعة من خلفه", wide(pre, c1)],
    [c1, c2, "لحظة الضربة، قريبة عند الأرض", s.move(c1, c2, 2, (t, u) => s.cam(t, { look: [-0.05, 0.42, mix(z0 - s.pick(0.1, 0.05), z0 + 0.4, u)], az: mix(-68, -60, u), el: 3, fit: [s.pick(2.3, 1.9), 1.45], lens: s.pick(40, 45) }))],
    [c2, c3, pitch ? "الكورة إلى الزاوية" : "الكورة تنطلق", [c2, mix(c2, hit, 0.5), Math.max(hit, c2 + 0.1), c3].map((t, i) => { const b = ballAt(t); return s.put(t, [mix(1.5, 1.15, i / 3), mix(2, 1.8, i / 3), z0 + mix(-3.2, -2.6, i / 3)], [b[0], Math.max(0.9, b[1]), b[2]], s.pick(35, 42)); })],
    [c3, c4, "ردة الفعل: فرحة البطل", s.move(c3, c4, 3, (t, u) => s.cam(t, { look: [0, 1.35, stop], az: mix(26, 6, u), el: -9, fit: [mix(1.9, 1.5, u), mix(2, 1.75, u)], lens: s.pick(45, 50) }))],
    ...(c4 < D ? ([[c4, D, "نبتعد ونرتفع: المكان كله", s.move(c4, D, 3, (t, u) => s.cam(t, { look: [0, 1, stop - 0.6], az: mix(40, 58, u), el: mix(12, 26, u), fit: [mix(4, s.pick(10, 7), u), mix(3, 6, u)], lens: s.pick(28, 28) }))]] as Draft["shots"]) : []),
  ];
  return {
    summary: `الركضة، ثم ضربة الكورة لحظة تلمسها القدم، ثم ${pitch ? "الهدف" : "انطلاقها"} وردة الفعل.`,
    actors: [s.actor(0, hero), ...(n > 1 ? [s.actor(1, second)] : []), ...mates.map(([x, z], i) => s.actor(i + 2, [key(0, x, z0 + z, 0), key(Math.min(D - 0.3, hit), x, z0 + z, 0), key(Math.min(D, hit + 0.6), x, z0 + z, 0, "cheer"), ...(D > hit + 0.6 ? [key(D, x, z0 + z, 0, "cheer")] : [])]))],
    props: [ball],
    shots,
  };
}

/** «الخطيب والحضور»: from behind the seated crowd, in to the speaker, and the crowd's faces. */
function speaker(s: Shot): Draft {
  const { D, n } = s, zs = -5.9, W = s.pick(9, 6), front = 0.4, deep = 7.2, row = n - 1;
  const x = (i: number) => (i - (row - 1) / 2) * s.pick(1.4, 1.05);
  const c = D < 13 ? [0.34, 0.7, 1] : [0.24, 0.5, 0.72, 1];
  const hand = [key(0, 0, zs, 0, "stand", 0.4), key(mix(c[0], c[1], 0.45) * D, 0, zs, 0, "point", 0.4), key(mix(c[0], c[1], 0.8) * D, 0, zs, 0, "stand", 0.4), key(D, 0, zs, 0, "stand", 0.4)];
  const eye = 0.4 + 1.5, shots: Draft["shots"] = [
    [0, c[0] * D, "واسعة من خلف الحضور", s.move(0, c[0] * D, 2, (t, u) => s.put(t, [mix(1.6, 0.9, u), mix(2.9, 2.5, u), front + deep + mix(2.4, 1.6, u)], [0, 1.3, zs], s.pick(30, 34)))],
    [c[0] * D, c[1] * D, "نقترب من الخطيب", s.move(c[0] * D, c[1] * D, 3, (t, u) => s.cam(t, { look: [0, mix(1.35, eye - 0.05, u), zs], az: 14, el: 4, fit: [mix(1.9, 0.95, u), mix(2.1, 0.95, u)], lens: s.pick(42, 48) }))],
    [c[1] * D, c[2] * D, "وجوه الحضور", s.move(c[1] * D, c[2] * D, 2, (t, u) => s.put(t, [mix(-2.2, -1.2, u), 1.75, front - s.pick(3.3, 3.6)], [mix(-0.2, 0.2, u), 0.7, front + s.pick(0.9, 1.4)], s.pick(28, 38)))],
  ];
  if (c.length > 3) shots.push([c[2] * D, D, "الخطيب من الجنب والحضور أمامه", s.move(c[2] * D, D, 2, (t, u) => s.cam(t, { look: [0, 1.25, mix(-2.9, -3.3, u)], az: mix(-74, -90, u), el: 11, fit: [s.pick(8, 7.4), 3.4], lens: s.pick(26, 24) }))]);
  return {
    summary: "الخطيب أمام حضور جالسين: من خلفهم، ثم نقترب منه، ثم وجوههم وهم يستمعون.",
    actors: [s.actor(0, hand), ...Array.from({ length: row }, (_, i) => s.actor(i + 1, still(x(i), front - 0.6, 180, D, "sit")))],
    features: [feature("box", "منصة", 0, zs, 2.6, 1.8, 0.4), feature("crowd", "الحضور", 0, front + deep / 2, W, deep, 1)],
    shots,
  };
}

export const PLAN_TEMPLATES = [
  { id: "crane_reveal", name: "الكشف بالرافعة", use: "إذا تبي تفاجئ المشاهد: وجه البطل أول، وبعدين يبان اللي واقفين وراه.", min: 2, max: 8, places: ["open", "pitch", "street", "hall"], still: 0.95, build: crane },
  { id: "enter_behind", name: "الدخول من الخلف", use: "إذا بطلك يدخل مكان أول مرة: ندخل معاه، وبعدين نشوف وجهه.", min: 1, max: 4, places: ["hall", "room", "street", "open", "pitch"], still: 0.2, build: enter },
  { id: "dialogue", name: "حوار بين اثنين", use: "إذا اثنين يتكلمون: من فوق كتف كل واحد، وبعدين الاثنين مع بعض.", min: 2, max: 4, places: ["room", "hall", "street", "open", "pitch"], still: 0.12, build: talk },
  { id: "orbit", name: "الدوران حول البطل", use: "إذا تبي لحظة قوية لشخص واقف: الكاميرا تلف حوله نص دورة.", min: 1, max: 5, places: ["open", "hall", "room", "street", "pitch"], still: 0.5, build: orbit },
  { id: "insert", name: "انسرت على الشيء", use: "إذا فيه شي مهم بيده: تشوفه يحطه، ولقطة قريبة على اليد والشي.", min: 1, max: 3, places: ["room", "hall", "open", "street", "pitch"], still: 0.6, build: insert },
  { id: "walk_with", name: "المشي مع البطل", use: "إذا يمشي ويفكر أو رايح لمكان: الكاميرا تمشي بجنبه بسرعته.", min: 1, max: 4, places: ["street", "open", "hall", "pitch"], still: 0.25, build: track },
  { id: "top_down", name: "من فوق", use: "إذا تبي تبيّن المكان كله أو إن البطل وحيد فيه: من فوق وتنزل عليه.", min: 1, max: 6, places: ["open", "pitch", "street", "hall"], still: 0.5, build: above },
  { id: "face_off", name: "المواجهة", use: "إذا اثنين بينهم تحدي: كل واحد يتقدم، وبعدين وجه لوجه.", min: 2, max: 6, places: ["street", "open", "pitch", "hall"], still: 0.97, build: faceOff },
  { id: "strike", name: "الضربة", use: "إذا فيه تسديدة كورة: الركضة، لحظة الضربة، وبعدين الفرحة.", min: 1, max: 6, places: ["pitch", "open", "street"], still: 0.5, build: strike },
  { id: "speaker", name: "الخطيب والحضور", use: "إذا واحد يخطب أو يشرح لناس جالسين: من وراهم، وعليه، وعلى وجوههم.", min: 1, max: 6, places: ["hall", "open", "street"], still: 0.1, build: speaker },
] as const satisfies readonly PlanTemplate[];
export type PlanTemplateId = (typeof PLAN_TEMPLATES)[number]["id"];
export const templateOf = (id: unknown): PlanTemplate | undefined => PLAN_TEMPLATES.find((t) => t.id === id);

const people = (n: number) => (n === 1 ? "شخصية وحدة" : n === 2 ? "شخصيتين" : n <= 10 ? `${n} شخصيات` : `${n} شخصية`);
/** How many characters it needs, in words. */
export const templateNeeds = (t: Pick<PlanTemplate, "min" | "max">) => (t.min === t.max ? people(t.min) : `من ${t.min} إلى ${people(t.max)}`);
/**
 * Why a template can't be used with these characters, or null. A holy figure's scene is never blocked out by a ready
 * pattern: how he is staged is the director's work.
 */
export function templateBlock(t: Pick<PlanTemplate, "min" | "max">, cast: { name: string }[]): string | null {
  if (cast.some((c) => isPlainActor({ name: c.name, plain: false }))) return "فيه شخصية مقدسة بالمشهد؛ خل المخرج يخططه";
  if (!cast.length) return "هذا التوليد ما فيه شخصيات بشيت";
  if (cast.length < t.min) return `يحتاج ${people(t.min)} على الأقل، وعندك ${people(cast.length)}`;
  if (cast.length > t.max) return `ياخذ لين ${people(t.max)}، وعندك ${people(cast.length)}`;
  return null;
}

/** The place's kind a template is drawn in: the one picked, else the one its name tells, else the template's own. */
export function templatePlace(t: PlanTemplate, s: Pick<TemplateShot, "place" | "placeName">): PlanPlace {
  return [s.place, placeKindOf(s.placeName)].map((k) => t.places.find((p) => p === k)).find(Boolean) ?? t.places[0];
}

/** The whole plan of a template for a shot (check templateBlock first). */
export function buildTemplate(t: PlanTemplate, shot: TemplateShot): VideoPlan {
  const kind = templatePlace(t, shot);
  const s = new Shot(shot, kind, shot.prop?.trim().slice(0, 30) || "الشيء");
  const d = t.build(s), { place, features } = placeOf(kind, d);
  const D = s.D;
  const shots: PlanShot[] = d.shots.map(([from, to, name, keys], i) => ({ from: r3(from), to: i === d.shots.length - 1 ? D : r3(to), name: `${AR[i] ?? i + 1}) ${name}`.slice(0, 60), keys }));
  return cleanPlan({ look: PLAN_NEW_LOOK, summary: `«${t.name}»: ${d.summary}`, duration: D, place, features: [...(d.features ?? []), ...features], actors: d.actors, props: d.props ?? [], shots }, D);
}
