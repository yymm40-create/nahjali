// «ستوديو الأنمي» · «🎙️ الأصوات» and «🎚️ مونتاج الصوت»: the voices of an episode and its audio montage. The person makes
// each line's voice here or brings it from ElevenLabs; it goes with its scene's video (voices-first.ts), or is laid on a
// take made without it: that take's own sound is read once, its dialogue taken off its ambience, and what is said in it
// heard word by word. The page works the montage out of that (src/lib/film/sound-montage.ts) and plays it;
// what was heard there is then laid on the episode's edit in «حيدرة كت», on tracks of its own. Server only.

import { createHash, randomUUID } from "node:crypto";
import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { storage } from "@/lib/storage";
import { isAdmin } from "@config/site";
import { ProviderError } from "@/lib/jawad/server/providers/common";
import { demucsSplit, falFile, falReady } from "@/lib/jawad/server/providers/fal";
import { elevenTranscribe } from "@/lib/jawad/server/providers/elevenlabs";
import { checkMp3 } from "@/lib/jawad/student/audio";
import { addFile } from "@/lib/editor/generate";
import { NO_SOUND_FX, readTimeline, type SoundFx } from "@/lib/editor/model";
import { charged, priceOf, type Who } from "@/lib/editor/pricing";
import { editorTeamSeries, importAssets, isUuid, requireEditorProject, saveTimeline, stillOpen, type EditorProject } from "@/lib/editor/server";
import { isSoundTrack, laySound, type LaidTake, type LaidVoice } from "@/lib/editor/sound-lay";
import { mixWavs, parseWav, toWav } from "@/lib/editor/wav";
import { animeState, assemble, assetsOf, voicedTake } from "./anime-studio";
import { giftError, giftHeld } from "./anime-gift";
import { animeLines, speakerColors } from "./anime-lines";
import { ambienceOf, levelsOf, packLevels, readPlan, ROOMS, speechBits, type HeardWord, type MontagePlan, type Room } from "./sound-montage";
import { takesOf, voicesOf, type TakeLine, type VoiceRow } from "./sound-takes";
import { OWN_TRACK, wavSeconds } from "./voice-track";
import { castChoices, voiceCast, voicesReady } from "./voices";
import { payerOf } from "./usage";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmProject } from "./types";

const db = () => createAdminClient();
type User = { id: string; email?: string | null };
type Span = [number, number];

/** A take's reading is given up on after this (the server stopped in the middle of it). */
const READING_MS = 14 * 60_000;
/** The longest take: a whole minute and its opening sheet. */
const MAX_TAKE_MS = 130_000;
const MAX_WAV = 40 * 1024 * 1024;
const soundKey = (takeId: string) => `sound:${takeId}`;
const voicesDir = (project: FilmProject) => `${projectDir(project)}/voices`;

// ───────────── what the page shows ─────────────

export interface SoundLine {
  key: string;
  scene: string;
  sceneTitle: string;
  speaker: string;
  color: string;
  line: string;
  feeling?: string;
  voice: { id: string; url: string; uploaded: boolean; name: string; durationMs: number | null; /** the line's words changed since */ changed: boolean } | null;
}
export interface TakeRead {
  at: string;
  high: boolean;
  lengthMs: number;
  /** nobody is heard and nothing sounds: the file has no sound */
  silent: boolean;
  /** its dialogue's and its ambience's levels every 10 ms (packLevels) */
  levels: string;
  bed: string;
  /** null: the words could not be heard, the waves alone were read */
  words: HeardWord[] | null;
  /** its own sound, and the same with no dialogue */
  ownUrl: string | null;
  bedUrl: string | null;
  plan: MontagePlan;
}
export interface SoundTake {
  id: string;
  name: string;
  url: string | null;
  scenes: { id: string; title: string; from: number; to: number }[];
  plays: Span[];
  lines: TakeLine[];
  mute: boolean;
  /** made with the person's voices («الأصوات قبل التوليد») */
  voiced: boolean;
  lengthMs: number;
  reading: boolean;
  read: TakeRead | null;
}
export interface SoundView {
  episode: string;
  /** what the server can do: speak lines (ElevenLabs), take a dialogue off its ambience, hear words */
  can: { speak: boolean; read: boolean; hear: boolean };
  lines: SoundLine[];
  cast: Record<string, string>;
  choices: { value: string; name: string; group: "mine" | "ready" }[];
  takes: SoundTake[];
  /** the episode's edit in «حيدرة كت»: whether the sound is on it, and the takes made since that are not in it */
  edit: { id: string; laid: boolean; missing: string[] } | null;
  /** «النقود الذكية» a minute of sound takes: read (the dialogue taken off + its words), hear (words only) */
  price: { read: number; hear: number };
}

