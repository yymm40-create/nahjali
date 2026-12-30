import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TOUR_PATHS, TOUR_TRY, tourProgress, tourWaitsAt } from "@config/jawad/tour";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("«الجولة التعريفية»", () => {
  it("teaches the two paths, with a picture for every step", () => {
    expect(TOUR_PATHS.map((p) => p.id)).toEqual(["studio", "film"]);
    expect(TOUR_PATHS[1].steps).toHaveLength(7);
    for (const st of TOUR_PATHS.flatMap((p) => p.steps)) expect(() => readFileSync(new URL(`../../public${st.image}`, import.meta.url))).not.toThrow();
    expect(TOUR_TRY.examples.length).toBeGreaterThanOrEqual(3);
  });
  it("the ring fills only when the chosen path is done", () => {
    expect(tourProgress([], null)).toBe(0);
    const all = ["welcome", "ask", "try", "path", ...TOUR_PATHS[1].steps.map((s) => s.id)];
    expect(tourProgress(all, "film")).toBe(1);
    expect(tourProgress(all, "studio")).toBeLessThan(1);
  });
  it("the free image is once per account and given back when it fails; the ring is in the header", () => {
    const route = read("src/app/api/jawad/tour/try/route.ts");
    expect(route).toContain("tour-try:");
    expect(route).toContain('resolution: "std"');
    expect(route).toContain(".delete()");
    expect(read("src/components/jawad/JawadHeader.tsx")).toContain("<Tour userId={user.id} />");
  });
});

describe("where the tour opens by itself", () => {
  const at = (path: string) => tourWaitsAt(`https://www.aljawadai.app${path}`);
  it("never covers what a new account came to do, nor on its way back to it from the sign-up pages", () => {
    const link = `/jawad-ai/course/friend/${"0a".repeat(28)}`;
    for (const p of ["/jawad-ai/student", "/jawad-ai/anime", "/jawad-ai/course", "/jawad-ai/course/a2355069-939d-49d7-b7d3-b465bc801337?buy=recorded&two=1", link, "/jawad-ai/checkout?t=x.y", "/jawad-ai/learn"]) {
      expect(at(p), p).toBe(true);
      const account = `/jawad-ai/account?first=1&next=${encodeURIComponent(p)}`;
      expect(at(account), account).toBe(true);
      expect(at(`/jawad-ai/username?next=${encodeURIComponent(account)}`), "username → account → the page").toBe(true);
    }
  });
  it("opens on the other pages as before", () => {
    for (const p of ["/jawad-ai", "/jawad-ai/studio", "/jawad-ai/film", "/jawad-ai/content", "/jawad-ai/account?first=1&next=%2Fjawad-ai"]) expect(at(p), p).toBe(false);
  });
});
