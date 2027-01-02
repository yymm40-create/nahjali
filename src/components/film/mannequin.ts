// The people of «📐 تخطيط الفيديو»: a plain shop mannequin — no clothes, no face features — made of separate body parts on
// ball joints (the owner, 22 December 2026: «نضبط نظام المفاصل … نبيه مجسم زي المانيكان»). A generator copies the body
// movement of the reference video almost frame by frame (his test with HappyWan: a bicycle kick), so the plan now shows HOW a
// person moves, not only where he stands. Everything here is numbers: a pose is a list of joint angles held inside human
// limits, a walk or run is counted from the distance covered (the planted foot does not slide), and an action (kick, sword
// strike, bicycle kick…) is a short clip whose moment of contact is exactly the plan key's second. Deterministic.

import * as THREE from "three";
import { actorPath, type PlanActor, type PlanPose } from "@config/film-plan";

const D = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (u: number) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };
const step = (v: number, a: number, b: number) => ease((v - a) / (b - a));
const mix = (a: number, b: number, u: number) => a + (b - a) * u;

// ─────────────── the skeleton ───────────────

/** The mannequin's own height (metres); an actor is scaled from it. */
export const FIGURE_HEIGHT = 1.8;
type V3 = [number, number, number];
/** Each joint at rest: standing, arms down, facing +z (his left is +x). */
export const REST: Record<string, V3> = { pelvis: [0, 0.96, 0], spine: [0, 1.07, 0], chest: [0, 1.17, 0], neck: [0, 1.505, -0.012], head: [0, 1.59, 0.002] };
export const PARENT: Record<string, string> = { spine: "pelvis", chest: "spine", neck: "chest", head: "neck" };
const SIDES = [["L", 1], ["R", -1]] as const;
for (const [k, s] of SIDES) {
  Object.assign(REST, {
    [`arm${k}`]: [0.205 * s, 1.425, -0.01], [`fore${k}`]: [0.205 * s, 1.135, -0.01], [`hand${k}`]: [0.205 * s, 0.875, -0.01],
    [`thigh${k}`]: [0.095 * s, 0.915, 0], [`shin${k}`]: [0.095 * s, 0.495, 0], [`foot${k}`]: [0.095 * s, 0.085, 0], [`toe${k}`]: [0.095 * s, 0.034, 0.125],
  });
  Object.assign(PARENT, { [`arm${k}`]: "chest", [`fore${k}`]: `arm${k}`, [`hand${k}`]: `fore${k}`, [`thigh${k}`]: "pelvis", [`shin${k}`]: `thigh${k}`, [`foot${k}`]: `shin${k}`, [`toe${k}`]: `foot${k}` });
}
const THIGH = 0.42, SHIN = 0.41, ANKLE = 0.085, HIP_DROP = 0.045;

// ─────────────── a pose: joint angles in degrees ───────────────

/**
 * body = [lean forward, turn, roll] of the whole body; spine and neck the same; arm = [raise forward (0 down, 90 forward,
 * 180 up), out to the side, turn inward, elbow]; leg = [raise forward, out to the side, knee, toes down, turned out].
 */
export interface Pose { body: V3; spine: V3; neck: V3; armL: number[]; armR: number[]; legL: number[]; legR: number[] }
const CHANNELS = [["body", 3], ["spine", 3], ["neck", 3], ["armL", 4], ["armR", 4], ["legL", 5], ["legR", 5]] as const;
const NEUTRAL: Pose = { body: [0, 0, 0], spine: [2, 0, 0], neck: [2, 0, 0], armL: [4, 7, 8, 14], armR: [4, 7, 8, 14], legL: [2, 3, 4, 2], legR: [2, 3, 4, 2] };
/** What a human joint can do (the whole body may turn freely: a somersault). */
export const LIMITS: Record<"spine" | "neck" | "arm" | "leg", [number, number][]> = {
  spine: [[-35, 75], [-50, 50], [-35, 35]],
  neck: [[-60, 55], [-78, 78], [-40, 40]],
  arm: [[-60, 185], [-35, 175], [-90, 95], [0, 150]],
  leg: [[-35, 135], [-25, 75], [0, 150], [-28, 55], [-35, 85]],
};
const limitOf = (c: string) => (c === "body" ? null : c.startsWith("arm") ? LIMITS.arm : c.startsWith("leg") ? LIMITS.leg : LIMITS[c as "spine" | "neck"]);
type Part = Partial<Pose>;
const flat = (p: Part): number[] => CHANNELS.flatMap(([c, n]) => { const v = p[c] ?? NEUTRAL[c]; return Array.from({ length: n }, (_, i) => v[i] ?? 0); });
/** Where the legs start in the flat list (the upper body is everything before). */
const LEGS = 3 + 3 + 3 + 4 + 4;
const blend = (a: number[], b: number[], u: number, upperOnly = 0) => a.map((v, i) => mix(v, b[i], i >= LEGS || i < 3 ? u * (1 - upperOnly) : u));

// ─────────────── held poses ───────────────

interface Hold { p: Part; /** only the arms and trunk: the legs keep walking */ upper?: boolean; /** seconds to get into it */ enter?: number; move?: (t: number, v: number[]) => void }
const at = (c: (typeof CHANNELS)[number][0], i: number) => { let o = 0; for (const [n, k] of CHANNELS) { if (n === c) return o + i; o += k; } return o; };
const both = (arm: number[]) => ({ armL: arm, armR: arm });
const legs = (leg: number[]) => ({ legL: leg, legR: leg });
const HOLDS: Partial<Record<PlanPose, Hold>> = {
  crouch: { p: { body: [18, 0, 0], spine: [22, 0, 0], neck: [-24, 0, 0], ...both([38, 14, 20, 70]), legL: [96, 10, 112, -20], legR: [78, 12, 108, -12] }, enter: 0.5 },
  // cross-legged on the ground
  sit: { p: { body: [-8, 0, 0], spine: [16, 0, 0], neck: [-4, 0, 0], ...both([34, 12, 34, 62]), legL: [80, 44, 122, 30, 74], legR: [88, 44, 112, 30, 74] }, enter: 0.9 },
  // on a chair, bench or step
  sit_chair: { p: { body: [0, 0, 0], spine: [4, 0, 0], neck: [0, 0, 0], ...both([30, 6, 14, 58]), ...legs([88, 7, 88, 0]) }, enter: 0.8 },
  lie: { p: { body: [-90, 0, 0], spine: [2, 0, 0], neck: [6, 0, 0], ...both([2, 20, 0, 12]), ...legs([2, 7, 4, 32]) }, enter: 1 },
  fall: { p: { body: [-84, 0, 10], spine: [6, 14, 4], neck: [16, 20, 0], armL: [18, 78, 0, 38], armR: [30, 42, 0, 66], legL: [34, 14, 58, 26], legR: [8, 10, 18, 30] }, enter: 0.6 },
  // on both knees, sitting back on the heels (the prayer's sitting)
  kneel: { p: { body: [4, 0, 0], spine: [6, 0, 0], neck: [6, 0, 0], ...both([26, 6, 12, 48]), ...legs([62, 6, 148, 50]) }, enter: 0.8 },
  // rukoo
  bow: { p: { body: [74, 0, 0], spine: [12, 0, 0], neck: [-12, 0, 0], ...both([78, 10, 0, 12]), ...legs([76, 5, 4, 0]) }, enter: 0.8 },
  // sujood: knees, hands and forehead on the ground
  prostrate: { p: { body: [104, 0, 0], spine: [26, 0, 0], neck: [18, 0, 0], ...both([150, 22, 0, 92]), ...legs([122, 8, 112, -22]) }, enter: 1 },
  // both palms raised in dua
  supplicate: { p: { spine: [0, 0, 0], neck: [-10, 0, 0], ...both([48, 12, 22, 104]) }, upper: true, enter: 0.6 },
  // on his knees, the right hand on the ground before him
  set_down: { p: { body: [23, 0, 0], spine: [60, 0, 0], neck: [-3, 0, 0], armL: [62, 8, 14, 60], armR: [104, -7, 25, 21], ...legs([68, 6, 148, 50]) }, enter: 0.7 },
  cheer: { p: { spine: [-8, 0, 0], neck: [-14, 0, 0], ...both([166, 24, 0, 28]) }, upper: true, enter: 0.35, move: (t, v) => { const b = Math.sin(t * 9) * 9; v[at("armL", 3)] += b; v[at("armR", 3)] += b; } },
  wave: { p: { neck: [0, 0, 0], armR: [150, 34, -10, 52] }, upper: true, enter: 0.4, move: (t, v) => { v[at("armR", 1)] += Math.sin(t * 11) * 15; } },
  point: { p: { neck: [0, 0, 0], spine: [2, 8, 0], armR: [88, 4, 0, 3] }, upper: true, enter: 0.35 },
  // both arms up before the face, or the sword held across
  block: { p: { spine: [8, 10, 0], neck: [4, 0, 0], armL: [72, 10, 38, 104], armR: [84, 8, 42, 84], legL: [20, 8, 26, 0], legR: [-14, 10, 22, 8] }, upper: true, enter: 0.25 },
};
/** Astride a horse. */
const RIDE = { ...legs([58, 34, 66, -4]), armL: [34, 6, 24, 66], armR: [34, 6, 24, 66] };

