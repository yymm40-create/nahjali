// «📐 تخطيط الفيديو» (the owner, 17 December 2026: «خطوة تسبق التوليد اسمها تخطيط الفيديو»): before a generation is made,
// the director turns its approved analysis into numbers — where the camera is and looks at every moment, who stands and moves
// where, the ball or prop's path — and the film maker draws them as a plain grey 3D stage in the browser (three.js). The
// person watches it, corrects it in words, approves it, and the page records it as a short MP4 that goes with the generation
// as reference video 1: the generator takes ONLY the camera path, the cuts and the blocking from it, never its look (the
// owner's rule from the tests of the same day: «الفيديو مانبي ياخذ منه شي الا حركة الكاميرا»). Pure (server and page alike).

/** The plan's key beside its generation (the director's GEN-01 → «GEN-01:P»). */
export const planKey = (genId: string) => `${genId}:P`;
export const isPlanKey = (ref: string) => /^GEN-\d+:P$/.test(ref);

export const PLAN_POSES = ["stand", "walk", "run", "crouch", "jump", "kick", "fall", "sit", "lie"] as const;
export type PlanPose = (typeof PLAN_POSES)[number];
export const PLAN_PLACES = ["pitch", "room", "street", "hall", "open"] as const;
export type PlanPlace = (typeof PLAN_PLACES)[number];
export const PLAN_PROPS = ["ball", "box", "pole"] as const;
/**
 * Everything of the place that is not a person (the owner: «نبيه يرسم كل تفاصيل المشهد … الجيش تحطه مكعبات»): a trench is
 * dug into the ground, an army or crowd is rows of small cubes, the rest plain shapes at their real size.
 */
export const PLAN_FEATURES = ["trench", "wall", "building", "tent", "tree", "palm", "rock", "hill", "water", "road", "army", "crowd", "fire", "box"] as const;
export type PlanFeatureKind = (typeof PLAN_FEATURES)[number];
/** A piece of the set: its centre (x, z), its footprint (width along its own x, depth along its own z), height (a trench: its depth), turn (degrees). */
export interface PlanFeature { kind: PlanFeatureKind; name: string; x: number; z: number; width: number; depth: number; height: number; rot: number }

/** One moment of a character: where he is (metres), which way he faces (degrees, 0 = toward +z) and his pose. */
export interface PlanActorKey { t: number; x: number; y: number; z: number; face: number; pose: PlanPose }
export interface PlanActor { mark: string; id: string; name: string; color: string; height: number; /** on a horse or camel */ mounted: boolean; keys: PlanActorKey[] }
export interface PlanProp { name: string; kind: (typeof PLAN_PROPS)[number]; size: number; keys: { t: number; x: number; y: number; z: number }[] }
/** One moment of the camera: its position, the point it looks at, and its lens (mm, 35 mm full-frame equivalent). */
export interface PlanCamKey { t: number; x: number; y: number; z: number; lx: number; ly: number; lz: number; lens: number }
/** One shot: a continuous camera move from `from` to `to` seconds; a new shot is a cut. */
export interface PlanShot { from: number; to: number; name: string; keys: PlanCamKey[] }
export interface VideoPlan {
  /** what the plan shows, in one or two Arabic lines (for the person) */
  summary: string;
  duration: number;
  place: { kind: PlanPlace; width: number; depth: number; goal: boolean };
  /** the set's details: trench, walls, tents, trees, rocks, armies… */
  features: PlanFeature[];
  actors: PlanActor[];
  props: PlanProp[];
  shots: PlanShot[];
}

/** The shapes' colours (the same order as «صورة التموضع», so a letter keeps its colour). */
export const PLAN_COLORS = ["#e5484d", "#3e63dd", "#f5d90a", "#8e4ec6", "#f76b15", "#12a594", "#e93d82", "#a07553"] as const;