const whoPays = async (project: FilmProject, user: User): Promise<Who> => {
  const payer = await payerOf(project.id, user);
  return { id: payer.id, email: payer.email, owner: isAdmin(payer.email), team: (await editorTeamSeries({ film_project_id: project.id, episode_id: null }))?.id ?? null };
};

const audioRows = async (projectId: string, prefix: "line:" | "sound:") => {
  const { data } = await db().from("film_assets").select("*").eq("project_id", projectId).eq("kind", "audio").like("ref_key", `${prefix}%`).order("created_at", { ascending: true });
  return (data ?? []) as FilmAsset[];
};
/** The newest reading of each take. */
const readsOf = (rows: FilmAsset[]) => new Map(rows.filter((r) => r.status === "uploaded").map((r) => [r.ref_key.slice(6), r]));

export async function soundView(project: FilmProject, user: User, episode: unknown): Promise<SoundView> {
  const state = animeState(project);
  const ep = state.episodes.find((e) => e.id === episode) ?? state.episodes[0];
  if (!ep) throw new UserError("ما فيه مشاهد بعد. اكتب السكربت واستخرج عناصره أول، وبعدها تلقى جمل الحلقة هنا.", 404);
  const all = animeLines(state);
  const colors = speakerColors(all);
  const lines = all.filter((l) => state.scenes.find((s) => s.id === l.genId)?.episode === ep.id);
  const [assets, spoken, heard, cast, choices, who] = await Promise.all([assetsOf(project.id), audioRows(project.id, "line:"), audioRows(project.id, "sound:"), voiceCast(project.id), voicesReady() ? castChoices(user) : [], whoPays(project, user)]);
  const takes = takesOf(state, ep.id, assets.filter((a) => a.kind === "video"));
  const voices = voicesOf(lines, spoken as (FilmAsset & VoiceRow)[]);
  const reads = readsOf(heard);
  const reading = new Set(heard.filter((r) => r.status === "generating" && Date.now() - Date.parse(r.created_at) < READING_MS).map((r) => r.ref_key.slice(6)));
  const kept = takes.map((t) => reads.get(t.take.id));

  const paths = [...takes.map((t) => t.take.storage_path), ...Object.values(voices).map((v) => v.row.storage_path), ...kept.flatMap((r) => (r ? [String(r.meta?.own ?? "") || null, r.storage_path] : []))].filter((p): p is string => !!p);
  const signed = new Map(paths.length ? ((await storage.from(FILM_BUCKET).createSignedUrls([...new Set(paths)], 6 * 3600)).data ?? []).map((s) => [s.path, s.signedUrl]) : []);
  const url = (p: unknown) => (typeof p === "string" ? signed.get(p) || null : null);
  const [stems, words] = await Promise.all([priceOf(who, "editor_price_stems", 1), priceOf(who, "editor_price_caption", 1)]);
  return {
    episode: ep.id,
    can: { speak: voicesReady(), read: falReady(), hear: !!process.env.ELEVENLABS_API_KEY },
    lines: lines.map((l): SoundLine => {
      const v = voices[l.key];
      const link = v ? url(v.row.storage_path) : null;
      return {
        key: l.key, scene: l.genId, sceneTitle: l.genName, speaker: l.speaker, color: colors[l.speaker], line: l.line, ...(l.feeling ? { feeling: l.feeling } : {}),
        voice: v && link ? { id: v.row.id, url: link, uploaded: v.row.meta?.uploaded === true, name: String(v.row.meta?.name ?? ""), durationMs: Number(v.row.meta?.durationMs ?? 0) || null, changed: v.changed } : null,
      };
    }),
    cast,
    choices: choices.map((c) => ({ value: c.value, name: c.name, group: c.group })),
    takes: takes.map((t, i): SoundTake => {
      const r = kept[i];
      return {
        id: t.take.id, name: t.name, url: url(t.take.storage_path), scenes: t.scenes, plays: t.plays, lines: t.lines, mute: t.mute, voiced: voicedTake(t.take), lengthMs: t.lengthMs, reading: !r && reading.has(t.take.id),
        read: r
          ? {
              at: r.created_at, high: r.meta?.high === true, lengthMs: Number(r.meta?.lengthMs ?? 0) || t.lengthMs, silent: r.meta?.silent === true, levels: String(r.meta?.levels ?? ""), bed: String(r.meta?.bed ?? ""),
              words: Array.isArray(r.meta?.words) ? (r.meta.words as HeardWord[]) : null, ownUrl: url(r.meta?.own), bedUrl: url(r.storage_path), plan: readPlan(r.meta?.plan),
            }
          : null,
      };
    }),
    edit: await editOf(state.deliverables.find((d) => d.episode === ep.id)?.editorId, user.id, takes.map((t) => t.take.id)),
    price: { read: stems.coins + words.coins, hear: words.coins },
  };
}

