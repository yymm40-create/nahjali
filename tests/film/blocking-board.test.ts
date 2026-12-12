import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blockingKey, blockingLegend, blockingPlace, blockingPrompt, blockingRefNote, isBlockingKey, legendLine } from "@/lib/film/blocking";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("«📐 صورة التموضع» beside a place's sheet", () => {
  it("sits beside its place, and every character gets a letter", () => {
    expect(blockingKey("ENV-01")).toBe("ENV-01:B");
    expect(isBlockingKey("ENV-01:B") && !isBlockingKey("ENV-01") && !isBlockingKey("CHR-01:P")).toBe(true);
    expect(blockingPlace("ENV-02:B")).toBe("ENV-02");
    const legend = blockingLegend([{ id: "CHR-01", name: "الإمام" }, { id: "CHR-02", name: "جعفر" }]);
    expect(legend.map((l) => l.mark)).toEqual(["A", "B"]);
    expect(legendLine(legend)).toBe("A = CHR-01 (الإمام) · B = CHR-02 (جعفر)");
  });
  it("draws the place simplified with shapes, arrows and cameras — no faces, no Arabic in the picture", () => {
    const p = blockingPrompt({ id: "ENV-01", name: "شوارع سامراء" }, blockingLegend([{ id: "CHR-01", name: "x" }]), "INT. STREET — the bier moves north.");
    expect(p).toContain("BLOCKING BOARD");
    expect(p).toContain("A = CHR-01");
    expect(p).toContain("CAM 1");
    expect(p).toContain("No faces");
    expect(p).toContain("no Arabic");
    expect(p).toContain("the bier moves north");
    expect(blockingRefNote(blockingLegend([{ id: "CHR-01", name: "x" }]))).toContain("للتموضع والكاميرا فقط");
  });
  it("is optional on the place's card, stands by itself when drawn, and goes to the director with its use", () => {
    const sheets = read("src/lib/film/sheets.ts");
    const action = sheets.slice(sheets.indexOf('case "blocking"'), sheets.indexOf('case "set_test_ref"'));
    expect(action).toContain('m.kind === "environment"');
    expect(action).toContain('update({ status: "rejected" })');
    expect(action).toContain("refs: [place]");
    expect(sheets).toContain('status: blocking ? "approved" : "generated"');
    expect(sheets).toContain("...blockingRegister(images)");
    expect(read("src/lib/film/director.ts")).toContain("blockingRefNote(");
    const cards = read("src/app/film/[id]/sheets/SheetCards.tsx");
    expect(cards).toContain('send({ action: "blocking", sheetId: id, on: e.target.checked })');
    expect(cards).toContain("📐 صورة التموضع (اختيارية)");
  });
});