// ─────────────── actions: clips around the moment of contact (second 0) ───────────────

interface Clip { k: [number, Part][]; /** off the ground from … to … */ air?: [number, number]; upper?: boolean; /** what he is in afterwards */ after?: PlanPose; fadeIn?: number; fadeOut?: number }
const GUARD: Part = { spine: [6, -6, 0], armL: [48, 10, 30, 96], armR: [30, 12, 26, 108], legL: [22, 8, 24, 0], legR: [-14, 9, 20, 10] };
const TUCKDOWN: Part = { body: [6, 0, 0], spine: [26, 0, 0], neck: [-22, 0, 0], ...both([-38, 12, 0, 22]), ...legs([62, 6, 88, -20]) };
const CLIPS: Partial<Record<PlanPose, Clip>> = {
  // the opening takbir: the hands rise close to the body to beside the ears, stay, and come down to his sides
  takbir: {
    k: [
      [-0.8, { ...both([10, 9, 8, 40]) }],
      [-0.4, { ...both([24, 16, 14, 118]) }],
      [0, { spine: [0, 0, 0], ...both([66, 26, 6, 137]) }],
      [0.8, { spine: [0, 0, 0], ...both([66, 26, 6, 137]) }],
      [1.2, { ...both([24, 16, 14, 118]) }],
      [1.6, { ...both([10, 9, 8, 40]) }],
    ],
    upper: true,
  },
  kick: {
    k: [
      [-0.46, { body: [6, 0, 0], armL: [10, 34, 0, 30], armR: [8, 26, 0, 30], legL: [30, 4, 22, -6], legR: [-22, 4, 48, 30] }],
      [-0.17, { body: [2, -14, 0], spine: [-4, 22, 0], neck: [22, 0, 0], armL: [14, 74, 0, 24], armR: [-32, 30, 0, 24], legL: [8, 4, 20, 2], legR: [-34, 8, 104, 42] }],
      [0, { body: [-4, 4, 0], spine: [8, -8, 0], neck: [22, 0, 0], armL: [42, 58, 0, 28], armR: [-40, 34, 0, 18], legL: [4, 4, 16, 6], legR: [26, 3, 22, 44] }],
      [0.17, { body: [-10, 10, 0], spine: [14, -18, 0], neck: [6, 0, 0], armL: [64, 30, 10, 34], armR: [-42, 30, 0, 16], legL: [-2, 4, 10, 16], legR: [86, -4, 10, 36] }],
      [0.5, { spine: [4, 0, 0], armL: [16, 24, 0, 26], armR: [-8, 20, 0, 26], legL: [2, 4, 8, 4], legR: [30, 3, 34, 8] }],
    ],
  },
  // the moment is the top of the jump
  jump: {
    k: [
      [-0.62, TUCKDOWN],
      [-0.32, { body: [2, 0, 0], spine: [0, 0, 0], neck: [-12, 0, 0], ...both([120, 18, 0, 26]), ...legs([4, 5, 4, 48]) }],
      [0, { spine: [-4, 0, 0], neck: [-10, 0, 0], ...both([160, 20, 0, 16]), legL: [28, 6, 46, 34], legR: [8, 5, 30, 36] }],
      [0.32, { body: [4, 0, 0], spine: [8, 0, 0], ...both([54, 34, 0, 28]), ...legs([22, 6, 24, 22]) }],
      [0.5, { ...TUCKDOWN, ...both([28, 30, 0, 34]) }],
    ],
    air: [-0.32, 0.32],
  },
  header: {
    k: [
      [-0.6, TUCKDOWN],
      [-0.32, { spine: [-8, 0, 0], neck: [-26, 0, 0], ...both([96, 34, 0, 46]), ...legs([2, 5, 4, 48]) }],
      [-0.1, { body: [-10, 0, 0], spine: [-28, 0, 0], neck: [-30, 0, 0], ...both([70, 66, 0, 64]), ...legs([-10, 6, 62, 36]) }],
      [0.02, { body: [4, 0, 0], spine: [18, 0, 0], neck: [14, 0, 0], ...both([4, 60, 0, 70]), ...legs([12, 6, 34, 36]) }],
      [0.32, { spine: [14, 0, 0], ...both([30, 44, 0, 36]), ...legs([22, 6, 24, 22]) }],
      [0.5, { ...TUCKDOWN, ...both([24, 34, 0, 34]) }],
    ],
    air: [-0.32, 0.32],
  },
  // overhead kick: jumps backwards, strikes the ball above him, lands on hands and back
  bicycle_kick: {
    k: [
      [-0.8, { spine: [0, 0, 0], neck: [-40, 0, 0], ...both([4, 24, 0, 26]), ...legs([14, 5, 24, 0]) }],
      [-0.54, { body: [9, 0, 0], spine: [12, 0, 0], neck: [-50, 0, 0], ...both([-46, 22, 0, 14]), ...legs([66, 6, 86, -18]) }],
      [-0.33, { body: [-27, 0, 0], spine: [-9, 0, 0], neck: [-22, 0, 0], ...both([146, 34, 0, 26]), legL: [78, 4, 74, 28], legR: [-12, 4, 12, 50] }],
      [-0.21, { body: [-56, 0, 0], spine: [-12, 0, 0], neck: [8, 0, 0], ...both([110, 62, 0, 22]), legL: [108, 5, 38, 32], legR: [2, 4, 62, 48] }],
      [-0.09, { body: [-86, 0, 3], spine: [-2, 3, 0], neck: [18, 0, 0], ...both([70, 82, 0, 18]), legL: [92, 6, 26, 36], legR: [38, 4, 98, 52] }],
      [0, { body: [-101, 0, 4], spine: [15, 7, 0], neck: [16, 0, 0], armL: [20, 74, 0, 12], armR: [0, 78, 0, 14], legL: [36, 6, 52, 34], legR: [97, 2, 4, 50] }],
      [0.11, { body: [-106, 0, 3], spine: [18, 4, 0], neck: [20, 0, 0], ...both([-32, 66, 0, 16]), legL: [24, 6, 64, 30], legR: [130, 2, 14, 42] }],
      [0.29, { body: [-105, 0, 1], spine: [20, 0, 0], neck: [26, 0, 0], ...both([-56, 50, 0, 18]), legL: [44, 8, 58, 24], legR: [100, 6, 34, 30] }],
      [0.48, { body: [-100, 0, 0], spine: [22, 0, 0], neck: [36, 0, 0], ...both([-30, 62, 0, 12]), legL: [58, 9, 62, 16], legR: [76, 8, 46, 20] }],
      [0.62, { body: [-91, 0, 0], spine: [12, 0, 0], neck: [28, 0, 0], ...both([-14, 70, 0, 14]), legL: [64, 10, 72, 10], legR: [68, 10, 66, 12] }],
    ],
    air: [-0.33, 0.48],
    after: "lie",
  },
  // a goalkeeper's full-stretch dive to his left (the moment his hands meet the ball)
  dive: {
    k: [
      [-0.62, { body: [10, 0, 0], spine: [16, 0, 0], neck: [-18, 0, 0], ...both([40, 30, 0, 60]), ...legs([54, 16, 74, -14]) }],
      [-0.36, { body: [6, 0, -34], spine: [4, 0, -12], neck: [-6, 0, 10], ...both([110, 20, 0, 34]), legL: [36, 22, 52, 20], legR: [-6, 24, 6, 46] }],
      [0, { body: [4, 0, -84], spine: [-4, 0, -8], neck: [-10, 0, 10], ...both([172, 6, 10, 6]), legL: [26, 4, 52, 34], legR: [-6, 16, 14, 40] }],
      [0.3, { body: [0, 0, -92], spine: [6, 0, 0], neck: [0, 0, 6], ...both([158, 8, 12, 34]), legL: [30, 6, 58, 28], legR: [6, 10, 26, 34] }],
      [0.7, { body: [0, 0, -92], spine: [16, 0, 0], neck: [6, 0, 6], ...both([96, 6, 24, 74]), legL: [52, 6, 78, 24], legR: [36, 8, 60, 28] }],
    ],
    air: [-0.36, 0.3],
    after: "lie",
  },
  slide: {
    k: [
      [-0.4, { body: [-16, 0, 0], spine: [16, 0, 0], armL: [20, 50, 0, 30], armR: [-30, 40, 0, 20], legL: [58, 6, 96, 0], legR: [40, 4, 30, 10] }],
      [0, { body: [-52, 0, 8], spine: [30, 0, 0], neck: [18, 0, 0], armL: [40, 62, 0, 30], armR: [-52, 34, 0, 8], legL: [66, 34, 122, 30, 62], legR: [54, 4, 6, 30] }],
      [0.5, { body: [-50, 0, 8], spine: [30, 0, 0], neck: [16, 0, 0], armL: [34, 56, 0, 34], armR: [-50, 34, 0, 10], legL: [66, 34, 118, 30, 62], legR: [52, 4, 14, 26] }],
    ],
    after: "sit",
    fadeOut: 0.4,
  },
  punch: {
    k: [
      [-0.34, GUARD],
      [-0.15, { ...GUARD, spine: [4, 28, 0], armR: [-26, 14, 0, 128] }],
      [0, { spine: [10, -32, 0], neck: [0, 24, 0], armL: [40, 12, 34, 116], armR: [88, 0, 10, 4], legL: [30, 8, 38, 0], legR: [-26, 8, 12, 26] }],
      [0.14, { spine: [8, -20, 0], neck: [0, 16, 0], armL: [44, 12, 34, 112], armR: [62, 6, 16, 72], legL: [26, 8, 32, 0], legR: [-20, 8, 16, 20] }],
      [0.36, GUARD],
    ],
    upper: true,
  },
  // a blow with the sword from above
  strike: {
    k: [
      [-0.52, { ...GUARD, armR: [70, 14, 10, 80] }],
      [-0.24, { body: [-4, 0, 0], spine: [-14, 24, 0], neck: [4, -14, 0], armL: [56, 20, 10, 60], armR: [168, 16, -8, 84], legL: [30, 8, 34, 0], legR: [-20, 9, 18, 18] }],
      [0, { body: [6, 0, 0], spine: [20, -22, 0], neck: [-6, 16, 0], armL: [-10, 34, 0, 50], armR: [78, 2, 16, 10], legL: [44, 8, 56, 0], legR: [-26, 9, 10, 30] }],
      [0.15, { body: [8, 0, 0], spine: [30, -34, 0], neck: [-14, 22, 0], armL: [-22, 38, 0, 40], armR: [30, -16, 26, 12], legL: [46, 8, 58, 0], legR: [-26, 9, 12, 30] }],
      [0.5, GUARD],
    ],
    upper: true,
  },
  // a level cut from his right to his left
  slash: {
    k: [
      [-0.5, { ...GUARD, armR: [60, 34, 0, 70] }],
      [-0.22, { spine: [0, 42, 0], neck: [0, -30, 0], armL: [40, 14, 30, 90], armR: [58, 88, -10, 58], legL: [24, 8, 30, 0], legR: [-18, 9, 18, 14] }],
      [0, { spine: [10, -4, 0], neck: [0, 2, 0], armL: [-6, 40, 0, 50], armR: [80, 26, 0, 8], legL: [34, 8, 42, 0], legR: [-24, 9, 10, 26] }],
      [0.16, { spine: [12, -42, 0], neck: [0, 30, 0], armL: [-20, 40, 0, 40], armR: [78, -34, 20, 20], legL: [34, 8, 42, 0], legR: [-24, 9, 12, 26] }],
      [0.5, GUARD],
    ],
    upper: true,
  },
  throw: {
    k: [
      [-0.5, { spine: [-4, 24, 0], armL: [64, 14, 0, 40], armR: [30, 40, 0, 90], legL: [10, 6, 14, 0], legR: [-8, 6, 20, 8] }],
      [-0.2, { spine: [-14, 36, 0], neck: [0, -24, 0], armL: [84, 14, 0, 14], armR: [118, 56, -30, 106], legL: [26, 6, 20, -6], legR: [-16, 8, 26, 16] }],
      [0, { spine: [12, -14, 0], neck: [0, 10, 0], armL: [20, 30, 0, 60], armR: [138, 8, 0, 18], legL: [30, 6, 36, 0], legR: [-24, 8, 12, 30] }],
      [0.2, { spine: [28, -34, 0], neck: [-14, 22, 0], armL: [-20, 30, 0, 40], armR: [44, -18, 20, 18], legL: [32, 6, 40, 0], legR: [-24, 8, 16, 32] }],
      [0.5, {}],
    ],
    upper: true,
  },
  push: {
    k: [
      [-0.34, { spine: [2, 0, 0], ...both([24, 14, 20, 128]), legL: [24, 7, 30, 0], legR: [-12, 7, 22, 10] }],
      [0, { body: [10, 0, 0], spine: [12, 0, 0], neck: [-10, 0, 0], ...both([84, 5, 6, 8]), legL: [46, 7, 50, 0], legR: [-24, 7, 6, 32] }],
      [0.22, { body: [9, 0, 0], spine: [12, 0, 0], neck: [-8, 0, 0], ...both([82, 6, 6, 16]), legL: [44, 7, 48, 0], legR: [-22, 7, 8, 30] }],
      [0.5, {}],
    ],
    upper: true,
  },
};
/** Smooth through the clip's keys (monotone: never past a key's angle). */
function clipAt(c: { t: number[]; v: number[][]; m: number[][] }, t: number): number[] {
  const n = c.t.length;
  if (t <= c.t[0]) return c.v[0];
  if (t >= c.t[n - 1]) return c.v[n - 1];
  let i = 0;
  while (t > c.t[i + 1]) i++;
  const d = c.t[i + 1] - c.t[i], u = (t - c.t[i]) / d, u2 = u * u, u3 = u2 * u;
  return c.v[i].map((a, k) => (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * d * c.m[i][k] + (3 * u2 - 2 * u3) * c.v[i + 1][k] + (u3 - u2) * d * c.m[i + 1][k]);
}
const bake = (c: Clip) => {
  const t = c.k.map(([s]) => s), v = c.k.map(([, p]) => flat(p));
  const m = v.map((_, i) => v[0].map((__, k) => {
    if (!i || i === v.length - 1) return 0;
    const h0 = t[i] - t[i - 1], h1 = t[i + 1] - t[i], a = (v[i][k] - v[i - 1][k]) / h0, b = (v[i + 1][k] - v[i][k]) / h1;
    if (a * b <= 0) return 0;
    const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    return (w1 + w2) / (w1 / a + w2 / b);
  }));
  return { ...c, t, v, m };
};
const BAKED = Object.fromEntries(Object.entries(CLIPS).map(([k, c]) => [k, bake(c)])) as Record<string, ReturnType<typeof bake>>;
export const isAction = (p: PlanPose) => p in CLIPS;

// ─────────────── walking and running, from the distance covered ───────────────

const running = (v: number) => step(v, 2.1, 3.4), sprinting = (v: number) => step(v, 3.6, 6.2);
/** Metres covered by two steps at a speed (m/s). */
const strideOf = (v: number) => mix(0.7 + 0.45 * v, 1.15 + 0.36 * Math.min(v, 9), running(v));
/** The part of a cycle a foot is on the ground, and the part of that at which it is right under the hip. */
const stanceOf = (v: number) => {
  const L = strideOf(v), r = running(v), q = sprinting(v);
  return { st: mix(mix(0.61, clamp(0.88 / L, 0.2, 0.42), r), clamp(0.86 / L, 0.17, 0.3), q), mid: mix(mix(0.45, 0.36, r), 0.34, q) };
};
/** A leg never snaps straight: the last centimetres of its reach are eased (or the knee would jerk). */
const bent = (d: number) => { const most = (THIGH + SHIN) * 0.995, soft = 0.035, from = most - soft; return d <= from ? d : most - soft * Math.exp(-(d - from) / soft); };
/** The hip and knee that put the ankle at (z forward, y down) from the hip. */
function reach(z: number, down: number) {
  const d = bent(Math.hypot(z, down));
  const knee = 180 - Math.acos(clamp((THIGH ** 2 + SHIN ** 2 - d * d) / (2 * THIGH * SHIN), -1, 1)) / D;
  return { hip: (Math.atan2(z, down) + Math.acos(clamp((THIGH ** 2 + d * d - SHIN ** 2) / (2 * THIGH * d), -1, 1))) / D, knee };
}
/** The foot rolling over its ball, heel up by `lift` degrees: how far the ankle came forward from where it stood, and its height. */
const BALL_UP = 0.034, BALL_FWD = 0.125;
const roll = (lift: number) => { const s = Math.sin(lift * D), c = Math.cos(lift * D), h = ANKLE - BALL_UP; return { z: BALL_FWD + h * s - BALL_FWD * c, y: BALL_UP + h * c + BALL_FWD * s }; };
/** How the sole is tilted at a part of the time on the ground (heel first when walking, off the ball of the foot at the end). */
const tiltOf = (u: number, v: number) => {
  const r = running(v), q = sprinting(v);
  return step(u, mix(0.6, 0.45, q), 1) * mix(38, 54, q) - (1 - step(u, 0, 0.22)) * mix(16, 2, r) * (1 - q);
};
const onGround = (u: number, v: number, sweep: number, mid: number) => {
  const tilt = tiltOf(u, v), k = tilt > 0 ? roll(tilt) : { z: 0, y: ANKLE };
  return { z: sweep * (mid - u) + k.z, y: k.y, tilt };
};
const leg = (z: number, y: number, tilt: number, pelvis: number) => {
  const k = reach(z, pelvis - HIP_DROP - y);
  return [k.hip, k.knee, clamp(tilt + k.hip - k.knee, -28, 55)];
};
/** A fast runner's leg in the air [part of it, hip, knee, foot]: the heel folds up behind, the knee drives high, the leg opens for the ground. */
const SWING: [number, number, number, number][] = [[0.13, -25, 46, 42], [0.3, -4, 108, 28], [0.45, 32, 128, 10], [0.6, 66, 112, 2], [0.73, 76, 80, -4], [0.86, 60, 40, -8]];
/** Running flat out: leaning forward, a full push, the knees high and the arms driving against the legs. */
function sprint(phase: number, v: number, short: number): { pose: number[]; pelvis: number } {
  const { st, mid } = stanceOf(v), sweep = strideOf(v) * st * short, lean = 14, drive = clamp((v - 5) / 4, 0.5, 1.1);
  const pelvis = 0.898 - 0.02 * Math.cos((phase * 2 - st) * 2 * Math.PI);
  const ground = (u: number) => { const g = onGround(u, v, sweep, mid); return leg(g.z, g.y, g.tilt, pelvis); };
  const limb = (ph: number) => {
    const p = ((ph % 1) + 1) % 1;
    let w: number[];
    if (p < st) w = ground(p / st);
    else {
      // smooth through the table, from leaving the ground to meeting it again (moving back already, as the ground does)
      const K = [[0, ...ground(1)], ...SWING.map(([t, h, k, f]) => [t, h > 40 ? h * (0.82 + 0.18 * drive) : h, k, f]), [1, ...ground(0)]], u = (p - st) / (1 - st);
      let i = 0;
      while (i < K.length - 2 && u > K[i + 1][0]) i++;
      const push = (a: number, b: number) => { const g = ground(a), h = ground(b); return [0, 1, 2].map((c) => ((h[c] - g[c]) / (b - a)) * ((1 - st) / st) * 0.8); };
      const first = push(0.94, 1), last = push(0, 0.06);
      const slope = (j: number, c: number) => (j <= 0 ? first[c - 1] : j >= K.length - 1 ? last[c - 1] : (K[j + 1][c] - K[j - 1][c]) / (K[j + 1][0] - K[j - 1][0]));
      const d = K[i + 1][0] - K[i][0], x = (u - K[i][0]) / d, x2 = x * x, x3 = x2 * x;
      w = [1, 2, 3].map((c) => (2 * x3 - 3 * x2 + 1) * K[i][c] + (x3 - 2 * x2 + x) * d * slope(i, c) + (3 * x2 - 2 * x3) * K[i + 1][c] + (x3 - x2) * d * slope(i + 1, c));
    }
    return { fwd: Math.cos((p - 0.76) * 2 * Math.PI), leg: [w[0] + lean, 2, Math.max(4, w[1]), w[2], 0] };
  };
  const l = limb(phase), r = limb(phase + 0.5), tw = (l.fwd - r.fwd) / 2;
  const arm = (c: number) => [c > 0 ? 46 * c : 58 * c, 13 + 7 * Math.max(0, -c), 26 * Math.max(0, c), 98 + 16 * c];
  return { pose: flat({ body: [lean, -tw * 9, tw * 2.5], spine: [12, tw * 22, -tw * 2.5], neck: [-20, -tw * 12, 0], armL: arm(r.fwd), armR: arm(l.fwd), legL: l.leg, legR: r.leg }), pelvis };
}
/** The gait at a phase (one unit = two steps) and speed: the pose and the pelvis height it is built on. */
function gait(phase: number, v: number, short = 1): { pose: number[]; pelvis: number } {
  const q = sprinting(v);
  if (q >= 1) return sprint(phase, v, short);
  const r = running(v), { st, mid } = stanceOf(v), sweep = strideOf(v) * st * short;
  // a walker is highest over his standing leg, a runner lowest
  const pelvis = mix(0.925 - 0.014 * Math.min(2.2, v), 0.898, r) + mix(0.018, -0.022, r) * Math.cos((phase * 2 - st) * 2 * Math.PI);
  const off = onGround(1, v, sweep, mid);
  const limb = (ph: number) => {
    const p = ((ph % 1) + 1) % 1;
    let { z, y, tilt } = off;
    if (p < st) ({ z, y, tilt } = onGround(p / st, v, sweep, mid)); // on the ground: it stays where it is while the body passes over it
    else {
      const u = (p - st) / (1 - st), e = ease(u), u2 = u * u, u3 = u2 * u, back = -(sweep / st) * (1 - st);
      // it leaves the ground and meets it moving back with it, not dragged over it
      z = mix(off.z, sweep * mid, e) + (u3 - 2 * u2 + u) * back * mix(0.35, 0.55, r) + (u3 - u2) * back * mix(0.6, 0.75, r);
      y = mix(off.y, ANKLE, e) + Math.sin(Math.PI * Math.pow(u, 0.8)) * mix(0.07, 0.34, r) + Math.sin(Math.PI * u) ** 2 * 0.02;
      tilt = mix(off.tilt, tiltOf(0, v), ease(u * 1.15));
    }
    const k = leg(z, y, tilt, pelvis);
    return { z, leg: [k[0], 3, k[1], k[2], 0] };
  };
  const l = limb(phase), rr = limb(phase + 0.5);
  const A = mix(Math.min(26, 8 + 13 * v), 50, r), s = Math.max(0.2, sweep / 2);
  const arm = (z: number) => [mix(2, 4, r) + (A * clamp(z / s, -1.15, 1.15)), mix(7, 13, r), mix(8, 20, r), mix(16, 88, r) + clamp(z / s, -1, 1) * mix(8, 14, r)];
  const tw = clamp((l.z - rr.z) / (2 * s), -1, 1) * mix(6, 13, r);
  const jog = { pose: flat({ body: [0, -tw * 0.5, 0], spine: [mix(3, 13, r), tw * 1.5, 0], neck: [mix(0, -9, r), -tw, 0], armL: arm(rr.z), armR: arm(l.z), legL: l.leg, legR: rr.leg }), pelvis };
  if (q <= 0) return jog;
  const f = sprint(phase, v, short);
  return { pose: jog.pose.map((x, i) => mix(x, f.pose[i], q)), pelvis: mix(pelvis, f.pelvis, q) };
}

// ─────────────── the plan's keys, second by second ───────────────

/** One time a foot stands on the ground: from frame `a` to `b`, its ankle's place, and the way it points (degrees). */
interface Plant { a: number; b: number; x: number; z: number; way: number; /** the step it is, counted in cycles: its part of the ground time comes from the phase */ n: number; /** how far off the leg's own swing was when it came down and when it left */ off?: [THREE.Vector3, THREE.Vector3] }
interface Track { x: number[]; z: number[]; y: number[]; face: number[]; phase: number[]; speed: number[]; /** his step's length beside a forward one (side steps are short), and how much of it goes forward */ short: number[]; along: number[]; /** leaning into a sprint, a stop and a turn (degrees: forward, to his left) */ lean: number[]; bank: number[]; plants: Record<"L" | "R", Plant[]>; /** the seconds he is moved elsewhere at a cut (two keys at one second) */ jumps: number[] }
const HZ = 60;
/** The way he goes, its speed and the steps it takes, sampled once for the whole plan. */
function trackOf(a: PlanActor, duration: number, scale: number): Track {
  const n = Math.ceil(duration * HZ) + 2, T: Track = { x: [], z: [], y: [], face: [], phase: [0], speed: [], short: [], along: [], lean: [], bank: [], plants: { L: [], R: [] }, jumps: a.keys.filter((k, i) => i > 0 && a.keys[i - 1].t === k.t).map((k) => k.t) };
  for (let i = 0; i < n; i++) {
    const k = actorPath(a, i / HZ);
    T.x.push(k.x); T.y.push(k.y); T.z.push(k.z); T.face.push(k.face);
  }
  const signed: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1), dt = (q - p) / HZ;
    // moved at a cut, not run there
    if (T.jumps.some((c) => c > p / HZ && c <= q / HZ)) { signed.push(signed[i - 1] ?? 0); continue; }
    const vx = (T.x[q] - T.x[p]) / dt, vz = (T.z[q] - T.z[p]) / dt, f = T.face[i] * D;
    // walking backwards turns the steps round
    signed.push(((vx * Math.sin(f) + vz * Math.cos(f) < -0.1 ? -1 : 1) * Math.hypot(vx, vz)) / scale);
  }
  // the way he moves (not always the way he faces)
  const cut = (i: number, j: number) => T.jumps.some((c) => c > i / HZ && c <= j / HZ), W = 7;
  const way: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = Math.max(0, i - 2), q = Math.min(n - 1, i + 2), vx = T.x[q] - T.x[p], vz = T.z[q] - T.z[p];
    way.push(cut(p, q) || Math.hypot(vx, vz) * HZ < 0.15 * (q - p) ? way[i - 1] ?? T.face[i] : Math.atan2(vx, vz) / D);
  }
  for (let i = 0; i < n; i++) {
    T.speed.push(Math.abs(signed[i]));
    T.short.push(1 - 0.45 * Math.sin((way[i] - T.face[i]) * D) ** 2);
    T.along.push(Math.abs(Math.cos((way[i] - T.face[i]) * D)));
    if (i) T.phase.push(T.phase[i - 1] + signed[i] / HZ / (strideOf(Math.abs(signed[i])) * T.short[i]));
  }
  // what a body does with a change of its way or speed: it leans into it
  const raw = way.map((_, i) => {
    const p = Math.max(0, i - W), q = Math.min(n - 1, i + W), sec = (q - p) / HZ;
    if (cut(p, q)) return [0, 0];
    const turn = (((way[q] - way[p]) % 360) + 540) % 360 - 180, back = signed[i] < 0 ? -1 : 1;
    return [(clamp(((T.speed[q] - T.speed[p]) / sec) * 2.4, -13, 15) * back), Math.abs(turn) > 110 ? 0 : clamp(Math.atan((T.speed[i] * (turn / sec) * D) / 9.81) / D, -26, 26) * 0.8];
  });
  const soft = (k: 0 | 1) => raw.map((_, i) => { let v = 0, c = 0; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) { v += raw[j][k]; c++; } return v / c; });
  T.lean = soft(0);
  T.bank = soft(1);
  for (const [k] of SIDES) {
    const at01 = (i: number) => { const p = T.phase[i] + (k === "L" ? 0 : 0.5); return p - Math.floor(p); };
    const part = (i: number) => at01(i) / stanceOf(Math.max(0.35, T.speed[i])).st;
    for (let i = 0; i < n; i++) {
      if (T.speed[i] < 0.12 || part(i) >= 1) continue;
      const a = i;
      let best = i, gap = 9;
      const far = (j: number) => Math.abs(part(j) - stanceOf(Math.max(0.35, T.speed[j])).mid);
      while (i < n && T.speed[i] >= 0.12 && part(i) < 1 && !(i > a && (T.jumps.some((c) => c > (i - 1) / HZ && c <= i / HZ) || Math.abs(part(i) - part(i - 1)) > 0.5))) { if (far(i) < gap) { gap = far(i); best = i; } i++; }
      const v = Math.max(0.35, T.speed[best]), { st, mid } = stanceOf(v), f = way[best] * D, back = signed[best] < 0 ? -1 : 1;
      // right under his hip at mid-stance, on the line he moves on; on the outside of a turn he leans into
      const on = strideOf(v) * T.short[best] * st * (mid - part(best)) * back * scale, side = ((k === "L" ? 1 : -1) * mix(0.095, 0.055, running(v)) - 0.86 * Math.tan(T.bank[best] * D)) * scale;
      const g = T.face[best] * D;
      T.plants[k].push({ a, b: i - 1, x: T.x[best] + Math.sin(f) * on + Math.cos(g) * side, z: T.z[best] + Math.cos(f) * on - Math.sin(g) * side, way: T.face[best], n: Math.floor(T.phase[best] + (k === "L" ? 0 : 0.5)) });
      i--;
    }
  }
  return T;
}

