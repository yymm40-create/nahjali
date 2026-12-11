// JAWAD AI · «المخرج الخارق»: rewrites the user's video prompt with the approved Super Director skill (Claude in the
// background, never shown as a chat). A fixed price in coins is taken before the call and given back if it fails.

import { coinStr } from "@config/coins";
import { randomUUID } from "crypto";
import { shortBalance, UserError } from "@/lib/api";
import { coinBalance } from "@/lib/coins";
import { createAdminClient } from "@/lib/supabase/admin";
import { callClaudeJson, claudeCost, type ClaudePart, type ClaudeTurn, type ClaudeUsage } from "@/lib/film/anthropic";
import { SUPER_DIRECTOR } from "@config/film-prompts/director";
import { DIRECTOR_PRICE_KEY, directorOffered, generatorById, SEEDANCE_FAL_ID } from "@config/jawad/generators";
import type { GeneratorDef, RefKind, RefRole, RefStyle, Settings } from "@config/jawad/types";
import { directorProblems, directorPrompt, missingLines, salvageDirector, type DirectorOutput } from "../director";
import { evaluate } from "../engine";
import { cleanRefName, defaultRefName } from "../mentions";
import { JAWAD_BUCKET, loadRuntime } from "./runtime";
import { refsFor } from "./uploads";

import { storage } from "@/lib/storage";
const db = () => createAdminClient();
const LABEL = "JAWAD AI · المخرج الخارق";
const ROLES: RefRole[] = ["first_frame", "last_frame", "reference"];
/** Images Claude looks at (the rest of the references are described in text). */
const MAX_IMAGES = 8;
/** Seedance 2.0 can't read Arabic (on ModelArk and on fal): its spoken Arabic is transliterated in Latin letters. */
const SEEDANCE_2_0 = ["byteplus-seedance-2-0", SEEDANCE_FAL_ID];

/**
 * The website's rules for every Super Director prompt (develop or edit); they override the skill where they differ.
 * `arabic`: spoken Arabic stays in Arabic script, diacritized, as in the film maker's director (never transliterated);
 * otherwise it is transliterated in Latin letters, for a generator that can't read Arabic (Seedance 2.0).
 */
export const websiteRules = (arabic = false) => `Website rules (they override the skill wherever they differ):
1. Output the final EN/ZH pair as the JSON object {"en": "...", "zh": "..."} (instead of the array), with the same content rules.
2. There is NO length limit. Write the prompt as long as the story needs. Never shorten, merge or drop anything (story, actions, camera directions, dialogue) to make it shorter.
3. The settings chosen in the website are binding. They override the user's text and the skill's defaults: model version, duration, aspect ratio, resolution, sound on/off and reference mode. State the duration naturally in both prompts.
4. Spoken lines (dialogue, voice-over, singing): ${
  arabic
    ? `every spoken Arabic line is written in Arabic script, exactly as the user wrote it, fully diacritized except the last letter of each word — NEVER transliterated into Latin letters. Do not tell the generator to "say" or "pronounce" a word: the line is simply written between the quotes in the Audio part.`
    : `any Arabic line is written in Latin letters as a faithful transliteration of the same Arabic words — the prompts must contain NO Arabic script at all.`
} Put every spoken line inside straight double quotes "..." (the same text in "en" and "zh"); use double quotes for nothing else. Lines in other languages stay in their original language, also in double quotes. When sound is off, write no spoken lines and no Audio section.
5. References: the user's attachments have names. Refer to each one only as @name, exactly as given — these are the website's attachment labels and replace <<<image_n>>>, <<<video_n>>> and <<<audio_n>>>. Never invent a reference or a name. Images among them are attached to the message so you can see them; videos and audio are described.`;

/** The same rules with spoken Arabic transliterated (smart edit and cartoon). */
export const WEBSITE_RULES = websiteRules(false);

/** «طوّر البرومبت»: the website's task, after the skill (fixed per language mode, so the whole system prompt is cached across requests). */
export const developTask = (arabic: boolean) => `

---

## WEBSITE TASK — JAWAD AI VIDEO STUDIO (applies on top of the skill above)

You run in the background of the JAWAD AI video studio; the user never sees this exchange. They wrote a prompt for an AI video generator (the model is named in the settings: Seedance, Wan…) and asked the Super Director to develop it. This message IS the final prompt-delivery stage: deliver the final prompt now. Do not ask questions, do not explain, add no approval gates.

${websiteRules(arabic)}
6. Keep the user's story, characters, actions, camera directions and dialogue${arabic ? "" : " (only transliterating Arabic)"}; improve the direction, do not change what happens.
7. Dialogue is never cut. Every spoken line the user wrote (when sound is on) appears in full, word for word, in the Audio part of both prompts. The skill's dialogue word limit and its dialogue-reduction rule do NOT apply: never trim a line, never turn a line into physical behavior, never keep only some of the lines.`;

