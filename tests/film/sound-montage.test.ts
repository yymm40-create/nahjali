import { describe, expect, it } from "vitest";
import { activeDb, ambienceOf, bareLetters, fitVoice, levelsOf, matchLines, montageOf, otherVoices, packLevels, quietSpans, readPlan, speechBits, unpackLevels, voiceBits, type HeardWord, type NewVoice } from "@/lib/film/sound-montage";

// «🎚️ الصوت»: a take's waves read, its lines found on them, the new voices on their mouths, the ambience kept.

type Span = [number, number];
/** a dialogue's levels every 10 ms: `db` in the given stretches, almost nothing elsewhere */
const talk = (lengthMs: number, said: [number, number, number?][]) => {
  const out = new Array<number>(Math.round(lengthMs / 10)).fill(-75);
  for (const [a, b, db = -18] of said) for (let i = Math.round(a / 10); i < Math.round(b / 10); i++) out[i] = db;
  return out;
};
const said = (text: string, from: number, to: number): HeardWord[] => {
  const w = text.split(" ");
  const step = (to - from) / w.length;
  return w.map((x, i) => ({ w: x, s: Math.round(from + i * step), e: Math.round(from + (i + 1) * step) }));
};
const near = (a: number, b: number, by = 25) => expect(Math.abs(a - b), `${a} ~ ${b}`).toBeLessThanOrEqual(by);
const LINES = [
  { key: "a", text: "تعال هنا يا سعد" },
  { key: "b", text: "لا أستطيع، الباب مغلق" },
  { key: "c", text: "إذن سأفتحه بنفسي" },
];

describe("the waves", () => {
  it("a sound's level every 10 ms, silence as silence", () => {
    const x = Float32Array.from({ length: 44100 }, (_, i) => (i < 22050 ? 0.5 * Math.sin((2 * Math.PI * 440 * i) / 44100) : 0));
    const lv = levelsOf(x, 44100);
    expect(lv).toHaveLength(100);
    near(lv[20], -9, 1);
    expect(lv[80]).toBe(-99);
    // two channels the same are as loud as one
    expect(levelsOf([x, x], 44100)[20]).toBe(lv[20]);
  });
  it("levels are kept as one short string", () => {
    const lv = [-99, -45, -18, 0];
    expect(unpackLevels(packLevels(lv))).toEqual(lv);
    expect(unpackLevels(null)).toEqual([]);
  });
  it("speech is parted at its silences; a take nobody speaks in has none", () => {
    const bits = speechBits(talk(4000, [[500, 1200], [1800, 2500]]));
    expect(bits.map((b) => [b.from, b.to])).toEqual([[500, 1200], [1800, 2500]]);
    expect(speechBits(talk(4000, [[500, 900, -58]]))).toEqual([]);
    expect(speechBits([])).toEqual([]);
  });
  it("how loud speech is does not count the silences in it", () => {
    near(activeDb(talk(4000, [[500, 1200, -20], [1800, 2500, -20]])), -20, 1);
  });
});

