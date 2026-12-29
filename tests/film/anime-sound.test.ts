import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyAnimeState, normalizeScene } from "@config/film-anime-studio";
import { DEFAULT_TRANSFORM, emptyTimeline, type Clip, type Timeline } from "@/lib/editor/model";
import { toWav } from "@/lib/editor/wav";
import type { FilmProject } from "@/lib/film/types";

// «ستوديو الأنمي» · «🎚️ الصوت» on the server: a take read (its dialogue taken off, its words heard), the person's own voices,
// and the montage laid on the episode's edit. The real code on tables in memory; fal, ElevenLabs and the files are stood in for.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, n: 0, files: new Map<string, Buffer>(), calls: [] as string[], fail: "", held: false, conflicts: 0 }));

vi.mock("@/lib/supabase/admin", async () => ({ createAdminClient: (await import("../helpers/film-db")).filmDb(h) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: () => {} }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/storage", () => ({
  storage: {
    from: () => ({
      createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://files/${path}` })) }),
      createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://files/${path}` } }),
      createSignedUploadUrl: async (path: string) => ({ data: { path, token: `https://up/${path}` } }),
      download: async (path: string) => (h.files.has(path) ? { data: new Blob([new Uint8Array(h.files.get(path)!)]) } : { data: null, error: { message: "404" } }),
      upload: async (path: string, bytes: Buffer) => (h.files.set(path, bytes), { data: { path } }),
      remove: async (paths: string[]) => (paths.forEach((p) => h.files.delete(p)), { data: [] }),
    }),
  },
}));
vi.mock("@/lib/jawad/server/providers/fal", () => ({
  falReady: () => true,
  demucsSplit: async (link: string, quality: string) => {
    h.calls.push(`split ${quality}`);
    if (h.fail === "split") throw new Error("fal is down");
    return { vocals: `${link}#vocals`, drums: "drums", bass: "bass", other: `${link}#other` };
  },
  falFile: async (url: string) => (url.endsWith("#vocals") ? h.files.get("vocals")! : url.endsWith("#other") ? h.files.get("place")! : h.files.get("nothing")!),
}));
vi.mock("@/lib/jawad/server/providers/elevenlabs", async (real) => ({
  ...(await real<object>()),
  elevenPremadeVoices: async () => [],
  elevenTranscribe: async () => {
    h.calls.push("hear");
    if (h.fail === "hear") throw new Error("not heard");
    return { text: "تعال هنا", words: [{ text: "تعال", start: 1, end: 1.4 }, { text: "هنا", start: 1.4, end: 2 }] };
  },
}));
vi.mock("@/lib/editor/pricing", () => ({ priceOf: async () => ({ coins: 0, value: 0, cost: 0 }), charged: async (_w: unknown, price: string, units: number, _l: string, run: () => Promise<unknown>) => (h.calls.push(`${price} ×${units}`), run()) }));
vi.mock("@/lib/film/usage", async (real) => ({ ...(await real<object>()), payerOf: async (_p: string, u: Row) => u }));
vi.mock("@/lib/film/anime-gift", async (real) => ({ ...(await real<object>()), giftHeld: async () => h.held }));
vi.mock("@/lib/editor/generate", () => ({
  addFile: async (p: Row, o: { bytes: Buffer; name: string; durationMs: number; meta: Row }) => {
    const id = crypto.randomUUID();
    h.files.set(id, o.bytes);
    (h.tables.editor_assets ??= []).push({ id, project_id: p.id, kind: "audio", status: "ready", name: o.name, duration_ms: o.durationMs, meta: { hasAudio: true, ...o.meta } });
    return { id };
  },
}));
vi.mock("@/lib/editor/server", async () => {
  const { UserError } = await import("@/lib/api");
  const project = (id: string) => h.tables.editor_projects?.find((p) => p.id === id);
  return {
    editorTeamSeries: async () => null,
    isUuid: (v: unknown) => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v),
    stillOpen: () => {},
    requireEditorProject: async (id: string) => {
      const p = project(id);
      if (!p) throw new UserError("المشروع ما انلقى.", 404);
      return structuredClone(p);
    },
    importAssets: async (p: Row, b: { items: Row[] }) =>
      b.items.map((it) => {
        const row = { id: crypto.randomUUID(), project_id: p.id, kind: "audio", status: "ready", name: it.name, duration_ms: it.durationMs, meta: { hasAudio: true, sourceId: it.id } };
        h.tables.editor_assets.push(row);
        return { id: row.id, sourceId: it.id };
      }),
    saveTimeline: async (p: Row, b: Row) => {
      const now = project(p.id as string)!;
      // (somebody saved in another window a moment before)
      if (h.conflicts-- > 0) now.version = Number(now.version) + 1;
      if (now.version !== b.version) return { ok: false, version: now.version, timeline: now.timeline };
      Object.assign(now, { timeline: structuredClone(b.timeline), version: Number(b.version) + 1, label: b.label, actor: b.actor });
      return { ok: true, version: now.version };
    },
  };
});

