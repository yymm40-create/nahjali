// «مؤثرات حيدرة» · the two looks at the frames and the making of one sound. Server only. One logic for «حيدرة كت» (the page
// sends the frames) and the connector (the server takes them, video-effects.ts):
//
//   the frames with their times ─► a table of moments ─► each looked at closely for the instant of contact ─► its sound
//   ─► where that sound begins in its file.
//
// Nothing here is charged: what it costs is written in the site's own costs. An error the person may read never says who
// reads the frames or makes the sounds (config/jawad/haidara-effects.ts).

import { randomBytes } from "node:crypto";
import { UserError } from "@/lib/api";
import { logCost } from "@/lib/coins";
import { callClaudeJson, claudeCost, type ClaudePart } from "@/lib/film/anthropic";
import { ELEVEN_PRICE } from "@config/jawad/generators";
import { FX, FX_TEXT, type FxMoment } from "@config/jawad/haidara-effects";
import { applyContacts, cleanMoments, soundBeginning } from "../effects/moments";
import { wav } from "./audio-mix";
import { elevenSoundPcm } from "./providers/elevenlabs";

/** Frames drawn on one picture, left to right and top to bottom, with the instant of each (ms). */
export interface FxSheet {
  data: string;
  times: number[];
}
export interface FxAsk {
  userId: string;
  /** names this piece of work in the site's costs */
  ref: string;
}

const LOOK_SYSTEM = `You are the sound-effects editor of a video tool. You are shown the frames of a video in order, with the exact time of each, and you write the table of its moments that need a sound. Each sound is then made on its own from your words and laid exactly at your time, beside the video's own sound, which stays as it is. Nobody reads this exchange.

WHAT TO LIST
- What a viewer expects to hear and would miss: blows, falls, steps, doors, objects picked up and put down, cloth in a fast move, vehicles, weapons, water, fire, animals, machines, a whoosh for a fast pass or a hard camera move.
- Work out what happens between two frames, not only in them. A sound belongs to the instant of contact — the foot touching the ground, the fist landing, the glass meeting the table — not to the start of the movement.
- Repeated steps or blows are one line each when they are clearly seen; a run or a flurry is one line that lasts.
- Nothing for what is not seen or clearly implied. A calm shot may need nothing; an empty table is a good answer.
- No music, no speech, no singing, no crowd words.
- If you are told the video has its own sound, do not add a sound of the place, and list only what would still be missing or weak; if it is silent, one sound of the place for a stretch of the same place is welcome.

THE COLUMNS
- at: seconds from the start, as precisely as the frames allow.
- kind: "hit" (one instant), "move" (lasts: a whoosh, a slide, a car passing), "place" (the background of a place, until "until").
- until: seconds, for "place" only; else 0.
- seconds: how long the sound rings, 0.5 to 10 (a hit 0.5–1.5).
- sound: English, under 25 words, concrete: the source, the material, the force, the space, the distance ("leather boot step on wet stone, close, short slap, small echo"). One sound in one line.
- name: two or three Arabic words naming it ("خطوة على الحجر").
- volume: 0.2 to 1 against the other effects (1 only for the biggest blows); a place 0.15 to 0.4.
- At most ${FX.momentsPerWindow} lines and ${FX.secondsPerWindow} seconds of sound in all.

The person may add a wish, often in Arabic; follow it for the sounds it is about.`;

const CLOSE_SYSTEM = `You check the timing of sound effects. Each row of the pictures is one moment: eight frames around it, left to right (tile 1 is the leftmost), ${FX.closeStep} ms apart. For each row you are told what sound is laid there.
Answer for every row:
- tile: the number (1–8) of the first frame in which the contact has happened (the foot is down, the fist has landed, the objects touch); for a move, the frame where it starts to be fast. 0 when you cannot tell from these frames.
- there: false only when the frames show that this does not happen at all; true otherwise.`;

const LOOK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["moments"],
  properties: {
    moments: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["at", "kind", "until", "seconds", "sound", "name", "volume"],
        properties: { at: { type: "number" }, kind: { type: "string", enum: ["hit", "move", "place"] }, until: { type: "number" }, seconds: { type: "number" }, sound: { type: "string" }, name: { type: "string" }, volume: { type: "number" } },
      },
    },
  },
};
const CLOSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["rows"],
  properties: { rows: { type: "array", items: { type: "object", additionalProperties: false, required: ["moment", "tile", "there"], properties: { moment: { type: "integer" }, tile: { type: "integer" }, there: { type: "boolean" } } } } },
};

