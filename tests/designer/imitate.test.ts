import { describe, expect, it } from "vitest";
import { ACTIONS, DEFAULT_PLAN, actionLabel, dominantInk, readBest, retextCeilingUsd, retextTries, recolor, retextUsd, isPartKind, fitInto, layerBox, placeLayer, isWordKind, readWants, softKeyWhite, IMITATE, IMITATE_KINDS, editUsd, hasRealAlpha, inkOf, keyWhite, nearestNb3Aspect, pickBackground, planDescriptions, readPlan, replacePrompt, retextPrompt, splitUsd } from "@config/designer-imitate";
import { nb3PictureUsd } from "@config/jawad/nano-banana-3";
import { readDesign, readImageLayer } from "@/lib/designer/layers";

const layer = (kind: string, name: string, what: string) => ({ kind, name, what });

describe("«قلّد تصميم»: the plan of layers", () => {
  it("keeps 3 to 6 layers, the first one the background and only the first", () => {
    const plan = readPlan({ layers: [layer("scene", "القبة", "the dome"), layer("background", "الخلفية", "clean sky"), layer("title", "العنوان", "the title"), layer("text", "الكلام", "the lines")] });
    expect(plan).toHaveLength(4);
    expect(plan[0].kind).toBe("background");
    expect(plan.slice(1).every((l) => l.kind !== "background")).toBe(true);
    const many = readPlan({ layers: Array.from({ length: 10 }, (_, i) => layer("other", `ط${i}`, `thing ${i}`)) });
    expect(many).toHaveLength(IMITATE.maxLayers);
  });

  it("refuses a plan with fewer than 3 usable layers or junk, and the default plan stands in", () => {
    expect(readPlan({ layers: [layer("title", "العنوان", "t"), layer("text", "كلام", "x")] })).toEqual([]);
    expect(readPlan({ layers: [layer("title", "", "t"), { nonsense: 1 }, null, layer("text", "كلام", "")] })).toEqual([]);
    expect(readPlan(null)).toEqual([]);
    expect(DEFAULT_PLAN.length).toBeGreaterThanOrEqual(IMITATE.minLayers);
    expect(DEFAULT_PLAN[0].kind).toBe("background");
    expect(planDescriptions(DEFAULT_PLAN)).toHaveLength(DEFAULT_PLAN.length);
  });

  it("an unknown kind becomes «other»", () => {
    const plan = readPlan({ layers: [layer("background", "الخلفية", "bg"), layer("weird", "شي", "x"), layer("title", "العنوان", "t")] });
    expect(plan[1].kind).toBe("other");
  });

  it("every kind has buttons, and the words only change on layers that are words", () => {
    for (const k of IMITATE_KINDS) expect(ACTIONS[k].length).toBeGreaterThan(0);
    expect(ACTIONS.title).toContain("retext");
    expect(ACTIONS.people).not.toContain("retext");
    expect(ACTIONS.background).toEqual(["replace"]);
  });
});

describe("«قلّد تصميم»: which of fal's layers is the background", () => {
  it("the layer that covers the canvas, wherever fal puts it (it came back last in the first real run)", () => {
    expect(pickBackground([0.03, 0.02, 0.01, 0.06, 0.03, 1])).toBe(5);
    expect(pickBackground([1, 0.1, 0.2])).toBe(0);
    expect(pickBackground([0.2, 0.97, 0.1])).toBe(1);
  });
  it("with no layer that covers the canvas, the first stands in", () => {
    expect(pickBackground([0.3, 0.5, 0.2])).toBe(0);
    expect(pickBackground([])).toBe(0);
  });
});

