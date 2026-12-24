import { beforeEach, describe, expect, it, vi } from "vitest";

// What a visitor wrote inside Instagram's own browser, opened again in the phone's: kept a few hours, read only by its
// long random name. The bucket is a map in memory.
const files = vi.hoisted(() => new Map<string, string>());
vi.mock("@/lib/jawad/student/db", () => ({
  putFile: async (path: string, text: string) => void files.set(path, text),
  getFile: async (path: string) => {
    if (!files.has(path)) throw new Error("not found");
    return Buffer.from(files.get(path)!);
  },
}));

const { DRAFT_COOKIE, DRAFT_MS, keepDraft, readDraft } = await import("@/lib/film/anime-draft");
const { GET } = await import("@/app/jawad-ai/anime/resume/route");

beforeEach(() => files.clear());

describe("the idea on its way to the phone's browser", () => {
  it("comes back as it was, for three hours only, under the guests' daily sweep", async () => {
    const now = Date.UTC(2026, 11, 24, 12);
    const token = await keepDraft({ idea: "فارس يحمي قريته", ratio: "9:16" }, now);
    expect([...files.keys()][0]).toBe(`guest/2026-12-24/anime-${token}.json`);
    expect(await readDraft(token, now + DRAFT_MS - 1)).toEqual({ idea: "فارس يحمي قريته", ratio: "9:16" });
    expect(await readDraft(token, now + DRAFT_MS)).toBeNull();
  });
  it("opens nothing else in the bucket", async () => {
    files.set("guest/2026-12-24/x.json", JSON.stringify({ at: Date.now(), draft: { idea: "سر" } }));
    for (const bad of [null, "", "../../x", "guest/2026-12-24/x", "20261224zz"]) expect(await readDraft(bad)).toBeNull();
  });
  it("refuses an empty or a huge one", async () => {
    await expect(keepDraft({ idea: "  " })).rejects.toThrow("اكتب");
    await expect(keepDraft(null)).rejects.toThrow("اكتب");
    await expect(keepDraft({ idea: "ا".repeat(50_000) })).rejects.toThrow("اكتب");
    expect(files.size).toBe(0);
  });
  it("the link opens the studio itself, keeps where they came from, and hides the token in a cookie", () => {
    const res = GET(new Request("https://x.com/jawad-ai/anime/resume?d=abc&utm_source=instagram&utm_campaign=anime_studio_reel&next=https://evil.com"));
    const to = res.headers.get("location")!;
    expect(to.startsWith("/jawad-ai/anime?")).toBe(true);
    expect(to).toContain("utm_campaign=anime_studio_reel");
    expect(to).not.toMatch(/abc|evil/);
    expect(res.headers.get("set-cookie")).toMatch(new RegExp(`${DRAFT_COOKIE}=abc.*HttpOnly`, "i"));
  });
});
