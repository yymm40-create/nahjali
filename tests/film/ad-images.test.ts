import { describe, expect, it } from "vitest";
import { AD_IMAGE_RATIOS, AD_IMAGE_TYPES, adImagePrompt, adImageRatio, adImageType } from "@config/film-ad";

// «🖼️ صور إعلانية»: still ads drawn with the brand's own pictures, carrying only the plan's own words.
describe("still ads of an ad", () => {
  const plan = { product: "جهاز تحلية ٧ مراحل", hook: "موية بيتك على مستوى ثاني", offer: "695 ريال", cta: "اطلب الحين", points: ["٧ مراحل", "ساعة ضغط"], colors: ["#23287A"] };

  it("lists each kind and size once, in sizes the painter takes", () => {
    for (const list of [AD_IMAGE_TYPES, AD_IMAGE_RATIOS]) {
      const ids = list.map((x) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    for (const r of AD_IMAGE_RATIOS) {
      const [w, h] = r.size.split("x").map(Number);
      expect(w % 16).toBe(0);
      expect(h % 16).toBe(0);
      expect(w * h).toBeGreaterThanOrEqual(655_360);
    }
  });

  it("an offer ad carries the plan's headline, price and call — exactly, and nothing else", () => {
    const p = adImagePrompt({ type: adImageType("offer")!, ratio: adImageRatio("4:5")!, plan, products: 2, logo: true, text: true });
    expect(p).toContain('"موية بيتك على مستوى ثاني"');
    expect(p).toContain('"695 ريال"');
    expect(p).toContain('"اطلب الحين"');
    expect(p).toContain("Reference images 1–2: the exact product");
    expect(p).toContain("The last reference image: the brand's logo");
    expect(p).toContain("#23287A");
    expect(p).toContain("no other words anywhere");
  });

  it("no text asked: none at all; no price said: none written", () => {
    expect(adImagePrompt({ type: adImageType("offer")!, ratio: adImageRatio("1:1")!, plan, products: 1, logo: false, text: false })).toContain("NO TEXT anywhere");
    const noOffer = adImagePrompt({ type: adImageType("offer")!, ratio: adImageRatio("1:1")!, plan: { ...plan, offer: "" }, products: 1, logo: false, text: true });
    expect(noOffer).not.toContain("price or offer exactly");
    expect(noOffer).not.toContain("logo");
  });
});
