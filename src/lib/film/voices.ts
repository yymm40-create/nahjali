// The film maker's «الأصوات»: every Arabic line the director wrote for the approved generations (dialogue_ar), a voice
// cast for each speaker (the person's own voices from JAWAD AI's library, or ElevenLabs' ready voices), and each line
// spoken with Eleven v4 into the project's audio files (an Arabic line through «النطق الدقيق» first: the words whose
// sound depends on their vowels, said right). Server only. Charged like the other film operations (reserve → settle on
// success → refund on failure).

import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { ACCOUNT_VOICE, ANY_VOICE, DICTION_USD_PER_K, ELEVEN_PRICE } from "@config/jawad/generators";
import { DICTION_VALUES, mostlyArabic, type Diction } from "@config/jawad/diction";
import { keyConfigured } from "@/lib/jawad/server/runtime";
import { generatorById } from "@config/jawad/generators";
import { elevenAccountVoices, elevenPremadeVoices, elevenSpeech } from "@/lib/jawad/server/providers/elevenlabs";
import { ProviderError } from "@/lib/jawad/server/providers/common";
import { audioDurationMs, resolveVoice } from "@/lib/jawad/server/voices";
import { prepareSpeech, prepareSpeechBatch, type PreparedSpeech } from "@/lib/jawad/server/diction";
import { createHmac, timingSafeEqual } from "node:crypto";
import { directorVersions } from "./director";
import { isAdmin } from "@config/site";
import { failJob, startJob, succeedJob } from "./usage";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmProject } from "./types";
import { animeLines, characterNames, dialogueLines, LINE_KEY, withLine } from "./anime-lines";
import { readAnimeState } from "@config/film-anime-studio";

import { storage } from "@/lib/storage";
import { FAULT_787, isPlatformFault, maskPlatformFault } from "@/lib/platform-fault";
const db = () => createAdminClient();
const MODEL = "eleven_v4";
// If the account's ElevenLabs plan does not have the newest model yet, the line is spoken with the one before it
const FALLBACK_MODEL = "eleven_v3";

/**
 * Speaks a line; a 4xx about the model or the language flag (never billed) is tried once more the other way.
 * Anything else is reported as it is.
 */
async function speak(o: { voiceId: string; text: string; languageCode?: string }) {
  // the film maker's voices are ElevenLabs only (the owner's order, 24 October 2026)
  try {
    return { audio: await elevenSpeech({ ...o, model: MODEL, stability: 0.5 }), model: MODEL };
  } catch (e) {
    const d = e instanceof ProviderError ? e.detail.toLowerCase() : "";
    if (/model/.test(d) && /(not found|invalid|does not exist|not available|unknown|unsupported|not allowed)/.test(d)) {
      return { audio: await elevenSpeech({ ...o, model: FALLBACK_MODEL, stability: 0.5 }), model: FALLBACK_MODEL };
    }
    if (/language_code|language/.test(d) && o.languageCode) {
      return { audio: await elevenSpeech({ voiceId: o.voiceId, text: o.text, model: MODEL, stability: 0.5 }), model: MODEL };
    }
    throw e;
  }
}

const ONLY_ELEVEN = "أصوات المشهد السينمائي من ElevenLabs بس؛ اختر صوتًا من ElevenLabs أو صمّم صوتًا جديدًا بالوصف.";

/** The owner sees what went wrong; everyone else a clean sentence. */
function voiceFailure(e: unknown, email?: string | null) {
  const base = e instanceof ProviderError ? e.userMessage : "تعذّر توليد الصوت الآن. لم يُخصم منك شيء.";
  if (!isAdmin(email)) return base;
  const detail = e instanceof ProviderError ? e.detail : e instanceof Error ? e.message : String(e);
  return `${base} (للمالك: ${detail.slice(0, 400)})`;
}

export interface VoiceLine {
  /** genId:index — stable while the generation's approved version stays the same. */
  key: string;
  genId: string;
  genName: string;
  index: number;
  speaker: string;
  line: string;
  /** «ستوديو الأنمي»: how it is said, when the script notes it beside the name */
  feeling?: string;
}

/** Whether the film maker can speak lines (the ElevenLabs key is on the server). */
export const voicesReady = () => keyConfigured(generatorById("elevenlabs-eleven-v4")!);

