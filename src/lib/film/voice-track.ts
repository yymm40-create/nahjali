// «الأصوات قبل الفيديو»: the spoken lines of one generation, joined in order into one MP3 that Seedance gets as an
// audio reference (the model lip-syncs the characters to it and keeps it as the dialogue). Server only.

import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkMp3, joinMp3, mp3Kind, padMp3 } from "@/lib/jawad/student/audio";
import { joinWavs, parseWav } from "@/lib/editor/wav";
import { VIDEO_MODELS, VOICE_TRACK_LIMIT, type VideoModel } from "@config/film";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmProject } from "./types";
import { voiceLines } from "./voices";
import { packVoices, PAD_OVER, type VoicedLine, type VoicePack } from "./voices-first";

import { storage } from "@/lib/storage";
export { VOICE_TRACK_LIMIT };
const db = () => createAdminClient();

/** The spoken lines of a generation and whether each has its (current) audio; for the generation page. */
export async function voiceReadiness(projectId: string) {
  const [lines, { data }] = await Promise.all([
    voiceLines(projectId),
    db().from("film_assets").select("ref_key,meta,created_at").eq("project_id", projectId).eq("kind", "audio").like("ref_key", "line:%").order("created_at", { ascending: true }),
  ]);
  const latest = new Map<string, { text: string }>();
  for (const r of (data ?? []) as { ref_key: string; meta: Record<string, unknown> | null }[]) latest.set(r.ref_key.slice(5), { text: String(r.meta?.text ?? "") });
  return lines.map((l) => ({ key: l.key, genId: l.genId, speaker: l.speaker, line: l.line, spoken: latest.get(l.key)?.text === l.line }));
}

/**
 * Joins this generation's lines into one track and stores it with the project. Throws a clear message when a line
 * has no (current) audio yet or the track is outside what the model accepts.
 */
export async function buildVoiceTrack(project: FilmProject, genId: string, model: VideoModel) {
  const lines = (await voiceLines(project.id)).filter((l) => l.genId === genId);
  if (!lines.length) throw new UserError("ما فيه جمل منطوقة في هذا التوليد؛ ولّد الفيديو بدون أصوات.", 409);
  const { data } = await db().from("film_assets").select("*").eq("project_id", project.id).eq("kind", "audio").like("ref_key", "line:%").order("created_at", { ascending: true });
  const latest = new Map<string, FilmAsset>();
  for (const r of (data ?? []) as FilmAsset[]) latest.set(r.ref_key.slice(5), r);
  const missing = lines.filter((l) => {
    const a = latest.get(l.key);
    return !a?.storage_path || String(a.meta?.text ?? "") !== l.line;
  });
  if (missing.length) throw new UserError(`ولّد أصوات هذي الجمل أول: ${missing.map((l) => `«${l.line.slice(0, 30)}${l.line.length > 30 ? "…" : ""}»`).join("، ")}`, 409);

  const parts: Uint8Array[] = [];
  for (const l of lines) {
    const f = await storage.from(FILM_BUCKET).download(latest.get(l.key)!.storage_path!);
    if (f.error) throw new Error(`storage: ${f.error.message}`);
    parts.push(new Uint8Array(await f.data.arrayBuffer()));
  }
  const joined = joinMp3(parts);
  const check = checkMp3(joined);
  const lim = VOICE_TRACK_LIMIT[model];
  if (!check.ok) throw new UserError("ملفات الأصوات ما انضمّت بشكل صحيح؛ ولّدها من جديد.", 409);
  if (check.seconds > lim.maxSec) throw new UserError(`حوار هذا المقطع ${Math.ceil(check.seconds)} ثانية، و${VIDEO_MODELS[model].label} يقبل حتى ${lim.maxSec} ثانية من الصوت المرجعي. اطلب من المخرج يقسّم المقطع أو يقصّر الحوار.`, 409);

  // one shouted word is shorter than the generator takes: silence after it, never a refusal
  const track = check.seconds < lim.minSec ? padMp3(joined, lim.minSec + PAD_OVER) : joined;
  const path = `${projectDir(project)}/voices/track-${genId}-${Date.now()}.mp3`;
  const up = await storage.from(FILM_BUCKET).upload(path, track, { contentType: "audio/mpeg", upsert: false });
  if (up.error) throw new Error(`storage: ${up.error.message}`);
  return { path, seconds: check.seconds, speakers: [...new Set(lines.map((l) => l.speaker))], lines: lines.map((l) => `${l.speaker}: ${l.line}`) };
}

