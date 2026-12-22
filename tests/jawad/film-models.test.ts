import { describe, expect, it } from "vitest";
import { cleanModels, MAX_MODELS, MODEL_SHAPES, modelParts, modelsAsk, parsePart } from "@config/film-models";
import { cleanPlan, PLAN_EDIT_SYSTEM, PLAN_SYSTEM, type VideoPlan } from "@config/film-plan";

const door = { id: "m1", name: "باب", from: "sheet-1", width: 1.4, height: 2.6, depth: 0.3, note: "", parts: ["portal:0.7 0 1.3 0 1.4 2.6 0.3 0 0 0 #6b4427", "alert(1)", "box -0.6 1 0 0.1 2 0.1 0 0 0 #554433 *2 1.2 0 0"] };
const plan = (over: object) => cleanPlan({ summary: "", duration: 6, place: { kind: "open", width: 10, depth: 10, goal: false }, features: [], actors: [], props: [], shots: [], ...over } as unknown as VideoPlan, 6);

describe("the plan's own 3D models", () => {
  it("reads a solid, its turn, its row and its opening; anything else is not one", () => {
    expect(parsePart("box -0.6 1 0 0.1 2 0.1 0 45 0 #554433 *3 1.2 0 0")).toMatchObject({ shape: "box", x: -0.6, h: 2, ry: 45, n: 3, dx: 1.2, color: "#554433" });
    expect(parsePart("cyl:0.5 0 1 0 1 2 1 #aabbcc")).toMatchObject({ shape: "cyl", top: 0.5, rx: 0 });
    expect(parsePart("gate 0 1 0 1 2 1 0 0 0 #aabbcc")?.top).toBe(0.7);
    for (const bad of ["", "teapot 0 0 0 1 1 1 0 0 0 #aabbcc", "box 0 0 0 1 1", "box 0 0 0 1 1 1 0 0 0 red", "<img src=x>"]) expect(parsePart(bad)).toBeNull();
    for (const s of MODEL_SHAPES) expect(parsePart(`${s} 0 0 0 1 1 1 0 0 0 #ffffff`)).not.toBeNull();
  });

  it("keeps only real solids, unique ids and a bounded count", () => {
    const [m] = cleanModels([door, door, { id: "x" }]);
    expect(m.id).toBe("M1");
    expect(m.parts).toHaveLength(2);
    expect(cleanModels([door, door, { id: "x" }])).toHaveLength(1);
    expect(cleanModels(Array.from({ length: 60 }, (_, i) => ({ ...door, id: `M${i + 1}` })))).toHaveLength(MAX_MODELS);
    expect(modelParts({ parts: Array(60).fill("box 0 0 0 1 1 1 0 0 0 #ffffff *60 1 0 0") }).reduce((n, p) => n + p.n, 0)).toBeLessThanOrEqual(400);
  });

  it("places models in the set, in a hand and as a moving object; an unknown one is a plain box", () => {
    const f = { name: "", x: 0, z: 0, width: 1, depth: 1, height: 1, rot: 0 };
    const p = plan({
      models: [door],
      features: [{ ...f, kind: "model", model: "M1", y: 0.8 }, { ...f, kind: "model", model: "M9", y: 0 }],
      props: [{ name: "", kind: "model", size: 1, model: "m1", keys: [{ t: 0, x: 0, y: 0, z: 0 }] }, { name: "", kind: "model", size: 1, model: "", keys: [{ t: 0, x: 0, y: 0, z: 0 }] }],
      actors: [{ mark: "A", id: "CHR-01", name: "يوسف", color: "#e5484d", height: 1.7, plain: false, carry: "M1", keys: [{ t: 0, x: 0, y: 0, z: 0, face: 0, pose: "stand" }] }],
    });
    expect(p.features?.[0]).toMatchObject({ kind: "model", model: "M1", y: 0.8 });
    expect(p.features?.[1].kind).toBe("box");
    expect(p.props.map((x) => x.kind)).toEqual(["model", "box"]);
    expect(p.actors[0].carry).toBe("M1");
    expect(cleanPlan(p, 6)).toEqual(p); // saved again as it is
  });

  it("a plan from before the models stays as it was", () => {
    expect(plan({}).models).toBeUndefined();
  });

  it("the scene artist and the model maker are told to follow the sheets and never to model a person", () => {
    expect(PLAN_SYSTEM).toContain("MODELS");
    expect(PLAN_SYSTEM).toContain("NEVER make a model of a person");
    expect(PLAN_EDIT_SYSTEM).toContain("EXISTING MODELS");
    expect(modelsAsk(cleanModels([door]), [{ id: "sheet-1", name: "المصلى" }], "المصلى")).toContain("from SHEET 1");
  });
});
