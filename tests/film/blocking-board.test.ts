import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blockingKey, blockingLegend, blockingPlace, blockingPrompt, blockingRefNote, boardPromptNote, isBlockingKey, isGenBoard, legendLine } from "@/lib/film/blocking";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("«📐 صورة التموضع» beside a place's sheet", () => {
  it("sits beside its place, and every character gets a letter", () => {
    expect(blockingKey("ENV-01")).toBe("ENV-01:B");
    expect(isBlockingKey("ENV-01:B") && !isBlockingKey("ENV-01") && !isBlockingKey("CHR-01:P")).toBe(true);
    expect(blockingPlace("ENV-02:B")).toBe("ENV-02");
    const legend = blockingLegend([{ id: "CHR-01", name: "الإمام" }, { id: "CHR-02", name: "جعفر" }]);
    expect(legend.map((l) => l.mark)).toEqual(["A", "B"]);
    expect(legend.map((l) => l.color)).toEqual(["red", "blue"]);
    expect(legendLine(legend)).toBe("A = CHR-01 (الإمام) · B = CHR-02 (جعفر)");
  });
  it("ties every letter to its character's own attached sheet and colour, and draws only capsules", () => {
    const legend = blockingLegend([{ id: "CHR-01", name: "الإمام" }, { id: "CHR-02", name: "جعفر" }]);
    const p = blockingPrompt({ id: "ENV-01", name: "x" }, legend, "story", ["A", "B"]);
    expect(p).toContain("- A: a red capsule = CHR-01 «الإمام» — the character shown in attached image 2");
    expect(p).toContain("- B: a blue capsule = CHR-02 «جعفر» — the character shown in attached image 3");
    expect(p).toContain("never a human figure or a mannequin");
    // the order along the way of travel, and the person's own correction last, above everything
    expect(p).toContain("ORDER AND DIRECTION");
    const fixed = blockingPrompt({ id: "ENV-01", name: "x" }, legend, "story", ["A", "B"], "A behind the bier");
    expect(fixed.trim().endsWith("CLIENT'S CORRECTION (follow it exactly, above everything above):\nA behind the bier")).toBe(true);
    // a character with no sheet attached is still lettered, without a picture to point at
    expect(blockingPrompt({ id: "ENV-01", name: "x" }, legend, "", ["B"])).toContain("- A: a red capsule = CHR-01 «الإمام».");
  });
  it("draws the place simplified with shapes, arrows and cameras — no faces, no Arabic in the picture", () => {
    const p = blockingPrompt({ id: "ENV-01", name: "شوارع سامراء" }, blockingLegend([{ id: "CHR-01", name: "x" }]), "INT. STREET — the bier moves north.");
    expect(p).toContain("BLOCKING BOARD");
    expect(p).toContain("= CHR-01");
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
    expect(action).toContain("refs: [place, ...sheets.map((l) => approved[l.id])]");
    expect(sheets).toContain('status: blocking ? "approved" : "generated"');
    expect(sheets).toContain("...blockingRegister(images)");
    expect(read("src/lib/film/director.ts")).toContain("blockingRefNote(");
    const cards = read("src/app/film/[id]/sheets/SheetCards.tsx");
    expect(cards).toContain('send({ action: "blocking", sheetId: id, on: e.target.checked })');
    expect(cards).toContain("📐 صورة التموضع (اختيارية)");
    expect(cards).toContain('send({ action: "blocking", sheetId: id, on: true, note })');
  });
  it("lives after the director's analysis: one camera per shot, and it goes with that generation's video", () => {
    const legend = blockingLegend([{ id: "CHR-01", name: "x" }]);
    const p = blockingPrompt({ id: "GEN-01", name: "road" }, legend, "shot 1 … shot 2 …", ["A"], "", true);
    expect(p).toContain("EXACTLY the director's shots in the analysis below");
    expect(p).toContain("THE DIRECTOR'S VISUAL ANALYSIS OF THIS GENERATION");
    expect(isGenBoard("GEN-01:B") && !isGenBoard("ENV-01:B")).toBe(true);
    expect(boardPromptNote(5)).toContain("<<<image_5>>> is a staging (blocking) board");
    const dir = read("src/lib/film/director.ts");
    const action = dir.slice(dir.indexOf('case "blocking"'), dir.indexOf('case "start"'));
    expect(action).toContain("drawGenerationBoard(project, user");
    expect(action).toContain("analysis: v.body");
    expect(dir).toContain("approvedImages(await sheetAssets(project.id))[blockingKey(v.ref_key)]");
    expect(dir).toContain("if (at >= 0) refs[at] = board;");
    expect(read("src/app/film/[id]/director/DirectorWorkspace.tsx")).toContain('send({ action: "blocking", genId: gid, on: b.on');
    // no longer on the place's sheet card
    expect(read("src/app/film/[id]/sheets/SheetCards.tsx")).not.toContain("<BlockingBoard id={id} boards={blocking}");
  });
});
