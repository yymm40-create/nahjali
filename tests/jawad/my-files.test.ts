import { describe, expect, it } from "vitest";
import { onePerFile } from "@/lib/jawad/server/uploads";

const f = (id: string, file_name: string, bytes: number | null = 10, mime = "image/jpeg") => ({ id, file_name, bytes, mime });

describe("«ملفاتي»", () => {
  it("shows a file put up more than once a single time, its newest copy", () => {
    expect(onePerFile([f("3", "a.jpg"), f("2", "b.jpg"), f("1", "a.jpg")]).map((x) => x.id)).toEqual(["3", "2"]);
  });
  it("keeps files that only share a name, and files without one", () => {
    expect(onePerFile([f("1", "a.jpg", 10), f("2", "a.jpg", 11), f("3", ""), f("4", "")])).toHaveLength(4);
  });
});