/** The episode's edit as it is now (null: none yet, or the person deleted it). */
async function openEdit(id: string | undefined, userId: string): Promise<EditorProject | null> {
  if (!id) return null;
  const p = await requireEditorProject(id, userId).catch((e) => {
    if (e instanceof UserError && e.status === 404) return null;
    throw e;
  });
  return p && !p.purged_at ? p : null;
}
/** The library's files by the film's file they are (a take brought in twice has two). */
async function libraryOf(editorId: string) {
  const { data } = await db().from("editor_assets").select("id,kind,status,meta").eq("project_id", editorId);
  const rows = ((data ?? []) as { id: string; kind: string; status: string; meta: Record<string, unknown> | null }[]).filter((r) => r.status === "ready");
  return { rows, of: (filmId: string) => rows.filter((r) => r.meta?.sourceId === filmId).map((r) => r.id) };
}
async function editOf(id: string | undefined, userId: string, takes: string[]): Promise<SoundView["edit"]> {
  const p = await openEdit(id, userId).catch(() => null);
  if (!p) return null;
  const tl = readTimeline(p.timeline);
  const lib = await libraryOf(p.id);
  const used = new Set(tl.tracks.flatMap((t) => t.clips.map((c) => c.assetId)));
  return { id: p.id, laid: tl.tracks.some(isSoundTrack), missing: takes.filter((t) => !lib.of(t).some((a) => used.has(a))) };
}

// ───────────── the person's own voices ─────────────

/** Where the page puts a voice the person brought: one line's, or (`hear`) a sound that is only heard. */
export async function voiceUrl(project: FilmProject, mime: unknown, toHear: unknown) {
  const ext = OWN_TRACK.mimes[String(mime)];
  if (!ext) throw new UserError("ملف صوت MP3 أو WAV فقط.", 400);
  const { data, error } = await storage.from(FILM_BUCKET).createSignedUploadUrl(`${voicesDir(project)}/${toHear === true ? "hear" : "line"}-${randomUUID()}.${ext}`);
  if (error) throw error;
  return { path: data.path, token: data.token };
}