const sound = await import("@/lib/film/anime-sound");
const user = { id: "u1", email: "u1@x.com" };
const RATE = 8000;
const [TAKE, OTHER] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
/** `seconds` of a sound: `tone` in the stretches, `floor` elsewhere */
const wav = (seconds: number, tone: number, spans: [number, number][], floor = 0) =>
  toWav(RATE, [Float32Array.from({ length: seconds * RATE }, (_, i) => (spans.some(([a, b]) => i / RATE >= a && i / RATE < b) ? tone : floor) * Math.sin(i / 3))]);

const scene = (n: number, dialogue: string) => normalizeScene({ id: `EP1-SC0${n}`, episode: "EP1", title: `مشهد ${n}`, model: "happy-wan", mode: "text", seconds: 5, dialogue }, emptyAnimeState().builder)!;
const project = () => structuredClone(h.tables.film_projects[0]) as unknown as FilmProject;
const sounds = () => h.tables.film_assets.filter((r) => String(r.ref_key).startsWith("sound:"));
const upload = async (seconds = 5) => {
  const up = await sound.readUrl(project(), TAKE);
  h.files.set(up.path, wav(seconds, 0.3, [[0, seconds]]));
  return up.path;
};
const clip = (id: string, assetId: string, start: number, to: number): Clip => ({ id, assetId, seq: null, start, in: 0, out: to, speed: 1, volume: 1, fit: "cover", transform: { ...DEFAULT_TRANSFORM }, text: null, keys: [], crop: null, blend: "normal", key: null, color: null, grades: [], transition: null, fadeIn: 0, fadeOut: 0, shape: "rect", words: [], bg: null, own: false, sound: null, anim: null, fx: [], fix: null });

beforeEach(() => {
  vi.stubEnv("ELEVENLABS_API_KEY", "test");
  const timeline = emptyTimeline("16:9");
  timeline.tracks.find((t) => t.kind === "video")!.clips = [clip("c1", "take-in-edit", 0, 5000), clip("c2", "other-in-edit", 5000, 5000)];
  Object.assign(h, {
    n: 0, calls: [], fail: "", held: false, conflicts: 0,
    files: new Map([["vocals", wav(5, 0.2, [[1, 2]])], ["place", wav(5, 0.05, [[0, 5]])], ["nothing", wav(5, 0, [])]]),
    tables: {
      film_projects: [{ id: "p1", user_id: "u1", title: "العاصفة", intake: { anime: { ...emptyAnimeState(), extracted: true, episodes: [{ id: "EP1", title: "الحلقة ١" }], scenes: [scene(1, "محمود (يصرخ): تعال هنا"), scene(2, "سعد: حاضر")], deliverables: [{ episode: "EP1", editorId: "e1", at: "2026-12-29" }] } } }],
      film_assets: [
        { id: TAKE, project_id: "p1", kind: "video", status: "generated", ref_key: "EP1-SC01", storage_path: "t1.mp4", created_at: "2026-12-29T01:00:00Z", meta: { model: "happy-wan", durationSec: 5 } },
        { id: OTHER, project_id: "p1", kind: "video", status: "generated", ref_key: "EP1-SC02", storage_path: "t2.mp4", created_at: "2026-12-29T01:01:00Z", meta: { model: "happy-wan", durationSec: 5 } },
      ],
      film_voice_cast: [{ project_id: "p1", speaker: "محمود", voice: "v:1" }],
      editor_projects: [{ id: "e1", user_id: "u1", version: 3, timeline }],
      editor_assets: [
        { id: "take-in-edit", project_id: "e1", kind: "video", status: "ready", meta: { hasAudio: true, sourceId: TAKE } },
        { id: "other-in-edit", project_id: "e1", kind: "video", status: "ready", meta: { hasAudio: true, sourceId: OTHER } },
      ],
    },
  });
});

