import { describe, expect, it } from "vitest";
import { LIMITS, Puppet } from "@/components/film/mannequin";
import type { PlanActor } from "@config/film-plan";

// The plan's figures run like people (the owner, 30 December 2026: «سرعة الحركة تكون مطابقة، مب يتمشون»; «تراجع أي أخطاء في
// المفاصل»): a foot on the ground stays where it stepped at any speed, the joints stay inside a human's and never jerk,
// and a sprint has its knee drive and its flight.

const man = (keys: { t: number; x: number; z: number; face?: number }[]) => ({ mark: "A", id: "CHR-01", name: "محمود", color: "#e5484d", height: 1.8, mounted: false, plain: false, keys: keys.map((k) => ({ y: 0, face: 0, pose: "run", ...k })) }) as unknown as PlanActor;
const T = 3;
const line = (v: number) => man(Array.from({ length: T * 4 + 1 }, (_, i) => ({ t: i / 4, x: 0, z: (v * i) / 4 })));
const curve = (v: number, r: number) => man(Array.from({ length: T * 10 + 1 }, (_, i) => { const t = i / 10, a = (v * t) / r; return { t, x: r * (1 - Math.cos(a)), z: r * Math.sin(a), face: (a * 180) / Math.PI }; }));
const start = () => man(Array.from({ length: T * 10 + 1 }, (_, i) => { const t = i / 10, a = Math.min(1.4, Math.max(0, t - 0.4)); return { t, x: 0, z: 3 * a * a + 8.4 * Math.max(0, t - 1.8) }; }));

function watch(actor: PlanActor) {
  const p = new Puppet(actor, T), limits = [...LIMITS.spine, ...LIMITS.neck, ...LIMITS.arm, ...LIMITS.arm, ...LIMITS.leg, ...LIMITS.leg], dt = 1 / 60;
  const at = (k: string) => { const e = p.bones[k].matrixWorld.elements; return [e[12], e[13], e[14]]; };
  const o = { slide: 0, n: 0, below: 0, jerk: 0, over: 0, knee: 0, air: 0, frames: 0 };
  let was: Record<string, number[]> | null = null, angles: number[] | null = null, speed: number[] | null = null;
  for (let t = 0.7; t < T - 0.5; t += dt) {
    p.pose(t);
    const now = { L: at("toeL"), R: at("toeR") };
    for (const k of ["L", "R"] as const) {
      o.below = Math.min(o.below, now[k][1] - 0.026);
      if (was && now[k][1] < 0.045 && was[k][1] < 0.045) { o.slide += Math.hypot(now[k][0] - was[k][0], now[k][2] - was[k][2]) / dt; o.n++; }
    }
    if (now.L[1] > 0.06 && now.R[1] > 0.06) o.air++;
    o.frames++;
    o.over += p.angles.slice(3).filter((x, i) => x < limits[i][0] - 1e-6 || x > limits[i][1] + 1e-6).length;
    o.knee = Math.max(o.knee, p.angles[17]);
    if (angles) {
      const v = p.angles.map((x, i) => (x - angles![i]) / dt);
      if (speed) o.jerk = Math.max(o.jerk, ...v.map((x, i) => Math.abs(x - speed![i])));
      speed = v;
    }
    was = now;
    angles = p.angles.slice();
  }
  return { ...o, slide: o.slide / Math.max(1, o.n) };
}

describe("how the plan's figures run", () => {
  it("a foot on the ground stays where it stepped, from a walk to a sprint and through a curve", () => {
    for (const a of [line(1.4), line(4), line(6), line(8.4), line(9.5), curve(7, 8), start()]) {
      const w = watch(a);
      expect(w.n).toBeGreaterThan(10);
      expect(w.slide).toBeLessThan(0.7);
      expect(w.below).toBeGreaterThan(-0.03);
      expect(w.over).toBe(0);
      expect(w.jerk).toBeLessThan(1700);
    }
  });
  it("a sprint drives the knee high and leaves the ground; a walk never does", () => {
    const sprint = watch(line(8.4)), walk = watch(line(1.4));
    expect(sprint.knee).toBeGreaterThan(75);
    expect(sprint.air / sprint.frames).toBeGreaterThan(0.3);
    expect(walk.knee).toBeLessThan(45);
    expect(walk.air).toBe(0);
  });
});
