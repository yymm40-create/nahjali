import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { cleanPlan, type VideoPlan } from "@config/film-plan";

// The owner, 31 December 2026: «يقول ضفت وسويت وهو ما سوى شي» / «شل أي حد» — the stage left out trees, palms and fire.
it("everything in a plan is drawn and kept, whatever its kind and number", () => {
  expect(readFileSync("src/components/film/plan-stage.ts", "utf8")).not.toMatch(/\["tree", "palm", "fire"\]/);
  const many = <T,>(n: number, x: T) => Array.from({ length: n }, () => x);
  const at = { t: 0, x: 0, y: 0, z: 0 };
  const cam = { ...at, y: 2, z: 8, lx: 0, ly: 1, lz: 0, lens: 35 };
  const p = cleanPlan({ summary: "", duration: 60, place: { kind: "open", width: 20, depth: 20, goal: false },
    features: many(200, { kind: "palm", name: "نخلة", x: 0, z: 0, width: 1, depth: 1, height: 6, rot: 0 }),
    actors: many(30, { mark: "·", id: "", name: "واحد", color: "#888888", height: 1.7, mounted: false, plain: false, keys: [{ ...at, face: 0, pose: "stand" }] }),
    props: many(20, { name: "كرة", kind: "ball", size: 0.2, keys: [at] }),
    shots: Array.from({ length: 60 }, (_, i) => ({ from: i, to: i + 1, name: "", keys: [{ ...cam, t: i }] })) } as unknown as VideoPlan, 60);
  expect([p.features.length, p.actors.length, p.props.length, p.shots.length]).toEqual([200, 30, 20, 60]);
});