describe("«🌊 اقرا الأمواج»", () => {
  it("its dialogue is taken off, its words heard, and the page has both waves", async () => {
    await sound.readTake(project(), user, { take: TAKE, path: await upload() });
    expect(h.calls).toEqual(["editor_price_stems ×1", "split normal", "editor_price_caption ×1", "hear"]);
    const v = await sound.soundView(project(), user, "EP1");
    const [t, o] = v.takes;
    expect(t.read).toMatchObject({ lengthMs: 5000, high: false, silent: false, words: [{ w: "تعال", s: 1000, e: 1400 }, { w: "هنا", s: 1400, e: 2000 }] });
    expect([t.read!.levels.length, t.read!.bed.length]).toEqual([500, 500]);
    expect(t.read!.ownUrl).toContain(`/voices/sound-${TAKE}-own-`);
    expect(t.read!.bedUrl).toContain(`/voices/sound-${TAKE}-bed-`);
    expect([o.read, o.reading]).toEqual([null, false]);
    expect(v.lines).toMatchObject([{ key: "EP1-SC01:0", speaker: "محمود", line: "تعال هنا", feeling: "يصرخ", voice: null }, { key: "EP1-SC02:0", speaker: "سعد", voice: null }]);
    expect(v.edit).toEqual({ id: "e1", laid: false, missing: [] });
  });

  it("read again with a cleaner separation: what the person had set stays, the old files go", async () => {
    await sound.readTake(project(), user, { take: TAKE, path: await upload() });
    await sound.savePlan(project(), TAKE, { nudge: { "EP1-SC01:0": 50 }, room: "hall" });
    const [first] = sounds();
    await new Promise((r) => setTimeout(r, 2));
    await sound.readTake(project(), user, { take: TAKE, path: await upload(), high: true });
    expect(sounds()).toHaveLength(1);
    expect(sounds()[0]).toMatchObject({ meta: { high: true, plan: { nudge: { "EP1-SC01:0": 50 }, room: "hall" } } });
    expect(h.files.has(first.storage_path as string)).toBe(false);
    expect(h.files.has(sounds()[0].storage_path as string)).toBe(true);
  });

  it("the separation fails: nothing is left behind, and an earlier reading stays", async () => {
    await sound.readTake(project(), user, { take: TAKE, path: await upload() });
    const kept = sounds();
    await new Promise((r) => setTimeout(r, 2));
    const path = await upload();
    h.fail = "split";
    await expect(sound.readTake(project(), user, { take: TAKE, path })).rejects.toThrow("fal is down");
    expect(sounds()).toEqual(kept);
    expect(h.files.has(path)).toBe(false);
  });

  it("the words can't be heard: the waves are read all the same, and nobody speaking costs no hearing", async () => {
    h.fail = "hear";
    await sound.readTake(project(), user, { take: TAKE, path: await upload() });
    expect((await sound.soundView(project(), user, "EP1")).takes[0].read!.words).toBeNull();
    h.files.set("vocals", wav(5, 0, []));
    h.calls = [];
    await sound.readTake(project(), user, { take: TAKE, path: await upload() });
    expect(h.calls).toEqual(["editor_price_stems ×1", "split normal"]);
    expect((await sound.soundView(project(), user, "EP1")).takes[0].read!.words).toEqual([]);
  });

  it("a video with no sound in it: marked, nothing is spent", async () => {
    await sound.readTake(project(), user, { take: TAKE, silent: true });
    expect(h.calls).toEqual([]);
    expect((await sound.soundView(project(), user, "EP1")).takes[0].read).toMatchObject({ silent: true, lengthMs: 5000, levels: "", ownUrl: null });
  });

  it("refuses another file's path, a second reading at once, and a step outside the free film", async () => {
    await expect(sound.readTake(project(), user, { take: TAKE, path: "p2/voices/x.wav" })).rejects.toThrow("ملف غير صحيح");
    await expect(sound.readTake(project(), user, { take: TAKE, path: (await upload()).replace(TAKE, OTHER) })).rejects.toThrow("ملف غير صحيح");
    await expect(sound.readUrl(project(), "33333333-3333-4333-8333-333333333333")).rejects.toThrow("ما لقينا هذا المقطع");
    const path = await upload();
    h.held = true;
    await expect(sound.readTake(project(), user, { take: TAKE, path })).rejects.toMatchObject({ status: 402, data: { gift: "sound" } });
    h.held = false;
    h.tables.film_assets.push({ id: "busy", project_id: "p1", kind: "audio", status: "generating", ref_key: `sound:${TAKE}`, storage_path: null, created_at: new Date().toISOString(), meta: {} });
    await expect(sound.readTake(project(), user, { take: TAKE, path })).rejects.toThrow("ينقرا الحين");
    expect(h.calls).toEqual([]);
    expect((await sound.soundView(project(), user, "EP1")).takes[0].reading).toBe(true);
  });
});