const UP = new THREE.Vector3(0, 1, 0);
/** The contact points a body rests on: [bone, offset from its joint, radius]. */
const CONTACTS: [string, V3, number][] = [
  ["pelvis", [0, -0.02, -0.07], 0.09], ["chest", [0, 0.12, -0.035], 0.1], ["chest", [0, 0.12, 0.03], 0.1], ["head", [0, 0.1, 0.0], 0.098],
  ...SIDES.flatMap(([k, s]): [string, V3, number][] => [
    [`foot${k}`, [0, -0.05, -0.03], 0.035], [`toe${k}`, [0, -0.002, 0.05], 0.026], [`toe${k}`, [0, -0.002, 0], 0.03], [`shin${k}`, [0, 0, 0.005], 0.055],
    [`fore${k}`, [0, 0, 0], 0.04], [`hand${k}`, [0, -0.16, 0], 0.014], [`hand${k}`, [0, -0.03, 0], 0.028], [`arm${k}`, [0.01 * s, 0, 0], 0.056], [`thigh${k}`, [0.02 * s, -0.02, 0], 0.085],
  ]),
];

/** A person of the plan as bones: `pose(t)` puts him where the plan has him at that second. */
export class Puppet {
  readonly bones: Record<string, THREE.Object3D> = {};
  readonly root = new THREE.Group();
  /** the joint angles drawn now, inside human limits (body, spine, neck, arms, legs) */
  angles: number[] = [];
  private readonly track: Track;
  private readonly scale: number;
  private readonly events: { t: number; clip: ReturnType<typeof bake> }[] = [];
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();