/** The spoken lines of the approved generations, in the generation map's order («ستوديو الأنمي»: its scenes' lines). */
export async function voiceLines(projectId: string): Promise<VoiceLine[]> {
  const versions = await directorVersions(projectId);
  if (!versions.length) {
    // an anime work has no director's versions: its scenes are kept in the project itself
    const { data } = await db().from("film_projects").select("intake").eq("id", projectId).maybeSingle();
    const anime = readAnimeState(data?.intake);
    if (anime) return animeLines(anime);
  }
  const map = versions.filter((v) => v.kind === "dir_map" && v.status === "approved").at(-1)?.data.generation_map ?? [];
  const approved = versions.filter((v) => v.kind === "dir_generation" && v.status === "approved");
  const ids = [...new Set([...map.map((g) => g.id), ...approved.map((v) => v.ref_key)])].filter((g) => approved.some((v) => v.ref_key === g));
  return ids.flatMap((g) => {
    const v = approved.filter((x) => x.ref_key === g).at(-1)!;
    const name = map.find((m) => m.id === g)?.name ?? "";
    return (v.data.dialogue_ar ?? [])
      .filter((d) => d.line?.trim())
      .map((d, index) => ({ key: `${g}:${index}`, genId: g, genName: name, index, speaker: (d.speaker || "الراوي").trim().slice(0, 80), line: d.line.trim() }));
  });
}

/**
 * How a chosen voice is written in the cast table: its check (ملف 0025) takes «p:» and «v:» only, so one of the site's
 * ElevenLabs account («c:<20 letters>») is written as a «p:» no ready voice can have — the word «account» before its
 * letters — and read back as «c:». Without it the owner's own series voices were refused by the table and never saved.
 */
export const castRow = {
  write: (voice: string) => (ACCOUNT_VOICE.test(voice) ? `p:account${voice.slice(2)}` : voice),
  read: (voice: string) => voice.replace(/^p:account(?=[A-Za-z0-9]{16,25}$)/, "c:"),
};

export async function voiceCast(projectId: string): Promise<Record<string, string>> {
  const { data } = await db().from("film_voice_cast").select("speaker, voice").eq("project_id", projectId);
  return Object.fromEntries((data ?? []).map((r) => [r.speaker as string, castRow.read(r.voice as string)]));
}

/** The latest spoken file of each line. */
export async function lineAudios(projectId: string) {
  const { data } = await db().from("film_assets").select("*").eq("project_id", projectId).eq("kind", "audio").like("ref_key", "line:%").order("created_at", { ascending: true });
  const rows = ((data ?? []) as FilmAsset[]).filter((r) => r.status !== "rejected");
  const latest = new Map<string, FilmAsset>();
  for (const r of rows) latest.set(r.ref_key.slice(5), r);
  const list = [...latest.values()].filter((r) => r.storage_path);
  const links = list.length ? ((await storage.from(FILM_BUCKET).createSignedUrls(list.map((r) => r.storage_path!), 3600)).data ?? []) : [];
  return list.map((r, i) => ({ key: r.ref_key.slice(5), url: links[i]?.signedUrl ?? "", text: String(r.meta?.text ?? ""), voice: String(r.meta?.voice ?? ""), durationMs: Number(r.meta?.durationMs ?? 0) || null, createdAt: r.created_at }));
}

type Chooser = { id: string; email?: string | null };

/**
 * The voices to choose from: the person's ElevenLabs voices in the library, then ElevenLabs' ready voices (ElevenLabs
 * only). The site's owner also sees the voices kept in the site's ElevenLabs account (their series' characters, made at
 * elevenlabs.io): they are theirs, and nobody else's to use.
 */