/** What the prompt tells the model about the attached dialogue (English, like the rest of the prompt). */
export const voiceTrackNote = (t: { seconds: number; speakers: string[]; lines: string[] }) =>
  `\n\nDIALOGUE AUDIO: the attached reference audio is the complete, final spoken dialogue of this shot (${[...(t.speakers.length ? [t.speakers.join(", ")] : []), `${Math.ceil(t.seconds)} s`].join("; ")}), in order. Lip-sync the speaking characters to it exactly and keep it as the only speech in the shot: do not generate, replace, translate or add any other voice or words. Ambient sound and music may be added softly under it. No subtitles or written text on screen.`;
/** The same for a prompt with little room (PixVerse V7). */
export const VOICE_TRACK_SHORT = "\n\n<<<audio_1>>> = the only spoken dialogue: the speaker says it in full, lips in sync; no other voice or words, no subtitles.";

// ───────────── «الحوار من جهازي»: the person's own recording of a shot's dialogue ─────────────

/** Seedance takes MP3 and WAV as reference audio, up to 15 MB. */
export const OWN_TRACK = { mimes: { "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav" } as Record<string, string>, maxBytes: 15 * 1024 * 1024 };

/** A plain PCM WAV made at least `minSec` long with silence after it; as it is when it is long enough or not plain PCM. */
export function padWav(b: Uint8Array, minSec: number): Buffer {
  const v = Buffer.from(b.buffer, b.byteOffset, b.length);
  if (wavSeconds(b) === null) return v;
  let at = 12, rate = 0, block = 1, bits = 16, pcm = false;
  while (at + 8 <= v.length) {
    const id = v.toString("ascii", at, at + 4), len = v.readUInt32LE(at + 4);
    if (id === "fmt ") [pcm, rate, block, bits] = [[1, 3, 0xfffe].includes(v.readUInt16LE(at + 8)), v.readUInt32LE(at + 16), v.readUInt16LE(at + 20) || 1, v.readUInt16LE(at + 22)];
    if (id === "data") {
      const sound = v.subarray(at + 8, Math.min(v.length, at + 8 + len));
      const more = Math.ceil((minSec * rate - sound.length) / block) * block;
      if (!pcm || more <= 0) return v;
      // (8-bit sound rests at 128, the others at 0; whatever followed the sound is left out)
      const out = Buffer.concat([v.subarray(0, at + 8), sound, Buffer.alloc(more, bits === 8 ? 128 : 0)]);
      out.writeUInt32LE(sound.length + more, at + 4);
      out.writeUInt32LE(out.length - 8, 4);
      return out;
    }
    at += 8 + len + (len % 2);
  }
  return v;
}

/** How long a WAV plays, from its header (null when it isn't a plain PCM WAV). */
export function wavSeconds(b: Uint8Array) {
  if (b.length < 44 || Buffer.from(b.subarray(0, 4)).toString("ascii") !== "RIFF" || Buffer.from(b.subarray(8, 12)).toString("ascii") !== "WAVE") return null;
  const v = Buffer.from(b.buffer, b.byteOffset, b.length);
  // walk the chunks: fmt gives the byte rate, data its length
  let at = 12;
  let byteRate = 0;
  while (at + 8 <= v.length) {
    const id = v.toString("ascii", at, at + 4);
    const len = v.readUInt32LE(at + 4);
    if (id === "fmt ") byteRate = v.readUInt32LE(at + 16);
    if (id === "data") return byteRate > 0 ? Math.round(((Math.min(len, v.length - at - 8) || 0) / byteRate) * 10) / 10 : null;
    at += 8 + len + (len % 2);
  }
  return null;
}

/** Where the page uploads the person's own sound of a shot (a film's generation, an anime scene or one-generation group). */
export async function trackUploadUrl(project: FilmProject, genId: string, mime: unknown) {
  const ext = OWN_TRACK.mimes[String(mime)];
  if (!ext) throw new UserError("ملف صوت MP3 أو WAV فقط.", 400);
  const { data, error } = await storage.from(FILM_BUCKET).createSignedUploadUrl(`${projectDir(project)}/voices/own-${genId}-${Date.now()}.${ext}`);
  if (error) throw error;
  return { path: data.path, token: data.token };
}