  constructor(readonly a: PlanActor, duration: number) {
    this.scale = a.height / FIGURE_HEIGHT;
    this.root.scale.setScalar(this.scale);
    for (const k of Object.keys(REST)) {
      const b = (this.bones[k] = new THREE.Object3D()), p = PARENT[k];
      b.position.set(REST[k][0] - (p ? REST[p][0] : 0), REST[k][1] - (p ? REST[p][1] : 0), REST[k][2] - (p ? REST[p][2] : 0));
    }
    for (const k of Object.keys(PARENT)) this.bones[PARENT[k]].add(this.bones[k]);
    this.root.add(this.bones.pelvis);
    this.track = trackOf(a, duration, this.scale);
    // the same action on neighbouring keys is one action, at its first key
    let last: { t: number; pose: PlanPose } | null = null;
    for (const k of a.keys) {
      const c = BAKED[k.pose];
      if (c && !(last && last.pose === k.pose && k.t - last.t < c.t[c.t.length - 1] - c.t[0])) { this.events.push({ t: k.t, clip: c }); last = k; }
    }
  }

  private sample(list: number[], t: number) {
    const f = clamp(t * HZ, 0, list.length - 1), i = Math.min(list.length - 2, Math.floor(f));
    const cut = this.track.jumps.find((c) => c > i / HZ && c <= (i + 1) / HZ);
    if (cut !== undefined) return t < cut ? list[i] : list[i + 1];
    return mix(list[i], list[i + 1], f - i);
  }