/** «التعديل الذكي»: the Super Director makes a video again as a fresh generation (same ideas and references, the change built in, the old one never mentioned). */
export const EDIT_TASK = `

---

## WEBSITE TASK — JAWAD AI SMART EDIT (applies on top of the skill above)

You run in the background of the JAWAD AI video studio; the user never sees this exchange. The user already generated a video with the PREVIOUS PROMPT below and wrote what they want different (with times when they know them). Frames of that video are attached, each labelled with its time in seconds — FOR YOUR UNDERSTANDING ONLY, so you know what the user is talking about. This message IS the final prompt-delivery stage: deliver the prompt now. Do not ask questions, do not explain, add no approval gates.

The new clip is a FRESH GENERATION, not a correction of the old one. The generator never sees the old video and must never be steered by it:
- Take the ideas from the PREVIOUS PROMPT (story, characters, look, wardrobe, setting, lighting, camera language, dialogue, timing) and the same references (by their @names), and write a complete, standalone prompt that already includes the user's change as simply the way the shot IS.
- Write only what SHOULD happen, positively and concretely. Never mention the previous video, a previous attempt, a mistake, an error, a fix or a change ("again", "this time", "instead of", "unlike", "no longer", "correct the…", "avoid…", "don't…", "make sure X doesn't…"). Never describe the unwanted result, not even to forbid it: naming it brings it back. E.g. the user says "his hand went through the cup" → write "his fingers wrap firmly around the cup's handle and lift it", never "the hand doesn't pass through the cup".
- Use what you see in the frames only to understand the cause, then give the direction that naturally produces the right result (precise anatomy and contact points, simpler or slower motion, stable framing, clear spatial positions, explicit continuity).
- Do not change what the user did not ask to change.
- When the task says only a PART is being regenerated: the new clip replaces only that part and is cut in cleanly. It continues straight out of the last frames before the cut (given as references, with their times) — same framing, positions, poses, light, and every motion in the same direction at the same speed — and ends matching the frame after the cut, over the given duration. Describe only what happens inside that part, so both joins are invisible.

${WEBSITE_RULES}
6. Spoken lines from the previous prompt stay word for word (transliterated as in rule 4) unless the user asked to change them.`;

const SCHEMA = {
  type: "object",
  properties: { en: { type: "string" }, zh: { type: "string" } },
  required: ["en", "zh"],
  additionalProperties: false,
};

export interface DirectorBody {
  idempotencyKey?: unknown;
  sectionId?: unknown;
  generatorId?: unknown;
  refStyle?: unknown;
  settings?: unknown;
  prompt?: unknown;
  refs?: unknown;
  expectedCoins?: unknown;
  /** the Claude model the person chose (config/claude-models.ts) */
  model?: unknown;
}

export type DirectorResult = { kind: "done"; prompt: string; coins: number; balance: number | null } | { kind: "price_changed"; coins: number };

const KIND_EN = { image: "image", video: "video", audio: "audio" } as const;
const MODE_EN: Record<string, string> = {
  text_to_video: "text only (no references)",
  first_frame: "first frame (the video starts from the first-frame image)",
  first_last_frame: "first and last frame (the video goes from the first-frame image to the last-frame image)",
  omni_reference: "multiple references",
};