const num = { type: "number" };
const str = { type: "string" };
const obj = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, properties, required: Object.keys(properties) });
export const PLAN_SCHEMA = obj({
  summary: str,
  duration: num,
  place: obj({ kind: { type: "string", enum: PLAN_PLACES }, width: num, depth: num, goal: { type: "boolean" } }),
  features: { type: "array", items: obj({ kind: { type: "string", enum: PLAN_FEATURES }, name: str, x: num, z: num, width: num, depth: num, height: num, rot: num }) },
  actors: { type: "array", items: obj({ mark: str, id: str, name: str, color: str, height: num, mounted: { type: "boolean" }, keys: { type: "array", items: obj({ t: num, x: num, y: num, z: num, face: num, pose: { type: "string", enum: PLAN_POSES } }) } }) },
  props: { type: "array", items: obj({ name: str, kind: { type: "string", enum: PLAN_PROPS }, size: num, keys: { type: "array", items: obj({ t: num, x: num, y: num, z: num }) } }) },
  shots: { type: "array", items: obj({ from: num, to: num, name: str, keys: { type: "array", items: obj({ t: num, x: num, y: num, z: num, lx: num, ly: num, lz: num, lens: num }) } }) },
});

/**
 * The planner's foundation (the owner, 17 December 2026: «خل ذا في اساس الكود ان فنان في رسم المشهد»): he is first an
 * ARTIST of the scene — a production designer and a director of photography — and only then a maker of numbers.
 */
export const PLAN_ARTIST = `WHO YOU ARE: an artist of the scene — a master production designer and director of photography — before you are a maker of numbers. You see the whole place as it will be filmed and you build it COMPLETE: nothing the story stands on is left out (the trench, the walls, the tents, the palms, the rocks, the armies, the road, the fire…), every piece at its true size and place, so that a stranger who watches the grey previs understands the scene at once. You compose in DEPTH — something in the foreground, the action in the middle, the world behind — and you place the camera like a painter places the eye: strong angles, clear silhouettes, the subject read against the background, the geography of the place kept clear from shot to shot.`;

export const PLAN_SYSTEM = `${PLAN_ARTIST}

You are the film's director. You turn ONE approved generation (its visual analysis and its final video prompt) into a precise camera-and-blocking plan, as numbers, for a plain grey 3D previs stage. The previs is recorded and sent to the video generator as a reference for the CAMERA PATH, the CUTS, the TIMING and WHERE PEOPLE STAND AND MOVE only.

THE STAGE (metres, right-handed, y up): the ground is the x–z plane at y = 0; the place is centred on the origin, "width" along x and "depth" along z. A football pitch is 68 × 105 with its goals at z = ±52.5 (put "goal": true and the action near the goal the story uses, usually z = -52.5); a room is about 4–8 × 4–10; a street about 12 × 60; a hall 15–30 × 20–40. A character's "y" is 0 when he stands on the ground and rises only when he jumps or is lifted. "face" is the direction he faces in degrees: 0 faces +z, 90 faces +x, 180 faces −z, −90 faces −x.

THE SET — DRAW EVERY DETAIL OF THE PLACE (the owner's rule): in "features" put everything the analysis and the prompt name or need that is not a person: a "trench" (dug into the ground: width = how wide it is across, depth = how long it runs, height = how deep), "wall", "building", "tent", "tree", "palm", "rock", "hill", "water", "road", "fire", a generic "box" for any other object, and every ARMY or crowd as "army" (or "crowd" for unarmed people): a block of small cubes whose footprint is its real size (a few hundred men ≈ 40 × 10 m) and whose "height" is the men's height as they are in the scene (standing ≈ 1.7, seated ≈ 1.0, kneeling ≈ 1.2); the stage leaves an empty space in it around every character and every low camera, so a hero sitting among his people stays seen. Real sizes and positions, consistent with where the characters stand and move (a character who jumps a trench must cross it; an army stands where the analysis puts it). Up to 40 features.

CHARACTERS: one entry per character of the analysis who is seen (at most 12), with the given "mark", "id", "name" and "color", a real "height" of the PERSON (an adult about 1.75, a child 1.2–1.5) and "mounted": true when he rides a horse or camel (the stage draws the animal under him). Background armies and crowds go in "features", not here; a few nameless people close to the action may be entries with mark "·". Give each 2–30 "keys" in time order covering the whole generation; each key's "pose" is what he is doing at that moment (stand, walk, run, crouch, jump, kick, fall, sit, lie). Speeds must be believable (walking ~1.4 m/s, running ~6 m/s) unless the story is superhuman.

PROPS: the ball or object the action follows (at most 4), with its path as keys (a ball's y is its radius 0.11 on the ground).

CAMERA VARIETY (the owner: «نبي تنويع في الكاميرا»): a film is not one camera. Unless the analysis fixes a shot otherwise, make consecutive shots clearly different in SIZE (extreme wide / wide / medium / close / extreme close), HEIGHT (ground-level low angle / eye level / high angle / aerial top-down) and SIDE (front, profile, behind, over the shoulder, reverse angle — cross to the other side for a reaction), and make most shots MOVE: dolly in or out, tracking beside a moving character, orbit (an arc of 30–120° around the subject), crane up or down, a whip or a reveal past a foreground object. Never two consecutive shots with the same size and the same angle; use at least four different kinds of move in a generation of 20 s or more; a static shot is for a deliberate beat (a stare, a silence), not the default.

CAMERA: "shots" in order, together covering exactly 0 → duration with no gap (the next shot's "from" = the previous "to"); a new shot is a CUT. Follow the analysis's shots and timings exactly (their number, order, size, angle and move). Each shot has 2–12 camera "keys" in time order inside it: the camera position (x, y, z), the point it looks at (lx, ly, lz — usually a character's chest at y ≈ 1.3 or the ball) and the lens in mm (18–24 wide, 35–50 normal, 85–135 close/tele). A close-up is the camera 0.6–1.5 m from the face with a 50–85 mm lens; a wide shot 8–30 m away; an aerial or crane rises above 10 m. Keep the subject in frame at every key; when the subject moves, the look-at point moves with it.

Keep the timings from the analysis; never add events the analysis does not have. "summary": one or two short Arabic lines saying what the plan shows. If the client sends a correction, apply it exactly and keep everything else as it was.`;

