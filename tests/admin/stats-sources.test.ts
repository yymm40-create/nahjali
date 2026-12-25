import { describe, expect, it } from "vitest";
import { noteVisit, readSourceCookie, sourceId, sourceName, sumSources } from "@config/stats-sources";

describe("«من وين جاو»: the door each visitor came through", () => {
  it("names the door from the first touch", () => {
    expect(sourceId(null)).toBe("direct");
    expect(sourceId({ ref: "l.instagram.com" })).toBe("instagram");
    expect(sourceId({ utm_source: "ig", utm_medium: "social" })).toBe("instagram");
    expect(sourceId({ utm_source: "meta", utm_medium: "paid", utm_campaign: "prices_reel_week1" })).toBe("facebook:ad");
    expect(sourceId({ fbclid: "abc" })).toBe("facebook:ad");
    expect(sourceId({ ref: "google.com" })).toBe("google");
    expect(sourceId({ ref: "youtu.be" })).toBe("youtube");
    expect(sourceId({ ref: "chatgpt.com" })).toBe("chatgpt");
    expect(sourceId({ ref: "ali_design" })).toBe("invite");
    expect(sourceId({ ref: "some-blog.example" })).toBe("some-blog.example");
    expect(sourceName("facebook:ad")).toBe("فيسبوك (إعلان مدفوع)");
    expect(sourceName("some-blog.example")).toBe("some-blog.example");
  });

  it("reads the browser's cookie, encoded or plain, and nothing else", () => {
    expect(readSourceCookie(encodeURIComponent(JSON.stringify({ utm_source: "instagram", landing: "/jawad-ai" })))).toEqual({ utm_source: "instagram", landing: "/jawad-ai" });
    expect(readSourceCookie('{"ref":"google.com"}')).toEqual({ ref: "google.com" });
    expect(readSourceCookie("not json")).toBeNull();
    expect(readSourceCookie(undefined)).toBeNull();
    expect(readSourceCookie("[1]")).toBeNull();
  });

  it("counts a visitor once a day and a new account once", () => {
    const a = noteVisit(null, "visitor-1", "instagram")!;
    expect(a.by.instagram).toEqual({ v: 1, n: 0 });
    expect(noteVisit(a, "visitor-1", "instagram")).toBeNull();
    const b = noteVisit(a, "visitor-1", "instagram", "user-1")!;
    expect(b.by.instagram).toEqual({ v: 1, n: 1 });
    expect(noteVisit(b, "visitor-1", "instagram", "user-1")).toBeNull();
    const c = noteVisit(b, "visitor-2", "google")!;
    expect(c.by.google).toEqual({ v: 1, n: 0 });
    expect(c.rev).toBe(3);
    expect(a.seen).toEqual(["visitor-1"]);
  });

  it("adds the days and the paid orders into one table, the busiest door first", () => {
    const d1 = noteVisit(noteVisit(null, "v1", "instagram", "u1"), "v2", "instagram")!;
    const d2 = noteVisit(null, "v3", "google")!;
    const rows = sumSources([d1, d2], [{ source: { utm_source: "instagram" }, sar: 50 }, { source: null, sar: 10 }]);
    expect(rows.map((r) => [r.id, r.visitors, r.accounts, r.paid, r.sar])).toEqual([
      ["instagram", 2, 1, 1, 50],
      ["google", 1, 0, 0, 0],
      ["direct", 0, 0, 1, 10],
    ]);
  });
});