/** The upload is in: it is read, and becomes the shot's sound in place of the one before it. Its seconds (0: not readable). */
export async function confirmTrack(project: FilmProject, genId: string, file: unknown): Promise<number> {
  const dir = `${projectDir(project)}/voices`;
  const path = String(file ?? "");
  if (!path.startsWith(`${dir}/own-${genId}-`) || path.includes("..")) throw new UserError("ملف غير صحيح.", 400);
  const name = path.slice(dir.length + 1);
  const { data: list } = await storage.from(FILM_BUCKET).list(dir, { search: name });
  const size = Number(list?.find((f) => f.name === name)?.metadata?.size ?? 0);
  if (size <= 0 || size > OWN_TRACK.maxBytes) throw new UserError("ما وصل الملف أو حجمه أكبر من ١٥ ميجا.", 400);
  // how long it plays (the model's limits are checked when the video is sent, per model)
  const f = await storage.from(FILM_BUCKET).download(path);
  if (f.error) throw new Error(`storage: ${f.error.message}`);
  const bytes = new Uint8Array(await f.data.arrayBuffer());
  const mp3 = name.endsWith(".mp3") ? checkMp3(bytes) : null;
  if (mp3 && !mp3.ok) throw new UserError("ملف MP3 غير صالح.", 400);
  const seconds = mp3 ? mp3.seconds : (wavSeconds(bytes) ?? 0);
  await dropTrack(project.id, genId);
  const { error } = await db().from("film_assets").insert({
    project_id: project.id, kind: "audio", ref_key: `track:${genId}`, storage_path: path, file_name: name,
    mime: mp3 ? "audio/mpeg" : "audio/wav", bytes: size, status: "approved", meta: { uploaded: true, seconds },
  });
  if (error) throw error;
  return seconds;
}

export async function dropTrack(projectId: string, genId: string) {
  await db().from("film_assets").update({ status: "rejected" }).eq("project_id", projectId).eq("kind", "audio").eq("ref_key", `track:${genId}`).eq("status", "approved");
}

/** The person's own dialogue tracks of this project (one per shot, the latest), with links to hear them. */
export async function ownTracks(projectId: string) {
  const { data } = await db().from("film_assets").select("ref_key,storage_path,file_name,meta,created_at").eq("project_id", projectId).eq("kind", "audio").eq("status", "approved").like("ref_key", "track:%").order("created_at", { ascending: true });
  const rows = (data ?? []) as { ref_key: string; storage_path: string | null; file_name: string | null; meta: Record<string, unknown> | null }[];
  const latest = new Map(rows.map((r) => [r.ref_key.slice(6), r]));
  const list = [...latest.values()].filter((r) => r.storage_path);
  const signed = list.length ? (await storage.from(FILM_BUCKET).createSignedUrls(list.map((r) => r.storage_path!), 3600)).data ?? [] : [];
  return list.map((r, i) => ({ genId: r.ref_key.slice(6), url: signed[i]?.signedUrl ?? null, name: r.file_name ?? "", seconds: Number(r.meta?.seconds) || 0 }));
}

/** Whether the person put up his own sound for this shot. */
export async function hasTrack(projectId: string, genId: string) {
  const { data } = await db().from("film_assets").select("id").eq("project_id", projectId).eq("kind", "audio").eq("ref_key", `track:${genId}`).eq("status", "approved").limit(1).maybeSingle();
  return Boolean(data);
}

/** The person's own track of a shot as the video's reference audio (checked against the model's limits). */
export async function uploadedVoiceTrack(project: FilmProject, genId: string, model: VideoModel) {
  const { data } = await db().from("film_assets").select("*").eq("project_id", project.id).eq("kind", "audio").eq("ref_key", `track:${genId}`).eq("status", "approved").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const a = data as FilmAsset | null;
  if (!a?.storage_path) throw new UserError("ارفع ملف الحوار من جهازك أول (MP3 أو WAV)، أو اختر «أصنعه هنا».", 409);
  const seconds = Number(a.meta?.seconds) || 0;
  const lim = VOICE_TRACK_LIMIT[model];
  if (seconds > lim.maxSec) throw new UserError(`ملف الحوار ${Math.ceil(seconds)} ثانية، و${VIDEO_MODELS[model].label} يقبل حتى ${lim.maxSec} ثانية. قصّه أو قسّم المقطع.`, 409);
  // (an anime scene's own recording may be a shout that is in no line of it: it goes with no names)
  const lines = genId.startsWith("EP") ? [] : (await voiceLines(project.id)).filter((l) => l.genId === genId);
  const path = seconds && seconds < lim.minSec ? await paddedTrack(project, genId, a.storage_path, lim.minSec + PAD_OVER) : a.storage_path;
  return { path, seconds: seconds || lim.minSec, speakers: [...new Set(lines.map((l) => l.speaker))], lines: lines.map((l) => `${l.speaker}: ${l.line}`) };
}