  /** The held pose of a key: what he is in after it (an action leaves him standing, or on the ground after an overhead kick). */
  private held(i: number): PlanPose {
    const p = this.a.keys[i].pose;
    return isAction(p) ? CLIPS[p]!.after ?? "stand" : p;
  }

  /** The joint angles wanted at a second, before limits, and how much of him is stepping. */
  private want(t: number): { v: number[]; loco: number; flight: number; move: number; pelvis: number } {
    const speed = this.sample(this.track.speed, t), move = step(speed, 0.12, 0.7);
    const still = flat({});
    // a standing person breathes and shifts his weight a little
    still[at("spine", 0)] += Math.sin(t * 1.7) * 0.8;
    still[at("armL", 0)] += Math.sin(t * 1.1) * 1.2;
    still[at("armR", 0)] -= Math.sin(t * 1.1 + 0.6) * 1.2;
    let v = still, flight = 0, pelvis = 0;
    if (move > 0) {
      const g = gait(this.sample(this.track.phase, t), Math.max(0.35, speed), this.sample(this.track.short, t) * this.sample(this.track.along, t));
      this.set(g.pose);
      flight = Math.max(0, g.pelvis - this.ground()) * move;
      pelvis = g.pelvis;
      // leaning from the hips: the legs keep their own way under him
      const lean = this.sample(this.track.lean, t);
      g.pose[0] += lean;
      g.pose[LEGS] += lean;
      g.pose[LEGS + 5] += lean;
      g.pose[2] -= this.sample(this.track.bank, t);
      g.pose[8] += this.sample(this.track.bank, t) * 0.5; // the head stays level
      v = blend(still, g.pose, move);
    }
    let loco = 1;
    const put = (p: number[], u: number, upper: number) => { v = blend(v, p, u, upper); loco *= 1 - u * (1 - upper); };
    if (this.a.mounted) put(flat(RIDE), 1, 0);
    // held poses: he is in it AT the key's second, having got into it just before
    const keys = this.a.keys;
    const holdOf = (p: PlanPose) => {
      const h = HOLDS[p];
      if (!h) return null;
      const f = flat(this.a.mounted ? { ...h.p, legL: RIDE.legL, legR: RIDE.legR, body: [0, 0, 0] } : h.p);
      h.move?.(t, f);
      return { f, upper: h.upper ? (this.a.mounted ? 1 : move) : 0 };
    };
    let i = 0;
    while (i + 1 < keys.length && keys[i + 1].t <= t) i++;
    const now = this.held(i), next = i + 1 < keys.length && !isAction(keys[i + 1].pose) ? keys[i + 1] : null;
    const h = holdOf(now);
    let u = 0;
    if (next && next.pose !== now && t < next.t) {
      const need = Math.max(HOLDS[next.pose]?.enter ?? 0, HOLDS[now]?.enter ?? 0, 0.3), d = Math.min(need, next.t - keys[i].t);
      u = ease((t - (next.t - d)) / d);
    }
    // standing up from a held pose, or from one held pose to another
    if (h) put(h.f, next && !HOLDS[next.pose] ? 1 - u : 1, h.upper);
    if (next && u > 0) { const h2 = holdOf(next.pose); if (h2) put(h2.f, u, h2.upper); }
    for (const { t: c, clip } of this.events) {
      const s = t - c, a = clip.t[0], b = clip.t[clip.t.length - 1], fi = clip.fadeIn ?? 0.22, fo = clip.fadeOut ?? 0.26;
      if (s <= a - fi || s >= b + (clip.after ? 0 : fo)) continue;
      const w = Math.min(ease((s - (a - fi)) / fi), clip.after ? 1 : 1 - ease((s - b) / fo));
      let p = clipAt(clip, s);
      if (this.a.mounted) { p = p.slice(); const ride = flat(RIDE); for (let k = LEGS; k < p.length; k++) p[k] = ride[k]; p[0] = p[1] = p[2] = 0; }
      put(p, w, clip.upper ? (this.a.mounted ? 1 : move) : 0);
    }
    // out of a clip that ends on the ground, into lying or sitting without a jump
    for (const { t: c, clip } of this.events) {
      const s = t - c - clip.t[clip.t.length - 1];
      if (clip.after && s >= 0 && s < 0.7 && (!next || t < next.t - 0.7 || u === 0)) put(clip.v[clip.v.length - 1], 1 - ease(s / 0.7), 0);
    }
    return { v, loco, flight, move, pelvis };
  }