/** An uploaded voice as it arrived: its bytes, its kind and its length. */
async function arrived(project: FilmProject, file: unknown, as: "line" | "hear") {
  const dir = voicesDir(project);
  const path = String(file ?? "");
  if (!path.startsWith(`${dir}/${as}-`) || !/^[0-9a-f-]{36}\.(mp3|wav)$/.test(path.slice(dir.length + as.length + 2))) throw new UserError("ملف غير صحيح.", 400);
  const f = await storage.from(FILM_BUCKET).download(path);
  if (f.error || !f.data) throw new UserError("ما وصل الملف؛ جرّب ترفعه مرة ثانية.", 409);
  const bytes = new Uint8Array(await f.data.arrayBuffer());
  if (!bytes.length || bytes.length > OWN_TRACK.maxBytes) throw new UserError("حجم الملف أكبر من ١٥ ميجا.", 400);
  const mp3 = path.endsWith(".mp3");
  const seconds = mp3 ? ((c) => (c.ok ? c.seconds : null))(checkMp3(bytes)) : wavSeconds(bytes);
  if (!seconds) throw new UserError("ما قدرنا نقرا هذا الملف؛ احفظه MP3 أو WAV وارفعه من جديد.", 400);
  return { path, bytes, seconds, mime: mp3 ? "audio/mpeg" : "audio/wav" };
}

/** «⬆️ ارفع صوتك»: the uploaded file becomes the line's voice (the ones before it stay in the library). */
export async function voiceConfirm(project: FilmProject, b: { key?: unknown; path?: unknown; name?: unknown }) {
  const line = animeLines(animeState(project)).find((l) => l.key === b.key);
  if (!line) throw new UserError("ما لقينا هذي الجملة؛ يمكن تغيّر المشهد.", 404);
  const f = await arrived(project, b.path, "line");
  const name = String(b.name ?? "").slice(0, 160);
  const { error } = await db().from("film_assets").insert({
    project_id: project.id, kind: "audio", ref_key: `line:${line.key}`, storage_path: f.path, file_name: name || f.path.split("/").pop(), mime: f.mime, bytes: f.bytes.length, status: "generated",
    meta: { uploaded: true, speaker: line.speaker, text: line.line, name, durationMs: Math.round(f.seconds * 1000) },
  });
  if (error) throw error;
}

const refuse = (err: unknown): never => {
  if (err instanceof ProviderError) {
    console.error("anime sound", err.detail);
    throw new UserError(err.userMessage, 502);
  }
  throw err;
};
/** The free film stops here: voices and sound are not in it. */
export async function soundGift(project: FilmProject) {
  const held = await giftHeld(project);
  if (held) throw giftError("sound", held);
}

const hear = async (who: Who, file: Blob, name: string, minutes: number): Promise<HeardWord[]> => {
  const r = await charged(who, "editor_price_caption", minutes, "سماع الكلام في ستوديو الأنمي", () => elevenTranscribe({ file, name, languageCode: "ar" }).catch(refuse));
  return r.words.map((w) => ({ w: w.text, s: Math.round(w.start * 1000), e: Math.round(w.end * 1000) }));
};

/** «⬆️ ارفع أصواتك مرة وحدة»: the words said in the files, joined into one sound, so the page knows which line each is. */
export async function hearVoice(project: FilmProject, user: User, b: { path?: unknown }) {
  await soundGift(project);
  const f = await arrived(project, b.path, "hear");
  try {
    return { words: await hear(await whoPays(project, user), new Blob([new Uint8Array(f.bytes)], { type: f.mime }), f.path.split("/").pop()!, Math.ceil(f.seconds / 60)), seconds: f.seconds };
  } finally {
    // (it was only to be heard: each line's own file is brought by itself)
    await storage.from(FILM_BUCKET).remove([f.path]).catch(() => null);
  }
}

// ───────────── «🌊 اقرا الأمواج» ─────────────

