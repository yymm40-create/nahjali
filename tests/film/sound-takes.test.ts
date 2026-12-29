import { describe, expect, it } from "vitest";
import { emptyAnimeState, normalizeScene, type AnimeScene, type AnimeState } from "@config/film-anime-studio";
import { animeLines } from "@/lib/film/anime-lines";
import { fileVoices, heardIn, spokenAt, takesOf, voicesOf, type VoiceFile, type VoiceRow } from "@/lib/film/sound-takes";
import type { HeardWord } from "@/lib/film/sound-montage";

// «🎚️ الصوت»: which takes an episode plays, the lines in each, and which voice is which line's.

const scene = (n: number, dialogue: string, seconds = 5, prompt = ""): AnimeScene => ({ ...normalizeScene({ id: `EP1-SC0${n}`, episode: "EP1", title: `مشهد ${n}`, model: "happy-wan", mode: "text", seconds, dialogue }, emptyAnimeState().builder)!, prompt });
const state = (scenes: AnimeScene[], groups: { id: string; scenes: string[]; prompt: string }[] = []): AnimeState => ({ ...emptyAnimeState(), scenes, episodes: [{ id: "EP1", title: "الحلقة ١", groups } as unknown as AnimeState["episodes"][number]] });
const take = (id: string, at: number, ref_key: string, meta: Record<string, unknown>) => ({ id, ref_key, status: "generated", storage_path: `${id}.mp4`, created_at: new Date(1e12 + at * 60_000).toISOString(), meta });

describe("when a prompt has each line said", () => {
  it("the shot whose row quotes it; two in one shot share it", () => {
    const prompt = "0.0-2.5s | WIDE | the yard at dawn\n2.5-5.0s | CU محمود | «تعال هنا يا سعد»\n5.0-9.0 | two-shot | “لا أستطيع” then «الباب مغلق»";
    expect(spokenAt(prompt, [{ key: "a", text: "تَعالَ هُنا يا سَعد" }, { key: "b", text: "لا أستطيع" }, { key: "c", text: "الباب مغلق" }, { key: "d", text: "ليست فيه" }])).toEqual({ a: [2500, 5000], b: [5000, 7000], c: [7000, 9000] });
    expect(spokenAt("no times at all «لا أستطيع»", [{ key: "b", text: "لا أستطيع" }])).toEqual({});
  });
});

describe("the episode's takes", () => {
  const scenes = [scene(1, "محمود: تعال هنا"), scene(2, "سعد: لا أستطيع"), scene(3, "محمود: إذن سآتي")];
  it("one generation of three scenes: its lines, each in its scene's part, after the reference sheet's opening", () => {
    const s = state(scenes, [{ id: "EP1-G1", scenes: scenes.map((x) => x.id), prompt: "1.0-3.0 | «تعال هنا»" }]);
    const [t, ...rest] = takesOf(s, "EP1", [take("old", 1, "EP1-G1", { model: "happy-wan", durationSec: 16, scenes: scenes.map((x) => x.id), sceneSec: [5, 5, 5], sheetMs: 250 })]);
    expect(rest).toEqual([]);
    expect(t.lines).toEqual([
      { key: "EP1-SC01:0", scene: [250, 5250], hint: [1250, 3250] },
      { key: "EP1-SC02:0", scene: [5250, 10250] },
      { key: "EP1-SC03:0", scene: [10250, 16000] },
    ]);
    expect([t.lengthMs, t.mute, t.name]).toEqual([16000, false, "مشهد 1 · مشهد 2 · مشهد 3"]);
  });
  it("a scene made again since: both takes, and what the episode plays of each", () => {
    const list = takesOf(state(scenes), "EP1", [take("old", 1, "EP1-G1", { model: "happy-wan", durationSec: 15, scenes: scenes.map((x) => x.id), sceneSec: [5, 5, 5] }), take("new2", 2, "EP1-SC02", { model: "kling-4.5", durationSec: 5, generateAudio: false })]);
    expect(list.map((t) => [t.take.id, t.plays, t.lines.map((l) => l.key), t.mute])).toEqual([
      ["old", [[0, 5000], [10000, 15000]], ["EP1-SC01:0", "EP1-SC02:0", "EP1-SC03:0"], false],
      ["new2", [[0, 5000]], ["EP1-SC02:0"], true],
    ]);
  });
});