export async function castChoices(user: Chooser) {
  const [{ data }, account] = await Promise.all([
    db().from("jawad_voices").select("id, name, origin, provider, provider_voice_id").eq("user_id", user.id).order("created_at", { ascending: false }),
    isAdmin(user.email) ? elevenAccountVoices().catch(() => []) : [],
  ]);
  const mine = (data ?? [])
    .filter((r) => {
      const raw = (r as { provider?: string }).provider;
      return raw !== "minimax" && raw !== "jawad";
    })
    .map((r) => ({ value: `v:${r.id}`, name: r.name as string, group: "mine" as const, provider: "elevenlabs" as const }));
  const inLibrary = new Set((data ?? []).map((r) => String((r as { provider_voice_id?: string }).provider_voice_id ?? "")));
  const kept = account
    .filter((v) => !inLibrary.has(v.voiceId))
    .map((v) => ({ value: `c:${v.voiceId}`, name: v.name, group: "mine" as const, provider: "elevenlabs" as const }));
  const ready = await elevenPremadeVoices()
    .then((l) => l.map((v) => ({ value: `p:${v.voiceId}`, name: `${v.name}${v.labels.gender ? ` · ${v.labels.gender === "male" ? "رجل" : v.labels.gender === "female" ? "امرأة" : v.labels.gender}` : ""}`, group: "ready" as const, provider: "elevenlabs" as const })))
    .catch(() => []);
  return [...mine, ...kept, ...ready];
}

/** A voice this person may pick: a ready one or their library's; one of the account's («c:») is the owner's only. */
const mayPick = (user: Chooser, voice: string) => ANY_VOICE.test(voice) || (ACCOUNT_VOICE.test(voice) && isAdmin(user.email));

export async function setCast(project: FilmProject, user: Chooser, speaker: unknown, voice: unknown) {
  const s = typeof speaker === "string" ? speaker.trim() : "";
  const v = typeof voice === "string" ? voice : "";
  if (!mayPick(user, v)) throw new UserError("اختر صوتًا.", 400);
  const lines = await voiceLines(project.id);
  if (!lines.some((l) => l.speaker === s)) throw new UserError("هذه الشخصية ليست في جمل الفيلم.", 400);
  const ok = await resolveVoice(user.id, v);
  if (!ok.ok) throw new UserError(ok.reason, 400);
  if (ok.provider !== "elevenlabs") throw new UserError(ONLY_ELEVEN, 400);
  const { error } = await db().from("film_voice_cast").upsert({ project_id: project.id, speaker: s, voice: castRow.write(v), updated_at: new Date().toISOString() });
  if (error) throw error;
}

/**
 * «عدّل النص»: the person corrects a line's words or diacritics before it is spoken. The line is changed in the
 * approved generation itself (so the voice, the video's prompt and the montage all read the same words); its old
 * audio no longer matches and is made again.
 */
export async function editLine(project: FilmProject, key: unknown, text: unknown) {
  const line = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 1000);
  if (line.length < 1) throw new UserError("اكتب الجملة.", 400);
  if (LINE_KEY.test(String(key ?? ""))) return editAnimeLine(project, String(key), line);
  const m = /^(GEN-\d{2,3}):(\d{1,3})$/.exec(String(key ?? ""));
  if (!m) throw new UserError("طلب غير صحيح.", 400);
  const versions = await directorVersions(project.id);
  const v = versions.filter((x) => x.kind === "dir_generation" && x.ref_key === m[1] && x.status === "approved").at(-1);
  const list = [...(v?.data.dialogue_ar ?? [])].filter((d) => d.line?.trim());
  const i = Number(m[2]);
  if (!v || !list[i]) throw new UserError("ما لقينا هذه الجملة؛ ربما تغيّر التوليد.", 404);
  const old = list[i].line.trim();
  list[i] = { ...list[i], line };
  // the same words in the video's prompt follow the change
  const p = typeof v.data.prompt === "string" ? replaceLineInPrompt(v.data.prompt, old, line, i, list.length) : null;
  const { error } = await db().from("film_versions").update({ data: { ...v.data, dialogue_ar: list, prompt: p ? p.prompt : v.data.prompt } }).eq("id", v.id);
  if (error) throw error;
  return { key: `${m[1]}:${i}`, line, inPrompt: Boolean(p?.found) };
}