async function takeRow(project: FilmProject, id: unknown): Promise<FilmAsset> {
  const { data } = isUuid(id) ? await db().from("film_assets").select("*").eq("id", id).eq("project_id", project.id).eq("kind", "video").maybeSingle() : { data: null };
  if (!data) throw new UserError("ما لقينا هذا المقطع.", 404);
  return data as FilmAsset;
}

/** Where the page puts a take's own sound (the browser takes it out of the video). */
export async function readUrl(project: FilmProject, take: unknown) {
  await soundGift(project);
  const row = await takeRow(project, take);
  const { data, error } = await storage.from(FILM_BUCKET).createSignedUploadUrl(`${voicesDir(project)}/sound-${row.id}-own-${Date.now()}.wav`);
  if (error) throw error;
  return { path: data.path, token: data.token };
}

/**
 * A take's sound read once: its dialogue taken off its ambience, the levels of the two every 10 ms, and the words said in
 * it with their times. Reading it again (a cleaner separation) keeps what the person had set on it.
 */
export async function readTake(project: FilmProject, user: User, b: { take?: unknown; path?: unknown; silent?: unknown; high?: unknown }) {
  const take = await takeRow(project, b.take);
  const rows = (await audioRows(project.id, "sound:")).filter((r) => r.ref_key === soundKey(take.id));
  if (rows.some((r) => r.status === "generating" && Date.now() - Date.parse(r.created_at) < READING_MS)) throw new UserError("هذا المقطع ينقرا الحين؛ انتظره شوي.", 409);
  const before = rows.filter((r) => r.status === "uploaded").at(-1);
  const plan = before?.meta?.plan ? { plan: before.meta.plan } : {};
  const add = async (row: Record<string, unknown>) => {
    const { data, error } = await db().from("film_assets").insert({ project_id: project.id, kind: "audio", ref_key: soundKey(take.id), mime: "audio/wav", ...row }).select().single();
    if (error) throw error;
    return data as FilmAsset;
  };
  /** the earlier readings of this take, and the ones that never came, with their files */
  const clear = async (keep: string) => {
    for (const r of rows.filter((x) => x.id !== keep)) {
      const files = [r.storage_path, r.meta?.own].filter((p): p is string => typeof p === "string" && !!p);
      await db().from("film_assets").delete().eq("id", r.id);
      if (files.length) await storage.from(FILM_BUCKET).remove(files).catch(() => null);
    }
  };
  // a video with no sound in it: nothing to read, the voices are laid on it by hand
  if (b.silent === true) {
    const row = await add({ storage_path: null, status: "uploaded", meta: { silent: true, ...plan } });
    await clear(row.id);
    return;
  }

  await soundGift(project);
  const path = String(b.path ?? "");
  const stem = `${voicesDir(project)}/sound-${take.id}-own-`;
  if (!path.startsWith(stem) || !/^\d{10,16}\.wav$/.test(path.slice(stem.length))) throw new UserError("ملف غير صحيح.", 400);
  if (!falReady()) throw new UserError("فصل الحوار عن الأجواء غير مفعّل على الخادم.", 503);
  const high = b.high === true;
  const row = await add({ storage_path: null, status: "generating", meta: { own: path, high } });
  try {
    const got = await storage.from(FILM_BUCKET).download(path);
    if (got.error || !got.data) throw new UserError("ما وصل صوت المقطع؛ جرّب مرة ثانية.", 409);
    const file = Buffer.from(await got.data.arrayBuffer());
    if (file.length > MAX_WAV) throw new UserError("صوت هذا المقطع كبير؛ المقاطع لين دقيقتين.", 400);
    let own: ReturnType<typeof parseWav>;
    try {
      own = parseWav(file);
    } catch {
      throw new UserError("ما قدرنا نقرا صوت هذا المقطع.", 400);
    }
    const lengthMs = Math.round((own.channels[0].length / own.rate) * 1000);
    if (lengthMs < 300 || lengthMs > MAX_TAKE_MS) throw new UserError("القراءة لمقاطع لين دقيقتين.", 400);
    const link = (await storage.from(FILM_BUCKET).createSignedUrl(path, 3600)).data?.signedUrl;
    if (!link) throw new UserError("ما وصل صوت المقطع؛ جرّب مرة ثانية.", 409);
    const who = await whoPays(project, user);
    const minutes = Math.ceil(lengthMs / 60_000);
    const parts = await charged(who, "editor_price_stems", minutes, "فصل الحوار عن الأجواء في ستوديو الأنمي", async () => {
      const urls = await demucsSplit(link, high ? "high" : "normal", high ? 420_000 : 240_000).catch(refuse);
      const [vocals, ...rest] = await Promise.all([urls.vocals, urls.drums, urls.bass, urls.other].map((u) => falFile(u))).catch(refuse);
      return { voice: parseWav(vocals), bed: mixWavs(rest.map((x) => parseWav(x))) };
    });
    const levels = levelsOf(parts.voice.channels, parts.voice.rate);
    const bed = parseWav(parts.bed);
    // the words: which line each stretch is. Without them the waves alone are read, less surely
    let words: HeardWord[] | null = [];
    if (speechBits(levels).length) {
      const mono = parts.voice.channels[0].map((x, i) => parts.voice.channels.reduce((n, d) => n + d[i], 0) / parts.voice.channels.length);
      words = process.env.ELEVENLABS_API_KEY
        ? await hear(who, new Blob([new Uint8Array(toWav(parts.voice.rate, [mono]))], { type: "audio/wav" }), "take.wav", minutes).catch((e) => {
            console.error("anime sound words", e);
            return null;
          })
        : null;
    }
    const bedPath = `${voicesDir(project)}/sound-${take.id}-bed-${Date.now()}.wav`;
    const up = await storage.from(FILM_BUCKET).upload(bedPath, parts.bed, { contentType: "audio/wav", upsert: true });
    if (up.error) throw up.error;
    const { error } = await db().from("film_assets").update({ storage_path: bedPath, bytes: parts.bed.length, status: "uploaded", meta: { own: path, high, lengthMs, levels: packLevels(levels), bed: packLevels(levelsOf(bed.channels, bed.rate)), words, ...plan } }).eq("id", row.id);
    if (error) throw error;
    await clear(row.id);
  } catch (e) {
    await db().from("film_assets").delete().eq("id", row.id);
    await storage.from(FILM_BUCKET).remove([path]).catch(() => null);
    throw e;
  }
}

