import { describe, expect, it } from "vitest";
import { emptyAnimeState, normalizeScene, promptSize, readAnimeState, type AnimeElement, type AnimeScene } from "@config/film-anime-studio";
import { VOICE_FILES, type VideoModel } from "@config/film";
import { linesOf, outgrown, packVoices, tightLines, voiceBlock, voicesBrief, voicesFor, voicesSig, withVoices, type VoicedLine } from "@/lib/film/voices-first";
import { quotesOf, spokenAt } from "@/lib/film/sound-takes";

// «الأصوات قبل التوليد»: which finished voices go with a generation, in which files, and what the prompt says of them.

const line = (n: number, speaker: string, text: string, ms?: number): VoicedLine => ({ key: `EP1-SC01:${n}`, speaker, line: text, ...(ms ? { ms } : {}) });
const shout = "يَا مُحَمَّدُ الْمُصْطَفَى!";
const answer = "يَا حَسَنُ الْمُجْتَبَى!";
const two = [line(0, "محمود", shout, 1900), line(1, "حسون", answer, 1800)];
const PROMPT = `SHOTS
0.0-7.0 | wide, @محمود waits
7.0-8.9 | low close-up, he shouts: «يا محمد المصطفى»
19.0-20.9 | @حسون winds up his arm and shouts «${answer}»
AUDIO: hits`;
const scene = (over: Partial<AnimeScene> = {}) => normalizeScene({ id: "EP1-SC01", episode: "EP1", title: "م", dialogue: `محمود: ${shout}\nحسون: ${answer}`, elements: [], model: "happy-wan", mode: "refs", seconds: 30, sound: true, ...over }, emptyAnimeState().builder)!;
const names = ["محمود", "حسون"].map((name, i) => ({ id: `CHR-0${i + 1}`, kind: "character", name, look: "", about: "", versions: [{ v: 1, note: "" }] })) as AnimeElement[];

describe("which files the voices go in", () => {
  it("HappyWan takes a file for each line, the others the dialogue as one sound", () => {
    expect(packVoices("happy-wan", two)).toEqual({ way: "each", files: [[two[0]], [two[1]]] });
    for (const m of ["seedance-2.5", "seedance-2.0", "seedance-real-face", "wan-3.0", "pixverse-v7"] as VideoModel[]) expect(packVoices(m, two)).toEqual({ way: "all", files: [two] });
    expect(packVoices("kling-4.5", two)).toBeNull();
    expect(packVoices("happy-wan", [])).toBeNull();
  });
  it("more lines than files: each character's lines in one, then the whole dialogue", () => {
    const many = Array.from({ length: 12 }, (_, i) => line(i, i % 2 ? "حسون" : "محمود", `جملة ${i}`, 1500));
    expect(packVoices("happy-wan", many)).toMatchObject({ way: "speaker", files: [{ length: 6 }, { length: 6 }] });
    const crowd = Array.from({ length: 12 }, (_, i) => line(i, `لاعب ${i}`, `جملة ${i}`, 1500));
    expect(packVoices("happy-wan", crowd)?.way).toBe("all");
    expect(VOICE_FILES["happy-wan"]).toBe(10);
  });
  it("never more seconds than the generator takes", () => {
    const shouts = Array.from({ length: 10 }, (_, i) => line(i, "محمود", `صيحة ${i}`, 5000));
    expect(packVoices("happy-wan", shouts)).toBeNull();
    expect(packVoices("happy-wan", shouts.slice(0, 9))?.way).toBe("each");
  });
  it("files that cannot be joined go one by one, or not at all", () => {
    const no = () => false;
    expect(packVoices("seedance-2.5", two, no)?.way).toBe("each");
    expect(packVoices("seedance-2.0", [...two, line(2, "محمود", "هيا", 900), line(3, "حسون", "هيا", 900)], no)).toBeNull();
  });
});