describe("the person's own voices", () => {
  it("an uploaded file becomes the line's voice", async () => {
    const { path } = await sound.voiceUrl(project(), "audio/wav", false);
    await expect(sound.voiceConfirm(project(), { key: "EP1-SC01:0", path })).rejects.toThrow("ما وصل الملف");
    h.files.set(path, wav(1, 0.3, [[0, 1]]));
    await sound.voiceConfirm(project(), { key: "EP1-SC01:0", path, name: "elevenlabs.wav" });
    expect((await sound.soundView(project(), user, "EP1")).lines[0].voice).toMatchObject({ uploaded: true, name: "elevenlabs.wav", durationMs: 1000, changed: false });
    await expect(sound.voiceConfirm(project(), { key: "EP1-SC09:0", path })).rejects.toThrow("ما لقينا هذي الجملة");
    await expect(sound.voiceConfirm(project(), { key: "EP1-SC01:0", path: "p2/voices/line-1.wav" })).rejects.toThrow("ملف غير صحيح");
    await expect(sound.voiceUrl(project(), "video/mp4", false)).rejects.toThrow("MP3 أو WAV");
  });
  it("files joined into one sound are heard once, and that sound is not kept; a line's own voice is never taken for one", async () => {
    const { path } = await sound.voiceUrl(project(), "audio/wav", true);
    h.files.set(path, wav(2, 0.3, [[0, 2]]));
    expect(await sound.hearVoice(project(), user, { path })).toMatchObject({ seconds: 2, words: [{ w: "تعال", s: 1000, e: 1400 }, { w: "هنا", s: 1400, e: 2000 }] });
    expect(h.calls).toEqual(["editor_price_caption ×1", "hear"]);
    expect(h.files.has(path)).toBe(false);
    const mine = (await sound.voiceUrl(project(), "audio/wav", false)).path;
    h.files.set(mine, wav(1, 0.3, [[0, 1]]));
    await expect(sound.hearVoice(project(), user, { path: mine })).rejects.toThrow("ملف غير صحيح");
    expect(h.files.has(mine)).toBe(true);
  });
});

