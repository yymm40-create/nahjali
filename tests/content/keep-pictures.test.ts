import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isNewPicture, saidNoRepaint } from "@/lib/content/picture-ask";

// إيمان, 2 Dec 2026: she changed one slide's words and asked to add her logo («لا تعيد رسم أي صورة، الصور الست معتمدة»):
// the robot wrote «Approved image kept unchanged; no text.» in the slide's picture, the site read it as a new brief,
// painted all the pictures again with only the new logo to look at, and the character changed.
describe("a fix keeps the approved pictures unless a new one is asked for", () => {
  const before = "A friendly cartoon woman in a blue abaya holding a coffee cup, soft office, calm empty area on top.";

  it("a filler the robot wrote is not a new picture", () => {
    for (const t of ["Approved image kept unchanged; no text.", "Approved image kept unchanged; no text. Calm area left for the title.", "unchanged", "Keep the same approved image.", "No new picture, as is.", "The existing image stays unchanged."]) {
      expect(isNewPicture(t, before, "عدّل نص الشريحة ٣"), t).toBe(false);
    }
  });
  it("an empty picture, or the picture it already has, is not a new one", () => {
    expect(isNewPicture("", before)).toBe(false);
    expect(isNewPicture("   ", before)).toBe(false);
    expect(isNewPicture(undefined, before)).toBe(false);
    expect(isNewPicture(before, before)).toBe(false);
    expect(isNewPicture(`  ${before} `, before)).toBe(false);
  });
  it("a real new brief is a new picture", () => {
    expect(isNewPicture("A friendly cartoon woman in a green abaya waving, bright garden, calm empty area at the bottom.", before, "غيّر صورة الشريحة ٢")).toBe(true);
    // a short real brief that happens to say «same»
    expect(isNewPicture("Same woman, now holding a laptop at a desk.", before, "خلها تمسك لابتوب")).toBe(true);
  });
  it("«لا تعيد رسم أي صورة» wins over whatever the robot wrote", () => {
    const said = "لا تعيد رسم أي صورة نهائياً، الصور الست معتمدة، بس عدّل نص الشريحة ٣ وأضف الشعار";
    expect(saidNoRepaint(said)).toBe(true);
    expect(isNewPicture("A woman in a red dress, new scene.", before, said)).toBe(false);
  });
  it("an exception in the same message is not a blanket no", () => {
    const said = "لا تعيد رسم الصور إلا الشريحة ٣";
    expect(saidNoRepaint(said)).toBe(false);
    expect(isNewPicture("A woman in a red dress, new scene.", before, said)).toBe(true);
  });
  it("plain edits and asks for a picture are not «no repaint»", () => {
    for (const t of ["عدّل نص الشريحة ٣", "أضف الشعار", "غيّر الصورة في الشريحة ٢", "عيد رسم الشريحة ٤"]) expect(saidNoRepaint(t), t).toBe(false);
    expect(saidNoRepaint("don't redraw the pictures")).toBe(true);
    expect(saidNoRepaint("بدون إعادة رسم")).toBe(true);
  });
});

describe("the content maker reads a fix's pictures through that rule", () => {
  const chat = readFileSync("src/lib/content/chat.ts", "utf8");
  const produce = readFileSync("src/lib/content/produce.ts", "utf8");

  it("the second chat, the motion carousel, the pictures stage and the chat patch all use it", () => {
    expect(chat).toContain('import { isNewPicture } from "./picture-ask"');
    expect(chat).toContain("isNewPicture(sl.picture, before, said)");
    expect(chat).toContain("!isNewPicture(x.picture, sl0.picture ?? \"\", said)");
    expect(produce).toContain("isNewPicture(s.picture, before, said)");
    // the old test (any different text = a new picture) is gone
    expect(chat).not.toContain("sl.picture.trim() !== before) continue");
  });
  it("a fix that repaints nothing keeps the carousel's own references behind the new ones", () => {
    expect(chat).toMatch(/every\(\(x\) => pending!\.arts\?\.\[String\(x\.n\)\]\)\) \{\s*const merged = \[\.\.\.new Set\(\[\.\.\.\(pending\.refs \?\? \[\]\), \.\.\.before/);
  });
  it("the robot is told to leave «picture» empty in a fix, and never to write «kept unchanged»", () => {
    expect(chat).toContain("وحقل picture فارغ دائمًا");
    expect(chat).toContain("Approved image kept unchanged");
  });
});
