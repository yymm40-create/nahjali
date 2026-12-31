import { expect, it } from "vitest";
import { applyPlanEdit, cleanPlan, dropLayers, hideLayers, planChanges, planCutList, planLayers, planSeen, shotCast, withLayers, type VideoPlan } from "@config/film-plan";

// The owner, 31 December 2026: «لو يقدر يفتح لي العناصر كطبقات وأنا أحدد من نفس رسمته شاللي ما بيه في اللقطة المحددة».
const cam = (t: number) => ({ t, x: 0, y: 1.6, z: 9, lx: 0, ly: 1, lz: 0, lens: 35 });
const chair = (x: number) => ({ kind: "box", name: "كرسي", x, z: 0, width: 1, depth: 1, height: 1, rot: 0 });
const plan = cleanPlan({ look: "mannequin", summary: "", duration: 6, place: { kind: "room", width: 20, depth: 20, goal: false }, props: [], features: [chair(-3), chair(3)],
  actors: [{ mark: "A", id: "CHR-01", name: "سالم", color: "#e5484d", height: 1.8, mounted: false, plain: false, keys: [{ t: 0, x: 0, y: 0, z: 0, face: 0, pose: "stand" }] }],
  shots: [{ from: 0, to: 3, name: "", keys: [cam(0)] }, { from: 3, to: 6, name: "", keys: [cam(3)] }] } as unknown as VideoPlan, 6);

it("every element has a lasting name, also in a plan from before the layers", () => {
  expect(planLayers(plan).map((l) => l.uid)).toEqual(["A1", "F1", "F2", "PLACE"]);
  expect(withLayers(plan)).toEqual(plan);
  expect(planLayers(dropLayers(plan, ["F1"])).map((l) => l.uid)).toEqual(["A1", "F2", "PLACE"]);
});
it("taken out of one shot only, kept through a save, told to the generator, and put back", () => {
  const p = cleanPlan(hideLayers(plan, 1, ["A1", "F2"]), 6);
  expect(p.shots.map((s) => s.hide)).toEqual([undefined, ["A1", "F2"]]);
  expect([shotCast(p, 0).length, shotCast(p, 1).length]).toEqual([1, 0]);
  expect(planCutList(p)).toMatch(/2\) 3-6 s: [^\n]*NOT in this shot: سالم, كرسي/);
  expect(planChanges(plan, p)).toEqual(["انشال سالم من لقطة 2", "انشال كرسي من لقطة 2"]);
  expect(hideLayers(p, 1, ["A1", "F2"], false)).toEqual(plan);
});
it("an order in words hides in one shot, brings back, and adds for one shot only", () => {
  const same = (n: number, o: object) => ({ n, from: plan.shots[n - 1].from, to: plan.shots[n - 1].to, name: "", action: "", keys: [], ...o });
  const p = cleanPlan(applyPlanEdit(plan, { features: [{ n: 0, uid: "F901", ...chair(0), name: "نخلة", kind: "palm" }], shots: [same(1, { hide: ["F1", "F901"], show: [] }), same(2, { hide: [], show: [] })] } as never), 6);
  expect(p.shots.map((s) => s.hide)).toEqual([["F1", "F901"], undefined]);
  expect(p.shots[0].keys).toEqual(plan.shots[0].keys);
  expect(cleanPlan(applyPlanEdit(p, { shots: [same(1, { show: ["F1"] }), same(2, {})] } as never), 6).shots[0].hide).toEqual(["F901"]);
});
it("the director is told where each one is on the picture", () => {
  expect(planSeen(plan)).toMatch(/F1 «كرسي» left.*F2 «كرسي» right/);
});
