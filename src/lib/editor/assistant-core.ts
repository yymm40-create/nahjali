// «حيدرة كت» — the pure part of the Claude assistant: what Claude is shown of the project, and the check that
// every command it sends can run (and which one can't). No server imports, so it can be tested on its own.

import { applyAll, CommandError, type Command } from "./commands";
import { gradeBrief } from "./assistant-guide";
import { clipEnd, clipLength, duration, ratioOf, timelineTime, type AssetInfo, type Timeline } from "./model";

export type Spoken = { s: number; e: number; w: string }[];

export interface ContextAsset {
  id: string;
  kind: "video" | "audio" | "image";
  name: string;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  hasAudio: boolean;
  status: string;
  /** «🎬 قوالب الموشن»: the template and settings it was rendered from (so a new piece picks a different look) */
  rmt?: { id: string; props: Record<string, unknown>; seconds: number } | null;
}

export function context(tl: Timeline, assets: ContextAsset[], transcripts: Map<string, Record<string, Spoken> | undefined>, extra: { playhead?: unknown; selected?: unknown; quiet?: unknown }) {
  const byId = new Map(assets.map((a) => [a.id, a]));
  const speech: { clipId: string; phrases: [number, number, string][] }[] = [];
  for (const track of tl.tracks) {
    for (const c of track.clips) {
      const a = c.assetId ? byId.get(c.assetId) : null;
      const kept = a ? transcripts.get(a.id) : undefined;
      // the transcript that covers most of this clip
      const words = kept ? (Object.values(kept).sort((x, y) => y.length - x.length)[0] ?? []) : [];
      const inside = words.filter((w) => w.s >= c.in && w.s < c.out).map((w) => ({ s: Math.round(timelineTime(c, w.s)), e: Math.round(timelineTime(c, w.e)), w: w.w }));
      if (!inside.length) continue;
      const phrases: [number, number, string][] = [];
      for (const w of inside) {
        const last = phrases[phrases.length - 1];
        if (last && w.s - last[1] < 600 && last[2].split(" ").length < 10) {
          last[1] = w.e;
          last[2] += ` ${w.w}`;
        } else phrases.push([w.s, w.e, w.w]);
      }
      speech.push({ clipId: c.id, phrases: phrases.slice(0, 400) });
    }
  }
  return {
    ratio: ratioOf(tl),
    durationMs: duration(tl),
    playheadMs: Number(extra.playhead) || 0,
    selected: Array.isArray(extra.selected) ? extra.selected.slice(0, 50) : [],
    magnetic: tl.magnetic,
    ...(tl.magnetAll ? { magnetAll: true } : {}),
    ...(tl.seqs?.length ? { sequences: tl.seqs.map((x) => ({ id: x.id, name: x.name, ...(x.tl ? {} : { open: true }) })) } : {}),
    tracks: tl.tracks.map((t) => ({
      id: t.id,
      kind: t.kind,
      name: t.name,
      ...(t.muted ? { muted: true } : {}),
      ...(t.locked ? { locked: true } : {}),
      ...(t.duck ? { duck: true } : {}),
      ...(t.hidden ? { hidden: true } : {}),
      // «بدّل الكاميرات»: a synced camera's original (the cuts are made from it; multicam_angle swaps to it)
      ...(t.angles ? { cameraAngles: true } : {}),
      clips: t.clips.map((c) => ({
        id: c.id,
        ...(c.assetId ? { assetId: c.assetId, name: byId.get(c.assetId)?.name ?? "" } : {}),
        start: c.start,
        end: clipEnd(c),
        len: clipLength(c),
        in: c.in,
        out: c.out,
        ...(c.speed !== 1 ? { speed: Math.round(c.speed * 100) / 100 } : {}),
        ...(c.ramp ? { ramp: c.ramp } : {}),
        ...(c.volume !== 1 ? { volume: c.volume } : {}),
        ...(c.text ? { text: c.text.body.slice(0, 120) } : {}),
        ...(c.transition ? { transition: c.transition.kind } : {}),
        ...(c.color ? { color: c.color.preset } : {}),
        ...(c.bg ? { bg: c.bg.mode } : {}),
        ...(c.keys.length ? { motionPoints: c.keys.length } : {}),
        ...(c.grades.length ? { grades: c.grades.map(gradeBrief) } : {}),
        ...(c.crop ? { crop: c.crop } : {}),
        ...(c.blend !== "normal" ? { blend: c.blend } : {}),
        ...(c.key ? { key: c.key } : {}),
        ...(c.transform.opacity !== 1 ? { opacity: c.transform.opacity } : {}),
        ...(c.seq ? { nest: c.seq } : {}),
        ...(c.fx.length ? { fx: c.fx } : {}),
        ...(c.anim ? { anim: c.anim } : {}),
        ...(c.sound ? { sound: c.sound } : {}),
        ...(c.angle ? { fromCamera: c.angle } : {}),
      })),
    })),
    library: assets.filter((a) => a.status === "ready").map((a) => ({ id: a.id, kind: a.kind, name: a.name, durationMs: a.durationMs, ...(a.kind === "video" ? { hasSound: a.hasAudio, size: a.width && a.height ? `${a.width}x${a.height}` : undefined } : {}), ...(a.rmt ? { rmt: a.rmt } : {}) })),
    quiet: Array.isArray(extra.quiet) ? extra.quiet.slice(0, 200) : [],
    speech,
  };
}