describe("what goes with a generation as it stands", () => {
  const s = scene();
  const voices = { "EP1-SC01:0": { ms: 1900, changed: false }, "EP1-SC01:1": { ms: 1800, changed: false } };
  it("finished voices go by themselves; with none the generator speaks", () => {
    const lines = linesOf(names, [s], voices);
    expect(lines.map((l) => [l.key, l.speaker, l.ms])).toEqual([["EP1-SC01:0", "محمود", 1900], ["EP1-SC01:1", "حسون", 1800]]);
    expect(voicesFor(s, [s], lines)).toMatchObject({ pack: { way: "each" }, missing: [] });
    expect(voicesFor(s, [s], linesOf(names, [s], {}))).toMatchObject({ pack: null, why: "none" });
    expect(voicesFor(scene({ dialogue: "" }), [s], [])).toMatchObject({ pack: null, why: "none" });
  });
  it("the person turns them off", () => {
    const off = scene({ voices: false });
    expect(off.voices).toBe(false);
    expect(voicesFor(off, [off], linesOf(names, [off], voices))).toMatchObject({ pack: null, why: "off" });
  });
  it("a line whose words changed has no voice of its own: HappyWan says it, another generator sends nothing", () => {
    const lines = linesOf(names, [s], { ...voices, "EP1-SC01:1": { ms: 1800, changed: true } });
    expect(lines[1].ms).toBeUndefined();
    expect(voicesFor(s, [s], lines)).toMatchObject({ pack: { files: [[{ key: "EP1-SC01:0" }]] }, missing: [{ key: "EP1-SC01:1" }] });
    const go = voicesFor({ ...s, model: "seedance-2.5" }, [s], lines);
    expect(go).toMatchObject({ pack: null, why: "some" });
    expect(go.text).toContain("باقي جملة بدون صوت");
  });
  it("Kling, start and end pictures, and a silent scene say why", () => {
    for (const over of [{ model: "kling-4.5" }, { model: "seedance-2.5", mode: "frames" }, { sound: false }] as Partial<AnimeScene>[]) {
      const x = { ...s, ...over };
      expect(voicesFor(x, [x], linesOf(names, [x], voices))).toMatchObject({ pack: null, why: "blocked", text: voiceBlock(x)! });
    }
    expect(voiceBlock(s)).toBeNull();
  });
  it("a scene shorter than its words: the length that holds them", () => {
    const x = scene({ seconds: 3 });
    const go = voicesFor(x, [x], linesOf(names, [x], voices));
    expect(go).toMatchObject({ pack: null, why: "long", longer: { scene: "EP1-SC01", seconds: 5 } });
    expect(go.text).toBe("كلام SC01 طوله 3.7 ث والمشهد 3 ث: خله 5 ث، أو شيل علامة «أرسلها مع التوليد».");
  });
  it("in a generation of several scenes each scene holds its own words, and one may be off", () => {
    const [a, b] = [scene({ seconds: 5 }), scene({ id: "EP1-SC02", seconds: 5, voices: false })];
    const all = { ...voices, "EP1-SC02:0": { ms: 6000, changed: false }, "EP1-SC02:1": { ms: 900, changed: false } };
    const group = { model: "happy-wan" as const, mode: "refs" as const, sound: true };
    const lines = linesOf(names, [a, b], all);
    expect(lines.slice(2)).toMatchObject([{ off: true }, { off: true }]);
    expect(voicesFor(group, [a, b], lines)).toMatchObject({ pack: { way: "each" }, missing: [{ off: true }, { off: true }] });
    expect(voicesFor({ ...group, model: "seedance-2.5" }, [a, b], lines).text).toContain("أصوات SC02 مطفية من مشهدها");
    const on = { ...b, voices: undefined };
    expect(voicesFor(group, [a, on], linesOf(names, [a, on], all))).toMatchObject({ why: "long", longer: { scene: "EP1-SC02", seconds: 8 } });
    // (alone in its generation, its own switch is what counts: said as «off», not as a line with no voice)
    expect(linesOf(names, [b], all).every((l) => l.ms)).toBe(true);
  });
  it("more speech than the generator takes sounds: said with a generator that does", () => {
    const long = scene({ model: "wan-3.0", seconds: 30 });
    const go = voicesFor(long, [long], linesOf(names, [long], { "EP1-SC01:0": { ms: 9000, changed: false }, "EP1-SC01:1": { ms: 9000, changed: false } }));
    expect(go).toMatchObject({ pack: null, why: "long" });
    expect(go.text).toContain("HappyWan (لين 45 ث)");
    expect(go.longer).toBeUndefined();
  });
  it("the switch and what the prompt knew are kept with the scene and the group", () => {
    expect(scene({ voices: false, promptVoices: "abc" })).toMatchObject({ voices: false, promptVoices: "abc" });
    expect("voices" in scene({ voices: true as unknown as false })).toBe(false);
    const state = readAnimeState({ anime: { ...emptyAnimeState(), episodes: [{ id: "EP1", title: "١", groups: [{ id: "EP1-G1", scenes: ["EP1-SC01", "EP1-SC02"], model: "happy-wan", voices: false, voiced: "abc" }] }] } });
    expect(state!.episodes[0].groups?.[0]).toMatchObject({ voices: false, voiced: "abc" });
  });
});