describe("«✂️ حطه في حيدرة كت»", () => {
  const voiced = async () => {
    await sound.readTake(project(), user, { take: TAKE, path: await upload() });
    const { path } = await sound.voiceUrl(project(), "audio/wav", false);
    h.files.set(path, wav(1, 0.3, [[0.1, 0.9]]));
    await sound.voiceConfirm(project(), { key: "EP1-SC01:0", path, name: "a.wav" });
    return h.tables.film_assets.find((r) => r.ref_key === "line:EP1-SC01:0")!.id as string;
  };
  const asked = (audio: string) => ({ id: TAKE, voices: [{ key: "EP1-SC01:0", audio, from: 85, to: 960, at: 985, gain: 0.9, speed: 1, ring: 40 }], quiet: [[940, 2130]], cuts: [], ambience: 0.8, room: "light" });
  const edit = () => h.tables.editor_projects[0] as { timeline: Timeline; version: number; label: string; actor: string };
  const track = (name: string) => edit().timeline.tracks.find((t) => t.name === name);

  // (the film's rows get readable ids in these tables; the page's request carries real ones)
  const real = () => {
    const row = h.tables.film_assets.find((r) => r.ref_key === "line:EP1-SC01:0")!;
    row.id = "44444444-4444-4444-8444-444444444444";
    return row.id as string;
  };

  it("the voice on «حوار ١», the place without its dialogue under it, the other take with its own sound", async () => {
    await voiced();
    const audio = real();
    expect(await sound.placeSound(project(), user, { episode: "EP1", takes: [asked(audio)] })).toEqual({ editorId: "e1", fresh: false, voices: 1, left: 0 });
    const assets = h.tables.editor_assets;
    const voice = assets.find((a) => (a.meta as Row).sourceId === audio)!;
    const place = assets.find((a) => (a.meta as Row).made === "ambience")!;
    expect(voice.name).toBe("محمود: تعال هنا");
    expect(track("حوار ١")!.clips).toMatchObject([{ assetId: voice.id, start: 985, in: 85, volume: 0.9, label: "#3b82f6", sound: { effect: "reverb", mix: 0.08 } }]);
    expect(track("أجواء بدون كلام")!.clips.map((c) => [c.assetId, c.start])).toEqual([[place.id, 0], ["other-in-edit", 5000]]);
    expect(edit()).toMatchObject({ version: 4, label: "مونتاج الصوت من ستوديو الأنمي", actor: "film" });
    // the place's file: the take's own sound outside the line, the separated one inside it
    const { parseWav } = await import("@/lib/editor/wav");
    const bed = parseWav(h.files.get(place.id as string)!);
    const loud = (a: number, b: number) => Math.max(...bed.channels[0].slice(a * RATE, b * RATE).map(Math.abs));
    expect([loud(3, 4), loud(1.2, 1.8)].map((x) => Math.round(100 * x) / 100)).toEqual([0.24, 0.04]);
    expect((await sound.soundView(project(), user, "EP1")).edit).toMatchObject({ laid: true });
  });

  it("laid again: the same files are used, and a change of the person's in another window is not lost", async () => {
    await voiced();
    const audio = real();
    await sound.placeSound(project(), user, { episode: "EP1", takes: [asked(audio)] });
    const files = h.tables.editor_assets.length;
    h.conflicts = 1;
    await sound.placeSound(project(), user, { episode: "EP1", takes: [asked(audio)] });
    expect(h.tables.editor_assets).toHaveLength(files);
    expect(edit().timeline.tracks.filter((t) => t.id.startsWith("asnd"))).toHaveLength(2);
    // moved wider: another file, the earlier one stays for «ارجع لهنا»
    await sound.placeSound(project(), user, { episode: "EP1", takes: [{ ...asked(audio), quiet: [[900, 2300]] }] });
    expect(h.tables.editor_assets).toHaveLength(files + 1);
  });

  it("says so when nothing was read or the takes are not in the edit; what the page sends is made safe", async () => {
    await expect(sound.placeSound(project(), user, { episode: "EP1", takes: [] })).rejects.toThrow("اقرا أمواج مقطع");
    h.tables.editor_assets = [];
    await expect(sound.placeSound(project(), user, { episode: "EP1", takes: [asked(OTHER)] })).rejects.toThrow("مو في مونتاجها");
    expect(sound.readAsked([{ id: "x" }, { ...asked(OTHER), voices: [{ key: "a", audio: "not an id", from: 0, to: 900, at: 0 }, { key: "a", audio: OTHER, from: 0, to: 900, at: 5, gain: 99, speed: 9, ring: 1e9 }], ambience: 7, room: "x" }])).toEqual([{ id: TAKE, voices: [{ key: "a", audio: OTHER, from: 0, to: 900, at: 5, gain: 2, speed: 1.25, ring: 600 }], quiet: [[940, 2130]], cuts: [], ambience: 1, room: "light" }]);
  });
});