/** «المخرج الخارق»: checks, charges, asks Claude (once more if the answer breaks a rule it can't be repaired of), refunds on any failure. */
export async function improvePrompt(user: { id: string }, owner: boolean, b: DirectorBody): Promise<DirectorResult> {
  const key = String(b.idempotencyKey ?? "");
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(key)) throw new UserError("طلب غير صحيح.", 400);
  const def = generatorById(String(b.generatorId ?? ""));
  if (!def || !directorOffered(def)) throw new UserError("المخرج الخارق متاح لمولدات الفيديو ما عدا Kling.", 400);
  const prompt = typeof b.prompt === "string" ? b.prompt : "";
  if (!prompt.trim()) throw new UserError("اكتب فكرتك في البرومبت أولًا.", 400);
  if (prompt.length > def.prompt.max) throw new UserError(`البرومبت أطول من ${def.prompt.max} حرف.`, 400);

  const rt = await loadRuntime();
  if (!rt.migrated) throw new UserError("منصة JAWAD AI قيد التجهيز (قاعدة البيانات).", 503);
  const rg = rt.generators.find((g) => g.id === def.id)!;
  if (!(rg.live || owner)) throw new UserError("هذا المولد غير متاح حاليًا.", 403);
  const centi = rt.prices[def.id]?.[DIRECTOR_PRICE_KEY];
  if (centi == null) throw new UserError("المخرج الخارق غير متاح حاليًا.", 403);
  const coins = Math.ceil(centi / 100);
  if (Number(b.expectedCoins) !== coins) return { kind: "price_changed", coins };
  if (!process.env.ANTHROPIC_API_KEY) throw new UserError("المخرج الخارق غير متاح حاليًا.", 503);

  // The request: the same settings and references the video would be made with
  const refStyle: RefStyle = b.refStyle === "frames" || b.refStyle === "references" ? b.refStyle : "none";
  const rawRefs = Array.isArray(b.refs) ? b.refs.slice(0, 60) : [];
  const wanted = rawRefs.map((r) => {
    const x = (r ?? {}) as { uploadId?: unknown; role?: unknown; name?: unknown };
    const role = refStyle === "frames" && ROLES.includes(x.role as RefRole) ? (x.role as RefRole) : "reference";
    return { uploadId: String(x.uploadId ?? ""), role, name: cleanRefName(x.name) };
  });
  if (refStyle === "frames") wanted.sort((a, b2) => ROLES.indexOf(a.role) - ROLES.indexOf(b2.role));
  const found = await refsFor(user.id, wanted);
  const given = wanted.flatMap((w) => (w.name ? [w.name] : []));
  const meta = found.meta.map((m, i) => {
    const name = wanted[i].name ?? defaultRefName(m.kind, given);
    if (!wanted[i].name) given.push(name);
    return { ...m, name };
  });
  const settings = (b.settings && typeof b.settings === "object" ? b.settings : {}) as Settings;
  const e = evaluate(def, { settings, prompt, instructions: "", refStyle, refs: meta }, rt.prices[def.id]);
  const s = e.settings;

  // Charge first (the owner isn't charged). Only the first charge of the same click goes on (double click, retry).
  const charged = !owner && coins > 0;
  const ref = `director:${key}:${randomUUID()}`;
  let balance: number | null = null;
  if (charged) {
    const { data, error } = await db().rpc("adjust_smart_coins", { p_user: user.id, p_delta: -coins, p_reason: "reserve", p_ref: ref, p_label: LABEL, p_allow_negative: false });
    if (error) throw error;
    if (data == null) {
      const balance = (await coinBalance(user.id)) ?? 0;
      throw shortBalance(coins - Math.min(balance, 0), balance, "تطوير البرومبت");
    }
    balance = data as number;
    const { data: same } = await db().from("smart_coin_ledger").select("ref,created_at").eq("user_id", user.id).like("ref", `director:${key}:%`).lt("delta", 0).order("created_at").order("ref");
    if (same?.[0]?.ref !== ref) {
      balance = await refund(user.id, coins, ref);
      throw new UserError("هذا الطلب قيد التنفيذ بالفعل.", 409);
    }
  }

  try {
    const names = meta.map((m) => m.name);
    const parts: ClaudePart[] = [{ type: "text", text: settingsText(def, s, e.mode.id, meta) }];
    // The pictures themselves, by short-lived link, each introduced by its name
    const images = found.rows.map((r, i) => ({ r, name: meta[i].name })).filter((x) => x.r.kind === "image").slice(0, MAX_IMAGES);
    if (images.length) {
      const signed = (await storage.from(JAWAD_BUCKET).createSignedUrls(images.map((x) => x.r.storage_path), 600)).data ?? [];
      images.forEach((x, i) => {
        const url = signed[i]?.signedUrl;
        if (url) parts.push({ type: "text", text: `@${x.name}:` }, { type: "image", url });
      });
    }
    parts.push({ type: "text", text: `The user's prompt:\n<<<\n${prompt}\n>>>` });

    // Spoken Arabic stays Arabic (the film maker's rule), except for Seedance 2.0, which can't read it
    const arabic = !SEEDANCE_2_0.includes(def.id);
    // the person's own quoted lines must all still be there (a developed prompt never cuts the dialogue)
    const cut = (out: string) => (arabic && s.audio ? missingLines(prompt, { en: out, zh: "" }).map((l) => `The user's spoken line "${l}" is missing or changed. Every spoken line of the user's prompt must appear in full, word for word (only diacritics may be added), inside double quotes, in both prompts.`) : []);
    const r = await directorRun(developTask(arabic), parts, names, cut, arabic);
    console.info("jawad director", { user: user.id, generator: def.id, attempts: r.attempts, usd: Number(r.usd.toFixed(4)) });
    return { kind: "done", prompt: r.prompt, coins: charged ? coins : 0, balance };
  } catch (err) {
    console.error("jawad director failed", user.id, err);
    if (charged) await refund(user.id, coins, ref);
    if (err instanceof UserError) throw err;
    throw new UserError(`تعذّر تطوير البرومبت الآن؛ جرّب مرة ثانية.${charged ? ` أعدنا لك ${coinStr(coins)}.` : ""}`, 502);
  }
}

