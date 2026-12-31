import { describe, expect, it } from "vitest";
import { cleanPrefs, fraction } from "@/components/learn/player-tools";
import { continueWith, episodesText, frameScore, mergeMarks, pairEpisodes, readMark, resumeAt, titleFromFile, totalText, watchedPercent } from "@config/learn";

const eps = [1, 2, 3].map((n) => ({ id: `e${n}`, duration: 300 }));
const mark = (t: number, at: number, done = false) => ({ t, at, done });

describe("where a person stopped", () => {
  it("starts from there, but from the beginning when it was just opened or was at its end", () => {
    expect(resumeAt(mark(120, 1), 300)).toBe(120);
    expect(resumeAt(mark(3, 1), 300)).toBe(0);
    expect(resumeAt(mark(290, 1, true), 300)).toBe(0);
    expect(resumeAt(undefined, 300)).toBe(0);
  });
  it("keeps the newer mark, and never forgets a finished one", () => {
    expect(mergeMarks({ e1: mark(290, 5, true) }, { e1: mark(40, 9) })).toEqual({ e1: mark(40, 9, true) });
    expect(mergeMarks({ e1: mark(200, 9) }, { e1: mark(40, 5) }).e1.t).toBe(200);
  });
  it("refuses a mark that says nothing", () => {
    for (const bad of [null, {}, { t: "x", at: 1 }, { t: -1, at: 1 }, { t: 5 }, { t: 1e9, at: 1 }, { at: 1 }]) expect(readMark(bad)).toBeNull();
  });
  it("draws the red line", () => {
    expect(watchedPercent(mark(150, 1), 300)).toBe(50);
    expect(watchedPercent(mark(20, 1, true), 300)).toBe(100);
    expect(watchedPercent(undefined, 300)).toBe(0);
  });
});

describe("«أكمل المشاهدة»", () => {
  it("is the lesson watched last, or the next one when it was finished", () => {
    expect(continueWith(eps, {})).toBeNull();
    expect(continueWith(eps, { e1: mark(100, 1), e2: mark(50, 2) })?.id).toBe("e2");
    expect(continueWith(eps, { e1: mark(300, 1, true) })?.id).toBe("e2");
    // the last one finished with an earlier one left: that one
    expect(continueWith(eps, { e1: mark(300, 1, true), e3: mark(300, 2, true) })?.id).toBe("e2");
    expect(continueWith(eps, Object.fromEntries(eps.map((e, i) => [e.id, mark(300, i + 1, true)])))).toBeNull();
  });
});

describe("the owner's files, picked together", () => {
  const f = (name: string) => ({ name });
  it("puts the episodes in order (10 after 9) and gives each its picture by name or number", () => {
    const r = pairEpisodes(["10.mp4", "2.jpg", "2.mp4", "1 - البداية.mp4", "1.png", "10.webp"].map(f));
    expect(r.episodes.map((e) => [e.video.name, e.picture?.name])).toEqual([["1 - البداية.mp4", "1.png"], ["2.mp4", "2.jpg"], ["10.mp4", "10.webp"]]);
    expect(r.left).toEqual([]);
  });
  it("never guesses: two pictures that both fit, or none, are told apart", () => {
    const r = pairEpisodes(["intro.mp4", "1.mp4", "1a.jpg", "1b.jpg", "other.jpg"].map(f));
    expect(r.episodes.every((e) => e.picture === null)).toBe(true);
    expect(r.left).toHaveLength(3);
  });
  it("reads Arabic numbers", () => {
    expect(pairEpisodes(["حلقة ٢.mp4", "حلقة 2.jpg"].map(f)).episodes[0].picture?.name).toBe("حلقة 2.jpg");
  });
  it("names an episode after its file, without the number", () => {
    expect(titleFromFile("01 - البداية.mp4")).toBe("البداية");
    expect(titleFromFile("٣_القصة_واللقطات.mov")).toBe("القصة واللقطات");
    expect(titleFromFile("1.mp4")).toBe("1");
  });
});

describe("small things", () => {
  it("counts in Arabic", () => {
    expect([1, 2, 6, 11].map(episodesText)).toEqual(["حلقة واحدة", "حلقتين", "6 حلقات", "11 حلقة"]);
    expect([30, 300, 1500, 3900].map(totalText)).toEqual(["دقيقة", "5 دقائق", "25 دقيقة", "1 س 5 د"]);
  });
  it("likes a frame with a picture in it more than a black one", () => {
    const frame = (f: (i: number) => number) => Array.from({ length: 400 }, (_, i) => (i % 4 === 3 ? 255 : f(i >> 2)));
    expect(frameScore(frame(() => 0))).toBe(0);
    expect(frameScore(frame((i) => (i % 2 ? 200 : 60)))).toBeGreaterThan(frameScore(frame((i) => (i % 2 ? 24 : 0))));
  });
  it("finds the place on the line, also when a phone's full screen lies on its side", () => {
    const r = { left: 100, top: 50, width: 200, height: 400 };
    expect(fraction({ clientX: 150, clientY: 0 }, r)).toBe(0.25);
    expect(fraction({ clientX: 0, clientY: 250 }, r, true)).toBe(0.5);
    expect(fraction({ clientX: 999, clientY: 0 }, r)).toBe(1);
  });
  it("keeps only sane sound and speed", () => {
    expect(cleanPrefs({ volume: 7, muted: "yes", rate: 99 })).toEqual({ volume: 1, muted: false, rate: 1 });
    expect(cleanPrefs({ volume: 0.4, muted: true, rate: 1.5 })).toEqual({ volume: 0.4, muted: true, rate: 1.5 });
  });
});