describe("each line's place", () => {
  it("by the words heard, a laugh between them left out", () => {
    const lv = talk(9000, [[700, 1900], [2600, 3000], [3600, 5200], [6100, 7300]]);
    const words = [...said("تعال هنا يا سعد", 700, 1900), ...said("لا أستطيع الباب مغلق", 3600, 5200), ...said("إذن سأفتحه بنفسي", 6100, 7300)];
    const bits = speechBits(lv);
    const found = matchLines(LINES, bits, words);
    expect(found.map((f) => [f.key, f.from, f.to, f.how])).toEqual([["a", 700, 1900, "words"], ["b", 3600, 5200, "words"], ["c", 6100, 7300, "words"]]);
    expect(found.every((f) => f.sure > 0.9)).toBe(true);
    expect(otherVoices(found, bits, words).map((o) => [o.from, o.to])).toEqual([[2600, 3000]]);
  });
  it("two lines said with no silence between them are parted at the words", () => {
    const words = [...said("تعال هنا يا سعد", 500, 1700), ...said("لا أستطيع الباب مغلق", 1700, 3300)];
    const [a, b] = matchLines(LINES.slice(0, 2), speechBits(talk(5000, [[500, 3300]])), words);
    near(a.to, 1700, 120);
    near(b.from, 1700, 120);
  });
  it("with no words: by how long each takes to say, and the order", () => {
    const found = matchLines(LINES, speechBits(talk(9000, [[700, 1900], [3600, 5200], [6100, 7300]])));
    expect(found.map((f) => [f.key, f.from, f.how])).toEqual([["a", 700, "waves"], ["b", 3600, "waves"], ["c", 6100, "waves"]]);
  });
  it("a line the generator dropped is not forced on another's words", () => {
    const words = [...said("تعال هنا يا سعد", 700, 1900), ...said("إذن سأفتحه بنفسي", 6100, 7300)];
    expect(matchLines(LINES, speechBits(talk(9000, [[700, 1900], [6100, 7300]])), words).map((f) => f.key)).toEqual(["a", "c"]);
  });
  it("the person's hand wins", () => {
    const bits = speechBits(talk(9000, [[700, 1900], [3600, 5200]]));
    const [f] = matchLines([LINES[0]], bits, [], { a: 4200 });
    expect([f.from, f.how, f.sure]).toEqual([3600, "hand", 1]);
  });
  it("letters are compared without diacritics or the forms of alef", () => {
    expect(bareLetters("[shouting] إِذَنْ سَأَفْتَحُهُ!")).toBe(bareLetters("اذن سافتحه"));
  });
});

const voice = (phrases: Span[], db = -20): NewVoice => ({ bits: voiceBits(talk(phrases.at(-1)![1] + 300, phrases.map(([a, b]) => [a, b, db]))), db, peak: 0.5 });

describe("the new voice on the mouth", () => {
  it("starts where the mouth starts, whatever silence its file begins with", () => {
    const { parts, over } = fitVoice([[2000, 3200]], voice([[240, 1300]]).bits);
    expect(parts).toHaveLength(1);
    near(parts[0].at + (240 - parts[0].from), 2000, 5);
    expect(over).toBe(0);
  });
  it("a click of the lips or a breath beside its words is no phrase", () => {
    expect(voiceBits(talk(3000, [[100, 740, -19], [990, 2240, -24], [2380, 2430, -44], [2600, 2800, -41]])).map((b) => b.from)).toEqual([100, 990]);
  });
  it("is cut at its pause, each part on the mouth's own start", () => {
    const { parts } = fitVoice([[1000, 1800], [3000, 3900]], voice([[100, 880], [1200, 2080]]).bits);
    expect(parts).toHaveLength(2);
    near(parts[0].at + (100 - parts[0].from), 1000, 5);
    near(parts[1].at + (1200 - parts[1].from), 3000, 5);
  });
  it("longer than the mouth: said, never stretched", () => {
    const { parts, over } = fitVoice([[1000, 1800]], voice([[0, 1500]]).bits);
    near(over, 700, 30);
    expect(parts[0].to - parts[0].from).toBeGreaterThanOrEqual(1500);
  });
});