/** The same in «ستوديو الأنمي»: the line changes in its scene's dialogue, and in the prompts that quote it. */
async function editAnimeLine(project: FilmProject, key: string, line: string) {
  const { animeState, saveState } = await import("./anime-studio");
  const { data } = await db().from("film_projects").select("intake").eq("id", project.id).maybeSingle();
  const state = animeState({ ...project, intake: data?.intake ?? project.intake });
  const [, id, n] = LINE_KEY.exec(key)!;
  const index = Number(n);
  const names = characterNames(state);
  const scene = state.scenes.find((s) => s.id === id);
  const old = scene ? dialogueLines(scene.dialogue, names)[index]?.line : undefined;
  const dialogue = scene && old ? withLine(scene.dialogue, index, line, names) : null;
  if (!scene || !old || !dialogue) throw new UserError("ما لقينا هذه الجملة؛ ربما تغيّر المشهد.", 404);
  let found = false;
  const follow = (prompt: string, scenes: string[]) => {
    const its = animeLines(state).filter((l) => scenes.includes(l.genId));
    const r = replaceLineInPrompt(prompt, old, line, its.findIndex((l) => l.key === key), its.length);
    found ||= r.found;
    return r.prompt;
  };
  if (scene.prompt) scene.prompt = follow(scene.prompt, [id]);
  for (const g of state.episodes.flatMap((e) => e.groups ?? [])) if (g.prompt && g.scenes.includes(id)) g.prompt = follow(g.prompt, g.scenes);
  scene.dialogue = dialogue;
  await saveState(project, state);
  return { key, line, inPrompt: found };
}

const MARKS = "[\\u0640\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]*";
const escape = (c: string) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const QUOTED = /"[^"\n]*"|“[^”\n]*”|«[^»\n]*»/gu;
const ARABIC_CHAR = /[\u0600-\u06FF]/;

/**
 * A line of the dialogue changed: its words in the video's prompt change too. The old words exactly; else the same
 * words with other diacritics (or none, or other spaces); else, when the prompt quotes exactly one Arabic line per line
 * of the dialogue, the i-th of those quotes. Pure.
 */
export function replaceLineInPrompt(prompt: string, old: string, line: string, i: number, count: number): { prompt: string; found: boolean } {
  if (old && prompt.includes(old)) return { prompt: prompt.split(old).join(line), found: true };
  const bare = old.replace(new RegExp(MARKS.slice(0, -1) + "+", "gu"), "").replace(/\s+/g, " ").trim();
  if (bare) {
    const loose = new RegExp([...bare].map((c) => (c === " " ? "\\s+" : escape(c) + MARKS)).join(""), "gu");
    if (loose.test(prompt)) return { prompt: prompt.replace(loose, () => line), found: true };
  }
  const quotes = [...prompt.matchAll(QUOTED)].filter((q) => ARABIC_CHAR.test(q[0]));
  if (quotes.length === count && quotes[i]?.index !== undefined) {
    const q = quotes[i];
    const at = q.index!;
    return { prompt: prompt.slice(0, at + 1) + line + prompt.slice(at + q[0].length - 1), found: true };
  }
  return { prompt, found: false };
}

/** Speaks one line with its speaker's voice (Eleven v4) and keeps it with the project. */
/** The feeling asked for, as Eleven v4 reads it: one short word or phrase between [ ] (e.g. [whispers], [excited]). */
export const cleanEmotion = (v: unknown) => String(v ?? "").replace(/[\[\]\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
/** ElevenLabs reads a feeling between [ ] (a sound written like "(laughs)" is taken as its word). */
const elevenFeeling = (e: string) => e.replace(/[()]/g, "").trim();

/** «طريقة كتابة النطق»: one of the three (precise IPA, spelled out, or as written); anything else is the default «دقيق». */
export const cleanDiction = (v: unknown): Diction => (DICTION_VALUES.some((d) => d.value === v) ? (v as Diction) : "precise");

// ───────────── «ولّد كل الجمل»: the lines' pronunciation prepared in one Claude call ─────────────

/** Lines prepared in one request at most (the page sends a longer film in groups). */
export const PREPARE_MAX_LINES = 40;
/** How long a prepared line may wait for its turn to be spoken. */
const PREPARED_TTL_MS = 2 * 3600_000;

const preparedSecret = () => process.env.JAWAD_WEBHOOK_SECRET || createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update("film-diction").digest("hex");

interface PreparedSeal {
  /** project, line key, the line as written, the diction mode: the line it was made for */
  p: string;
  k: string;
  l: string;
  d: Diction;
  /** what ElevenLabs receives, its language, the words fixed */
  t: string;
  c?: string;
  f: PreparedSpeech["fixes"];
  /** valid until (ms) */
  e: number;
}

/** A line's prepared text, sealed for the page to send back with that line's «speak» (it can't be changed on the way). */
export function sealPrepared(projectId: string, key: string, line: string, diction: Diction, spoken: Pick<PreparedSpeech, "text" | "languageCode" | "fixes">, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ p: projectId, k: key, l: line, d: diction, t: spoken.text, ...(spoken.languageCode ? { c: spoken.languageCode } : {}), f: spoken.fixes, e: now + PREPARED_TTL_MS } satisfies PreparedSeal)).toString("base64url");
  return `${body}.${createHmac("sha256", preparedSecret()).update(body).digest("base64url")}`;
}