/** A copy of a short sound with silence after it (the person's own file is not touched). */
async function paddedTrack(project: FilmProject, genId: string, from: string, minSec: number): Promise<string> {
  const f = await storage.from(FILM_BUCKET).download(from);
  if (f.error) throw new Error(`storage: ${f.error.message}`);
  const bytes = new Uint8Array(await f.data.arrayBuffer());
  const mp3 = from.endsWith(".mp3");
  const path = `${projectDir(project)}/voices/track-${genId}-${Date.now()}.${mp3 ? "mp3" : "wav"}`;
  const up = await storage.from(FILM_BUCKET).upload(path, mp3 ? padMp3(bytes, minSec) : padWav(bytes, minSec), { contentType: mp3 ? "audio/mpeg" : "audio/wav", upsert: false });
  if (up.error) throw new Error(`storage: ${up.error.message}`);
  return path;
}

// ───────────── «الأصوات قبل التوليد»: an anime scene's finished voices (src/lib/film/voices-first.ts) ─────────────

/**
 * The voices of a generation as the reference sounds its generator takes: a line's own file as it is, a copy with silence
 * after it when it is shorter than the generator takes, or several joined in order. `pathOf`: where a line's voice is.
 */
export async function voiceFiles(project: FilmProject, genId: string, model: VideoModel, lines: VoicedLine[], pathOf: (key: string) => string): Promise<{ pack: VoicePack; paths: string[] }> {
  const label = VIDEO_MODELS[model].label;
  const least = VOICE_TRACK_LIMIT[model].minSec + PAD_OVER;
  // each as it really is: its bytes, its length, and what it can be joined with (another rate or format would play wrong)
  const sounds = new Map(
    await Promise.all(
      lines.map(async (l) => {
        const f = await storage.from(FILM_BUCKET).download(pathOf(l.key));
        const bytes = f.error || !f.data ? null : new Uint8Array(await f.data.arrayBuffer());
        const wav = bytes && wavSeconds(bytes);
        const seconds = bytes && (wav ?? checkMp3(bytes).seconds);
        if (!bytes || !seconds) throw new UserError(`ما قدرنا نقرا صوت «${l.line.slice(0, 40)}»؛ اصنعه من جديد أو ارفعه.`, 409);
        return [l.key, { bytes, seconds, wav: wav !== null, kind: wav === null ? (mp3Kind(bytes) ?? l.key) : "wav" }] as const;
      }),
    ),
  );
  const real = lines.map((l) => ({ ...l, ms: Math.round(sounds.get(l.key)!.seconds * 1000) }));
  const pack = packVoices(model, real, (part) => new Set(part.map((l) => sounds.get(l.key)!.kind)).size === 1);
  if (!pack) throw new UserError(packVoices(model, real) ? `أصوات هذا الحوار ملفاتها بصيغ مختلفة، و${label} ياخذها ملف واحد. اصنعها كلها هنا أو ارفعها كلها MP3، أو اختر HappyWan.` : `أصوات هذا الحوار أطول من اللي ياخذه ${label}.`, 409);
  const stamp = Date.now();
  const paths = await Promise.all(
    pack.files.map(async (part, i) => {
      const its = part.map((l) => sounds.get(l.key)!);
      if (its.length === 1 && its[0].seconds >= least) return pathOf(part[0].key);
      const wav = its[0].wav;
      const whole = its.length === 1 ? its[0].bytes : wav ? joinWavs(its.map((x) => parseWav(Buffer.from(x.bytes)))) : joinMp3(its.map((x) => x.bytes));
      const path = `${projectDir(project)}/voices/track-${genId}-${stamp}-${i + 1}.${wav ? "wav" : "mp3"}`;
      const up = await storage.from(FILM_BUCKET).upload(path, wav ? padWav(whole, least) : padMp3(whole, least), { contentType: wav ? "audio/wav" : "audio/mpeg", upsert: false });
      if (up.error) throw new Error(`storage: ${up.error.message}`);
      return path;
    }),
  );
  return { pack, paths };
}
