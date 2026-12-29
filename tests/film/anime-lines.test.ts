import { describe, expect, it } from "vitest";
import { TRACK_COLORS } from "@/lib/editor/model";
import { animeLines, dialogueLines, LINE_KEY, lineKey, SPEAKER_COLORS, speakerColors, withLine } from "@/lib/film/anime-lines";
import { emptyAnimeState, normalizeScene } from "@config/film-anime-studio";

// «ستوديو الأنمي»: a scene's dialogue read into its spoken lines.

const read = (text: string, names?: string[]) => dialogueLines(text, names).map((d) => `${d.speaker}${d.feeling ? ` (${d.feeling})` : ""}: ${d.line}`);

describe("a scene's dialogue", () => {
  it("«الاسم: الجملة» a line, with dashes, times, quotes and notes", () => {
    expect(read("محمود: تعال هنا!\n- سعد (يهمس): «لا أستطيع»\n[00:04] الحارس: (بغضب) من هناك؟\n\n* أم سعد：يا ولدي")).toEqual(["محمود: تعال هنا!", "سعد (يهمس): لا أستطيع", "الحارس (بغضب): من هناك؟", "أم سعد: يا ولدي"]);
  });
  it("a row with no name goes on with who spoke before; before anyone, it is the narrator's", () => {
    expect(read("في ليلة باردة…\nمحمود: اسمع.\nهناك صوت.")).toEqual(["الراوي: في ليلة باردة…", "محمود: اسمع.", "محمود: هناك صوت."]);
  });
  it("a screenplay's way: the name on its own row", () => {
    expect(read("محمود\nتعال هنا\nسعد\nحاضر", ["محمود", "سعد"])).toEqual(["محمود: تعال هنا", "سعد: حاضر"]);
  });
  it("a sentence with a colon in it is no speaker", () => {
    expect(read("محمود: قال لي، وهو يضحك: لا تخف")).toEqual(["محمود: قال لي، وهو يضحك: لا تخف"]);
    expect(read("")).toEqual([]);
    expect(read("…")).toEqual([]);
  });
  it("one line's words change, the rest stays as written", () => {
    const text = "محمود (يصرخ): تعال هنا!\n\nسعد: حاضر";
    expect(withLine(text, 0, "أسرِع!")).toBe("محمود (يصرخ): أسرِع!\n\nسعد: حاضر");
    expect(withLine(text, 1, "قادم")).toBe("محمود (يصرخ): تعال هنا!\n\nسعد: قادم");
    expect(withLine(text, 2, "x")).toBeNull();
  });
});

it("each line has its key, its scene and its speaker's colour (one «حيدرة كت» knows)", () => {
  const scene = (id: string, dialogue: string) => normalizeScene({ id, episode: "EP1", title: id, dialogue }, emptyAnimeState().builder)!;
  const lines = animeLines({ elements: [], scenes: [scene("EP1-SC01", "محمود: تعال\nسعد: لا"), scene("EP1-SC02", "محمود: هيا")] });
  expect(lines.map((l) => l.key)).toEqual(["EP1-SC01:0", "EP1-SC01:1", "EP1-SC02:0"]);
  const colors = speakerColors(lines);
  expect(Object.keys(colors)).toEqual(["محمود", "سعد"]);
  expect(colors["محمود"]).not.toBe(colors["سعد"]);
  for (const c of SPEAKER_COLORS) expect(TRACK_COLORS).toContain(c);
  // a scene split in two keeps a letter after its number
  expect(LINE_KEY.exec(lineKey("EP1-SC04B", 12))?.slice(1)).toEqual(["EP1-SC04B", "12"]);
  expect(LINE_KEY.test("GEN-01:2")).toBe(false);
});