  /** Turns the bones to these angles, each held inside what a human joint can do. */
  private set(v: number[]) {
    const out: number[] = [];
    let o = 0;
    for (const [c, n] of CHANNELS) {
      const lim = limitOf(c);
      for (let i = 0; i < n; i++) out.push(lim ? clamp(v[o + i], lim[i][0], lim[i][1]) : v[o + i]);
      o += n;
    }
    this.angles = out;
    const b = this.bones, rot = (name: string, x: number, y: number, z: number, order: THREE.EulerOrder) => b[name].quaternion.setFromEuler(this.e.set(x * D, y * D, z * D, order));
    rot("pelvis", out[0], out[1], out[2], "YXZ");
    rot("spine", out[3] * 0.45, out[4] * 0.45, out[5] * 0.45, "YXZ");
    rot("chest", out[3] * 0.55, out[4] * 0.55, out[5] * 0.55, "YXZ");
    rot("neck", out[6] * 0.4, out[7] * 0.4, out[8] * 0.4, "YXZ");
    rot("head", out[6] * 0.6, out[7] * 0.6, out[8] * 0.6, "YXZ");
    SIDES.forEach(([k, s], i) => {
      const [f, abd, tw, el] = out.slice(9 + i * 4, 13 + i * 4);
      rot(`arm${k}`, -f, 0, abd * s, "XYZ");
      b[`arm${k}`].quaternion.multiply(this.q.setFromEuler(this.e.set(0, -tw * s * D, 0)));
      rot(`fore${k}`, -el, 0, 0, "XYZ");
      const [lf, la, kn, ft, out5] = out.slice(LEGS + i * 5, LEGS + 5 + i * 5);
      rot(`thigh${k}`, -lf, 0, la * s, "XYZ");
      b[`thigh${k}`].quaternion.multiply(this.q.setFromEuler(this.e.set(0, out5 * s * D, 0)));
      rot(`shin${k}`, kn, 0, 0, "XYZ");
      rot(`foot${k}`, ft, 0, 0, "XYZ");
      // the toes bend flat when the heel is up
      const world = kn + ft - lf + out[0];
      rot(`toe${k}`, Math.abs(out[0]) < 40 ? -clamp(world, 0, 45) : 0, 0, 0, "XYZ");
    });
  }

  /** The pelvis height (in the figure's own metres) that rests the lowest part of the body on the ground. */
  private ground(): number {
    const p = this.bones.pelvis, keep = p.position.y;
    const parent = p.parent;
    p.position.y = 0;
    parent?.remove(p);
    p.updateMatrixWorld(true);
    let low = Infinity;
    for (const [bone, off, r] of CONTACTS) low = Math.min(low, this.v.set(...off).applyMatrix4(this.bones[bone].matrixWorld).y - r);
    parent?.add(p);
    p.position.y = keep;
    return -low;
  }

  /** Draws him at second `t`, looking at `look` (the ball) when his action leaves his head free. */
  pose(t: number, look?: THREE.Vector3 | null) {
    const T = this.track, w = this.want(t), { loco, flight } = w;
    let v = w.v;
    this.root.position.set(this.sample(T.x, t), this.sample(T.y, t), this.sample(T.z, t));
    this.root.rotation.set(0, this.sample(T.face, t) * D, 0);
    let pelvis: number;
    const air = this.events.find(({ t: c, clip }) => clip.air && t > c + clip.air[0] && t < c + clip.air[1]);
    if (this.a.mounted) {
      this.set(v);
      pelvis = 1.66 / this.scale;
    } else if (air) {
      // off the ground: a throw's path between leaving it and meeting it again
      const t0 = air.t + air.clip.air![0], t1 = air.t + air.clip.air![1];
      const g = (s: number) => { this.set(this.want(s).v); return this.ground(); };
      const g0 = g(t0), g1 = g(t1), lift = (4.905 * (t - t0) * (t1 - t)) / this.scale;
      // a jump the plan already raised (the key's y) is not raised twice
      const raised = Math.max(0, this.sample(T.y, t) - mix(this.sample(T.y, t0), this.sample(T.y, t1), (t - t0) / (t1 - t0))) / this.scale;
      this.set(v);
      pelvis = Math.max(this.ground(), mix(g0, g1, (t - t0) / (t1 - t0)) + Math.max(0, lift - raised));
    } else {
      this.set(v);
      pelvis = this.ground() + flight * loco;
      const hold = loco * w.move;
      if (hold > 0.02) {
        // his feet stay where they stepped: the legs bend to reach them
        pelvis = mix(pelvis, w.pelvis, hold);
        v = this.stepping(t, v, pelvis, hold);
      }
    }
    this.bones.pelvis.position.y = pelvis;
    this.root.updateMatrixWorld(true);
    if (look) this.lookAt(v, look);
  }

