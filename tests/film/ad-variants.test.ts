import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AD_PREDICT_PARTS, AD_PREDICT_RULES, AD_VARIANTS, adVariant, adVariantOrder } from "@config/film-ad";
import { normalizePrediction } from "@/lib/film/ad-variants";

// «🔁 نسخة من إعلانك» and «🔮 توقّع أداء الإعلان» (a marketing studio's ad multiplier and virality predictor).
describe("copies of an ad and its predicted performance", () => {
  it("each change is listed once, and a copy changes only it", () => {
    const ids = AD_VARIANTS.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    const order = adVariantOrder(adVariant("language")!, "إنجليزي", "إعلان البوخضر");
    expect(order).toContain("لغة أو لهجة ثانية");
    expect(order).toContain("(إنجليزي)");
    expect(order).toContain("خل كل شي ثاني نفس السيناريو المعتمد بالضبط");
    expect(adVariant("nope")).toBeNull();
  });

  it("a prediction is clamped, each part once in order, and never a promise", () => {
    const p = normalizePrediction({ score: 140, verdict: " قوي ", parts: [{ id: "cta", score: 12, why: "واضحة" }, { id: "hook", score: -3, why: "" }, { id: "nope", score: 5 }], risks: ["", "ادعاء صحي"], fixes: ["١", "٢", "٣", "٤", "٥", "٦"] });
    expect(p.score).toBe(100);
    expect(p.verdict).toBe("قوي");
    expect(p.parts.map((x) => x.id)).toEqual(["hook", "cta"]);
    expect(p.parts[0].score).toBe(0);
    expect(p.parts[1].score).toBe(10);
    expect(p.risks).toEqual(["ادعاء صحي"]);
    expect(p.fixes).toHaveLength(5);
    expect(normalizePrediction(null).score).toBe(0);
    for (const part of AD_PREDICT_PARTS) expect(AD_PREDICT_RULES).toContain(part.id);
    expect(AD_PREDICT_RULES).toContain("مو ضمان");
  });

  it("a copy made from a step keeps the project's plan (an ad stays an ad)", () => {
    const src = readFileSync("src/lib/film/rewind.ts", "utf8");
    expect(src).toContain("...(project.intake ? { intake: project.intake } : {})");
    expect(src).toContain("...(project.workflow_version ? { workflow_version: project.workflow_version } : {})");
  });
});