/** What the person set on a take's montage (moved, dropped, cut…): kept with its reading. */
export async function savePlan(project: FilmProject, take: unknown, plan: unknown) {
  const row = readsOf(await audioRows(project.id, "sound:")).get(String(take));
  if (!row) throw new UserError("اقرا أمواج هذا المقطع أول.", 409);
  const { error } = await db().from("film_assets").update({ meta: { ...row.meta, plan: readPlan(plan) } }).eq("id", row.id);
  if (error) throw error;
}

// ───────────── «✂️ حطه في حيدرة كت» ─────────────

/** A take's montage as the page worked it out and played it. */
interface Asked {
  id: string;
  voices: { key: string; audio: string; from: number; to: number; at: number; gain: number; speed: number; ring: number }[];
  quiet: Span[];
  cuts: Span[];
  ambience: number;
  room: Room;
}
const ms = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_TAKE_MS * 2 ? Math.round(v) : null);
const spans = (v: unknown): Span[] =>
  (Array.isArray(v) ? v.slice(0, 200) : []).flatMap((s) => {
    const [a, b] = Array.isArray(s) ? [ms(s[0]), ms(s[1])] : [null, null];
    return a !== null && b !== null && b > a ? [[a, b] as Span] : [];
  });
const within = (v: unknown, a: number, b: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);