/** The prepared text sent back with a line, when it is ours, unchanged, fresh and made for exactly this line; else null. */
export function openPrepared(token: unknown, projectId: string, key: string, line: string, diction: Diction, now = Date.now()): PreparedSpeech | null {
  if (typeof token !== "string" || token.length > 40_000) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(createHmac("sha256", preparedSecret()).update(body).digest("base64url"));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as PreparedSeal;
    if (s.p !== projectId || s.k !== key || s.l !== line || s.d !== diction || !(s.e > now) || typeof s.t !== "string" || !Array.isArray(s.f)) return null;
    return { text: s.t, languageCode: s.c, fixes: s.f, usd: 0 };
  } catch {
    return null;
  }
}

/**
 * «ولّد كل الجمل»: «النطق الدقيق» of all the Arabic lines asked for, in ONE Claude call (one job, charged its real
 * usage) instead of one call per line. Returns each line's prepared text sealed; the page sends it with that line's
 * «speak», which then speaks it without checking again. Fewer than two lines to check, a repeated request or a failed
 * call return nothing prepared: each line is then checked on its own as before.
 */
export async function prepareLines(project: FilmProject, user: { id: string; email?: string | null }, keysRaw: unknown, idempotencyKey: unknown, dictionRaw?: unknown): Promise<{ prepared: Record<string, string> }> {
  const diction = cleanDiction(dictionRaw);
  const k = String(idempotencyKey ?? "");
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(k)) throw new UserError("طلب غير صحيح.", 400);
  const keys = Array.isArray(keysRaw) ? [...new Set(keysRaw.filter((x): x is string => typeof x === "string"))].slice(0, PREPARE_MAX_LINES) : [];
  if (diction === "off" || keys.length < 2) return { prepared: {} };
  const lines = await voiceLines(project.id);
  const asked = lines.filter((l) => keys.includes(l.key) && mostlyArabic(l.line));
  if (asked.length < 2) return { prepared: {} };
  const chars = asked.reduce((n, l) => n + l.line.length, 0);
  // the same as each line's own check would have held (the call costs less than that, and is settled at its real usage)
  const estimateUsd = asked.reduce((n, l) => n + Math.max(1, Math.ceil(l.line.length / 1000)) * DICTION_USD_PER_K, 0);
  const { job, created } = await startJob({ projectId: project.id, user, service: "anthropic", operation: "voice_diction", idempotencyKey: `voice-diction:${project.id}:${k}`, estimateUsd, units: chars, unit: "character", side: true });
  if (!created) return { prepared: {} };
  try {
    // the scenes these lines are in, once for all: Claude tells from them who is addressed (أنتَ or أنتِ)
    const gens = [...new Set(asked.map((l) => l.genId))];
    const scenes = gens.map((g) => `${lines.find((l) => l.genId === g)?.genName || g}:\n${lines.filter((l) => l.genId === g).map((l) => `${l.speaker}: ${l.line}`).join("\n")}`).join("\n\n");
    const done = await prepareSpeechBatch(
      asked.map((l) => ({
        id: l.key,
        text: l.line,
        label: `said by «${l.speaker}»`,
        note: `This is one line of a film, said by «${l.speaker}». The scene's lines, in order:\n${lines.filter((x) => x.genId === l.genId).map((x) => `${x.speaker}: ${x.line}`).join("\n")}`,
      })),
      diction,
      `These are lines of a film; each LINE id is <scene>:<number>. The scenes' lines, in order:\n${scenes}`,
    );
    const usd = [...done.values()].reduce((n, p) => n + p.usd, 0);
    await succeedJob(job.id, { costUsd: usd, units: chars });
    return { prepared: Object.fromEntries(asked.flatMap((l) => (done.has(l.key) ? [[l.key, sealPrepared(project.id, l.key, l.line, diction, done.get(l.key)!)]] : []))) };
  } catch (e) {
    // each line is still checked on its own when it is spoken
    console.error("film voice batch diction failed", e);
    await failJob(job.id, e);
    return { prepared: {} };
  }
}

