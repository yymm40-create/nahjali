import { describe, expect, it, vi } from "vitest";
import { cleanIdea, GUEST_TRY } from "@config/jawad/guest-try";
import { MAKE_BASE, studioIdeaHref, USE_CASE_GROUPS, USE_CASES } from "@config/jawad/use-cases";
import { PAGE_NAMES, visitPath } from "@config/stats";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => ({ select: () => ({ eq: async () => ({ data: [], error: null }) }) }) }) }));
const { default: sitemap } = await import("@/app/sitemap");

/** every word of a page, whatever part it is in */
const words = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(words) : []);

describe("«وش تقدر تصنع»: the pages of what people come to make", () => {
  it("are twelve, each with its own Latin address and a group on the list", () => {
    expect(USE_CASES).toHaveLength(12);
    expect(new Set(USE_CASES.map((u) => u.slug)).size).toBe(12);
    for (const u of USE_CASES) expect(u.slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
    for (const g of USE_CASE_GROUPS) expect(USE_CASES.some((u) => u.group === g.id), g.id).toBe(true);
    expect(USE_CASES.every((u) => USE_CASE_GROUPS.some((g) => g.id === u.group))).toBe(true);
  });

  it.each(USE_CASES.map((u) => [u.slug, u] as const))("%s has all its parts", (_, u) => {
    expect(words(u).every((w) => w.trim().length > 0)).toBe(true);
    expect(u.ideas).toHaveLength(3);
    expect(u.steps).toHaveLength(3);
    expect(u.tips).toHaveLength(4);
    expect([3, 4]).toContain(u.faq.length);
    expect([2, 3]).toContain(u.related.length);
    expect(u.next.length).toBeGreaterThan(0);
    // a search result cuts a longer one
    expect(u.title.length).toBeLessThanOrEqual(60);
    expect(u.description.length).toBeLessThanOrEqual(160);
  });

  it("have ideas the try box takes whole, without writing in the picture", () => {
    for (const u of USE_CASES)
      for (const { text } of u.ideas) {
        expect(cleanIdea(text), u.slug).toBe(text);
        expect([...text].length).toBeLessThanOrEqual(GUEST_TRY.chars);
        expect(text).toContain("بدون أي كتابة");
        // the studio reads the same words from its address
        expect(new URL(studioIdeaHref(text), "https://x.test").searchParams.get("idea")).toBe(text);
      }
  });

  it("never start a paid picture by a press on an idea", () => {
    expect(studioIdeaHref("فكرة")).not.toContain("welcomeFree");
  });

  it("lead to each other: every related page exists and is another one", () => {
    const slugs = USE_CASES.map((u) => u.slug);
    for (const u of USE_CASES)
      for (const r of u.related) {
        expect(slugs).toContain(r);
        expect(r).not.toBe(u.slug);
      }
  });

  it("are written by hand: no answer, tip or step is repeated from another page", () => {
    const all = USE_CASES.flatMap((u) => [u.intro, ...u.ideas.map((x) => x.text), ...u.steps.map((x) => x.text), ...u.tips.map((x) => x.text), ...u.faq.map((x) => x.a)]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("use the site's words: «واجد», and no currency word", () => {
    for (const w of words(USE_CASES)) expect(w).not.toMatch(/وايد|ريال|ر\.س/);
  });

  it("are in the sitemap, and the owner reads their names in the statistics", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    for (const p of [MAKE_BASE, ...USE_CASES.map((u) => `${MAKE_BASE}/${u.slug}`)]) {
      expect(urls).toContain(`https://www.aljawadai.app${p}`);
      expect(PAGE_NAMES[visitPath(p)!]).toBeTruthy();
    }
  });
});