/**
 * The background and the colour key (the green screen, «شيل الخلفية», the blur) are the person's own settings, tuned by
 * hand: حيدرا ماكس and his programs never change them unless the request is about them (the owner, 18 October 2026: the
 * green background got broken and he doesn't want Claude touching it). Whatever else a command carries stays.
 */
export const asksAboutBackdrop = (message: string) =>
  /(خلفي|كروما|chroma|green ?screen|شاشة خضر|شاشه خضر|الشاشة الخضراء|\bkey\b|\bكي\b|الكي|شيل لون|اشيل لون|غبّش|غبش|blur|despill|ماسك|قص الشخص|background|شفاف|transparent)/i.test(message);

/** The commands without any change to a clip's `bg` or `key` (a command left with nothing to change is dropped). */
export function withoutBackdropEdits<T extends { type?: string; patch?: Record<string, unknown> }>(cmds: T[]): { cmds: T[]; dropped: number } {
  let dropped = 0;
  const out: T[] = [];
  for (const c of cmds) {
    if (c && c.type === "update_clip" && c.patch && ("bg" in c.patch || "key" in c.patch)) {
      const { bg: _bg, key: _key, ...rest } = c.patch;
      void _bg;
      void _key;
      dropped++;
      if (Object.keys(rest).length) out.push({ ...c, patch: rest });
      continue;
    }
    out.push(c);
  }
  return { cmds: out, dropped };
}

/** Parses Claude's command strings and runs them on a copy: the commands, and the first one that fails (if any). */
export function checkCommands(tl: Timeline, raw: string[], infos: Map<string, AssetInfo>) {
  const cmds: Command[] = [];
  for (const [i, s] of raw.entries()) {
    try {
      const c = JSON.parse(s) as Command;
      if (!c || typeof c !== "object" || typeof c.type !== "string") return { cmds, error: { i, message: "not a command object" } };
      cmds.push(c);
    } catch {
      return { cmds, error: { i, message: "not valid JSON" } };
    }
  }
  for (let k = 1; k <= cmds.length; k++) {
    try {
      applyAll(tl, cmds.slice(0, k), infos);
    } catch (e) {
      if (!(e instanceof CommandError)) return { cmds, error: { i: k - 1, message: "unknown command" } };
      return { cmds, error: { i: k - 1, message: e.message } };
    }
  }
  return { cmds, error: null as null | { i: number; message: string } };
}
