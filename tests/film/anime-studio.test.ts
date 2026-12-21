import { describe, expect, it } from "vitest";
import { ANIME_STYLE_IDS, isAnimeProject, isAnimeStyle, normalizeAnimePlan } from "@config/film-anime";
import { findStyle } from "@config/film-styles";
import { continuityIssues, generationOrder } from "@config/film-continuity";
import { lookLine, readLookPick } from "@config/film-look-chips";
import { DIRECTOR_SCHEMA } from "@config/film-prompts/director";
import { SHEET_MAKER_PROMPT } from "@config/film-prompts/sheet-maker";
import { normalizeJourneyIntake } from "@/lib/film/intake";
import { DEFAULT_SECTIONS, sectionPath } from "@config/jawad/sections";

describe("«ستوديو الأنمي»", () => {
  it("has only the basic anime styles, all real", () => {
    expect(ANIME_STYLE_IDS.length).toBe(11);
    for (const id of ANIME_STYLE_IDS) expect(findStyle(id)).toBeTruthy();
    for (const id of ANIME_STYLE_IDS.slice(0, 8)) expect(findStyle(id)?.family).toBe("anime");
    // the football styles and the team's own
    expect(isAnimeStyle("football-drift") && isAnimeStyle("football-anime") && isAnimeStyle("nahj-ali")).toBe(true);
    expect(isAnimeStyle("ghibli")).toBe(true);
    expect(isAnimeStyle("auteur")).toBe(false);
    expect(isAnimeStyle("stylistic-drift")).toBe(false);
  });

  it("is marked by the intake and kept through it", () => {
    expect(isAnimeProject({ intake: { anime: { on: true } } })).toBe(true);
    expect(isAnimeProject({ intake: {} })).toBe(false);
    expect(normalizeAnimePlan({ on: "yes" })).toBeNull();
    expect(normalizeJourneyIntake({ title: "x", anime: { on: true } }).anime).toEqual({ on: true });
    expect(normalizeJourneyIntake({ title: "x" }).anime).toBeUndefined();
  });

  it("is its own section at /jawad-ai/anime", () => {
    const s = DEFAULT_SECTIONS.find((x) => x.implementation === "anime")!;
    expect(s.enabled).toBe(true);
    expect(sectionPath(s)).toBe("/jawad-ai/anime");
  });
});

describe("start and end of every shot", () => {
  const map = [
    { id: "GEN-01", state_in: "a", state_out: "b", after: "" },
    { id: "GEN-02", state_in: "x", state_out: "y", after: "" },
    { id: "GEN-03", state_in: "b", state_out: "c", after: "GEN-01" },
  ];
  it("orders a continuation right after what it continues", () => {
    expect(generationOrder(map)).toEqual(["GEN-01", "GEN-02", "GEN-03"]);
    expect(generationOrder([{ id: "A", after: "B" }, { id: "B" }])).toEqual(["B", "A"]);
    expect(continuityIssues(map)).toEqual([]);
  });
  it("flags missing links, missing states and loops", () => {
    expect(continuityIssues([{ id: "A", after: "Z" }])[0].text).toContain("مو موجود");
    expect(continuityIssues([{ id: "A", state_out: "" }, { id: "B", state_in: "", after: "A" }]).length).toBe(2);
    expect(continuityIssues([{ id: "A", after: "B", state_in: "1", state_out: "1" }, { id: "B", after: "A", state_in: "1", state_out: "1" }]).some((x) => x.text.includes("حلقة"))).toBe(true);
    expect(generationOrder([{ id: "A", after: "B" }, { id: "B", after: "A" }]).sort()).toEqual(["A", "B"]);
  });
  it("is asked of the director in the map's schema", () => {
    const item = DIRECTOR_SCHEMA.properties.generation_map.items;
    expect(item.required).toEqual(expect.arrayContaining(["state_in", "state_out", "after"]));
  });
});

describe("ready look buttons and key props", () => {
  it("adds one English line for the picks, nothing without them", () => {
    expect(lookLine({})).toBe("");
    const pick = readLookPick({ mood: "epic", palette: "neon", pace: "nope", other: "x" });
    expect(pick).toEqual({ mood: "epic", palette: "neon" });
    expect(lookLine(pick)).toContain("epic, grand and heroic mood; night neon palette");
  });
  it("the sheet maker makes key prop sheets", () => {
    expect(SHEET_MAKER_PROMPT).toContain("[PRP-01]");
    expect(SHEET_MAKER_PROMPT).toContain("PROP SHEET STANDARD");
    expect(SHEET_MAKER_PROMPT).not.toContain("Do not create separate prop sheets");
  });
});

describe("the football styles' pictures", () => {
  it("show a ball with anime impact effects", async () => {
    const { stylePicturePrompt } = await import("@config/film-styles");
    for (const id of ["football-drift", "football-anime"]) {
      const p = stylePicturePrompt(id);
      expect(p).toContain("strikes the ball");
      expect(p).toContain("impact-frame effects");
    }
    expect(stylePicturePrompt("ghibli")).not.toContain("strikes the ball");
  });
});

describe("«الوجه نور بدون ملامح»", () => {
  it("drops the eye strip and draws the face as light", async () => {
    const { elementPrompt } = await import("@config/film-anime-studio");
    const eyes = elementPrompt({ kind: "character", look: "a knight", styleText: "anime" });
    const light = elementPrompt({ kind: "character", look: "a knight", faceLight: true, styleText: "anime" });
    expect(eyes).toContain("EYE STRIP");
    expect(light).not.toContain("EYE STRIP");
    expect(light).toContain("soft white glowing light");
  });
});

describe("«تلقائي» length at the studio's door", () => {
  it("grows with the idea, from 10 to 30 seconds in steps of 5", async () => {
    const { autoSeconds } = await import("@config/film-anime-studio");
    expect(autoSeconds("ولد يلعب كورة")).toBe(10);
    expect(autoSeconds(Array(40).fill("كلمة").join(" "))).toBe(25);
    expect(autoSeconds(Array(300).fill("كلمة").join(" "))).toBe(30);
  });
});