  /** The legs with each foot held on the spot it stands on, and swinging from one spot to the next. */
  private stepping(t: number, v: number[], pelvis: number, hold: number): number[] {
    const out = v.slice(), f = clamp(t * HZ, 0, this.track.x.length - 1);
    this.set(v);
    this.bones.pelvis.position.y = pelvis;
    this.root.updateMatrixWorld(true);
    SIDES.forEach(([k, s], i) => {
      const list = this.track.plants[k];
      let n = 0;
      while (n < list.length && list[n].b < f) n++;
      const now = list[n], ankle = new THREE.Vector3().setFromMatrixPosition(this.bones[`foot${k}`].matrixWorld);
      let off: THREE.Vector3, sole: number | null = null;
      if (now && f >= now.a) {
        const q = this.stood(now, k, f);
        off = q.at.sub(ankle);
        sole = q.tilt;
      } else {
        // in the air: what was off when it left, turning into what is off when it comes down (as he sees it himself)
        const prev = list[n - 1], u = ease((f - (prev?.b ?? f - 1)) / Math.max(1, (now?.a ?? f + 1) - (prev?.b ?? f - 1)));
        const e0 = prev ? this.offs(prev, k)[1] : null, e1 = now ? this.offs(now, k)[0] : null;
        off = new THREE.Vector3().lerpVectors(e0 ?? e1 ?? this.v.set(0, 0, 0), e1 ?? e0 ?? this.v.set(0, 0, 0), u).applyAxisAngle(UP, this.sample(this.track.face, t) * D);
        if (!prev || !now) off.multiplyScalar(prev ? 1 - ease((f - prev.b) / 14) : now ? 1 - ease((now.a - f) / 14) : 0);
      }
      const o = LEGS + i * 5, was = v.slice(o, o + 5), to = this.legTo(k, s, ankle.add(off));
      if (!to) return;
      // the sole lies on the ground as it should there; in the air it keeps its own tilt
      const foot = sole === null ? was[3] + (to[0] - was[0]) - (to[2] - was[2]) : sole + to[0] - v[0] - to[2];
      [to[0], to[1], to[2], foot, 0].forEach((x, j) => { out[o + j] = mix(was[j], x, hold); });
    });
    this.set(out);
    return out;
  }
  /** Where the ankle of a standing foot is at frame `f` (over the foot, then rolling over its ball), and how its sole is tilted. */
  private stood(p: Plant, k: "L" | "R", f: number): { at: THREE.Vector3; tilt: number } {
    const t = f / HZ, sp = Math.max(0.35, this.sample(this.track.speed, t));
    const u = clamp((this.sample(this.track.phase, t) + (k === "L" ? 0 : 0.5) - p.n) / stanceOf(sp).st, 0, 1);
    const tilt = tiltOf(u, sp), up = tilt > 0 ? roll(tilt) : { z: 0, y: ANKLE };
    return { at: new THREE.Vector3(p.x + Math.sin(p.way * D) * up.z * this.scale, this.sample(this.track.y, t) + up.y * this.scale, p.z + Math.cos(p.way * D) * up.z * this.scale), tilt };
  }
  /** How far the leg's own swing is from the spot, at the moments it comes down on it and leaves it (in the figure's own directions). */
  private offs(p: Plant, k: "L" | "R"): [THREE.Vector3, THREE.Vector3] {
    if (p.off) return p.off;
    const keep = [this.root.position.clone(), this.root.rotation.y, this.bones.pelvis.position.y] as const, angles = this.angles;
    p.off = [p.a, p.b].map((f) => {
      const t = f / HZ, w = this.want(t);
      this.root.position.set(this.sample(this.track.x, t), this.sample(this.track.y, t), this.sample(this.track.z, t));
      this.root.rotation.y = this.sample(this.track.face, t) * D;
      this.set(w.v);
      this.bones.pelvis.position.y = mix(this.ground() + w.flight * w.loco, w.pelvis, w.loco * w.move);
      this.root.updateMatrixWorld(true);
      return this.stood(p, k, f).at.sub(new THREE.Vector3().setFromMatrixPosition(this.bones[`foot${k}`].matrixWorld)).applyAxisAngle(UP, -this.root.rotation.y);
    }) as [THREE.Vector3, THREE.Vector3];
    this.root.position.copy(keep[0]);
    this.root.rotation.y = keep[1];
    this.set(angles);
    this.bones.pelvis.position.y = keep[2];
    this.root.updateMatrixWorld(true);
    return p.off;
  }

  /** The hip and knee [forward, out, knee] that put the ankle at a point of the world. */
  private legTo(k: "L" | "R", s: number, target: THREE.Vector3): [number, number, number] | null {
    const d = this.bones.pelvis.worldToLocal(target.clone()).sub(this.bones[`thigh${k}`].position), far = d.length();
    if (far < 1e-4) return null;
    const c = Math.max(0.25, bent(far)), knee = Math.PI - Math.acos(clamp((THIGH ** 2 + SHIN ** 2 - c * c) / (2 * THIGH * SHIN), -1, 1));
    const a = THIGH + SHIN * Math.cos(knee), b = SHIN * Math.sin(knee), out = Math.asin(clamp(((d.x / far) * c) / a, -1, 1));
    let hip = (Math.atan2(-b, -a * Math.cos(out)) - Math.atan2(d.z, d.y)) / D;
    hip = ((((hip + 180) % 360) + 360) % 360) - 180;
    return [hip, (out / D) * s, knee / D];
  }

  private lookAt(v: number[], target: THREE.Vector3) {
    const head = this.bones.head.getWorldPosition(this.v), dist = head.distanceTo(target);
    const w = 0.85 * (1 - step(dist, 14, 24)) * step(dist, 0.12, 0.4);
    if (w <= 0) return;
    const dir = target.clone().sub(head).normalize().applyQuaternion(this.bones.chest.getWorldQuaternion(this.q).invert());
    if (dir.z < -0.55) return; // behind him
    const yaw = clamp(Math.atan2(dir.x, Math.max(dir.z, 0.2)) / D, -70, 70), pitch = clamp(-Math.asin(clamp(dir.y, -1, 1)) / D, -55, 48);
    const n = v.slice();
    n[6] = mix(n[6], pitch, w); n[7] = mix(n[7], yaw, w); n[8] *= 1 - w;
    const y = this.bones.pelvis.position.y;
    this.set(n);
    this.bones.pelvis.position.y = y;
    this.root.updateMatrixWorld(true);
  }
}

// ─────────────── the body parts (drawn once, shared by every person) ───────────────

