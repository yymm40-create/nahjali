import { describe, expect, it } from "vitest";
import { evaluate, priceTable } from "@/lib/jawad/engine";
import { modelPromptFor, promptCount, promptSize } from "@/lib/jawad/model-prompt";
import { findStyle } from "@config/film-styles";
import { generatorById } from "@config/jawad/generators";
import { PV7_ID, pv7PromptBytes } from "@config/jawad/pixverse-v7";
import { withStyle } from "@config/jawad/style-prompt";
import { withTaste } from "@config/jawad/taste";

const pv7 = generatorById(PV7_ID)!;
const style = findStyle("football-anime")!;
const settings = { ratio: "16:9", resolution: "720p", duration: 5, audio: true } as never;

describe("the prompt the generator really reads (model-prompt.ts)", () => {
  it("is the prompt with the style added, and its parts add up to the whole", () => {
    const m = modelPromptFor(pv7, "a boy kicks the ball", [], { style });
    expect(m.text).toBe(withStyle("a boy kicks the ball", style.text, style.videoText));
    expect(m.size).toBe(pv7PromptBytes(m.text));
    expect(m.parts.map((p) => p.part)).toEqual(["prompt", "style"]);
    expect(m.parts.reduce((t, p) => t + p.size, 0)).toBe(m.size);
    expect(promptCount(pv7, m)).toBe(`${m.parts[0].size} + ستايل ${m.parts[1].size} = ${m.size} / 2048`);
  });

  it("adds the taste after the style, naming its pictures the way the model does", () => {
    const refs = [{ id: "a", kind: "image" as const, name: "boy" }, { id: "t1", kind: "image" as const, name: "taste_1" }];
    const m = modelPromptFor(pv7, "@boy runs", refs, { style, taste: { text: "Palette: red.", refIds: ["t1"] } });
    expect(m.text).toBe(withTaste(withStyle("@image1 runs", style.text, style.videoText), "Palette: red.", ["@image2"]));
    expect(m.parts.map((p) => p.part)).toEqual(["prompt", "style", "taste"]);
  });

  it("PixVerse counts bytes of the WHOLE text: a prompt under 2048 alone is refused once the style pushes it over", () => {
    const prompt = "x".repeat(1600);
    expect(promptSize(pv7, prompt)).toBeLessThan(2048);
    const alone = evaluate(pv7, { settings, prompt, instructions: "", refStyle: "none", refs: [], strict: false }, priceTable(pv7, undefined));
    expect(alone.issues.some((i) => i.field === "prompt")).toBe(false);
    const sent = modelPromptFor(pv7, prompt, [], { style });
    expect(sent.size).toBeGreaterThan(2048);
    const withIt = evaluate(pv7, { settings, prompt, instructions: "", refStyle: "none", refs: [], strict: false, sent }, priceTable(pv7, undefined));
    expect(withIt.issues.find((i) => i.field === "prompt")?.message).toContain("«ستايل»");
  });

  it("an Arabic letter is two bytes on PixVerse, one character elsewhere", () => {
    expect(promptSize(pv7, "سلام")).toBe(8);
    const chars = generatorById("openai-gpt-image-2")!;
    expect(promptSize(chars, "سلام")).toBe(4);
    expect(promptCount(chars, modelPromptFor(chars, "سلام", []))).toBe(`4 / ${chars.prompt.max}`);
  });
});
