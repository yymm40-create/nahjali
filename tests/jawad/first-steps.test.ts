import { describe, expect, it } from "vitest";
import { FIRST_STEPS, firstStepLinks } from "@config/jawad/first-steps";

describe("«ابدأ من هنا»: three ready starts for an account that has made nothing", () => {
  it("has the three things people asked for, each with a written idea", () => {
    expect(FIRST_STEPS.map((s) => s.id)).toEqual(["kids", "occasion", "scene"]);
    for (const s of FIRST_STEPS) {
      expect(s.idea.length).toBeGreaterThan(40);
      expect(s.idea.length).toBeLessThanOrEqual(500);
      expect(`${s.title} ${s.line} ${s.idea}`).not.toContain("وايد");
    }
  });

  it("opens the picture studio with the idea written, on the free first picture while it is there", () => {
    const free = firstStepLinks("/jawad-ai/images", true);
    expect(free).toHaveLength(3);
    for (const l of free) {
      const u = new URL(l.href, "https://x.test");
      expect(u.pathname).toBe("/jawad-ai/images");
      expect(u.searchParams.get("welcomeFree")).toBe("1");
      expect(u.searchParams.get("from")).toBe("first");
      expect(u.searchParams.get("idea")).toBe(l.idea);
      expect(l.free).toBe(true);
    }
    const paid = firstStepLinks("/jawad-ai/images", false);
    expect(paid.every((l) => !l.href.includes("welcomeFree") && !l.free)).toBe(true);
  });

  it("shows nothing when there is no picture studio to open", () => {
    expect(firstStepLinks(null, true)).toEqual([]);
    expect(firstStepLinks(undefined, false)).toEqual([]);
  });
});