/** An edit of an existing plan (the cheap one): the plan and the client's correction only. */
export const PLAN_EDIT_SYSTEM = `${PLAN_ARTIST}

You edit a camera-and-blocking plan for a grey 3D previs (metres, y up; ground = x–z plane; "face" in degrees, 0 faces +z; camera keys = position x,y,z, look-at lx,ly,lz, lens in mm; shots in order covering 0 → duration, a new shot is a cut). Apply the client's correction EXACTLY and change nothing else: return the whole plan with the same structure (the set's "features" — trench, walls, armies as blocks of cubes… — included; add or move them when the correction asks). Closer = the camera nearer its look-at point (or a longer lens); higher/lower = its y; wider = a shorter lens. Keep every number believable.`;

const clamp = (v: unknown, lo: number, hi: number, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const COLOR = /^#[0-9a-f]{6}$/i;

/** The plan as the model sent it, made safe for the stage: numbers clamped, keys sorted, shots covering 0 → duration. */
export function cleanPlan(raw: VideoPlan, duration: number): VideoPlan {
  const D = clamp(duration || raw?.duration, 2, 60, 10);
  const place = { kind: (PLAN_PLACES as readonly string[]).includes(raw?.place?.kind) ? raw.place.kind : "open", width: clamp(raw?.place?.width, 2, 200, 20), depth: clamp(raw?.place?.depth, 2, 200, 20), goal: Boolean(raw?.place?.goal) } as VideoPlan["place"];
  const R = Math.max(place.width, place.depth) * 1.5 + 20;
  const t = (v: unknown) => clamp(v, 0, D);
  const features = (raw?.features ?? []).slice(0, 40).map((f) => ({
    kind: (PLAN_FEATURES as readonly string[]).includes(f.kind) ? f.kind : "box",
    name: String(f.name ?? "").slice(0, 40),
    x: clamp(f.x, -R, R), z: clamp(f.z, -R, R),
    width: clamp(f.width, 0.2, 400, 4), depth: clamp(f.depth, 0.2, 400, 4), height: clamp(f.height, 0.05, 80, 2), rot: clamp(f.rot, -360, 360),
  })) as PlanFeature[];
  const actors = (raw?.actors ?? []).slice(0, 12).map((a, i) => ({
    mark: String(a.mark ?? "").slice(0, 3),
    id: String(a.id ?? "").slice(0, 20),
    name: String(a.name ?? "").slice(0, 40),
    color: COLOR.test(String(a.color)) ? String(a.color) : PLAN_COLORS[i % PLAN_COLORS.length],
    height: clamp(a.height, 0.4, 4, 1.75),
    mounted: Boolean(a.mounted),
    keys: (a.keys ?? []).slice(0, 40).map((k) => ({ t: t(k.t), x: clamp(k.x, -R, R), y: clamp(k.y, 0, 60), z: clamp(k.z, -R, R), face: clamp(k.face, -360, 360), pose: (PLAN_POSES as readonly string[]).includes(k.pose) ? k.pose : "stand" })).sort((a, b) => a.t - b.t),
  })).filter((a) => a.keys.length);
  const props = (raw?.props ?? []).slice(0, 4).map((p) => ({
    name: String(p.name ?? "").slice(0, 30),
    kind: (PLAN_PROPS as readonly string[]).includes(p.kind) ? p.kind : "ball",
    size: clamp(p.size, 0.05, 5, 0.22),
    keys: (p.keys ?? []).slice(0, 80).map((k) => ({ t: t(k.t), x: clamp(k.x, -R, R), y: clamp(k.y, 0, 60), z: clamp(k.z, -R, R) })).sort((a, b) => a.t - b.t),
  })).filter((p) => p.keys.length) as VideoPlan["props"];
  let shots = (raw?.shots ?? []).slice(0, 16).map((s) => ({
    from: t(s.from), to: t(s.to), name: String(s.name ?? "").slice(0, 60),
    keys: (s.keys ?? []).slice(0, 16).map((k) => ({ t: t(k.t), x: clamp(k.x, -R, R), y: clamp(k.y, 0.1, 120, 1.6), z: clamp(k.z, -R, R), lx: clamp(k.lx, -R, R), ly: clamp(k.ly, 0, 60, 1.3), lz: clamp(k.lz, -R, R), lens: clamp(k.lens, 12, 200, 35) })).sort((a, b) => a.t - b.t),
  })).filter((s) => s.keys.length).sort((a, b) => a.from - b.from);
  if (!shots.length) shots = [{ from: 0, to: D, name: "", keys: [{ t: 0, x: 0, y: 1.6, z: 8, lx: 0, ly: 1.3, lz: 0, lens: 35 }] }];
  // no gap and no overlap: each shot runs to the next one's start, the first from 0, the last to the end
  shots.forEach((s, i) => { s.from = i === 0 ? 0 : shots[i - 1].to; s.to = i === shots.length - 1 ? D : Math.max(s.from, Math.min(s.to, shots[i + 1].from)); });
  shots = shots.filter((s) => s.to > s.from);
  return { summary: String(raw?.summary ?? "").slice(0, 400), duration: D, place, features, actors, props, shots };
}

// ─────────────── the stage's sampling (the page draws from it; kept pure so it can be tested) ───────────────

const smooth = (u: number) => u * u * (3 - 2 * u);
/** A keyed value at time `t`: held before the first and after the last key, eased between. */
export function sampleKeys<K extends { t: number }>(keys: K[], t: number, lerp: (a: K, b: K, u: number) => K): K {
  if (t <= keys[0].t) return keys[0];
  for (let i = 0; i + 1 < keys.length; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t <= b.t) return lerp(a, b, b.t > a.t ? smooth((t - a.t) / (b.t - a.t)) : 1);
  }
  return keys[keys.length - 1];
}
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
/** The shortest turn between two facings (degrees). */
const mixAngle = (a: number, b: number, u: number) => a + ((((b - a) % 360) + 540) % 360 - 180) * u;