/**
 * How a line is said when it goes on a mouth that already moves: ElevenLabs reads slower than the generator's characters
 * speak, so it is told from the first take (the owner's way in his series).
 */
export const QUICK = "quick natural delivery";

/** `fast`: said at a character's pace, for a voice a video is made with or that is laid on its mouth («ستوديو الأنمي» · «🎙️ الأصوات»). */
export async function speakLine(project: FilmProject, user: { id: string; email?: string | null }, key: unknown, idempotencyKey: unknown, emotionRaw?: unknown, dictionRaw?: unknown, preparedRaw?: unknown, fast = false) {
  const emotion = cleanEmotion(emotionRaw);
  const diction = cleanDiction(dictionRaw);
  if (!voicesReady()) throw new UserError("أصوات ElevenLabs غير متاحة حاليًا.", 503);
  const k = String(idempotencyKey ?? "");
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(k)) throw new UserError("طلب غير صحيح.", 400);
  const lines = await voiceLines(project.id);
  const line = lines.find((l) => l.key === key);
  if (!line) throw new UserError("ما لقينا هذه الجملة؛ ربما تغيّر التوليد.", 404);
  const voice = (await voiceCast(project.id))[line.speaker];
  if (!voice) throw new UserError(`اختر صوتًا لـ«${line.speaker}» أولًا.`, 400);
  const resolved = await resolveVoice(user.id, voice);
  if (!resolved.ok) throw new UserError(resolved.reason, 400);
  // a speaker cast earlier with a voice of another provider: chosen again from ElevenLabs
  if (resolved.provider !== "elevenlabs") throw new UserError(`${ONLY_ELEVEN} («${line.speaker}»)`, 400);

  const arabic = mostlyArabic(line.line);
  // «ولّد كل الجمل» prepared this line already (paid in its own job): spoken as prepared, without a check of its own
  const prepared = arabic && diction !== "off" ? openPrepared(preparedRaw, project.id, line.key, line.line, diction) : null;
  // (Claude's check costs about the same for a short line as for 1,000 characters: at least that is held)
  const estimateUsd = (Math.max(1, line.line.length) / 1000) * ELEVEN_PRICE.v4PerKChars + (arabic && diction !== "off" && !prepared ? Math.max(1, Math.ceil(line.line.length / 1000)) * DICTION_USD_PER_K : 0);
  const { job, created } = await startJob({ projectId: project.id, user, service: "elevenlabs", operation: "voice_line", idempotencyKey: `voice:${project.id}:${k}`, estimateUsd, units: line.line.length, unit: "character" });
  if (!created) return { jobId: job.id, status: job.status };
  try {
    // Who speaks, and the scene's other lines: Claude tells from them who is addressed (أنتَ or أنتِ)
    const scene = lines.filter((l) => l.genId === line.genId).map((l) => `${l.speaker}: ${l.line}`).join("\n");
    // «النطق الدقيق» helps the voice; if it can't run (Claude busy or a rule broken) the line is still spoken as written
    const spoken = prepared ?? await prepareSpeech(line.line, arabic ? diction : "off", `This is one line of a film, said by «${line.speaker}». The scene's lines, in order:\n${scene}`).catch((err) => {
      console.error("film voice diction skipped", err);
      return { text: line.line, languageCode: arabic ? "ar" : undefined, fixes: [], usd: 0 };
    });
    // the feeling goes first, between [ ], where Eleven v4 takes it as a direction (it is never read aloud)
    const how = [elevenFeeling(emotion), fast ? QUICK : ""].filter(Boolean).join(", ");
    const withFeeling = how && !spoken.text.trimStart().startsWith("[") ? `[${how}] ${spoken.text}` : spoken.text;
    const { audio, model } = await speak({ voiceId: resolved.voiceId, text: withFeeling, languageCode: spoken.languageCode });
    const mime = "audio/mpeg";
    const ext = "mp3";
    const path = `${projectDir(project)}/voices/${line.genId}-${line.index}-${Date.now()}.${ext}`;
    const up = await storage.from(FILM_BUCKET).upload(path, audio, { contentType: mime, upsert: false });
    if (up.error) throw new Error(`storage: ${up.error.message}`);
    const { error } = await db().from("film_assets").insert({
      project_id: project.id,
      kind: "audio",
      ref_key: `line:${line.key}`,
      storage_path: path,
      file_name: `${line.genId}-${line.index + 1}.${ext}`,
      mime,
      bytes: audio.length,
      status: "generated",
      meta: { speaker: line.speaker, text: line.line, voice, ...(emotion ? { emotion } : {}), ...(fast ? { fast } : {}), ...(arabic ? { dictionMode: diction } : {}), durationMs: audioDurationMs(audio) ?? null, model, jobId: job.id, ...(spoken.fixes.length ? { spoken: spoken.text, diction: spoken.fixes.map((f) => ({ word: f.word, vocalized: f.vocalized })) } : {}) },
    });
    if (error) throw error;
    await succeedJob(job.id, { costUsd: (spoken.text.length / 1000) * ELEVEN_PRICE.v4PerKChars + spoken.usd, units: spoken.text.length });
    return { jobId: job.id, status: "succeeded" };
  } catch (e) {
    console.error("film voice line failed", line.key, e);
    await failJob(job.id, e instanceof ProviderError ? e.detail : e);
    throw new UserError(voiceFailure(e, user.email), 502);
  }
}