describe("a take's whole montage", () => {
  const words = [...said("تعال هنا يا سعد", 700, 1900), ...said("لا أستطيع الباب مغلق", 3600, 5200)];
  const levels = talk(9000, [[700, 1900], [2600, 3000], [3600, 5200]]);
  const lines = LINES.slice(0, 2);
  const voices = { a: voice([[100, 1250]]), b: voice([[100, 1600]]) };
  const work = (plan = {}, v: Record<string, NewVoice> = voices) => montageOf({ lengthMs: 9000, levels, words, lines, voices: v, plan });

  it("the lines' speech goes and their voices stand there; the laugh stays", () => {
    const m = work();
    expect(m.voices.map((v) => v.key)).toEqual(["a", "b"]);
    near(m.voices[0].at, 700);
    near(m.voices[1].at, 3600);
    expect(m.quiet).toEqual(quietSpans([[700, 1900], [3600, 5200]], 9000));
    expect(m.quiet.some(([a, b]) => a < 2700 && b > 2900)).toBe(false);
  });
  it("a line with no new voice keeps the take's own, and so does one the person says to keep", () => {
    expect(work({}, { a: voices.a }).quiet).toEqual(quietSpans([[700, 1900]], 9000));
    const m = work({ own: ["b"] });
    expect(m.voices.map((v) => v.key)).toEqual(["a"]);
    expect(m.quiet).toEqual(quietSpans([[700, 1900]], 9000));
    // nothing new on it: the take is left exactly as it is
    expect(work({}, {})).toMatchObject({ voices: [], quiet: [], ambience: 1 });
  });
  it("a voice nudged, another voice dropped, a sound cut", () => {
    const m = work({ nudge: { a: 120 }, drop: [2800], cuts: [[8000, 8400]] });
    near(m.voices[0].at, 820);
    expect(m.quiet.some(([a, b]) => a <= 2600 && b >= 3000)).toBe(true);
    expect(m.cuts).toEqual([[8000, 8400]]);
  });
  it("a take with no voices at all: each line on the shot its prompt says, then where the person puts it", () => {
    const silent = (plan = {}) => montageOf({ lengthMs: 9000, levels: [], words: [], lines: [{ ...lines[0], scene: [0, 4500], hint: [1000, 3000] }, { ...lines[1], scene: [4500, 9000] }], voices, plan });
    const m = silent();
    expect(m.found.map((f) => f.how)).toEqual(["guess", "guess"]);
    near(m.found[0].from, 1200);
    near(m.found[1].from, 4950);
    expect(m.quiet).toEqual([]);
    const put = silent({ hand: { b: 6000 } }).found[1];
    expect([put.from, put.how]).toEqual([6000, "hand"]);
  });
  it("a voice whose line is not heard in the take waits for the person", () => {
    const m = montageOf({ lengthMs: 9000, levels, words, lines: LINES, voices: { ...voices, c: voice([[0, 1000]]) } });
    expect(m.lost).toEqual(["c"]);
    expect(m.voices.some((v) => v.key === "c")).toBe(false);
  });
});

describe("the ambience with no speech in it", () => {
  const rate = 1000;
  const flat = (v: number) => [new Float32Array(10_000).fill(v)];
  it("is the take's own sound outside the lines, and the separated place inside them", () => {
    const [out] = ambienceOf(flat(0.5), flat(0.1), rate, [[2000, 4000]]);
    expect([out[1000], out[3000], out[6000]].map((x) => Math.round(100 * x) / 100)).toEqual([0.5, 0.1, 0.5]);
    // passing from one to the other, no jump
    for (let i = 1; i < out.length; i++) expect(Math.abs(out[i] - out[i - 1])).toBeLessThan(0.02);
  });
  it("a cut is filled with the place's own quiet, not with silence", () => {
    const own = [Float32Array.from({ length: 10_000 }, (_, i) => (i >= 5000 && i < 5500 ? 0.8 : 0.05) * (i % 2 ? 1 : -1))];
    const [out] = ambienceOf(own, own, rate, [], [[4900, 5600]]);
    expect(Math.abs(out[5250])).toBeGreaterThan(0.02);
    expect(Math.abs(out[5250])).toBeLessThan(0.1);
    expect(Math.abs(out[4000])).toBeCloseTo(0.05, 3);
  });
  it("lowered by the balance", () => {
    expect(ambienceOf(flat(0.5), flat(0.1), rate, [], [], 0.5)[0][100]).toBeCloseTo(0.25, 5);
  });
});

it("what the person saved is made safe", () => {
  expect(readPlan({ hand: { a: 1200.4, b: "x" }, nudge: { a: 99999 }, speed: { a: 3 }, own: ["b", 4], drop: [100, -5], cuts: [[60, 140], [10, 90], [50, 20], "x"], room: "stadium", other: 1 })).toEqual({ hand: { a: 1200.4 }, nudge: { a: 5000 }, speed: { a: 1.25 }, own: ["b"], drop: [100], cuts: [[10, 140]], room: "stadium" });
  expect(readPlan("x")).toEqual({ room: "light" });
});