export const actorAt = (a: PlanActor, t: number): PlanActorKey =>
  sampleKeys(a.keys, t, (p, q, u) => ({ t, x: mix(p.x, q.x, u), y: mix(p.y, q.y, u), z: mix(p.z, q.z, u), face: mixAngle(p.face, q.face, u), pose: u < 0.5 ? p.pose : q.pose }));
export const propAt = (p: PlanProp, t: number) => sampleKeys(p.keys, t, (a, b, u) => ({ t, x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), z: mix(a.z, b.z, u) }));
/** The camera at time `t`: the shot running then (a cut jumps to the next shot's first key). */
export function cameraAt(plan: VideoPlan, t: number): PlanCamKey {
  const shot = plan.shots.find((s) => t < s.to) ?? plan.shots[plan.shots.length - 1];
  return sampleKeys(shot.keys, t, (a, b, u) => ({ t, x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), z: mix(a.z, b.z, u), lx: mix(a.lx, b.lx, u), ly: mix(a.ly, b.ly, u), lz: mix(a.lz, b.lz, u), lens: mix(a.lens, b.lens, u) }));
}
/** A lens in mm as the vertical field of view (degrees) of a frame of the given aspect (w / h). */
export const lensToFov = (mm: number, aspect: number) => {
  const h = aspect >= 1 ? 24 : 36; // a 36 × 24 frame on its side for a tall picture
  return (2 * Math.atan(h / (2 * mm)) * 180) / Math.PI;
};