describe("what the prompt says of them", () => {
  const o = { room: 25_000, size: promptSize("happy-wan") };
  it("names each line's sound right before its words, as the owner's approved prompt does", () => {
    const t = withVoices(PROMPT, two, packVoices("happy-wan", two)!, o);
    expect(t).toContain("7.0-8.9 | low close-up, he shouts with the voice of <<<audio_1>>>: «يا محمد المصطفى»");
    expect(t).toContain(`shouts with the voice of <<<audio_2>>>: «${answer}»`);
    expect(t).toMatch(/VOICES: .*<<<audio_1>>> @محمود \(1\.9 s\), <<<audio_2>>> @حسون \(1\.8 s\)/);
    // the words are never written a second time: they would be said twice
    expect(quotesOf(t, two.map((l) => ({ key: l.key, text: l.line })))).toHaveLength(2);
    expect(t).toMatch(/Nothing else is said/);
    // (and the shots still say when each line is spoken)
    expect(spokenAt(t, two.map((l) => ({ key: l.key, text: l.line })))).toEqual({ "EP1-SC01:0": [7000, 8900], "EP1-SC01:1": [19000, 20900] });
  });
  it("one sound for the whole dialogue: its order, with the shots as they are", () => {
    const t = withVoices(PROMPT, two, packVoices("seedance-2.5", two)!, { ...o, size: promptSize("seedance-2.5") });
    expect(t.startsWith(PROMPT)).toBe(true);
    expect(t).toContain("goes with this video as <<<audio_1>>> (3.7 s): the quoted lines one after another, in their order (@محمود, @حسون)");
  });
  it("a character's lines in one file: every line of his names it", () => {
    const lines = [line(0, "محمود", "تعال هنا", 1500), line(1, "حسون", "لا ما أبي", 1500), line(2, "محمود", "أقول لك تعال", 1500)];
    const t = withVoices("0-2 | @محمود: «تعال هنا»\n2-4 | @حسون: «لا ما أبي»\n4-6 | @محمود: «أقول لك تعال»", lines, { way: "speaker", files: [[lines[0], lines[2]], [lines[1]]] }, o);
    expect(t).toContain("@محمود with the voice of <<<audio_1>>>: «تعال هنا»");
    expect(t).toContain("@حسون with the voice of <<<audio_2>>>: «لا ما أبي»");
    expect(t).toContain("@محمود with the voice of <<<audio_1>>>: «أقول لك تعال»");
    expect(t).toContain("<<<audio_1>>> @محمود (2 lines, 3.0 s)");
  });
  it("a line with no recording stays the generator's, and a recorded one the prompt forgot is said in the block", () => {
    const some = [two[0], { ...two[1], ms: undefined }];
    const t = withVoices(PROMPT, some, packVoices("happy-wan", [two[0]])!, o);
    expect(t).not.toContain("<<<audio_2>>>");
    expect(t).toContain("A quoted line with no recording is spoken normally");
    const forgot = withVoices("0-5 | he runs", [two[0]], packVoices("happy-wan", [two[0]])!, o);
    expect(forgot).toContain(`Said too, though not quoted above: محمود with the voice of <<<audio_1>>>: «${shout}»`);
  });
  it("PixVerse's small room takes the short words", () => {
    const size = promptSize("pixverse-v7");
    const full = `${PROMPT}\n${"a".repeat(2048 - size(PROMPT) - 320)}`;
    const t = withVoices(full, two, packVoices("pixverse-v7", two)!, { room: 2048, size });
    expect(size(t)).toBeLessThanOrEqual(2048);
    expect(t).toContain("VOICES: <<<audio_1>>> = the quoted lines in order, already recorded");
  });
  it("the same words said twice are two lines, each with its own sound", () => {
    const lines = [line(0, "محمود", "هيا بنا", 1000), line(1, "حسون", "هيا بنا", 1200)];
    const t = withVoices("0-2 | @محمود shouts «هيا بنا»\n2-4 | @حسون shouts «هيا بنا»", lines, packVoices("happy-wan", lines)!, o);
    expect(t).toMatch(/@محمود shouts with the voice of <<<audio_1>>>: «هيا بنا»\n2-4 \| @حسون shouts with the voice of <<<audio_2>>>/);
  });
});

describe("a voice longer than its shot", () => {
  const long = [{ ...two[0], ms: 2600 }, two[1]];
  it("is told, with the lines of one shot counted together", () => {
    expect(tightLines(PROMPT, two)).toEqual([]);
    expect(tightLines(PROMPT, long)).toEqual([long[0]]);
    const both = "0-3 | @محمود: «يا محمد المصطفى» @حسون: «يا حسن المجتبى»";
    expect(tightLines(both, two)).toHaveLength(2);
    expect(tightLines("he shouts «يا محمد المصطفى»", long)).toEqual([]);
  });
  it("the director writes his own prompt again, never the person's", () => {
    expect(outgrown(PROMPT, "none", long)).toBe(true);
    expect(outgrown(PROMPT, voicesSig(two), long)).toBe(true);
    // written on these voices already: once is enough
    expect(outgrown(PROMPT, voicesSig(long), long)).toBe(false);
    expect(outgrown(PROMPT, undefined, long)).toBe(false);
    expect(outgrown(PROMPT, "none", two)).toBe(false);
    expect(outgrown(undefined, "none", long)).toBe(false);
  });
  it("he is told how long each recorded line takes", () => {
    expect(voicesBrief([{ ...two[0], ms: undefined }], true)).toBe("");
    expect(voicesBrief(two, true)).toContain(`- محمود: «${shout}» — 1.9 s`);
    expect(voicesBrief(two, true)).toContain("go with the video");
    expect(voicesBrief(two, false)).toContain("are laid on the video when it is made");
    expect(voicesSig([{ ...two[0], ms: undefined }])).toBe("none");
  });
});