const DESCRIBE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["description", "sample"],
  properties: {
    description: { type: "string", description: "The voice, in English, 120–600 characters, for ElevenLabs voice design." },
    sample: { type: "string", description: "A sample text in Arabic said by this character, 120–400 characters (the speaker's own lines when long enough)." },
  },
} as const;

/**
 * «✨ صوت جديد بالوصف»: the AI writes the voice of one speaker from the film (who they are in the sheets and the
 * screenplay, and how they speak in their lines), as ElevenLabs' voice design reads it best. The person can edit it.
 */
export async function describeVoice(project: FilmProject, speaker: unknown, hint: unknown) {
  const s = typeof speaker === "string" ? speaker.trim().slice(0, 80) : "";
  const lines = (await voiceLines(project.id)).filter((l) => l.speaker === s);
  if (!lines.length) throw new UserError("هذه الشخصية ليست في جمل الفيلم.", 400);
  if (!process.env.ANTHROPIC_API_KEY) throw new UserError("الذكاء الاصطناعي غير مفعّل على الخادم.", 503);
  const { data: vs } = await db().from("film_versions").select("kind,status,body").eq("project_id", project.id).in("kind", ["sheet_understanding", "screenplay"]).order("version", { ascending: true });
  const rows = (vs ?? []) as { kind: string; status: string; body: string }[];
  const last = (k: string) => (rows.filter((r) => r.kind === k && r.status === "approved").at(-1) ?? rows.filter((r) => r.kind === k).at(-1))?.body ?? "";
  const wish = typeof hint === "string" ? hint.trim().slice(0, 600) : "";
  // «ستوديو الأنمي»: its characters are its elements and its screenplay the script; they speak Modern Standard Arabic
  const anime = readAnimeState(project.intake);
  const who = anime ? anime.elements.filter((e) => e.kind === "character").map((e) => `${e.name}: ${[e.about, e.look].filter(Boolean).join(" ")}`).join("\n") : last("sheet_understanding");
  const play = anime ? anime.script.text || anime.brief.idea : last("screenplay");
  const { callClaudeJson } = await import("./anthropic");
  const { forTask } = await import("./claude-model");
  const r = await forTask("voice.describe", () => callClaudeJson<{ description: string; sample: string }>({
    system:
      `You write a voice for ElevenLabs voice design, for one character of an Arabic ${anime ? "anime" : "film"}. From what the film says about the character (age, gender, build, personality, role, mood) and how they speak in their lines, describe the voice in English in 120–600 characters: gender, age, accent (${anime ? "clear Modern Standard Arabic, the way anime dubbed into Arabic is spoken" : "Gulf/Khaleeji Arabic"} unless the film says otherwise), pitch, texture, pace, energy and emotion, recording quality (clean, close, studio). Concrete, no names of real people. Follow the person's wish when given. Also give an Arabic sample text of 120–400 characters in the character's own voice (their lines joined if long enough, else in the same spirit).`,
    turns: [{ role: "user", content: `CHARACTER: ${s}\n\nTHEIR LINES:\n${lines.map((l) => `- ${l.line}`).join("\n")}\n\nTHE FILM'S CHARACTERS (sheets):\n${who.slice(0, 6000)}\n\nSCREENPLAY:\n${play.slice(0, 8000)}${wish ? `\n\nTHE PERSON'S WISH FOR THIS VOICE:\n${wish}` : ""}` }],
    schema: DESCRIBE_SCHEMA,
    maxTokens: 2000,
    effort: "low",
    fallback: true,
  })).catch((e) => {
    console.error("film describe voice", e);
    throw new UserError("ما قدر الذكاء الاصطناعي يكتب الوصف الحين؛ اكتبه بنفسك أو جرّب بعد شوي.", 502);
  });
  const pad = (t: string) => (t.length >= 100 ? t : `${t} ${lines.map((l) => l.line).join(" ")}`.slice(0, 1000));
  return { description: r.data.description.trim().slice(0, 1000), sample: pad(r.data.sample.trim()).slice(0, 1000) };
}

/**
 * «✨ لمسات الإعلان»: one line of the ad's voice-over, said by the voice picked there — the same ElevenLabs speech and the
 * same paid job as a film line («voice_line»). `say` is what the voice reads (brand names spelled for it, e.g.
 * «البُو خِضِرْ»); the person's own spelling is spoken as written, without «النطق الدقيق». Returns the file.
 */
export async function speakAdLine(project: FilmProject, user: { id: string; email?: string | null }, o: { say: unknown; voice: unknown; idempotencyKey: unknown }) {
  if (!voicesReady()) throw new UserError("أصوات ElevenLabs غير متاحة حاليًا.", 503);
  const k = String(o.idempotencyKey ?? "");
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(k)) throw new UserError("طلب غير صحيح.", 400);
  const text = String(o.say ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (!text) throw new UserError("اكتب الجملة.", 400);
  const voice = String(o.voice ?? "");
  if (!mayPick(user, voice)) throw new UserError("اختر صوتًا.", 400);
  const resolved = await resolveVoice(user.id, voice);
  if (!resolved.ok) throw new UserError(resolved.reason, 400);
  if (resolved.provider !== "elevenlabs") throw new UserError(ONLY_ELEVEN, 400);
  const { job } = await startJob({ projectId: project.id, user, service: "elevenlabs", operation: "voice_line", idempotencyKey: `advo:${project.id}:${k}`, estimateUsd: (text.length / 1000) * ELEVEN_PRICE.v4PerKChars, units: text.length, unit: "character" });
  try {
    const { audio } = await speak({ voiceId: resolved.voiceId, text, languageCode: mostlyArabic(text) ? "ar" : undefined });
    const path = `${projectDir(project)}/ad-finish/vo-${Date.now()}-${k.slice(0, 12)}.mp3`;
    const up = await storage.from(FILM_BUCKET).upload(path, audio, { contentType: "audio/mpeg", upsert: true });
    if (up.error) throw new Error(`storage: ${up.error.message}`);
    await succeedJob(job.id, { costUsd: (text.length / 1000) * ELEVEN_PRICE.v4PerKChars, units: text.length });
    return { path, durationSec: (audioDurationMs(audio) ?? 0) / 1000 };
  } catch (e) {
    console.error("ad voice-over line failed", e);
    await failJob(job.id, e instanceof ProviderError ? e.detail : e);
    const why = voiceFailure(e, user.email);
    throw new UserError(isAdmin(user.email) ? why : maskPlatformFault(isPlatformFault(e instanceof ProviderError ? e.detail : String(e)) ? FAULT_787 : why), 502);
  }
}
