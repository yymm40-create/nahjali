import { describe, expect, it } from "vitest";
import { AD_FORMATS, AD_HOOKS, AD_INTAKE_RULES, AD_MOTIONS, AD_OBJECTIVES, adDirectorNote, adSheetsNote, adStudioLines } from "@config/film-ad";
import { journeyIntakeText, normalizeAdPlan, readAdMotions } from "@/lib/film/intake";

// «استوديو الإعلانات» (the owner, 14 Dec 2026: «خذ من صانعة الإعلانات في هقزفيلد كل شي وضيفه في صانع الإعلانات»):
// the ad's kind, opening, call, goal, language, offer, selling points and the product's moves reach every robot.
describe("the ad studio inside the film maker's ad path", () => {
  it("lists each kind, hook, goal and move once, with what each robot needs", () => {
    for (const list of [AD_FORMATS, AD_HOOKS, AD_OBJECTIVES, AD_MOTIONS]) {
      const ids = list.map((x) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(AD_FORMATS[0].id).toBe("auto");
    for (const f of AD_FORMATS.filter((x) => x.id !== "auto")) {
      expect(f.rules.length).toBeGreaterThan(40);
      expect(f.cast.length).toBeGreaterThan(5);
    }
    for (const m of AD_MOTIONS) expect(m.en).toMatch(/^[a-z]/);
    // سجاد is told every kind and every move by its id
    for (const f of AD_FORMATS.filter((x) => x.id !== "auto")) expect(AD_INTAKE_RULES).toContain(f.id);
    for (const m of AD_MOTIONS) expect(AD_INTAKE_RULES).toContain(m.id);
    // the reference reading still finds its own rule line
    expect(AD_INTAKE_RULES.split("\n").some((l) => l.startsWith("- ad.imitate:"))).toBe(true);
  });

  it("keeps only known values, each move once (at most 6)", () => {
    const plan = normalizeAdPlan({ format: "hypermotion", hookStyle: "nope", objective: "sales", motions: ["liquid-wrap", "liquid-wrap", "nope", "macro-glide"], points: [" سبع مراحل ", ""], offer: " 1400 ريال " })!;
    expect(plan.format).toBe("hypermotion");
    expect(plan.hookStyle).toBe("");
    expect(plan.objective).toBe("sales");
    expect(plan.motions).toEqual(["liquid-wrap", "macro-glide"]);
    expect(plan.points).toEqual(["سبع مراحل"]);
    expect(plan.offer).toBe("1400 ريال");
    expect(normalizeAdPlan({ format: "nope" })!.format).toBe("auto");
    expect(readAdMotions(AD_MOTIONS.map((m) => m.id))).toHaveLength(6);
  });

  it("the plan reaches the screenwriter, the sheet maker and the director", () => {
    const plan = normalizeAdPlan({ brand: "البوخضر", product: "جهاز تحلية ٧ مراحل", format: "inside", hookStyle: "visual", hook: "قطرة عكرة تطيح", cta: "اطلب الحين", language: "العربية", motions: ["fly-through"], points: ["٧ مراحل"] })!;
    const lines = adStudioLines(plan).join("\n");
    expect(lines).toContain("رحلة من الداخل");
    expect(lines).toContain("قطرة عكرة تطيح");
    expect(lines).toContain("اطلب الحين");
    expect(lines).toContain("the camera shrinks and flies inside the product");
    const intake = { title: "إعلان", concept: "إعلان الجهاز", understanding: "فهمت", fixedFacts: [], targetDurationSec: 30, characters: [], places: [], scenePlan: [], episodePlan: [], questions: [], ad: plan };
    expect(journeyIntakeText(intake)).toContain("نوع الإعلان: 🔬 رحلة من الداخل");
    // the sheet maker: who is in it
    expect(adSheetsNote("", plan)).toContain("بدون شخصيات غالبًا");
    expect(adSheetsNote("")).not.toContain("نوع الإعلان");
    // the director: the plan even without a reference ad, and nothing for a plan with nothing in it
    const note = adDirectorNote({ imitate: "", frames: [], source: "", plan });
    expect(note).toContain("خطة الإعلان المعتمدة");
    expect(note).not.toContain("إعلان مرجعي");
    expect(adDirectorNote({ imitate: "", frames: [], source: "", plan: normalizeAdPlan({}) })).toBe("");
  });
});