/** The page's request made safe. */
export function readAsked(v: unknown): Asked[] {
  return (Array.isArray(v) ? v.slice(0, 80) : []).flatMap((x): Asked[] => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    if (!isUuid(o.id)) return [];
    const voices = (Array.isArray(o.voices) ? o.voices.slice(0, 400) : []).flatMap((y): Asked["voices"] => {
      const p = (y && typeof y === "object" ? y : {}) as Record<string, unknown>;
      const [from, to, at] = [ms(p.from), ms(p.to), ms(p.at)];
      if (from === null || to === null || at === null || to - from < 20 || !isUuid(p.audio) || typeof p.key !== "string") return [];
      return [{ key: p.key.slice(0, 40), audio: p.audio, from, to, at, gain: within(p.gain, 0, 2, 1), speed: within(p.speed, 1, 1.25, 1), ring: Math.round(within(p.ring, 0, 600, 0)) }];
    });
    return [{ id: o.id, voices, quiet: spans(o.quiet), cuts: spans(o.cuts), ambience: within(o.ambience, 0.1, 1, 1), room: typeof o.room === "string" && o.room in ROOMS ? (o.room as Room) : "light" }];
  });
}

const roomFx = (room: Room): SoundFx | null => {
  const r = ROOMS[room];
  return r.effect ? { ...NO_SOUND_FX, effect: r.effect, mix: r.mix } : null;
};

/**
 * The episode's sound on its edit in «حيدرة كت»: its edit when there is one (`fresh`: assembled again), its clips as they
 * are, the voices on «حوار ١/٢» and each take's sound without its dialogue on «أجواء بدون كلام».
 */
export async function placeSound(project: FilmProject, user: User, b: { episode?: unknown; fresh?: unknown; takes?: unknown }) {
  const state = animeState(project);
  const ep = state.episodes.find((e) => e.id === b.episode);
  if (!ep) throw new UserError("الحلقة ما انلقت.", 404);
  const asked = readAsked(b.takes);
  if (!asked.length) throw new UserError("اقرا أمواج مقطع واحد على الأقل أول.", 409);
  const had = b.fresh === true ? null : await openEdit(state.deliverables.find((d) => d.episode === ep.id)?.editorId, user.id);
  let p = had ?? (await requireEditorProject(await assemble(project, user, state, ep.id), user.id));
  stillOpen(p);
  const lib = await libraryOf(p.id);
  const here = asked.filter((a) => lib.of(a.id).length);
  if (!here.length) throw new UserError("مقاطع الحلقة مو في مونتاجها الحالي؛ ركّب الحلقة من جديد مع الصوت.", 409);

  // the voices: this work's own lines, each brought into the library once
  const spoken = new Map((await audioRows(project.id, "line:")).map((r) => [r.id, r]));
  const lines = animeLines(state);
  const colors = speakerColors(lines);
  const wanted = [...new Set(here.flatMap((a) => a.voices.map((v) => v.audio)))].filter((id) => spoken.get(id)?.storage_path);
  const inLibrary = new Map(wanted.flatMap((id) => (lib.of(id)[0] ? [[id, lib.of(id)[0]] as const] : [])));
  const bring = wanted.filter((id) => !inLibrary.has(id));
  for (let i = 0; i < bring.length; i += 40) {
    const items = bring.slice(i, i + 40).map((id) => {
      const m = spoken.get(id)!.meta ?? {};
      return { source: "film", id, durationMs: Number(m.durationMs ?? 0) || null, name: `${String(m.speaker ?? "")}: ${String(m.text ?? "")}`.slice(0, 80) };
    });
    for (const v of await importAssets(p, { items })) if (v.sourceId) inLibrary.set(v.sourceId, v.id);
  }

  const reads = readsOf(await audioRows(project.id, "sound:"));
  const laid = new Map<string, LaidTake>();
  const queue = [...here];
  // (two at a time: each holds the whole sound of a take in memory)
  await Promise.all(
    [0, 1].map(async () => {
      for (let a = queue.shift(); a; a = queue.shift()) {
        const read = reads.get(a.id);
        const silent = !read || read.meta?.silent === true;
        const name = state.scenes.find((s) => lines.some((l) => l.genId === s.id && a!.voices.some((v) => v.key === l.key)))?.title ?? ep.title;
        const take: LaidTake = {
          ambienceId: silent ? null : await bake(p, read, a, name, lib.rows),
          silent,
          ...(Number(read?.meta?.lengthMs) > 0 ? { lengthMs: Number(read!.meta!.lengthMs) } : {}),
          room: roomFx(a.room),
          voices: a.voices.flatMap((v): LaidVoice[] => {
            const assetId = inLibrary.get(v.audio);
            const speaker = lines.find((l) => l.key === v.key)?.speaker ?? String(spoken.get(v.audio)?.meta?.speaker ?? "");
            return assetId ? [{ assetId, from: v.from, to: v.to, at: v.at, gain: v.gain, speed: v.speed, ring: v.ring, ...(colors[speaker] ? { label: colors[speaker] } : {}) }] : [];
          }),
        };
        for (const id of lib.of(a.id)) laid.set(id, take);
      }
    }),
  );

  // laid on the edit as it is at this moment (the person may have it open in another window)
  for (let turn = 0; ; turn++) {
    const sounds = await soundedOf(p.id);
    const out = laySound(readTimeline(p.timeline), laid, (id) => sounds.has(id));
    if (!out) throw new UserError("ما لقينا مقاطع الحلقة في مونتاجها؛ ركّب الحلقة من جديد مع الصوت.", 409);
    const saved = await saveTimeline(p, { timeline: out.timeline, version: p.version, label: "مونتاج الصوت من ستوديو الأنمي", actor: "film" });
    if (saved.ok) return { editorId: p.id, fresh: !had, voices: out.voices, left: out.left };
    if (turn >= 3) throw new UserError("المونتاج يتغيّر في نافذة ثانية؛ وقّف التعديل فيها وجرّب مرة ثانية.", 409);
    p = await requireEditorProject(p.id, user.id);
  }
}