describe("a line's voice", () => {
  const lines = animeLines({ elements: [], scenes: [scene(1, "محمود: تعال هنا\nسعد: لا"), scene(2, "محمود: تعال هنا")] });
  const row = (id: string, at: number, key: string, speaker: string, text: string, status = "generated"): VoiceRow => ({ id, ref_key: `line:${key}`, storage_path: `${id}.mp3`, status, created_at: new Date(1e12 + at * 1000).toISOString(), meta: { speaker, text } });
  it("the newest made of its words; one of other words is used and marked", () => {
    const v = voicesOf(lines, [row("1", 1, "EP1-SC01:0", "محمود", "تعال هنا"), row("2", 2, "EP1-SC01:0", "محمود", "تَعالَ هُنا!"), row("3", 3, "EP1-SC01:1", "سعد", "نعم")]);
    expect(v["EP1-SC01:0"]).toMatchObject({ row: { id: "2" }, changed: false });
    expect(v["EP1-SC01:1"]).toMatchObject({ row: { id: "3" }, changed: true });
    // the same words by the same character elsewhere
    expect(v["EP1-SC02:0"]).toMatchObject({ row: { id: "2" }, changed: false });
  });
  it("one that failed or was refused is not used", () => {
    expect(voicesOf(lines, [row("1", 1, "EP1-SC01:1", "سعد", "لا", "rejected"), { ...row("2", 2, "EP1-SC01:1", "سعد", "لا"), storage_path: null }])).toEqual({});
  });
});

describe("«ارفع أصواتك مرة وحدة»", () => {
  const lines = animeLines({ elements: [], scenes: [scene(1, "محمود: تعال هنا يا سعد\nسعد: لا أستطيع الباب مغلق\nمحمود: إذن سأفتحه بنفسي")] });
  const words = (text: string, from: number, to: number): HeardWord[] => text.split(" ").map((w, i, all) => ({ w, s: from + ((to - from) * i) / all.length, e: from + ((to - from) * (i + 1)) / all.length }));
  const file = (id: string, name: string, heard: HeardWord[] | null, bits: [number, number][], lengthMs = 2000): VoiceFile => ({ id, name, lengthMs, words: heard, bits: bits.map(([from, to]) => ({ from, to, db: -20 })) });
  it("each file by the words heard in it, whatever their order", () => {
    const out = fileVoices([file("x", "ElevenLabs_1.mp3", words("إذن سأفتحه بنفسي", 100, 1400), [[100, 1400]]), file("y", "ElevenLabs_2.mp3", words("تعال هنا يا سعد", 100, 1300), [[100, 1300]])], lines);
    expect(out.map((o) => [o.file, o.key, o.by])).toEqual([["x", "EP1-SC01:2", "words"], ["y", "EP1-SC01:0", "words"]]);
  });
  it("a short line misheard is taken for the nearest and marked to be checked; one that is none of them waits", () => {
    const out = fileVoices([file("x", "1.mp3", words("تعال معي سعد", 100, 1300), [[100, 1300]]), file("y", "2.mp3", words("المفتاح لا يعمل", 100, 1300), [[100, 1300]])], lines);
    expect(out.map((o) => [o.file, o.key, o.by, o.said])).toEqual([["x", "EP1-SC01:0", "near", "تعال معي سعد"], ["y", null, "none", "المفتاح لا يعمل"]]);
  });
  it("one long file is cut into its lines", () => {
    const all = [...words("تعال هنا يا سعد", 200, 1400), ...words("لا أستطيع الباب مغلق", 2200, 3800), ...words("إذن سأفتحه بنفسي", 4700, 6000)];
    const out = fileVoices([file("x", "all.mp3", all, [[200, 1400], [2200, 3800], [4700, 6000]], 6500)], lines);
    expect(out.map((o) => o.key)).toEqual(["EP1-SC01:0", "EP1-SC01:1", "EP1-SC01:2"]);
    expect(out.every((o, i) => o.part![0] <= [200, 2200, 4700][i] && o.part![1] >= [1400, 3800, 6000][i])).toBe(true);
    expect(out[0].part![1]).toBeLessThanOrEqual(out[1].part![0]);
  });
  it("not heard: by the words in its name, else by its turn; one too many waits for the person", () => {
    const out = fileVoices([file("a", "2.mp3", null, []), file("b", "لا أستطيع الباب مغلق.wav", null, []), file("c", "10.mp3", null, []), file("d", "11.mp3", null, [])], lines);
    expect(out.map((o) => [o.file, o.key, o.by])).toEqual([["a", "EP1-SC01:0", "order"], ["b", "EP1-SC01:1", "name"], ["c", "EP1-SC01:2", "order"], ["d", null, "none"]]);
  });
  it("files heard as one sound: each gets its own words back, on its own clock", () => {
    const words = [{ w: "تعال", s: 300, e: 700 }, { w: "هنا", s: 700, e: 1150 }, { w: "الباب", s: 2280, e: 2600 }, { w: "مغلق", s: 2600, e: 3400 }];
    expect(heardIn(words, [0, 1300])).toEqual(words.slice(0, 2));
    expect(heardIn(words, [2300, 3600])).toEqual([{ w: "الباب", s: 0, e: 300 }, { w: "مغلق", s: 300, e: 1100 }]);
    expect(heardIn(words, [4600, 5200])).toEqual([]);
  });

  it("two takes of one line: the likest is its voice, the other waits", () => {
    const out = fileVoices([file("a", "1.mp3", words("تعال هنا سعد", 0, 900), [[0, 900]]), file("b", "2.mp3", words("تعال هنا يا سعد", 0, 900), [[0, 900]])], lines);
    expect(out.map((o) => [o.file, o.key])).toEqual([["a", null], ["b", "EP1-SC01:0"]]);
  });
});