/**
 * The note a generation's prompt gets when its plan video goes with it as reference video 1 (<<<video_1>>>): the camera,
 * cuts, timing and blocking only — nothing of its grey look (the owner's rule).
 */
// kept short: PixVerse V7 holds the whole prompt to 2,048 bytes, and the director already writes up to about 1,800
export const PLAN_VIDEO_NOTE =
  "\n\n<<<video_1>>> = CAMERA AND BLOCKING PLAN only (grey previs): copy just its camera path, framing, cuts, timing and where people stand and move; take nothing of its look.";

// ─────────────── «تعديل سريع»: the person's own quick changes of a shot, free (no Claude) ───────────────

export const PLAN_NUDGES = {
  closer: "🔍 قرّب",
  farther: "↔️ بعّد",
  up: "⬆️ ارفع",
  down: "⬇️ نزّل",
  orbitLeft: "↩️ لِف يسار",
  orbitRight: "↪️ لِف يمين",
  wider: "🌄 عدسة أوسع",
  tighter: "🎯 عدسة أضيق",
  longer: "⏩ طوّل اللقطة",
  shorter: "⏪ قصّر اللقطة",
} as const;
export type PlanNudge = keyof typeof PLAN_NUDGES;

/** One quick change applied to every camera key of shot `i` (a new plan; the old one is untouched). */
export function nudgeShot(plan: VideoPlan, i: number, op: PlanNudge): VideoPlan {
  const p: VideoPlan = JSON.parse(JSON.stringify(plan));
  const shot = p.shots[i];
  if (!shot) return plan;
  if (op === "longer" || op === "shorter") {
    // the cut after this shot moves by half a second (the last shot moves the cut before it); every shot keeps ≥ 0.5 s
    const d = op === "longer" ? 0.5 : -0.5;
    if (i < p.shots.length - 1) {
      const next = p.shots[i + 1];
      const to = Math.min(next.to - 0.5, Math.max(shot.from + 0.5, shot.to + d));
      shot.to = next.from = Math.round(to * 100) / 100;
    } else if (i > 0) {
      const prev = p.shots[i - 1];
      const from = Math.max(prev.from + 0.5, Math.min(shot.to - 0.5, shot.from - d));
      shot.from = prev.to = Math.round(from * 100) / 100;
    }
    return p;
  }
  for (const k of shot.keys) {
    const dx = k.x - k.lx, dy = k.y - k.ly, dz = k.z - k.lz;
    const dist = Math.hypot(dx, dy, dz) || 1;
    if (op === "closer" || op === "farther") {
      const f = op === "closer" ? 0.8 : 1.25;
      const nd = Math.max(0.4, dist * f) / dist;
      k.x = k.lx + dx * nd; k.y = Math.max(0.1, k.ly + dy * nd); k.z = k.lz + dz * nd;
    } else if (op === "up" || op === "down") {
      k.y = Math.max(0.1, k.y + (op === "up" ? 1 : -1) * Math.max(0.3, dist * 0.15));
    } else if (op === "orbitLeft" || op === "orbitRight") {
      const a = ((op === "orbitLeft" ? 15 : -15) * Math.PI) / 180;
      k.x = k.lx + dx * Math.cos(a) - dz * Math.sin(a);
      k.z = k.lz + dx * Math.sin(a) + dz * Math.cos(a);
    } else if (op === "wider" || op === "tighter") {
      k.lens = Math.min(200, Math.max(12, k.lens * (op === "tighter" ? 1.25 : 0.8)));
    }
  }
  return p;
}