describe("«قلّد تصميم»: what it costs, and the prompts", () => {
  it("the split is the layers at 2K plus thinking; a change is one picture at 2K; both never under fal's bill", () => {
    expect(splitUsd(6)).toBeGreaterThan(6 * nb3PictureUsd("2K"));
    expect(splitUsd(4)).toBeLessThan(splitUsd(6));
    expect(editUsd).toBeGreaterThan(nb3PictureUsd("2K"));
    expect(editUsd).toBeLessThan(0.2);
  });

  it("the nearest aspect follows the picture's shape", () => {
    expect(nearestNb3Aspect(1066, 1600)).toBe("2:3");
    expect(nearestNb3Aspect(1920, 1080)).toBe("16:9");
    expect(nearestNb3Aspect(1000, 1000)).toBe("1:1");
    expect(nearestNb3Aspect(5632, 704)).toBe("8:1");
  });

  it("the retext prompt carries the person's words (without stray guillemets), the replace prompt keeps the rest as it is", () => {
    expect(retextPrompt("«وليد الكعبة»")).toContain("«وليد الكعبة»");
    expect(retextPrompt("a «b» c")).not.toContain("««");
    const r = replacePrompt("replace the dome with Imam Ali's shrine", false);
    expect(r).toContain("Keep everything else exactly as it is");
    expect(replacePrompt("x", true)).toContain("transparent");
    expect(replacePrompt("x", false)).not.toContain("transparent");
  });
});

describe("«قلّد تصميم»: keying a white background out", () => {
  const px = (r: number, g: number, b: number, a = 255) => [r, g, b, a];
  it("finds real transparency, and the ink of solid pixels", () => {
    const solid = Buffer.from([...px(10, 20, 30), ...px(10, 20, 30)]);
    expect(hasRealAlpha(solid)).toBe(false);
    const soft = Buffer.from([...px(0, 0, 0, 0), ...px(0, 0, 0, 0), ...px(10, 20, 30)]);
    expect(hasRealAlpha(soft)).toBe(true);
    expect(inkOf(Buffer.from([...px(156, 105, 16), ...px(156, 105, 16), ...px(255, 255, 255, 0)]))).toEqual([156, 105, 16]);
    expect(inkOf(Buffer.alloc(0))).toEqual([0, 0, 0]);
  });

  it("white becomes transparent and the ink becomes solid, painted in the ink's colour", () => {
    const ink: [number, number, number] = [156, 105, 16];
    const rgb = Buffer.from([255, 255, 255, 156, 105, 16, 205, 180, 135]);
    const out = keyWhite(rgb, 3, ink);
    expect(out.length).toBe(12);
    expect(out[3]).toBe(0);
    expect(out[7]).toBe(255);
    expect(out[8]).toBe(156);
    expect(out[11]).toBeGreaterThan(0);
    expect(out[11]).toBeLessThan(255);
    // four channels in (RGBA) work the same
    const rgba = Buffer.from([255, 255, 255, 255, 156, 105, 16, 255]);
    expect(Array.from(keyWhite(rgba, 4, ink)).filter((_, i) => i % 4 === 3)).toEqual([0, 255]);
  });
});

describe("«قلّد تصميم»: what a design keeps of a layer", () => {
  it("a layer keeps its name, its kind and whether it is hidden; the design keeps what it imitates", () => {
    const l = readImageLayer({ kind: "image", fileId: "f1", x: 50, y: 40, w: 60, name: "العنوان", ikind: "title", hidden: true });
    expect(l).toMatchObject({ name: "العنوان", ikind: "title", hidden: true });
    const plain = readImageLayer({ kind: "image", fileId: "f1" });
    expect(plain).not.toHaveProperty("hidden");
    expect(plain).not.toHaveProperty("name");
    const d = readDesign({ id: "d1", aspect: "2:3", width: 1662, height: 2496, artwork: "a1", layers: [{ kind: "image", fileId: "f1", name: "ط" }], state: "ready", imitateOf: "ref1", splitOf: "u1" });
    expect(d?.imitateOf).toBe("ref1");
    expect(d?.layers[0]).toMatchObject({ name: "ط" });
  });
});