const soundedOf = async (editorId: string) => new Set((await libraryOf(editorId)).rows.filter((r) => r.kind === "audio" || (r.kind === "video" && r.meta?.hasAudio !== false)).map((r) => r.id));

/** A take's sound with no dialogue as a file of the edit's library: made once for each way it is set. null: its own sound. */
async function bake(p: EditorProject, read: FilmAsset, a: Asked, name: string, rows: { id: string; meta: Record<string, unknown> | null }[]): Promise<string | null> {
  if (!a.quiet.length && !a.cuts.length && a.ambience === 1) return null;
  const sig = createHash("sha1").update(JSON.stringify([read.id, a.quiet, a.cuts, a.ambience])).digest("hex");
  const had = rows.find((r) => r.meta?.made === "ambience" && r.meta.sig === sig);
  if (had) return had.id;
  const [own, bed] = await Promise.all(
    [read.meta?.own, read.storage_path].map(async (path) => {
      const f = await storage.from(FILM_BUCKET).download(String(path ?? ""));
      if (f.error || !f.data) throw new UserError("ما لقينا صوت أحد المقاطع؛ اقرا أمواجه من جديد.", 409);
      return parseWav(Buffer.from(await f.data.arrayBuffer()));
    }),
  );
  const out = ambienceOf(own.channels, bed.channels, own.rate, a.quiet, a.cuts, a.ambience);
  const file = await addFile(p, { bytes: toWav(own.rate, out), mime: "audio/wav", ext: "wav", kind: "audio", name: `أجواء بدون كلام · ${name}`, durationMs: Math.round((out[0].length / own.rate) * 1000), meta: { made: "ambience", sig } });
  return file.id;
}