/** An ellipsoid [centre, radii] or a tapered bar [from, to, radii], in the figure's rest place; `k` = how softly it joins. */
export type Shape = { c: V3; r: V3; k?: number } | { a: V3; b: V3; r1: number; r2: number; k?: number };
export const shapeDistance = (s: Shape, x: number, y: number, z: number) => {
  if ("c" in s) {
    const X = x - s.c[0], Y = y - s.c[1], Z = z - s.c[2], [a, b, c] = s.r;
    const k0 = Math.hypot(X / a, Y / b, Z / c), k1 = Math.hypot(X / a / a, Y / b / b, Z / c / c);
    return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
  }
  const bx = s.b[0] - s.a[0], by = s.b[1] - s.a[1], bz = s.b[2] - s.a[2], X = x - s.a[0], Y = y - s.a[1], Z = z - s.a[2];
  const h = clamp((X * bx + Y * by + Z * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  return Math.hypot(X - bx * h, Y - by * h, Z - bz * h) - mix(s.r1, s.r2, h);
};
const field = (list: Shape[]) => (x: number, y: number, z: number) => {
  let d = 1e3;
  for (const s of list) { const e = shapeDistance(s, x, y, z), k = s.k ?? 0.03, h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; }
  return d;
};
/** The smooth surface round a group of shapes (surface nets), its joint at the origin. */
function skin(list: Shape[], joint: V3, h: number): THREE.BufferGeometry {
  const f = field(list), lo: V3 = [1e3, 1e3, 1e3], hi: V3 = [-1e3, -1e3, -1e3];
  for (const s of list) for (const [p, r] of "c" in s ? [[s.c, s.r] as const] : ([[s.a, [s.r1, s.r1, s.r1]], [s.b, [s.r2, s.r2, s.r2]]] as const)) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i] - r[i] - 2.5 * h); hi[i] = Math.max(hi[i], p[i] + r[i] + 2.5 * h); }
  const [nx, ny, nz] = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1), id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const F = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[id(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const at3 = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], n = new THREE.Vector3(), g = 0.003;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v: number[] = [];
    let inside = 0;
    for (let c = 0; c < 8; c++) { const d = F[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; v.push(d); if (d < 0) inside++; }
    if (!inside || inside === 8) continue;
    let X = 0, Y = 0, Z = 0, m = 0;
    for (const [a, b] of E) {
      if (v[a] < 0 === v[b] < 0) continue;
      const u = v[a] / (v[a] - v[b]);
      X += mix(a & 1, b & 1, u); Y += mix((a >> 1) & 1, (b >> 1) & 1, u); Z += mix(a >> 2, b >> 2, u); m++;
    }
    const x = lo[0] + (i + X / m) * h, y = lo[1] + (j + Y / m) * h, z = lo[2] + (k + Z / m) * h;
    at3[id(i, j, k)] = pos.length / 3;
    pos.push(x - joint[0], y - joint[1], z - joint[2]);
    n.set(f(x + g, y, z) - f(x - g, y, z), f(x, y + g, z) - f(x, y - g, z), f(x, y, z + g) - f(x, y, z - g)).normalize();
    nor.push(n.x, n.y, n.z);
  }
  const S = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = id(i, j, k);
    for (let a = 0; a < 3; a++) {
      const f0 = F[o] < 0;
      if (f0 === F[o + S[a]] < 0) continue;
      const u = S[(a + 1) % 3], w = S[(a + 2) % 3], q = [at3[o - u - w], at3[o - w], at3[o], at3[o - u]];
      if (q.includes(-1)) continue;
      if (f0) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  G.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  G.setIndex(idx);
  return G;
}

/** The limbs and trunk, each its own piece: between them the ball joints show. */
export function bodyShapes(): Record<string, { list: Shape[]; h: number }> {
  const out: Record<string, { list: Shape[]; h: number }> = {
    pelvis: { h: 0.012, list: [{ c: [0, 0.965, 0], r: [0.15, 0.07, 0.1] }, { c: [0.072, 0.925, -0.035], r: [0.08, 0.075, 0.085], k: 0.05 }, { c: [-0.072, 0.925, -0.035], r: [0.08, 0.075, 0.085], k: 0.05 }] },
    chest: {
      h: 0.012,
      list: [
        { c: [0, 1.3, -0.004], r: [0.152, 0.15, 0.105] }, { a: [-0.115, 1.425, -0.012], b: [0.115, 1.425, -0.012], r1: 0.058, r2: 0.058, k: 0.06 },
        { c: [0.068, 1.36, 0.044], r: [0.085, 0.072, 0.052], k: 0.06 }, { c: [-0.068, 1.36, 0.044], r: [0.085, 0.072, 0.052], k: 0.06 },
        { a: [0, 1.45, -0.016], b: [0, 1.485, -0.014], r1: 0.062, r2: 0.055, k: 0.05 },
      ],
    },
    neck: { h: 0.009, list: [{ a: [0, 1.52, -0.012], b: [0, 1.6, 0], r1: 0.047, r2: 0.047 }] },
    // an egg of a head: only a hint of brow, nose and chin so the facing reads — no eyes, no mouth
    head: { h: 0.009, list: [{ c: [0, 1.706, -0.006], r: [0.074, 0.093, 0.095] }, { c: [0, 1.645, 0.024], r: [0.053, 0.058, 0.062], k: 0.05 }, { a: [0, 1.708, 0.082], b: [0, 1.672, 0.095], r1: 0.007, r2: 0.012, k: 0.03 }] },
  };
  for (const [k, s] of SIDES) {
    const x = 0.205 * s, l = 0.095 * s;
    out[`arm${k}`] = { h: 0.01, list: [{ a: [x, 1.375, -0.01], b: [x, 1.185, -0.01], r1: 0.047, r2: 0.036 }, { c: [x, 1.3, 0.002], r: [0.043, 0.06, 0.044], k: 0.04 }] };
    out[`fore${k}`] = { h: 0.009, list: [{ a: [x, 1.09, -0.01], b: [x, 0.915, -0.01], r1: 0.038, r2: 0.025 }, { c: [x, 1.055, -0.008], r: [0.041, 0.055, 0.038], k: 0.03 }] };
    const fingers: Shape[] = [];
    for (const z of [-0.027, -0.009, 0.009, 0.027]) {
      const len = Math.abs(z) > 0.02 ? 0.05 : 0.062;
      fingers.push({ a: [x, 0.84, -0.01 + z * 0.8], b: [x, 0.787, -0.01 + z], r1: 0.0165, r2: 0.012, k: 0.014 }, { a: [x, 0.785, -0.01 + z], b: [x - 0.014 * s, 0.785 - len * 0.6, -0.01 + z], r1: 0.0112, r2: 0.0098, k: 0.006 }, { a: [x - 0.014 * s, 0.785 - len * 0.6, -0.01 + z], b: [x - 0.034 * s, 0.785 - len, -0.01 + z], r1: 0.0098, r2: 0.0085, k: 0.006 });
    }
    out[`hand${k}`] = { h: 0.0055, list: [...fingers, { a: [x, 0.835, 0.012], b: [x - 0.012 * s, 0.795, 0.045], r1: 0.015, r2: 0.012, k: 0.014 }, { a: [x - 0.012 * s, 0.795, 0.045], b: [x - 0.02 * s, 0.762, 0.052], r1: 0.0118, r2: 0.0095, k: 0.006 }] };
    out[`thigh${k}`] = { h: 0.012, list: [{ a: [l, 0.835, 0], b: [l, 0.565, 0], r1: 0.076, r2: 0.05 }, { c: [l, 0.75, 0.014], r: [0.064, 0.11, 0.066], k: 0.05 }] };
    out[`shin${k}`] = { h: 0.01, list: [{ a: [l, 0.425, 0], b: [l, 0.145, -0.004], r1: 0.046, r2: 0.032 }, { c: [l, 0.365, -0.022], r: [0.045, 0.09, 0.042], k: 0.04 }] };
    out[`foot${k}`] = { h: 0.009, list: [{ a: [l, 0.045, -0.032], b: [l, 0.05, 0.02], r1: 0.036, r2: 0.036 }, { a: [l, 0.05, 0.02], b: [l + 0.004 * s, 0.035, 0.092], r1: 0.036, r2: 0.032, k: 0.03 }] };
    out[`toe${k}`] = { h: 0.008, list: [{ a: [l - 0.013 * s, 0.031, 0.135], b: [l - 0.01 * s, 0.027, 0.176], r1: 0.027, r2: 0.022, k: 0.02 }, { a: [l + 0.018 * s, 0.028, 0.13], b: [l + 0.018 * s, 0.024, 0.162], r1: 0.025, r2: 0.02, k: 0.02 }] };
  }
  return out;
}
/** The balls between the parts: [bone, radius, offset, stretch]. */
const BALLS: [string, number, V3?, V3?][] = [
  ["spine", 0.1, [0, 0.03, 0], [1.13, 0.86, 0.84]], ["neck", 0.05, [0, 0.0, 0]], ["head", 0.046, [0, 0.012, 0]],
  ...SIDES.flatMap(([k]): [string, number, V3?, V3?][] => [[`arm${k}`, 0.056], [`fore${k}`, 0.039], [`hand${k}`, 0.026, [0, 0.004, 0]], [`thigh${k}`, 0.078, [0, -0.022, 0]], [`shin${k}`, 0.052], [`foot${k}`, 0.036, [0, 0.006, 0]], [`toe${k}`, 0.026, [0, -0.002, -0.004]]]),
];
let cache: { parts: Record<string, THREE.BufferGeometry>; ball: THREE.BufferGeometry } | null = null;
const geometry = () => {
  if (!cache) {
    const parts: Record<string, THREE.BufferGeometry> = {};
    for (const [k, { list, h }] of Object.entries(bodyShapes())) parts[k] = skin(list, REST[k], h);
    cache = { parts, ball: new THREE.SphereGeometry(1, 22, 16) };
  }
  return cache;
};

/** What he holds, in his right hand (and a round shield on the left arm). */
function buildHeld(p: Puppet, dark: THREE.Material) {
  const hold = p.a.hold ?? "none";
  if (hold === "none") return;
  const metal = new THREE.MeshStandardMaterial({ color: "#dfe3ea", roughness: 0.35, metalness: 0.2 });
  const g = new THREE.Group(), add = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, sx = 1, sz = 1) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.scale.set(sx, 1, sz); o.castShadow = true; g.add(o); };
  if (hold === "spear") {
    add(new THREE.CylinderGeometry(0.014, 0.014, 2.1, 10), dark, 0.25);
    add(new THREE.ConeGeometry(0.035, 0.22, 10), metal, 1.41, 1, 0.4);
  } else {
    add(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 10), dark, 0);
    add(new THREE.BoxGeometry(0.17, 0.022, 0.03), dark, 0.09);
    add(new THREE.CylinderGeometry(0.012, 0.024, 0.78, 8), metal, 0.49, 1, 0.3);
  }
  g.position.set(0.02, -0.095, 0.012);
  // a sword continues the arm at an angle; a spear stands across it
  g.rotation.set((hold === "spear" ? 90 : 138) * D, 0, 0);
  p.bones.handR.add(g);
  if (hold === "sword_shield") {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 10, 0, Math.PI * 2, 0, 0.75), metal);
    s.castShadow = true;
    s.position.set(-0.2, -0.13, 0);
    s.rotation.z = -Math.PI / 2;
    s.scale.set(1.25, 1, 1.25);
    s.position.x = -0.17;
    p.bones.foreL.add(s);
  }
}

/** The mannequin on a puppet's bones: one plain colour, its ball joints darker. */
export function dressPuppet(p: Puppet, color: string, glow: number) {
  const { parts, ball } = geometry();
  const main = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, emissive: color, emissiveIntensity: glow });
  const dark = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.36), roughness: 0.6, metalness: 0 });
  for (const [k, g] of Object.entries(parts)) { const m = new THREE.Mesh(g, main); m.castShadow = m.receiveShadow = true; p.bones[k].add(m); }
  for (const [k, r, off, s] of BALLS) {
    const m = new THREE.Mesh(ball, dark);
    m.scale.set(r * (s?.[0] ?? 1), r * (s?.[1] ?? 1), r * (s?.[2] ?? 1));
    if (off) m.position.set(...off);
    m.castShadow = true;
    p.bones[k].add(m);
  }
  buildHeld(p, dark);
}
/** Only what he holds, on bones with no body (the general look draws him as one smooth piece). */
export const holdOnly = (p: Puppet) => buildHeld(p, new THREE.MeshStandardMaterial({ color: "#555555" }));
/** The shared body parts stay for the next stage; everything else of a scene is thrown away with it. */
export const isShared = (g: THREE.BufferGeometry | undefined) => Boolean(g && cache && (g === cache.ball || Object.values(cache.parts).includes(g)));