describe("«قلّد تصميم»: what the person wants, own pictures, and word layers", () => {
  it("the wants are kept short and plain", () => {
    expect(readWants("  غيّر   العنوان \n من زينب إلى علي ")).toBe("غيّر العنوان من زينب إلى علي");
    expect(readWants("x".repeat(900))).toHaveLength(600);
    expect(readWants(42)).toBe("");
  });

  it("«بدّلها» on a layer of words means changing a part of it; the logo and the pictures take the person's own picture", () => {
    expect(isWordKind("title") && isWordKind("text") && isWordKind("info")).toBe(true);
    expect(isWordKind("logo")).toBe(false);
    expect(actionLabel("text", "replace")).toBe("عدّل جزءًا منها");
    expect(actionLabel("scene", "replace")).toBe("بدّلها");
    expect(ACTIONS.logo).toContain("swap");
    expect(ACTIONS.people).toContain("swap");
    expect(ACTIONS.background).not.toContain("swap");
  });

  it("an own picture fits INSIDE the old box, never larger and never stretched", () => {
    // old box 1000×500 px on a 2000 px canvas (50 %); a square 400×400 picture fits the height: 500 px tall → 500 wide = 25 %
    expect(fitInto({ w: 1000, h: 500 }, 50, { w: 400, h: 400 }, 2000)).toBe(25);
    // a wide picture 1000×200 fits the width: 1000 px = 50 %
    expect(fitInto({ w: 1000, h: 500 }, 50, { w: 1000, h: 200 }, 2000)).toBe(50);
  });

  it("white is taken out softly: pure white goes, a pale tint stays", () => {
    const px = Buffer.from([255, 255, 255, 255, 255, 255, 200, 255, 10, 80, 10, 255, 255, 255, 255, 0]);
    const out = softKeyWhite(px);
    expect(out[3]).toBe(0);
    expect(out[7]).toBeGreaterThan(200);
    expect(out[11]).toBe(255);
    expect(out[15]).toBe(0);
  });
});

describe("«قلّد تصميم»: size and place by steps", () => {
  it("a step moves and scales a layer, kept inside the design", () => {
    expect(placeLayer({ x: 50, y: 40, w: 60 }, { scale: 0.9 })).toEqual({ x: 50, y: 40, w: 54 });
    expect(placeLayer({ x: 50, y: 40, w: 60 }, { dy: 1.5, dx: -1.5 })).toEqual({ x: 48.5, y: 41.5, w: 60 });
    expect(placeLayer({ x: 99, y: 1, w: 60 }, { dx: 5, dy: -5 })).toEqual({ x: 100, y: 0, w: 60 });
    expect(placeLayer({ x: 50, y: 50, w: 190 }, { scale: 2 }).w).toBe(200);
    expect(placeLayer({ x: 50, y: 50, w: 3 }, { scale: 0.5 }).w).toBe(2);
    expect(placeLayer({ x: 50, y: 50, w: 60 }, { scale: Number.NaN })).toEqual({ x: 50, y: 50, w: 60 });
  });
});

describe("«قلّد تصميم»: where a layer lands in the exported PNG", () => {
  it("centre and width in percent, height from the picture's own shape", () => {
    expect(layerBox({ x: 50, y: 25, w: 50 }, { width: 2000, height: 3000 }, { width: 800, height: 400 })).toEqual({ width: 1000, height: 500, left: 500, top: 500 });
    expect(layerBox({ x: 100, y: 0, w: 10 }, { width: 1000, height: 1000 }, { width: 100, height: 100 })).toEqual({ width: 100, height: 100, left: 950, top: -50 });
  });
});

describe("«قلّد تصميم»: frames can be edited in part, and the words keep their dots", () => {
  it("a frame layer (it carries words) gets «عدّل جزءًا منها» too", () => {
    expect(ACTIONS.frame).toContain("replace");
    expect(isPartKind("frame") && isPartKind("title") && !isPartKind("logo")).toBe(true);
    expect(actionLabel("frame", "replace")).toBe("عدّل جزءًا منها");
  });
  it("the retext prompt asks for every dot, with the final ي as the example", () => {
    const p = retextPrompt("علي");
    expect(p).toMatch(/dots/);
    expect(p).toContain("final ي has TWO dots below");
  });
});

