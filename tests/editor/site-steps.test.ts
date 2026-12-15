import { describe, expect, it } from "vitest";
import { featuresIn } from "@/lib/editor/scene/site-steps";
import { featureKnowledge, siteStepsText } from "@/lib/editor/scene/site-steps-text";

describe("«خطوات موقعنا»", () => {
  it("finds the film maker's ad path in talk about an ad in the cinematic film", () => {
    expect(featuresIn("اليوم بعلمكم كيف تسوون إعلان في الفيلم السينمائي").map((f) => f.id)).toEqual(["ad"]);
    expect(featuresIn("طريقة صناعة فيلم سينمائي مع السيناريست والمخرج")[0].id).toBe("film");
    expect(featuresIn("السلام عليكم شلونكم")).toEqual([]);
  });
  it("gives the real steps from the platform's knowledge", () => {
    const film = featuresIn("فيلم سينمائي")[0];
    expect(featureKnowledge(film)).toContain("/jawad-ai/film");
    const t = siteStepsText("كيف تسوي فيلم سينمائي", [{ id: "a1", label: "الفيلم السينمائي" }]);
    expect(t).toContain("REAL SCREENS");
    expect(t).toContain("a1 = الفيلم السينمائي");
    expect(t.length).toBeLessThan(9000);
  });
});