/** (a step done again is its own cost, never written over the first) */
const costRef = (who: FxAsk, step: string) => `${who.ref}:${step}:${randomBytes(3).toString("hex")}`;
const secs = (ms: number) => (ms / 1000).toFixed(2);
const tiles = (s: FxSheet, n: number) => `Picture ${n}: ${s.times.map((t, i) => `tile ${i + 1} = ${secs(t)} s`).join(", ")}`;
const picture = (s: FxSheet): ClaudePart => ({ type: "image64", data: s.data, mediaType: "image/jpeg" });

async function ask<T>(who: FxAsk, step: string, system: string, parts: ClaudePart[], schema: object, maxTokens: number): Promise<T> {
  try {
    const r = await callClaudeJson<T>({ system, turns: [{ role: "user", content: parts }], schema, maxTokens, effort: "medium", fallback: true });
    await logCost(who.userId, costRef(who, step), FX_TEXT.cost, claudeCost(r.usage));
    return r.data;
  } catch (e) {
    console.error("haidara effects", step, e);
    throw new UserError(FX_TEXT.cantSee, 502);
  }
}

/** The first look: the table of moments of one window (times in ms from the start of the part read). */
export async function lookForMoments(who: FxAsk, o: { sheets: FxSheet[]; window: { from: number; to: number }; lengthMs: number; hasSound: boolean; cuts?: number[]; note?: string; step?: string }): Promise<FxMoment[]> {
  if (!o.sheets.length) throw new UserError(FX_TEXT.cantSee, 400);
  const parts: ClaudePart[] = [
    {
      type: "text",
      text: [
        `The video is ${secs(o.lengthMs)} s long. These are its frames from ${secs(o.window.from)} s to ${secs(o.window.to)} s, drawn on ${o.sheets.length} pictures, four tiles across, read left to right then down. List only moments in this part.`,
        o.hasSound ? "The video has its own sound." : "The video is silent.",
        o.cuts?.length ? `The shot changes at: ${o.cuts.map(secs).join(", ")} s.` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    },
    ...o.sheets.flatMap((s, i): ClaudePart[] => [{ type: "text", text: tiles(s, i + 1) }, picture(s)]),
    { type: "text", text: o.note?.trim() ? `The person's wish:\n<<<\n${o.note.trim().slice(0, 600)}\n>>>` : "No wish from the person." },
  ];
  const r = await ask<{ moments: unknown }>(who, o.step ?? `look-${o.window.from}`, LOOK_SYSTEM, parts, LOOK_SCHEMA, 12_000);
  return cleanMoments(r.moments, o.window);
}

/** The close look: each moment's eight frames on a row of its own. `rows[i]` are the moments of sheet `i`, by their place in the table. */
export async function checkContacts(who: FxAsk, moments: FxMoment[], sheets: { data: string; rows: { moment: number; times: number[] }[] }[], step = "close"): Promise<FxMoment[]> {
  const shown = new Map(sheets.flatMap((s) => s.rows.map((r) => [r.moment, r.times] as const)).filter(([i]) => moments[i]));
  if (!shown.size) return moments;
  const parts: ClaudePart[] = sheets.flatMap((s): ClaudePart[] => [
    { type: "text", text: s.rows.map((r, i) => `Row ${i + 1} = moment ${r.moment + 1}: ${moments[r.moment]?.sound ?? ""} (${moments[r.moment]?.kind ?? ""})`).join("\n") },
    { type: "image64", data: s.data, mediaType: "image/jpeg" },
  ]);
  const r = await ask<{ rows: unknown }>(who, step, CLOSE_SYSTEM, parts, CLOSE_SCHEMA, 6_000);
  return applyContacts(moments, shown, r.rows);
}

/** One sound made: its samples, and where it begins and lands in its file (ms). */
export async function makeEffect(who: FxAsk, m: Pick<FxMoment, "sound" | "seconds" | "kind">, step: string) {
  if (!process.env.ELEVENLABS_API_KEY) throw new UserError(FX_TEXT.closed, 503);
  let made: { samples: Float32Array; rate: number };
  try {
    made = await elevenSoundPcm({ text: m.sound, seconds: m.seconds, loop: m.kind === "place", influence: 0.5 });
  } catch (e) {
    console.error("haidara effects", step, e);
    throw new UserError(FX_TEXT.cantMake, 502);
  }
  await logCost(who.userId, costRef(who, step), FX_TEXT.cost, (m.seconds * ELEVEN_PRICE.sfxPerMin) / 60);
  const begins = m.kind === "place" ? { in: 0, blow: 0 } : soundBeginning(made.samples, made.rate);
  return { ...made, ...begins, lengthMs: Math.floor((made.samples.length / made.rate) * 1000), file: () => wav(made.samples, made.rate) };
}