describe("«قلّد تصميم»: the prompt that carries the calligrapher's hand over", () => {
  it("names the main word and the small raised phrase, and what to study and what never to fall back on", () => {
    const p = retextPrompt("علي\nعليه السلام");
    expect(p).toContain("main word «علي»");
    expect(p).toContain("small raised phrase, «عليه السلام»");
    expect(p).toMatch(/ONE calligrapher/);
    expect(p).toMatch(/thick-to-thin contrast/);
    expect(p).toMatch(/Do NOT use a ready-made font/);
    expect(p).toContain("final ي has TWO dots below");
  });
  it("one line only: just the word", () => {
    expect(retextPrompt("« وليد الكعبة »")).toContain("«وليد الكعبة»");
    expect(retextPrompt("x")).not.toContain("small raised phrase,");
  });
  it("writing in the old hand costs a little more than a plain edit (it thinks harder)", () => {
    expect(retextUsd).toBeGreaterThan(editUsd);
  });
});

describe("«قلّد تصميم»: the colour of the old words, and bringing something back from the original", () => {
  it("every visible pixel takes the old ink and keeps its transparency", () => {
    const out = recolor(Buffer.from([10, 200, 30, 255, 99, 99, 99, 0, 5, 5, 5, 128]), [42, 154, 154]);
    expect(Array.from(out)).toEqual([42, 154, 154, 255, 99, 99, 99, 0, 42, 154, 154, 128]);
  });
  it("the replace prompt names the original as @image2 only when it is sent, to bring something back", () => {
    expect(replacePrompt("bring back the white swirls", false, true)).toMatch(/@image2 is the ORIGINAL design/);
    expect(replacePrompt("bring back the white swirls", false, true)).toMatch(/never copy it whole/);
    expect(replacePrompt("x", false)).not.toContain("@image2");
  });
});

describe("«قلّد تصميم»: the original colour, and several tries for a title", () => {
  it("the ink is the strongly coloured pixels of the original, not the pale or white around them", () => {
    const teal = [49, 148, 151, 255];
    const white = [255, 255, 255, 255];
    const buf = Buffer.from(Array.from({ length: 300 }, () => teal).concat(Array.from({ length: 900 }, () => white)).flat());
    expect(dominantInk(buf)).toEqual([49, 148, 151]);
    expect(dominantInk(Buffer.from(Array.from({ length: 300 }, () => white).flat()))).toBeNull();
    expect(dominantInk(Buffer.from([49, 148, 151, 255]))).toBeNull();
  });
  it("only a title is written in several tries; the judge's answer is read safely", () => {
    expect(retextTries("title")).toBe(3);
    expect(retextTries("text")).toBe(1);
    expect(readBest({ best: 2 }, 3)).toBe(1);
    expect(readBest({ best: 9 }, 3)).toBe(0);
    expect(readBest({ best: "x" }, 3)).toBe(0);
    expect(readBest(null, 3)).toBe(0);
  });
  it("three tries and the judge cost more than one, and always more than the pictures alone", () => {
    expect(retextCeilingUsd(3)).toBeGreaterThan(retextCeilingUsd(1));
    expect(retextCeilingUsd(1)).toBeGreaterThanOrEqual(retextUsd);
  });
});

describe("«قلّد تصميم»: a title written elsewhere (the studio) can be put in by «ضع صورتي»", () => {
  it("every layer of words takes the person's own picture too", () => {
    expect(ACTIONS.title).toContain("swap");
    expect(ACTIONS.text).toContain("swap");
    expect(ACTIONS.info).toContain("swap");
  });
});
