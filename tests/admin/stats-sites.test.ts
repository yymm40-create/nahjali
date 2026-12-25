import { describe, expect, it } from "vitest";
import { siteOfPath, splitSites } from "@/lib/stats-sites";

const v = (visitor: string, path: string, user_id: string | null = null) => ({ visitor, path, user_id });

describe("الجواد and لأجل المهدي counted apart", () => {
  it("a path is «لأجل المهدي» only under /mahdi", () => {
    expect(siteOfPath("/mahdi")).toBe("mahdi");
    expect(siteOfPath("/mahdi/months/rajab")).toBe("mahdi");
    expect(siteOfPath("/mahdidoc")).toBe("jawad");
    expect(siteOfPath("/jawad-ai/login")).toBe("jawad");
    expect(siteOfPath("/")).toBe("jawad");
  });

  it("counts visitors, views, sign-in pages and new accounts for each site", () => {
    const s = splitSites(
      [
        v("a", "/jawad-ai"),
        v("a", "/jawad-ai/login"),
        v("b", "/jawad-ai/login"),
        v("b", "/jawad-ai/images", "u-b"),
        v("c", "/mahdi/signup"),
        v("c", "/mahdi", "u-c"),
        v("d", "/mahdi/reading", "u-d"),
        v("d", "/jawad-ai/film", "u-d"),
      ],
      ["u-b", "u-c", "u-x"],
    );
    expect(s.jawad).toEqual({ visitors: 3, signed: 2, views: 5, newUsers: 1, loginVisitors: 2 });
    expect(s.mahdi).toEqual({ visitors: 2, signed: 2, views: 3, newUsers: 1, loginVisitors: 1 });
    expect(s.both).toBe(1);
    expect(s.newUnknown).toBe(1);
  });
});
