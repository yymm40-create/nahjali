import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { cleanPlan, PLAN_GENERAL_NOTE_SHORT, planMotionNote, planPart, planPartNote, planPartNoteShort, withPlanNote, type PlanActor, type VideoPlan } from "@config/film-plan";
import { Puppet } from "@/components/film/mannequin";
import { onePiece } from "@/components/film/one-skin";

// The owner, 2 January 2027: «حط خيار: بدون يدين بروحه، وبدون رجول بروحه» (then, for the anime studio: «ضيفها للموقع»).

const actor = (over: Partial<PlanActor> = {}) => ({ mark: "A", id: "CHR-01", name: "سالم", color: "#e5484d", height: 1.8, mounted: false, plain: false, hold: "none", carry: "", keys: [{ t: 0, x: 2, y: 0, z: 0, face: 0, pose: "run" }, { t: 2, x: 2, y: 0, z: 12, face: 0, pose: "run" }], ...over }) as unknown as PlanActor;
const plan = (look: string) => cleanPlan({ look, summary: "", duration: 2, place: { kind: "open", width: 20, depth: 20, goal: false }, models: [], features: [], props: [], actors: [actor()],
  shots: [{ from: 0, to: 1, name: "", action: "he runs", keys: [{ t: 0, x: 0, y: 1.6, z: 8, lx: 2, ly: 1, lz: 2, lens: 35 }] }, { from: 1, to: 2, name: "", action: "he jumps", keys: [{ t: 1, x: 5, y: 1, z: 8, lx: 2, ly: 1, lz: 8, lens: 35 }] }] } as unknown as VideoPlan, 2);
const size = (t: string) => t.length;

describe("a plan with only one pair of limbs off", () => {
  it("keeps its look when it is saved, and the older looks are as they were", () => {
    expect(["noarms", "nolegs", "general", "mannequin"].map((l) => plan(l).look)).toEqual(["noarms", "nolegs", "general", "mannequin"]);
    expect([planPart({ look: "noarms" }), planPart({ look: "nolegs" }), planPart({ look: "general" }), planPart({})]).toEqual(["noarms", "nolegs", undefined, undefined]);
    expect(withPlanNote("A.", { plan: plan("mannequin"), room: 9000, size }).prompt).toContain(planMotionNote().trim());
  });

  it("tells the generator to take and develop camera, speed and place, and what the limbs that show are for", () => {
    for (const [look, off, on] of [["noarms", "no arms", "legs"], ["nolegs", "no legs", "arms"], ["general", "no arms, no legs", ""]] as const) {
      const all = withPlanNote("A match.", { plan: plan(look), room: 9000, size, drawn: true });
      expect(all.over).toBe(0);
      expect(all.prompt).toContain(planPartNote(look, true).trim());
      expect(all.prompt).toContain(off);
      if (on) expect(all.prompt).toContain(`never the way the ${on} look or bend`);
      else expect(all.prompt).not.toMatch(/mark one thing only|undefined/);
      for (const said of ["THE CAMERA", "THE SPEED", "THE PLACE IN THREE DIMENSIONS", "develop it", "Who the grey figures are", "CUT LIST", "impact frames"]) expect(all.prompt).toContain(said);
      expect(all.prompt).not.toMatch(/mannequin/);
      // little room: the short rule, no longer than the room the studio keeps for it
      expect(planPartNoteShort(look).length).toBeLessThanOrEqual(PLAN_GENERAL_NOTE_SHORT.length);
      expect(withPlanNote("A match.", { plan: plan(look), room: 260, size }).prompt).toContain(planPartNoteShort(look).trim());
    }
    // a room that takes the long rule but not who is who after it: the short rule, and both of them
    const long = "A match.".length + planPartNote("general").length, near = withPlanNote("A match.", { plan: plan("general"), room: long + 20, size }).prompt;
    expect(near).toContain(planPartNoteShort("general").trim());
    for (const said of ["Who the grey figures are", "CUT LIST"]) expect(near).toContain(said);
    expect(planPartNote("noarms")).toContain("What a hand holds is left out");
    expect(planPartNote("nolegs")).not.toContain("What a hand holds");
  });

  it("draws one smooth piece that goes where he goes, without the pair that is off", () => {
    const reach = (part: "noarms" | "nolegs", a: PlanActor) => {
      const p = new Puppet(a, 2), f = onePiece(p, part, "#5a5a5a"), box = new THREE.Box3(), v = new THREE.Vector3();
      p.pose(1, null);
      f.put();
      for (const m of f.meshes) {
        if (m instanceof THREE.SkinnedMesh) m.skeleton.update();
        const at = m.geometry.attributes.position;
        for (let i = 0; i < at.count; i++) box.expandByPoint(m instanceof THREE.SkinnedMesh ? m.getVertexPosition(i, v) : v.fromBufferAttribute(at, i));
      }
      const L = new THREE.Vector3().setFromMatrixPosition(p.bones.handL.matrixWorld), F = new THREE.Vector3().setFromMatrixPosition(p.bones.footL.matrixWorld);
      return { box, L, F, count: f.meshes.length };
    };
    const legs = reach("noarms", actor({ keys: [{ t: 0, x: 2, y: 0, z: 3, face: 0, pose: "cheer" }] as PlanActor["keys"] }));
    const arms = reach("nolegs", actor({ keys: [{ t: 0, x: 2, y: 0, z: 3, face: 0, pose: "cheer" }] as PlanActor["keys"] }));
    // hands up in the air: seen only on the one with arms; both stand on the ground where he is
    expect(arms.box.containsPoint(arms.L)).toBe(true);
    expect(legs.box.containsPoint(legs.L)).toBe(false);
    for (const b of [legs.box, arms.box]) {
      expect(b.min.y).toBeGreaterThan(-0.06);
      expect(b.min.y).toBeLessThan(0.12);
      expect(Math.abs((b.min.x + b.max.x) / 2 - 2)).toBeLessThan(0.25);
      expect(Math.abs((b.min.z + b.max.z) / 2 - 3)).toBeLessThan(0.35);
    }
    expect([legs.count, arms.count]).toEqual([1, 2]);
    // a rider's legs are his horse's sides: no tail through it
    expect(reach("nolegs", actor({ mounted: true })).count).toBe(1);
  });
});
