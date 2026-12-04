import { describe, expect, it } from "vitest";
import { sheetNameFromBody } from "@/lib/film/sheet-name";
import { mapItemFromPrompt } from "@/lib/film/sheets";

const v = (ref_key: string, body: string) => ({ kind: "sheet_prompt" as const, ref_key, body });

describe("a sheet added after the map was approved", () => {
  it("becomes a map item named from its description", () => {
    const item = mapItemFromPrompt("CHR-04", [v("CHR-04", "## CHR-04 · الجدة أم علي\nوصف…")]);
    expect(item).toEqual({ id: "CHR-04", kind: "character", name: "الجدة أم علي", coverage: "" });
  });
  it("is a place when its ID is not a character", () => {
    expect(mapItemFromPrompt("ENV-03", [v("ENV-03", "**سوق القرية**")])?.kind).toBe("environment");
  });
  it("is nothing without a sheet, for the master, or for a bad ID", () => {
    expect(mapItemFromPrompt("CHR-09", [v("CHR-04", "x")])).toBeNull();
    expect(mapItemFromPrompt("STY-00", [v("STY-00", "ستايل")])).toBeNull();
    expect(mapItemFromPrompt("?", [v("?", "x")])).toBeNull();
  });
  it("falls back to its ID when the description has no words", () => {
    expect(mapItemFromPrompt("LOC-02", [v("LOC-02", "## LOC-02")])?.name).toBe("LOC-02");
    expect(sheetNameFromBody("")).toBe("");
  });
});