/** The binding settings and the named references, as Claude reads them. */
export function settingsText(def: GeneratorDef, s: Settings, modeId: string, meta: { name: string; kind: RefKind; role: RefRole; durationMs?: number | null }[]) {
  return [
    "Settings (binding):",
    `- Model: ${def.name} (${def.model.id})`,
    `- Duration: ${s.duration} seconds`,
    `- Aspect ratio: ${s.ratio === "adaptive" ? "follows the first-frame image" : s.ratio}`,
    `- Resolution: ${s.resolution}`,
    `- Sound: ${s.audio ? "on (the model generates synchronized sound)" : "off (a silent video)"}`,
    `- Reference mode: ${MODE_EN[modeId] ?? modeId}`,
    "",
    meta.length ? "References (in the order they are sent):" : "References: none.",
    ...meta.map((m) => `- @${m.name} — ${KIND_EN[m.kind]}${m.role !== "reference" ? ` (${m.role === "first_frame" ? "first frame" : "last frame"})` : ""}${m.durationMs ? `, ${(m.durationMs / 1000).toFixed(1)} s` : ""}`),
  ].join("\n");
}

/**
 * A fault a machine repairs safely (the skill's <<<image_n>>> labels, an @name that is not a reference — salvageDirector):
 * repaired at once instead of asking Claude again, which re-sent the whole skill and wrote the whole prompt again.
 */
const MECHANICAL = /not one of the given references|never <<<image_n>>>/;
export const mechanicalOnly = (problems: string[]) => problems.length > 0 && problems.every((p) => MECHANICAL.test(p));

/** How many times the Super Director is asked at most (the second only for a fault a machine can't repair). */
export const DIRECTOR_TRIES = 2;

/**
 * Asks the Super Director (the skill + a website task) for an EN/ZH prompt, once more if the answer breaks a website rule
 * that cannot be repaired here. Throws when even the repaired answer is empty.
 */
export async function directorRun(task: string, parts: ClaudePart[], names: string[], extra?: (prompt: string) => string[], arabic = false): Promise<{ prompt: string; usd: number; attempts: number }> {
  let turns: ClaudeTurn[] = [{ role: "user", content: parts }];
  const usage: ClaudeUsage[] = [];
  let last: DirectorOutput | null = null;
  let left: string[] = [];
  for (let attempt = 1; attempt <= DIRECTOR_TRIES; attempt++) {
    const r = await callClaudeJson<DirectorOutput>({ system: SUPER_DIRECTOR + task, turns, schema: SCHEMA, maxTokens: 16000 });
    usage.push(r.usage);
    last = r.data;
    left = directorProblems(r.data, names, { arabic });
    if (mechanicalOnly(left)) {
      const fixed = salvageDirector(r.data, names);
      if (fixed) [last, left] = [fixed, []];
    }
    // the caller's own checks (e.g. the smart edit's locks), once the website's rules hold
    if (!left.length && extra && last.en && last.zh) left = extra(directorPrompt(last));
    if (!left.length) return { prompt: directorPrompt(last), usd: usage.reduce((t, u) => t + claudeCost(u), 0), attempts: attempt };
    // Once more, with what to fix
    turns = [...turns, { role: "assistant", content: r.raw }, { role: "user", content: `Fix these and return the complete JSON again:\n- ${left.join("\n- ")}` }];
  }
  // still off after the second try: repaired where it is safe and used (an edit that works beats a refusal)
  const saved = last ? salvageDirector(last, names) : null;
  if (saved) {
    console.warn("director answer used after repair", { problems: left });
    return { prompt: directorPrompt(saved), usd: usage.reduce((t, u) => t + claudeCost(u), 0), attempts: DIRECTOR_TRIES };
  }
  throw new Error(`director answer broke the website rules ${DIRECTOR_TRIES} times: ${left.join(" | ").slice(0, 400)}`);
}

async function refund(userId: string, coins: number, ref: string) {
  const { data } = await db().rpc("adjust_smart_coins", { p_user: userId, p_delta: coins, p_reason: "refund", p_ref: ref, p_label: LABEL, p_allow_negative: true });
  return (data as number | null) ?? null;
}
