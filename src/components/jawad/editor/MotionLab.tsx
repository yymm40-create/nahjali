"use client";

// «🎬 مختبر الموشن» — حيدرا ماكس makes a motion piece in CODE, and the lab is ONE CONVERSATION (the owner's way, the way his
// own reels were made): the person says what they want → the SCENARIO comes as a card (idea, hook, look, the shot table)
// and waits for «اعتمد وابنِ» → the pictures it needs that nobody gave are made by GPT Image 2 (no writing in them) →
// حيدرا ماكس writes the program while the person watches it being written → the browser runs it in a sandbox and every
// bug goes back to him → (if asked) he looks at contact sheets and scores them like a harsh director → each build is a
// VERSION with its own draft video in the conversation, never written over → a note changes only what it names → the
// final film is rendered here with motion blur and lands on the timeline → the cover is designed in code by the owner's
// cover skill. Every conversation is kept on the server (migration 0087) and a project has as many as the person opens.
//
// It has NO WINDOW OF ITS OWN any more (the owner, 3 November 2026: «حيدرا ماكس هو مختبر الموشن مب شيين مختلفين»): it
// runs inside حيدرا ماكس's conversation (AssistantPanel), which lays it out through `render` — its steps are cards in his
// chat, his composer drives it (`send`, `start`), and a finished piece is rendered and put on the timeline by itself
// (a later change to it replaces that clip).

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, postJson } from "@/lib/fetch";
import type { Key } from "@/lib/editor/model";
import { useClaudeModel } from "@/components/robots/claude-model";
import { readCues, type Cue, type LabPlan, type Review } from "@/lib/editor/scene/contract";
import { NEW_TITLE, storeOf } from "./lab-tabs";
import { isNetworkCut, partialField, postWatch } from "./lab-watch";
import { COVER_PASS, COVER_ROUNDS, COVER_RUBRIC, type CoverRubricId } from "@/lib/editor/scene/cover-rubric";
import { lowerEffort } from "@/lib/editor/scene/resume";
import { LabSetupError, onDeviceOnly, readLocalFile } from "./footage-check";
import { MAX_ROUNDS, PASS, RUBRIC } from "@/lib/editor/scene/skill";
import { FONT_BY_ID } from "@/lib/editor/fonts";
import { LAB_GROUPS, chosenOptions, type ChoiceKey, type LabChoices, type LabGroup } from "@config/editor/lab-options";
import { SceneError, SceneHost, sceneFont, type SceneInfo, type ScenePar } from "./scene-host";
import { canExport, contactSheet, cutTimes, frameCost, sheetAt, probe, renderVideo, reviewTimes, stills } from "./scene-render";
import { download } from "./export";
import LabVoice, { type LabVoiceTake } from "./LabVoice";
import { mixSoundtrack, SoundPreview } from "./lab-sound";
import { makeMusicAsset } from "./make";
import { drawDemo, STUDIO, type Swatch } from "./lab-demos";
import type { EditorAsset } from "./types";
import { checkFootage, footageFrames, footageMatte, footageSeconds, footageSound, FootageSet, footageTotal, prepareFootage, type FootageInfo, type FootageSource } from "./lab-footage";
import { footageLines, type FootageFrame, type FootageMeta } from "@/lib/editor/scene/footage";
import { asksToSearch, REFS_MAX, type LabRef } from "@/lib/editor/scene/references";
import { plainBrief, quickChoices, quickParams } from "@/lib/editor/scene/quick-params";
import { labGate } from "@/lib/editor/scene/lab-gate";
import { featuresIn } from "@/lib/editor/scene/site-steps";
import { cameraKeys } from "@/lib/editor/scene/camera";
import { shootPage } from "./site-shots";
import "./motion-lab.css";

type Stage = "brief" | "planning" | "plan" | "building" | "reviewing" | "ready" | "rendering";
/** How many times a scene that throws is given back to حيدرا ماكس to fix, before the lab stops and asks the person. */
const LAB_FIXES = 3;
const REVIEW_MODES = {
  fast: { label: "بدون مراجعة", rounds: 0, description: "فحص التشغيل فقط، بدون مراجعة جودة. الأسرع والأرخص (الافتراضي)." },
  balanced: { label: "متوازن", rounds: 1, description: "مراجعة جودة واحدة وتصحيح عند الحاجة." },
  precise: { label: "دقيق", rounds: MAX_ROUNDS, description: `حتى ${MAX_ROUNDS} جولات، ويتوقف مبكرًا إذا اجتاز. أطول.` },
} as const;
type ReviewMode = keyof typeof REVIEW_MODES;
/** The option under a version built with no review round (a change from the conversation): one round, when they want it. */
const REVIEW_ONE = "🧐 راجعه";
interface Saved {
  reviewMode?: ReviewMode;
  brief: string;
  seconds: number;
  intensity: number;
  brand: string;
  picks: string[];
  choices?: LabChoices;
  plan: LabPlan | null;
  say: string;
  code: string;
  reviews: Review[];
  /** خلفية شفافة: الأشخاص/العناصر بدون خلفية، تصدّر WebM منفصل بدل ما تدخل التايملاين مباشرة */
  transparent?: boolean;
  /** هل الكود المحفوظ حاليًا مكتوب فعلًا بدون خلفية (يختلف عن `transparent` لو حطّوه بعد ما بنى المشهد) */
  transparentCode?: boolean;
  /** «🎙️ بصوتي»: the person records the narration in their own voice */
  voiceOn?: boolean;
  /** the music: made in code (free), by ElevenLabs, or none */
  musicMode?: MusicMode;
  /** «🎥 على فيديوك»: the timeline clip the piece is built on, and what was learnt about it (words, face) */
  footId?: string | null;
  /** several clips, joined in the order chosen */
  footIds?: string[];
  footMeta?: FootageMeta | null;
  /** «✂️ الكلام ورا الراس»: the person cut out for the piece */
  personOn?: boolean;
  chat?: ChatMsg[];
  params?: Record<string, string>;
  /** every build the person has seen, by number (never written over; the last few are kept) */
  versions?: Version[];
  /** the pictures GPT Image 2 made for this conversation (by the request's fingerprint → the library's id) */
  made?: Record<string, string>;
  /** the cover designed for the piece (its program and headline; the picture itself is in the library) */
  cover?: { code: string; headline: string; assetId: string | null; review: CoverScores | null } | null;
  /** a conversation another robot opened with a brief (محمد باقر's motion piece): the scenario is written by itself */
  autoPlan?: boolean;
  /** the person's own sound handed over by «محمد باقر» (lib/content/sound): the piece's voice (its phrases with their
   * times lead the motion) or, without words, its music */
  importedSound?: ImportedSound | null;
  /** the videos uploaded in this conversation (library files; their links are renewed from the library on opening) */
  uploadedFoots?: FootageSource[];
  /** exactly what was taken from the wallet for حيدرا ماكس's Claude steps in this conversation so far (halalas, not
   * an estimate; GPT Image 2 pictures are shown on their own, not folded in here) */
  spentHalalas?: number;
  /** the timeline file of the piece now: a later change to the same piece takes its place */
  placedId?: string | null;
  /** the conversation's name, given by the person */
  named?: string | null;
}
/** One build the person has seen: what it was made from (a note never writes over it). */
interface Version {
  n: number;
  at: number;
  plan: LabPlan;
  code: string;
  params: Record<string, string>;
}
interface CoverScores {
  scores: Record<CoverRubricId, number>;
  problems: string[];
  verdict: string;
  pass: boolean;
  low: number;
}
/** What a turn of the conversation shows besides its words: the lab's steps as cards. */
type Card =
  | { k: "plan"; plan: LabPlan; say?: string }
  | { k: "work"; title: string; lines: string[]; chars?: number }
  | { k: "pictures"; items: { name: string; assetId: string | null; error?: string }[] }
  | { k: "version"; n: number; title: string }
  | { k: "review"; review: Review; round: number }
  | { k: "cover"; assetId: string | null; headline: string; review: CoverScores | null }
  | { k: "search"; query: string; text: string; sources: string[] }
  | { k: "placed"; assetId: string; replaced: string | null; title: string; undone?: boolean };
/** one turn of the lab's conversation */
export interface ChatMsg {
  role: "user" | "assistant";
  text: string;
  card?: Card;
  /** short replies the person can press (the last assistant turn's are shown) */
  options?: string[];
  /** when it was said (ms): حيدرا ماكس's conversation shows the lab's turns among his own by it */
  at?: number;
  /** a brief حيدرا ماكس wrote for the piece from the person's words (not typed by them) */
  auto?: boolean;
}
/** What حيدرا ماكس's conversation gets of the lab to lay it out and drive it (its composer is his). */
export interface LabView {
  /** the lab's turns (each with its time) */
  chat: ChatMsg[];
  /** the card of turn i (the scenario, the work, a version and its video, a review, the cover, the placed film) */
  card: (i: number) => ReactNode;
  busy: boolean;
  /** what it is doing now, with its clock («يكتب الكود 1:20») */
  status: string;
  /** the short replies under its last turn */
  options: string[];
  /** the piece's name (its scenario's title, or the start of its idea) */
  title: string;
  /** a piece is being made in this conversation */
  hasPiece: boolean;
  /** the piece is still in the making (planning, waiting for «اعتمد وابنِ», building, reviewing, rendering): it has the conversation; a finished one does not keep it */
  active: boolean;
  /** its panels under the conversation: the settings drawer, the attachments, the references, the piece's own settings
   * and its final render, an error */
  panels: ReactNode;
  /** a message of the person to the piece (a note, «اعتمد وابنِ», a question…) */
  send: (text: string) => Promise<void>;
  /** a new piece from حيدرا ماكس's brief: the scenario first, approved by itself when `auto` */
  start: (o: { brief: string; seconds?: number; clipId?: string | null; clipIds?: string[]; auto?: boolean }) => void;
  cancel: () => void;
  drawer: boolean;
  toggleDrawer: () => void;
  attach: boolean;
  toggleAttach: () => void;
  /** «🌐»: the next message is searched on the web first */
  search: boolean;
  toggleSearch: () => void;
  /** what its Claude steps took in this conversation (halalas) */
  spent: number;
  /** the server cannot keep conversations yet (migration 0087 not run) */
  serverMissing: boolean;
  placeholder: string;
}
/** The most versions a conversation keeps (each holds its whole program). */
const KEEP_VERSIONS = 6;
/** The scene a finished film was made from, kept with the film (so it stays editable on the timeline). */
export interface LabSource {
  v: 1;
  plan: LabPlan;
  code: string;
  params: Record<string, string>;
  /** the scene's editable values as it declared them */
  fields?: ScenePar[];
  picks: string[];
  choices: LabChoices;
  musicMode: MusicMode;
  brief: string;
  /** the clip(s) it was built on, in order (one object in films made before several clips could be chosen) */
  footage: FootageSource[] | FootageSource | null;
  footMeta: FootageMeta | null;
  personOn: boolean;
  chat: ChatMsg[];
}
/** how the person's video sits in a shot, in the plan's list */
const FRAME_AR: Record<FootageFrame, string> = { full: "🧍 ملء الشاشة", card: "🪟 بطاقة عائمة", split: "◧ شاشة مقسومة", corner: "⭕ بالزاوية", away: "✨ موشن كامل", over: "🔤 كلام بجنبك" };
type MusicMode = "code" | "eleven" | "none" | "own";
interface ImportedSound { uploadId: string; name: string; seconds: number; lines: { text: string; from: number; to: number }[]; speech: boolean }
const MUSIC_MODES: { id: MusicMode; ar: string; tip: string }[] = [
  { id: "code", ar: "🎹 موسيقى بالكود", tip: "حيدرا ماكس يكتبها بالكود على إيقاع المشهد (مجانًا)" },
  { id: "eleven", ar: "🎵 موسيقى ElevenLabs", tip: "تنصنع وقت التصدير وتنحسب بسعرها" },
  { id: "none", ar: "🔇 بدون موسيقى", tip: "مؤثرات (وصوتك) فقط" },
  { id: "own", ar: "🎧 صوتك المرفق", tip: "الصوت اللي أرسلته لمحمد باقر، موسيقى المشهد" },
];
/** A stored upload's short-lived link (the person's own file). */
const uploadLink = (id: string) => api<{ uploads: { id: string; url: string | null }[] }>(`/api/jawad/uploads?ids=${id}`).then((r) => r.uploads.find((u) => u.id === id)?.url ?? null);
/** the library's sounds (their links), read once for the preview and the mix */
let sfxLinks: Promise<Map<string, string>> | null = null;
const libraryLinks = () =>
  (sfxLinks ??= api<{ items: { id: string; url: string | null }[] }>("/api/jawad/editor/sfx-library")
    .then((r) => new Map(r.items.filter((i) => i.url).map((i) => [i.id, i.url!])))
    .catch(() => {
      sfxLinks = null;
      return new Map<string, string>();
    }));
const key = (id: string) => `jw-lab-${id}`;
/** The library copy of a video that lives only on the computer, kept so it is never put up twice. */
const readServerCopy = (projectId: string, localAssetId: string): string => {
  try {
    const v = JSON.parse(localStorage.getItem(`jw-lab-up-${projectId}`) ?? "{}") as Record<string, unknown>;
    return typeof v[localAssetId] === "string" ? (v[localAssetId] as string) : "";
  } catch {
    return "";
  }
};
const saveServerCopy = (projectId: string, localAssetId: string, copyId: string) => {
  try {
    const v = JSON.parse(localStorage.getItem(`jw-lab-up-${projectId}`) ?? "{}") as Record<string, unknown>;
    localStorage.setItem(`jw-lab-up-${projectId}`, JSON.stringify({ ...v, [localAssetId]: copyId }));
  } catch {
    /* not kept */
  }
};

/** A short fingerprint of a text (to tell whether a kept half-written program belongs to this very request). */
const hashOf = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
/** The half-written program kept on the device for this project's current writing request (empty when none). */
const readPart = (id: string, sig: string): string => {
  try {
    const v = JSON.parse(localStorage.getItem(`jw-lab-part-${id}`) ?? "null") as { sig?: string; partial?: string } | null;
    return v && v.sig === sig && typeof v.partial === "string" ? v.partial : "";
  } catch {
    return "";
  }
};
const savePart = (id: string, sig: string, partial: string) => {
  try {
    if (partial) localStorage.setItem(`jw-lab-part-${id}`, JSON.stringify({ sig, partial }));
    else localStorage.removeItem(`jw-lab-part-${id}`);
  } catch {
    /* not kept */
  }
};
const SECONDS = [6, 10, 15, 20, 30, 45, 60];
const INTENSITY: [number, string][] = [[1, "هادئ وفخم"], [3, "متوازن"], [4, "قوي"], [5, "ناري"]];
/** Milliseconds as «٢:٣٠» (minutes and seconds), for a wait a person is watching. */
const mmss = (ms: number) => `${Math.floor(Math.max(0, ms) / 60_000)}:${String(Math.round((Math.max(0, ms) % 60_000) / 1000)).padStart(2, "0")}`;
/** The nearest of the lab's lengths to a wanted one. */
const nearestSeconds = (want: number) => SECONDS.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a), 15);

/** A picture from the device, made small for حيدرا ماكس's eyes (long side 768, JPEG). */
async function refOf(file: File): Promise<string> {
  const bm = await createImageBitmap(file);
  const s = Math.min(1, 768 / Math.max(bm.width, bm.height));
  const c = new OffscreenCanvas(Math.round(bm.width * s), Math.round(bm.height * s));
  c.getContext("2d")!.drawImage(bm, 0, 0, c.width, c.height);
  bm.close();
  const b = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: 0.84 })).arrayBuffer());
  let str = "";
  for (let i = 0; i < b.length; i += 0x8000) str += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(str);
}

/** A reference video from the device, read here (never uploaded): its length and frames spread over it, in order,
 * so حيدرا ماكس reads its rhythm, its moves and its cuts (6 frames, 8 for a long one; long side 640). */
async function videoRefOf(file: File): Promise<{ seconds: number; frames: { t: number; data: string }[] }> {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = url;
  try {
    await new Promise<void>((ok, bad) => {
      v.onloadedmetadata = () => ok();
      v.onerror = () => bad(new Error("ما قدرت أقرا هالفيديو على جهازك."));
    });
    const d = Number.isFinite(v.duration) ? v.duration : 0;
    if (!(d > 0.3)) throw new Error("ما قدرت أعرف طول الفيديو.");
    const n = d > 20 ? 8 : 6;
    const frames: { t: number; data: string }[] = [];
    for (let i = 0; i < n; i++) {
      const t = Math.max(0, Math.min(d - 0.05, (d * (i + 0.5)) / n));
      await new Promise<void>((ok) => {
        const tm = setTimeout(ok, 4000);
        v.onseeked = () => (clearTimeout(tm), ok());
        v.currentTime = t;
      });
      const bm = await createImageBitmap(v);
      const sc = Math.min(1, 640 / Math.max(bm.width, bm.height));
      frames.push({ t: Math.round(t * 10) / 10, data: await jpegOf(bm, 0, 0, bm.width, bm.height, bm.width * sc, 0.82) });
      bm.close();
    }
    return { seconds: d, frames };
  } finally {
    URL.revokeObjectURL(url);
    v.removeAttribute("src");
    v.load();
  }
}

/** A picture as base64 JPEG (for حيدرا ماكس's eyes), drawn from a part of a bitmap at a given width. */
async function jpegOf(bm: ImageBitmap, sx: number, sy: number, sw: number, sh: number, w: number, quality = 0.86): Promise<string> {
  const c = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round((w * sh) / sw)));
  const x = c.getContext("2d")!;
  x.imageSmoothingQuality = "high";
  x.drawImage(bm, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const b = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality })).arrayBuffer());
  let str = "";
  for (let i = 0; i < b.length; i += 0x8000) str += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(str);
}
/** What حيدرا ماكس looks at to judge a cover: full size, the SAME cover at the profile grid's 12 % (the cover skill's
 * number), and its 1:1 and 3:4 crops from the centre (a landscape thumbnail: full and its small side-bar size). */
async function coverViews(bm: ImageBitmap, w: number, h: number): Promise<string[]> {
  const full = await jpegOf(bm, 0, 0, w, h, Math.min(w, 1080));
  if (w > h) return [full, await jpegOf(bm, 0, 0, w, h, Math.round(w * 0.17))];
  const sq = Math.min(w, h), y34 = Math.round((h - (w * 4) / 3) / 2);
  return [full, await jpegOf(bm, 0, 0, w, h, Math.round(w * 0.12)), await jpegOf(bm, 0, Math.round((h - sq) / 2), sq, sq, 540), await jpegOf(bm, 0, Math.max(0, y34), w, Math.min(h, Math.round((w * 4) / 3)), 540)];
}
/** A bitmap as a PNG file's bytes. */
async function bitmapPng(bm: ImageBitmap): Promise<Blob> {
  const c = new OffscreenCanvas(bm.width, bm.height);
  c.getContext("2d")!.drawImage(bm, 0, 0);
  return c.convertToBlob({ type: "image/png" });
}

/** One live sample of the gallery: a small canvas looping its drawing (about 24 frames a second, only while shown). */
function Demo({ kind, swatch }: { kind: string; swatch: Swatch }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    let raf = 0, last = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 40) return;
      last = now;
      drawDemo(kind, ctx, c.width, c.height, (now - t0) / 1000, swatch);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [kind, swatch]);
  return <canvas ref={ref} width={200} height={150} aria-hidden />;
}

/** The gallery: the nine groups, one open at a time; each card a live sample; «خلّه لحيدرا ماكس» leaves the group to him. */
function Gallery({ choices, onChange, disabled }: { choices: LabChoices; onChange: (c: LabChoices) => void; disabled: boolean }) {
  const [open, setOpen] = useState<ChoiceKey>("look");
  const toggle = (g: LabGroup, id: string) => {
    const now = choices[g.id] ?? [];
    let next: string[];
    if (g.multi) next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id].slice(-(g.max ?? 3));
    else next = now[0] === id ? [] : [id];
    const c = { ...choices };
    if (next.length) c[g.id] = next;
    else delete c[g.id];
    onChange(c);
  };
  return (
    <div className="flex flex-col gap-3">
      {LAB_GROUPS.map((g) => {
        const picked = (choices[g.id] ?? []).map((id) => g.options.find((o) => o.id === id)?.ar).filter(Boolean);
        return (
          <details key={g.id} className="mlab-group" open={open === g.id} onToggle={(e) => (e.target as HTMLDetailsElement).open && setOpen(g.id)}>
            <summary>
              <span>
                {g.ar} <span className="mlab-tip">· {g.hint}</span>
              </span>
              {picked.length ? <span className="picked">✓ {picked.join(" · ")}</span> : <span className="free">خلّه لحيدرا ماكس</span>}
            </summary>
            {open === g.id && (
              <div className="mlab-grid">
                <button type="button" className="mlab-opt free" aria-pressed={!picked.length} disabled={disabled} onClick={() => onChange(Object.fromEntries(Object.entries(choices).filter(([k]) => k !== g.id)) as LabChoices)}>
                  <span className="name">خلّه لحيدرا ماكس</span>
                  <span className="tip">يختار من الفكرة</span>
                </button>
                {g.options.map((o) => (
                  <button key={o.id} type="button" className="mlab-opt" aria-pressed={(choices[g.id] ?? []).includes(o.id)} disabled={disabled} onClick={() => toggle(g, o.id)} title={o.en}>
                    <Demo kind={o.demo} swatch={o.swatch ?? STUDIO} />
                    <span className="name">{o.ar}</span>
                    <span className="tip">{o.tip}</span>
                    <span className="from">{o.from}</span>
                  </button>
                ))}
              </div>
            )}
          </details>
        );
      })}
    </div>
  );
}

export type FilmPlacer = (film: File, cues: Cue[], music: { prompt: string; ms: number } | null, place?: { at: number; muteClipIds: string[]; /** the camera: keyframes put on the person's own clips */ camera?: { clipId: string; keys: Key[] }[] }, lab?: { source: LabSource; replaceAssetId: string | null }) => Promise<string | null>;

export default function MotionLab({
  projectId,
  width,
  height,
  assets,
  onFilm,
  onUnplace,
  tabId = "main",
  onStatus,
  footageClips = [],
  mainClips = [],
  speechWords = [],
  initialSource = null,
  onUpload,
  chatId = null,
  onChatId,
  render,
  handle,
  extraState,
  keep = false,
  onRestored,
  named = null,
  titleHint = "",
  autoPlace = true,
  onWrite,
}: {
  projectId: string;
  width: number;
  height: number;
  assets: EditorAsset[];
  /** the finished film, its cues and whether music is wanted (the editor uploads it and places everything); resolves
   * with its file on the timeline once it is there (null when it could not be put there) */
  onFilm: FilmPlacer;
  /** «↩️ تراجع» on a placed film: it comes off the timeline (the clip it replaced goes back); false when it could not */
  onUnplace?: (assetId: string, replaced: string | null) => boolean;
  /** which conversation this is: its work is kept apart from the others' (the main one keeps the lab's old key) */
  tabId?: string;
  /** what it is doing, for the conversations' list and the pill while حيدرا ماكس's window is closed */
  onStatus?: (s: { busy: boolean; label: string; work: boolean; title: string }) => void;
  /** «🎥 على فيديوك»: the video clips on the timeline the piece can be built on */
  footageClips?: FootageSource[];
  /** the whole main video track, every clip in order */
  mainClips?: FootageSource[];
  /** what they say, from the captions on the timeline (timeline ms) */
  speechWords?: { w: string; s: number; e: number }[];
  /** a film of the timeline opened again: its scene, the values to apply, and whether to render it straight away */
  initialSource?: { assetId: string; source: LabSource; params?: Record<string, string>; auto?: boolean } | null;
  /** a picture from the device, attached in the conversation: up to the library, then usable in the scene */
  onUpload?: (file: File, onProgress?: (p: number) => void) => Promise<EditorAsset>;
  /** the conversation kept on the server this tab shows (opened from the list), or null for a new one */
  chatId?: string | null;
  /** the server's id of this tab's conversation, once it is first kept */
  onChatId?: (id: string) => void;
  /** حيدرا ماكس's conversation lays the lab out (its turns among his, its panels, his composer) */
  render: (lab: LabView) => ReactNode;
  /** the latest view, for his code that drives the lab between renders */
  handle?: { current: LabView | null };
  /** kept with the conversation besides the lab's work (his own messages, the main conversation's mark) */
  extraState?: Record<string, unknown>;
  /** the conversation has work of its own besides the lab's (it is kept on the server even with no piece in it) */
  keep?: boolean;
  /** the conversation's kept state, read back (his part of it is his to restore) */
  onRestored?: (s: Record<string, unknown>) => void;
  /** the conversation's name, given by the person */
  named?: string | null;
  /** what the conversation is called when the person gave it no name and it has no piece yet (its first message) */
  titleHint?: string;
  /** a finished piece goes on the timeline by itself (rendered, then placed; a later change replaces it) */
  autoPlace?: boolean;
  /** words written in his composer for the person to finish («✏️ عدّل» on the scenario) */
  onWrite?: (text: string) => void;
}) {
  const [claude] = useClaudeModel();
  const store = storeOf(projectId, tabId);
  const [stage, setStage] = useState<Stage>("brief");
  // the lab IS the conversation; «⚙️ التجهيزات» (the clip, the length, the voice, the music, the pictures, the look) opens
  // above the box for whoever wants to set things by hand
  const [drawer, setDrawer] = useState(false);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  // exactly what was taken from the wallet for حيدرا ماكس's Claude steps in THIS conversation so far (halalas, not
  // an estimate): 0 on a new tab (a new key = a fresh component = this resets by itself), read back with the chat
  const [spent, setSpent] = useState(0);
  const [versions, setVersions] = useState<Version[]>([]);
  // the draft videos of this session (by version): made on this device, played in the conversation
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [draftAt, setDraftAt] = useState<{ n: number; p: number } | null>(null);
  // the program as حيدرا ماكس writes it (shown live in the conversation while he writes)
  const [liveCode, setLiveCode] = useState("");
  const [made, setMade] = useState<Record<string, string>>({});
  const [cover, setCover] = useState<Saved["cover"]>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  // the conversation on the server: its id once kept, and whether the server can keep it at all (migration 0087)
  const [serverId, setServerId] = useState<string | null>(chatId);
  const [serverMissing, setServerMissing] = useState(false);
  const [chatText, setChatText] = useState("");
  // the film of the piece now on the timeline (a later change to it takes its place), and the conversation's own name
  const [placedId, setPlacedId] = useState<string | null>(initialSource?.assetId ?? null);
  const [ownName, setOwnName] = useState<string | null>(null);
  // a version waiting to be rendered and put on the timeline by itself, and a scenario waiting to be built by itself
  const [placeNext, setPlaceNext] = useState<number | null>(null);
  const [buildNext, setBuildNext] = useState(false);
  const autoBuild = useRef(false);
  const [attachOpen, setAttachOpen] = useState(false);
  // pictures attached in the conversation from the device: in the library now, until the editor's list has them
  const [extra, setExtra] = useState<EditorAsset[]>([]);
  // «✏️ النصوص والألوان»: the person's own values over the scene's (shown text and main colours)
  const [params, setParams] = useState<Record<string, string>>({});
  // «♻️ طبّق» from the timeline renders once
  const autoDone = useRef(false);
  const [brief, setBrief] = useState("");
  const [seconds, setSeconds] = useState(15);
  const [intensity, setIntensity] = useState(4);
  const [brand, setBrand] = useState("");
  const [picks, setPicks] = useState<string[]>([]);
  const [choices, setChoices] = useState<LabChoices>({});
  // «✨ مراجع»: pictures and videos to take from («📋 قلّدها») or be inspired by («✨ استلهم منها») — read on this device
  const [refs, setRefs] = useState<(LabRef & { id: string })[]>([]);
  const [refsBusy, setRefsBusy] = useState(false);
  // «🌐 ابحث»: the next message is searched on the web first; what was found last goes with the scenario too
  const [searchOn, setSearchOn] = useState(false);
  const [research, setResearch] = useState("");
  const [plan, setPlan] = useState<LabPlan | null>(null);
  const [say, setSay] = useState("");
  const [tweak, setTweak] = useState("");
  const [code, setCode] = useState("");
  const [info, setInfo] = useState<SceneInfo | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  // the owner's choice: no visual review unless the person asks for it before building (it takes longer and costs more)
  const [reviewMode, setReviewMode] = useState<ReviewMode>("fast");
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  // the sound: the person's own voice (recorded, cleaned by Claude Code), the music, and the mix heard with the picture
  const [voiceOn, setVoiceOn] = useState(false);
  const [musicMode, setMusicMode] = useState<MusicMode>("code");
  const [take, setTake] = useState<LabVoiceTake | null>(null);
  /** the person's own sound from «محمد باقر» (voice or music), and its link while this page is open */
  const [imported, setImported] = useState<ImportedSound | null>(null);
  const importedUrl = useRef<{ id: string; url: string } | null>(null);
  const ownMusic = async () => {
    if (!imported || musicMode !== "own") return null;
    if (importedUrl.current?.id !== imported.uploadId) {
      const url = await uploadLink(imported.uploadId).catch(() => null);
      if (url) importedUrl.current = { id: imported.uploadId, url };
    }
    return importedUrl.current?.url ?? null;
  };
  // a voice handed over: taken as the recorded narration, with the times ElevenLabs heard (no re-recording, no cleaning)
  useEffect(() => {
    if (!imported?.speech || !voiceOn || take || !imported.lines.length) return;
    let off = false;
    void (async () => {
      const url = await uploadLink(imported.uploadId).catch(() => null);
      if (!url || off) return;
      const blob = await fetch(url).then((r) => r.blob()).catch(() => null);
      if (!blob || off) return;
      setTake({ blob, url: URL.createObjectURL(blob), seconds: imported.seconds, lines: imported.lines, note: `🎧 صوتك «${imported.name}» من محمد باقر، كما هو.` });
    })();
    return () => {
      off = true;
    };
  }, [imported, voiceOn, take]);
  const [soundtrack, setSoundtrack] = useState<AudioBuffer | null>(null);
  const [soundBusy, setSoundBusy] = useState(false);
  const [alsoDownload, setAlsoDownload] = useState(false);
  const preview = useRef<SoundPreview | null>(null);
  // «🎥 على فيديوك»: the clip chosen, what was learnt about it, its frames' reader and its own sound
  // the clips the piece is built on, in the order the person chose them (joined one after another)
  const [footIds, setFootIds] = useState<string[]>([]);
  const [foot, setFoot] = useState<FootageInfo | null>(null);
  const reader = useRef<{ key: string; r: FootageSet } | null>(null);
  // can this browser make the film at all? (Safari on iPhone often cannot encode) — asked once, before any paid step
  const [encodes, setEncodes] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void canExport(width, height).then((ok) => live && setEncodes(ok));
    return () => {
      live = false;
    };
  }, [width, height]);
  // «✂️ الكلام ورا الراس»: the person cut out of the clip (made once on the server), and its reader
  const [personOn, setPersonOn] = useState(false);
  const matte = useRef<{ key: string; urls: Map<string, string>; r: FootageSet | null }>({ key: "", urls: new Map(), r: null });
  const footVoice = useRef<{ key: string; parts: { blob: Blob; at: number }[] } | null>(null);
  // «خلفية شفافة»: الطلب نفسه (تقدر تشيله قبل ما تبني، أو بعد ما يخلص)، وهل الكود المحفوظ يطابقه فعلًا
  const [transparent, setTransparent] = useState(false);
  const [transparentCode, setTransparentCode] = useState(false);
  const [progress, setProgress] = useState(0);
  /** the render as it really runs on this device: which frame, how many, and the seconds left by the measured rate */
  const [renderAt, setRenderAt] = useState<{ frame: number; frames: number; leftMs: number } | null>(null);
  /** how long the step running now has taken (a long wait is honest, a silent one looks broken) */
  const [now, setNow] = useState(0);
  const host = useRef<SceneHost | null>(null);
  const abort = useRef<AbortController | null>(null);
  // the draft video renders on its own: it never borrows (or is left holding) another step's controller
  const draftAbort = useRef<AbortController | null>(null);
  const stopDraft = () => draftAbort.current?.abort();
  const viewCanvas = useRef<HTMLCanvasElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const say1 = (s: string) => setLog((l) => [...l.slice(-30), s]);
  /** a line for the log and for the conversation's live work card */
  const tell = (s: string) => (say1(s), workLine(s));
  /** a line that keeps changing (a percentage): it takes the place of the one before it when that is a ⬆️ line */
  const sayLive = (s: string) => setLog((l) => (l.length && l[l.length - 1].startsWith("⬆️") ? [...l.slice(0, -1), s] : [...l.slice(-30), s]));

  // pictures from the library the scene may use, with short ids حيدرا ماكس writes in his code (a1, a2…)
  const images = useMemo(() => {
    const all = [...extra.filter((x) => !assets.some((a) => a.id === x.id)), ...assets];
    return all.filter((a) => a.kind === "image" && a.url && a.status === "ready").slice(0, 40);
  }, [assets, extra]);
  const chosen = useMemo(() => picks.map((id, i) => ({ short: `a${i + 1}`, asset: images.find((a) => a.id === id)! })).filter((x) => x.asset), [picks, images]);
  const assetList = chosen.map((c) => ({ id: c.short, name: c.asset.name, w: c.asset.width ?? 0, h: c.asset.height ?? 0 }));
  const chosenCards = useMemo(() => chosenOptions(choices), [choices]);
  /** the references as they go to حيدرا ماكس (their frames; the ids stay here) */
  const refsBody = refs.map(({ kind, name, seconds, use, frames }) => ({ kind, name, seconds, use, frames }));
  // the clip the piece is built on (only while it is still on the timeline as it was)
  // (a film opened again from the timeline keeps the clip it was built on, even if that clip has moved since)
  const [savedFoots, setSavedFoots] = useState<FootageSource[]>([]);
  // a video uploaded here (or kept from before) lives in the library: its link is renewed from there
  const renewed = (c: FootageSource): FootageSource => {
    const a = [...extra, ...assets].find((x) => x.id === c.assetId && x.url);
    return a?.url && a.url !== c.url ? { ...c, url: a.url } : c;
  };
  const sources = useMemo(() => footIds.map((id) => footageClips.find((c) => c.clipId === id) ?? mainClips.find((c) => c.clipId === id) ?? (savedFoots.find((c) => c.clipId === id) ? renewed(savedFoots.find((c) => c.clipId === id)!) : undefined)).filter((c): c is FootageSource => Boolean(c)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [footageClips, mainClips, footIds, savedFoots, assets, extra]);
  // the first one: where the piece goes on the timeline (and «is there a video at all»)
  const source = sources[0] ?? null;
  const sourceKey = sources.map((c) => `${c.clipId}:${c.assetId}:${c.in}:${c.out}`).join("|");
  const footMeta = source && foot && Math.abs(foot.meta.seconds - footageTotal(sources)) < 0.05 ? { ...foot.meta, person: personOn } : null;

  /** Puts a conversation's kept work back (from this device or from the server). */
  const restore = (s: Saved) => {
    setBrief(s.brief || "");
    setSeconds(s.seconds || 15);
    setIntensity(s.intensity || 4);
    setBrand(s.brand || "");
    setPicks(s.picks || []);
    setChoices(s.choices || {});
    setPlan(s.plan ?? null);
    setSay(s.say || "");
    setCode(s.code || "");
    setReviews(s.reviews || []);
    // «خلفية شفافة» is never remembered: it sends the film out as a separate WebM that does NOT enter the timeline, so a
    // choice left on from before made every later scene come out that way (it is switched on again each time, on purpose)
    setTransparent(false);
    setTransparentCode(Boolean(s.transparentCode));
    setVoiceOn(Boolean(s.voiceOn));
    setImported(s.importedSound && typeof s.importedSound === "object" && typeof s.importedSound.uploadId === "string" ? s.importedSound : null);
    setMusicMode(s.musicMode === "eleven" || s.musicMode === "none" || (s.musicMode === "own" && s.importedSound) ? s.musicMode : "code");
    setReviewMode(s.reviewMode === "balanced" || s.reviewMode === "precise" ? s.reviewMode : "fast");
    const ids = s.footIds ?? (s.footId ? [s.footId] : []);
    if (ids.length) {
      setFootIds(ids);
      if (s.footMeta) setFoot({ meta: s.footMeta, frames: [] });
      setPersonOn(Boolean(s.personOn));
    }
    if (!initialSource) {
      setChat(Array.isArray(s.chat) ? s.chat.slice(-400) : []);
      setParams(s.params && typeof s.params === "object" ? s.params : {});
    }
    setVersions(Array.isArray(s.versions) ? s.versions.slice(-KEEP_VERSIONS) : []);
    setMade(s.made && typeof s.made === "object" ? s.made : {});
    setCover(s.cover ?? null);
    setSpent(Math.max(0, Number(s.spentHalalas) || 0));
    if (Array.isArray(s.uploadedFoots) && s.uploadedFoots.length) setSavedFoots((old) => [...old.filter((o) => !s.uploadedFoots!.some((u) => u.clipId === o.clipId)), ...s.uploadedFoots!]);
    if (s.plan) setStage(s.code ? "ready" : "plan");
    setPlacedId(typeof s.placedId === "string" ? s.placedId : null);
    setOwnName(typeof s.named === "string" && s.named ? s.named : null);
    // حيدرا ماكس's own part of the conversation (his messages) is his to put back
    onRestored?.(s as unknown as Record<string, unknown>);
    // handed over with a brief and nothing made yet: the scenario comes by itself (scenario first, then «اعتمد وابنِ»)
    if (s.autoPlan && !s.plan && s.brief) setAutoBrief(s.brief);
  };
  const [autoBrief, setAutoBrief] = useState("");
  useEffect(() => {
    if (!autoBrief) return;
    const tm = setTimeout(() => {
      setAutoBrief("");
      void makePlan({ brief: autoBrief }).then((p) => {
        // approved by itself: built on the next render (with what was learnt about the clip on this one)
        if (p && autoBuild.current) setBuildNext(true);
        autoBuild.current = false;
      });
    }, 300);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoBrief]);

  // the lab remembers its work on this device AND on the server (a refresh, another device: the conversation is there)
  useEffect(() => {
    // the id this tab's own first save just made (handed up as `chatId`): it is the conversation already on screen, so
    // nothing is read back (a snapshot from before the save would undo what changed since, mid-build too)
    if (chatId && chatId === ownSaved.current) return;
    // a film of the timeline opened again: its own scene, not the lab's last work
    if (initialSource) {
      const src = initialSource.source;
      const tm = setTimeout(() => {
        setPlan(src.plan);
        setCode(src.code);
        setBrief(src.brief || "");
        setPicks(src.picks || []);
        setChoices(src.choices || {});
        setMusicMode(src.musicMode || "code");
        setParams({ ...(src.params || {}), ...(initialSource.params || {}) });
        setChat(src.chat || []);
        setReviews([]);
        const list = Array.isArray(src.footage) ? src.footage : src.footage ? [src.footage] : [];
        if (list.length) {
          setSavedFoots(list);
          setFootIds(list.map((c) => c.clipId));
          if (src.footMeta) setFoot({ meta: src.footMeta, frames: [] });
          setPersonOn(Boolean(src.personOn));
        }
        setStage("ready");
        setPlacedId(initialSource.assetId);
        autoDone.current = false;
      }, 0);
      return () => clearTimeout(tm);
    }
    let local: (Saved & { serverId?: string | null }) | null = null;
    try {
      local = JSON.parse(localStorage.getItem(key(store)) ?? "null") as (Saved & { serverId?: string | null }) | null;
    } catch {
      local = null;
    }
    // the device's copy when it is this very conversation (or no server conversation was asked for)
    if (local && (!chatId || local.serverId === chatId)) {
      const tm = setTimeout(() => {
        restore(local!);
        if (local!.serverId) setServerId(local!.serverId);
      }, 0);
      return () => clearTimeout(tm);
    }
    if (!chatId) return;
    // a conversation opened from the list: brought from the server
    let live = true;
    void postJson<{ chat: { id: string; title: string; state: Saved } | null; missing: boolean }>(`/api/jawad/editor/projects/${projectId}`, { action: "lab_chat_get", id: chatId })
      .then((r) => {
        if (!live) return;
        if (r.missing) return setServerMissing(true);
        if (r.chat) {
          restore(r.chat.state);
          setServerId(r.chat.id);
        }
      })
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, initialSource, chatId]);
  const name = named || ownName;
  const saved = (): Saved => ({ brief, seconds, intensity, brand, picks, choices, plan, say, code, reviews, reviewMode, transparent, transparentCode, voiceOn, musicMode, footIds, footMeta: foot?.meta ?? null, personOn, chat: chat.slice(-80), params, versions: versions.slice(-KEEP_VERSIONS), made, cover, uploadedFoots: savedFoots.filter((c) => c.clipId.startsWith("up-")), spentHalalas: spent, placedId, named: name, importedSound: imported });
  useEffect(() => {
    try {
      localStorage.setItem(key(store), JSON.stringify({ ...extraState, ...saved(), serverId }));
    } catch {
      /* not kept */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, brief, seconds, intensity, brand, picks, choices, plan, say, code, reviews, reviewMode, transparent, transparentCode, voiceOn, musicMode, footIds, foot, personOn, chat, params, versions, made, cover, serverId, spent, placedId, name, extraState, imported]);
  // …and on the server, a moment after the last change (one save at a time; the first one makes the conversation)
  const saving = useRef<Promise<unknown> | null>(null);
  const saveFailed = useRef(false);
  // a change not kept on the server yet: kept at once when the conversation is let go (another one opened) before its moment
  const unsaved = useRef<(() => void) | null>(null);
  useEffect(() => () => unsaved.current?.(), []);
  useEffect(() => {
    if (serverMissing || initialSource || (!chat.length && !plan && !code && !keep)) return;
    const save = () => {
      unsaved.current = null;
      const state = { ...extraState, ...saved() };
      const title = name || titleHint.slice(0, 60) || plan?.title || chat.find((m) => m.role === "user")?.text.slice(0, 60) || brief.slice(0, 60) || NEW_TITLE;
      const run = async () => {
        await saving.current?.catch(() => undefined);
        const r = await postJson<{ id: string; missing: boolean }>(`/api/jawad/editor/projects/${projectId}`, { action: "lab_chat_put", id: serverIdRef.current ?? undefined, title, state });
        if (r.missing) return setServerMissing(true);
        saveFailed.current = false;
        if (r.id && r.id !== serverIdRef.current) {
          serverIdRef.current = r.id;
          ownSaved.current = r.id;
          setServerId(r.id);
          onChatId?.(r.id);
        }
      };
      // a save that fails is said once (the conversation is still on this device), not again on every change after it
      saving.current = run().catch((e: unknown) => {
        if (saveFailed.current) return;
        saveFailed.current = true;
        say1(`⚠️ ما انحفظت المحادثة على الخادم (باقية على هذا الجهاز): ${e instanceof Error ? e.message : e}`);
      });
    };
    unsaved.current = save;
    const tm = setTimeout(save, 1500);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat, plan, code, versions, params, picks, choices, cover, made, serverMissing, spent, placedId, name, extraState, keep, titleHint]);
  const serverIdRef = useRef<string | null>(chatId);
  const ownSaved = useRef<string | null>(null);
  useEffect(() => {
    serverIdRef.current = serverId;
  }, [serverId]);
  useEffect(() => () => (host.current?.destroy(), abort.current?.abort(), draftAbort.current?.abort(), preview.current?.close(), reader.current?.r.close(), matte.current?.r?.close()), []);

  /** what the server is told about the sound: the voice (its measured lines) and the music */
  // on the person's video their voice is the video's own sound (no recording), and what was learnt about it rides along
  const soundBody = () => ({ voice: voiceOn && !source ? "own" : "", musicMode, voice_lines: take && !source ? { seconds: take.seconds, lines: take.lines } : null, ...(source && footMeta ? { footage: footMeta } : {}) });
  /** the plan as it is built: never shorter than the voice that narrates it; on the person's video, exactly its length */
  const sized = (p: LabPlan): LabPlan => (source && footMeta ? { ...p, seconds: footMeta.seconds } : take ? { ...p, seconds: Math.max(p.seconds, Math.ceil((take.seconds + 1) * 2) / 2) } : p);
  /** the video's own sound (the person's voice), cut once for the mix */
  const footSound = async () => {
    // the piece is a layer over their clips: their voice stays in the clips, never mixed into it (and never cut clip by clip)
    if (!sources.length || source) return [];
    if (footVoice.current?.key !== sourceKey) footVoice.current = { key: sourceKey, parts: await footageSound(sources) };
    return footVoice.current.parts;
  };
  /** The video kept only on the computer, put up to the library (once) so the server can work on it; returns its asset's id. */
  const serverCopy = async (s: FootageSource) => {
    if (!onUpload) throw new LabSetupError("ما أقدر أرفع الفيديو من هنا؛ ارفعه للمكتبة من المتصفح وجرّب.");
    const name = s.name.slice(0, 30);
    say1(`⬆️ جاري قراءة «${name}» من جهازك… (بدون ما تسوي شي)`);
    const blob = await readLocalFile(s.url, (done, total) => sayLive(`⬆️ جاري قراءة «${name}» من جهازك: ${Math.round((done / total) * 100)}٪ من ${Math.max(1, Math.round(total / 1_048_576))} ميغا…`));
    const mb = Math.max(1, Math.round(blob.size / 1_048_576));
    const live = (p: number) => sayLive(`⬆️ جاري رفع «${name}» تلقائيًا لمكتبة المشروع: ${Math.round(p * 100)}٪ من ${mb} ميغا. القص يحتاج الفيديو على الخادم، وهذا يصير مرة وحدة بس. تقدر تصغّر النافذة.`);
    live(0);
    const asset = await onUpload(new File([blob], /\.[a-z0-9]{2,5}$/i.test(s.name) ? s.name : `${s.name}.mp4`, { type: blob.type || "video/mp4" }), live);
    return asset.id;
  };
  /** «✂️ الكلام ورا الراس»: the person cut out (asked of the server once per file, then kept), opened as a reader */
  const personReader = async () => {
    if (!sources.length) return null;
    const m = matte.current;
    for (const s of sources)
      if (!m.urls.has(s.assetId)) {
        // a video that lives only on the computer is put up to the library first (once): the cut-out is made on the server
        const cut = async (assetId: string) => {
          say1(`✂️ أقص الشخص من «${s.name.slice(0, 30)}» بجودة عالية (مرة وحدة للملف)…`);
          return footageMatte(projectId, assetId, say1, abort.current?.signal);
        };
        const stop = (e: unknown) => abort.current?.signal.aborted || (e instanceof DOMException && e.name === "AbortError");
        try {
          if (!onDeviceOnly(s.url)) m.urls.set(s.assetId, await cut(s.assetId));
          else {
            const had = readServerCopy(projectId, s.assetId);
            try {
              if (!had) throw new Error("none");
              m.urls.set(s.assetId, await cut(had));
            } catch (e) {
              // only a copy that is gone from the library is put up again; any other failure is the cut-out's own
              if (stop(e) || (had && !(e instanceof Error && /اختر فيديو جاهز/.test(e.message)))) throw e;
              const copy = await serverCopy(s);
              saveServerCopy(projectId, s.assetId, copy);
              m.urls.set(s.assetId, await cut(copy));
            }
          }
        } catch (e) {
          // the cut-out failed (not the scene): said as it is, and حيدرا ماكس is not asked to fix a scene for it
          if (stop(e) || e instanceof LabSetupError) throw e;
          throw new LabSetupError(`قص الشخص ما تم: ${e instanceof Error ? e.message : e}`);
        }
      }
    if (m.key !== sourceKey || !m.r) {
      m.r?.close();
      m.r = await FootageSet.open(sources.map((s) => ({ ...s, url: m.urls.get(s.assetId)! })), Math.max(width, height), true);
      m.key = sourceKey;
    }
    return m.r;
  };
  /** the reader of the video's frames, opened once for this clip */
  const footReader = async () => {
    if (!sources.length) return null;
    if (reader.current?.key !== sourceKey) {
      reader.current?.r.close();
      reader.current = { key: sourceKey, r: await FootageSet.open(sources, Math.max(width, height)) };
    }
    return reader.current.r;
  };

  /** The piece's sound, mixed: the scene's own soundtrack (code), the library's cues, the voice, and the music. */
  const makeSound = async (o: { got: SceneInfo; music?: string | null }) => {
    const h = host.current;
    if (!h) return null;
    setSoundBusy(true);
    try {
      const synth = o.got.sound ? await h.sound().catch((e: unknown) => (say1(`⚠️ صوت المشهد: ${e instanceof Error ? e.message : e}`), null)) : null;
      const links = await libraryLinks();
      const cues = readCues(o.got.cues, o.got.duration).flatMap((c) => (links.get(c.sfx) ? [{ url: links.get(c.sfx)!, t: c.t, vol: c.vol }] : []));
      // the voice that leads the mix: the person's video's own sound, or their recorded narration
      const parts = source ? await footSound() : [];
      const voice = source ? null : (take?.blob ?? null);
      // «🎧 صوتك المرفق»: the person's own sound is the music
      const music = o.music ?? (await ownMusic());
      if (!synth && !cues.length && !voice && !parts.length && !music) return null;
      const mix = await mixSoundtrack({ duration: o.got.duration, synth, cues, voice, voiceParts: parts, music });
      return mix;
    } finally {
      setSoundBusy(false);
    }
  };
  const refreshSound = async (got: SceneInfo) => {
    preview.current?.stop();
    setSoundtrack(null);
    try {
      setSoundtrack(await makeSound({ got }));
    } catch (e) {
      say1(`⚠️ ما قدرت أجهّز الصوت: ${e instanceof Error ? e.message : e}`);
    }
  };

  const call = useCallback(async <T,>(action: string, body: Record<string, unknown>, watch?: (written: string) => void, signal?: AbortSignal) => {
    // no clock of the lab's own (the owner's rule): the only thing that stops a step is «إلغاء». A step passes its OWN
    // signal: one cancelled while a new step began must not borrow the new step's (and send a paid request it was told to stop)
    const outer = signal ?? abort.current?.signal;
    // a step the platform's request time cannot hold is continued in the next request from where it stopped: what was
    // written so far is kept here and on the device (a closed tab loses nothing), and a request that went by in thought
    // alone makes the next one think less
    const sig = hashOf(JSON.stringify({ action, body }));
    let partialRaw = readPart(store, sig), cap: string | undefined, stuck = 0, cuts = 0;
    for (;;) {
      if (outer?.aborted) throw new DOMException("cancelled", "AbortError");
      if (partialRaw) say1(`⏳ انتهى وقت الطلب عند المنصة قبل ما يكمل حيدرا ماكس؛ أكمل من نفس النقطة (وصل ${Math.round(partialRaw.length / 1000)} ألف حرف) — ما أبدأ من جديد.`);
      const url = `/api/jawad/editor/projects/${projectId}`;
      const payload = { action, model: claude.id, ...body, stream: true, ...(partialRaw ? { partialRaw } : {}), ...(cap ? { effortCap: cap } : {}) };
      // watched: every piece he writes reaches the page as he writes it (the program grows in the conversation)
      let written = partialRaw;
      const asked = watch ? postWatch<T & { error?: string; partialRaw?: string; noProgress?: boolean; effortUsed?: string; coins?: number; worth?: number }>(url, payload, (piece) => watch((written += piece)), outer) : postJson<T & { error?: string; partialRaw?: string; noProgress?: boolean; effortUsed?: string; coins?: number; worth?: number }>(url, payload, outer);
      let cut = false;
      const result = await asked.catch((e: unknown) => {
        if (outer?.aborted) throw new DOMException("cancelled", "AbortError");
        // the connection dropped (the internet went, the line was cut mid-write): go on from what arrived, up to 8 times
        if (isNetworkCut(e) && (cuts += 1) <= 8) {
          cut = true;
          return {} as Awaited<typeof asked>;
        }
        throw e;
      });
      if (cut) {
        if (written.length > partialRaw.length) {
          partialRaw = written;
          savePart(store, sig, partialRaw);
        }
        say1(`🔌 انقطع الاتصال${partialRaw ? ` (وصلني ${Math.round(partialRaw.length / 1000)} ألف حرف)` : ""}؛ أحاول من جديد${partialRaw ? " من نفس النقطة" : ""} بعد ثواني…`);
        await new Promise<void>((ok) => {
          const t = setTimeout(ok, Math.min(30000, 2500 * cuts));
          outer?.addEventListener("abort", () => (clearTimeout(t), ok()), { once: true });
        });
        stuck = 0;
        continue;
      }
      if (result.error) throw new Error(result.error);
      // the server's answer is written as it is made: when the platform ends the request first, what arrives is empty
      if (!result || Object.keys(result).length === 0) throw new Error("انقطع رد الخادم قبل ما يكتمل (الخطوة أخذت أطول من وقت الطلب عند المنصة). جرّب مرة ثانية.");
      // every leg (even one cut off by the platform's own clock and continued next request) is its own real Claude
      // charge: all of them join this conversation's exact «أُخذ منك» total
      setSpent((s) => s + Math.max(0, Number(result.worth ?? result.coins) || 0));
      if (typeof result.partialRaw !== "string") {
        savePart(store, "", "");
        return result;
      }
      stuck = result.partialRaw.length > partialRaw.length ? 0 : stuck + 1;
      if (result.noProgress) cap = lowerEffort(result.effortUsed ?? cap ?? "high");
      if (stuck >= 3) throw new Error("حيدرا ماكس ما تقدّم في آخر ثلاث طلبات (كل طلب انقضى وقته بدون ما يكتب). جرّب مرة ثانية.");
      partialRaw = result.partialRaw;
      savePart(store, sig, partialRaw);
    }
  }, [projectId, claude.id, store]);

  /** A card in the conversation from حيدرا ماكس (the lab's steps are told there, one card each). */
  const post = (card: Card, text = "", options?: string[]) => setChat((c) => [...c, { role: "assistant", text, card, at: Date.now(), ...(options?.length ? { options } : {}) }]);
  /** The live card of the work running now: its lines (the last card of that kind is the one that grows). */
  const workLine = (line: string) =>
    setChat((c) => {
      for (let i = c.length - 1; i >= 0; i--) {
        const m = c[i];
        if (m.card?.k === "work") return [...c.slice(0, i), { ...m, card: { ...m.card, lines: [...m.card.lines.slice(-14), line] } }, ...c.slice(i + 1)];
        if (m.role === "user") break;
      }
      return [...c, { role: "assistant", text: "", card: { k: "work", title: "الشغل", lines: [line] }, at: Date.now() }];
    });
  /** The pictures the scene may draw (library picks, plus any made just now), with the short ids حيدرا ماكس writes. */
  type Chosen = { short: string; asset: EditorAsset };
  const listOf = (use: Chosen[]) => use.map((c) => ({ id: c.short, name: c.asset.name, w: c.asset.width ?? 0, h: c.asset.height ?? 0 }));

  /** The scene page with this program, its fonts and its pictures; the probe catches a bug before anything else. */
  const loadCode = async (program: string, p: LabPlan, values: Record<string, string> = params, use: Chosen[] = chosen) => {
    stopDraft();
    host.current?.destroy();
    const h = new SceneHost();
    host.current = h;
    const fonts = [sceneFont("head", p.fonts.head), sceneFont("body", p.fonts.body)].filter((f): f is NonNullable<typeof f> => Boolean(f));
    const bitmaps: { id: string; bitmap: ImageBitmap }[] = [];
    for (const c of use) {
      try {
        const blob = await (await fetch(c.asset.url!)).blob();
        bitmaps.push({ id: c.short, bitmap: await createImageBitmap(blob) });
      } catch {
        say1(`ما قدرت أحمّل «${c.asset.name}» للمشهد.`);
      }
    }
    // the person's video: its frames are read here and handed to the page with every frame it draws
    const rd = source && footMeta ? await footReader() : null;
    if (rd) h.video = (t, scale) => rd.at(t, scale);
    // «✂️ الكلام ورا الراس»: the cut-out person, read with the same times (it covers the whole file)
    const pr = rd && source && personOn ? await personReader() : null;
    if (pr) h.person = (t, scale) => pr.at(t, scale);
    // a piece on the person's own video is a transparent LAYER over their clips: the scene never paints them, the camera is
    // the plan's cuts (real keyframes on their clips); previews and the review still show them underneath
    const footage = rd && footMeta ? { w: rd.w, h: rd.h, duration: footMeta.seconds, words: footMeta.words, lines: footageLines(footMeta.words), face: footMeta.face, person: false, overlay: true, cuts: p.cameraCuts ?? [] } : null;
    const got = await h.load(program, { w: width, h: height, fps: 30, assets: bitmaps, fonts, voice: source ? [] : (take?.lines ?? []), footage, params: values });
    if (!(got.duration > 0)) throw new SceneError("المشهد ما حدد مدته (duration).", "load");
    const bad = await probe(h, got.duration);
    if (bad) throw bad;
    return got;
  };

  /** Writes (or fixes) until the program runs cleanly in the page; returns it with what the scene says. The person
   * watches it being written: the program grows in the conversation's work card as حيدرا ماكس writes it. */
  const buildRunning = async (p: LabPlan, previous = "", errors = "", use: Chosen[] = chosen, signal?: AbortSignal) => {
    let program = previous, why = errors;
    // a fix comes back as a PATCH on the program first (its few changed lines, applied on the server); after one patch
    // that failed — it did not apply, or what it made still broke — the whole program, as before
    let patch = true, patched = false;
    // a limit now (the owner, 2 November 2026: no hidden spending): it used to fix with no count until «إلغاء» stopped it
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw new DOMException("cancelled", "AbortError");
      // three fixes, then stop and say so: every fix is a paid call (it had no limit)
      if (attempt > LAB_FIXES) throw new Error(`المشهد ما اشتغل بعد ${LAB_FIXES} تصليحات. اكتب لحيدرا ماكس وش تبي يغيّر، أو ابنه من جديد.`);
      if (!program || why) {
        const line = attempt === 0 && !previous ? "✍️ حيدرا ماكس يكتب المشهد بالكود…" : `🛠️ يصلّح خطأ في المشهد (المحاولة ${attempt})…`;
        say1(line);
        workLine(line);
        setLiveCode("");
        type Wrote = { code: string; problems: string[]; notes: string; patchFailed?: string };
        const write = (asPatch: boolean) => call<Wrote>("lab_write", { plan: p, seconds: p.seconds, assets: listOf(use), transparent, ...soundBody(), ...(program ? { code: program, errors: why, ...(asPatch ? { patch: true } : {}) } : { refs: refsBody }) }, (raw) => setLiveCode(partialField(raw, "code")), signal);
        patched = Boolean(program) && patch;
        let r = await write(patched);
        if (r.patchFailed) {
          // the patch did not apply: the same fix asked again as the whole program (once; not counted as another fix)
          patch = patched = false;
          workLine("↩️ التصليح الصغير ما انطبق؛ أطلب المشهد كامل…");
          setLiveCode("");
          r = await write(false);
        }
        setLiveCode("");
        if (r.notes) {
          say1(r.notes);
          workLine(`📝 ${r.notes}`);
        }
        program = r.code;
        workLine(`📄 ${program.split("\n").length} سطر · ${Math.round(program.length / 1000)} ألف حرف`);
        if (r.problems.length) {
          why = `The program breaks the machine's rules: ${r.problems.join("; ")}`;
          workLine(`⚠️ ${r.problems.join("، ")}`);
          // a patched program that breaks the rules: the next fix is the whole program
          if (patched) patch = false;
          continue;
        }
      }
      try {
        say1("▶️ أشغّل المشهد وأفحص كل لحظة فيه…");
        workLine("▶️ أشغّل المشهد وأفحص كل لحظة فيه…");
        const got = await loadCode(program, p, params, use);
        if (signal?.aborted) throw new DOMException("cancelled", "AbortError");
        return { program, got };
      } catch (e) {
        // the person's video is gone: no change to the scene can bring it back, so حيدرا ماكس is not asked to fix it
        if (e instanceof LabSetupError) throw e;
        const se = e instanceof SceneError ? e : new SceneError(String(e), "load");
        // what a fix's patch made still throws: the next fix is the whole program
        if (patched) patch = false;
        why = `${se.where === "frame" ? `At t = ${se.t?.toFixed(2)} s the frame threw` : "Loading the scene threw"}: ${se.message}\n${se.stack2}`;
        say1(`⚠️ ${se.message}`);
        workLine(`⚠️ خطأ في التشغيل: ${se.message.slice(0, 160)}`);
      }
    }
  };

  /** The scenario (from the conversation's brief, or the drawer's): it comes as a card and waits for «اعتمد وابنِ». */
  const makePlan = async (o: { brief?: string; quiet?: boolean } = {}): Promise<LabPlan | null> => {
    setError(null);
    abort.current?.abort();
    abort.current = new AbortController();
    setStage("planning");
    setNow(0);
    try {
      // the person's video: what they say (with every word's time), where the face is, and a few frames — learnt once
      let meta: FootageMeta | null = footMeta, frames = foot?.frames ?? [];
      if (source && !meta) {
        for (const u of new Set(sources.map((x) => x.url))) await checkFootage(u, abort.current?.signal);
        say1(sources.length > 1 ? `🎥 أجهّز مقاطعك الـ${sources.length} لحيدرا ماكس (ورا بعض بالترتيب)…` : "🎥 أجهّز فيديوك لحيدرا ماكس…");
        const info = await prepareFootage(projectId, sources, [...extra, ...assets], say1, speechWords.length ? speechWords : undefined);
        setFoot(info);
        meta = { ...info.meta, person: personOn };
        frames = info.frames;
      } else if (source && !frames.length) {
        frames = await footageFrames(sources);
        setFoot((f) => (f ? { ...f, frames } : f));
      }
      // on the person's own video, حيدرا ماكس researches the subject himself (like Claude would) and, when they talk about
      // one of JAWAD AI's own features, takes pictures of its pages here, in their own account («خطوات موقعنا»)
      let found = research;
      const shots: { id: string; label: string; assetId: string }[] = [];
      const words = `${o.brief ?? brief} ${meta ? meta.words.map((w) => w.w).join(" ") : ""}`;
      if (source && meta && !tweak) {
        if (!found) found = await searchWeb(`${(o.brief ?? brief).slice(0, 300)} — ${meta.words.slice(0, 60).map((w) => w.w).join(" ")}`);
        const pages = featuresIn(words).flatMap((f) => f.pages).slice(0, 4);
        if (pages.length && onUpload) {
          say1(`📸 أصوّر خطوات الموقع من حسابك (${pages.map((x) => x.label).join("، ")})…`);
          for (const pg of pages) {
            const blob = await shootPage(pg.path, { signal: abort.current?.signal });
            if (!blob) continue;
            try {
              const a = await onUpload(new File([blob], `شاشة ${pg.label}.jpg`.slice(0, 80), { type: "image/jpeg" }));
              shots.push({ id: `a${picks.length + shots.length + 1}`, label: pg.label, assetId: a.id });
              setExtra((x) => [...x.filter((y) => y.id !== a.id), a]);
            } catch {
              /* a picture that did not upload is left out */
            }
          }
          if (shots.length) setPicks((ps) => [...ps, ...shots.map((x) => x.assetId)]);
          workLine(shots.length ? `📸 صوّرت ${shots.length} شاشة من الموقع.` : "⚠️ ما قدرت أصوّر شاشات الموقع؛ برسم الخطوات بالكود.");
        }
      }
      const r = await call<{ plan: LabPlan; say: string }>("lab_plan", {
        brief: o.brief ?? (tweak && plan ? `${brief}\n\nتعديل على الخطة السابقة («${plan.title}»): ${tweak}` : brief),
        seconds,
        intensity,
        brand,
        assets: [...assetList, ...shots.map((x) => ({ id: x.id, name: x.label, w: 860, h: 1864 }))],
        ...(shots.length ? { site_shots: shots.map(({ id, label }) => ({ id, label })) } : {}),
        refs: refsBody,
        ...(found ? { research: found } : {}),
        choices,
        language: "Arabic (Gulf)",
        ...soundBody(),
        ...(source && meta ? { footage: meta, footage_frames: frames } : {}),
      });
      setPlan(r.plan);
      setSay(r.say);
      // a new plan has new lines to read: the old take no longer fits it
      if (take && JSON.stringify(r.plan.narration) !== JSON.stringify(plan?.narration)) setTake(null);
      setTweak("");
      setCode("");
      setInfo(null);
      setReviews([]);
      setStage("plan");
      if (o.brief) setBrief(o.brief);
      post({ k: "plan", plan: r.plan, say: r.say }, "", ["اعتمد وابنِ", "غيّر الهوك", "أقصر شوي"]);
      return r.plan;
    } catch (e) {
      if (o.quiet) throw e;
      if (!(e instanceof DOMException && e.name === "AbortError")) setError(e instanceof Error ? e.message : String(e));
      setStage(plan ? "plan" : "brief");
      return null;
    }
  };

  /** The pictures the scenario asked GPT Image 2 for (no writing in them), made once each and kept in the library. */
  const makePictures = async (p: LabPlan): Promise<Chosen[]> => {
    const asked = p.pictures ?? [];
    let use: Chosen[] = chosen;
    if (!asked.length) return use;
    const items: { name: string; assetId: string | null; error?: string }[] = [];
    const got: EditorAsset[] = [];
    workLine(`🖼️ GPT Image 2 يرسم ${asked.length === 1 ? "صورة" : `${asked.length} صور`} للمشهد (بدون أي كتابة فيها)…`);
    for (const q of asked) {
      const sig = hashOf(`${q.prompt}|${q.aspect}`);
      const had = made[sig] ? [...extra, ...assets].find((a) => a.id === made[sig] && a.url) : undefined;
      if (had) {
        got.push(had);
        items.push({ name: q.name || had.name, assetId: had.id });
        continue;
      }
      try {
        const r = await postJson<{ asset: EditorAsset; coins: number; free: boolean }>(`/api/jawad/editor/projects/${projectId}`, { action: "lab_picture", prompt: q.prompt, name: q.name, aspect: q.aspect, key: `${serverIdRef.current ?? store}-${sig}`.slice(0, 60) }, abort.current?.signal);
        got.push(r.asset);
        setMade((m) => ({ ...m, [sig]: r.asset.id }));
        items.push({ name: q.name || r.asset.name, assetId: r.asset.id });
        workLine(`✅ «${q.name}» جاهزة${r.free ? "" : ` (${r.coins} من رصيدك)`}`);
      } catch (e) {
        if (abort.current?.signal.aborted) throw new DOMException("cancelled", "AbortError");
        items.push({ name: q.name, assetId: null, error: e instanceof Error ? e.message : String(e) });
        workLine(`⚠️ «${q.name}»: ${e instanceof Error ? e.message : e}`);
      }
    }
    post({ k: "pictures", items });
    if (!got.length) return use;
    // the new pictures join the scene's pictures (after the ones already picked), with their short ids
    setExtra((x) => [...got.filter((a) => !x.some((y) => y.id === a.id)), ...x]);
    const ids = [...picks.filter((id) => !got.some((a) => a.id === id)), ...got.map((a) => a.id)].slice(-12);
    setPicks(ids);
    const pool = [...got, ...images];
    use = ids.map((id, i) => ({ short: `a${i + 1}`, asset: pool.find((a) => a.id === id)! })).filter((x) => x.asset);
    return use;
  };

  /** One build becomes a version (never written over; the last few are kept) and gets its draft video. */
  const keepVersion = (p: LabPlan, program: string, values: Record<string, string>, more: string[] = []) => {
    const n = (versions[versions.length - 1]?.n ?? 0) + 1;
    setVersions((v) => [...v, { n, at: Date.now(), plan: p, code: program, params: values }].slice(-KEEP_VERSIONS));
    post({ k: "version", n, title: p.title }, "", [...more, ...(placing() ? [] : ["صدّره للتايملاين"]), "صمّم الكفر"]);
    return n;
  };

  /**
   * How much the picture changes between samples drawn small (for the page's own check before a review, lab-gate.ts):
   * a few dozen tiny frames, spaced by how heavy the scene is here.
   */
  const motionOf = async (h: SceneHost, duration: number, cost: number, signal: AbortSignal) => {
    const step = Math.max(cost > 400 ? 0.5 : cost > 150 ? 1 / 3 : 0.25, duration / 120);
    const scale = Math.min(1, 96 / h.w);
    const out: { t: number; d: number }[] = [];
    let prev: Uint8ClampedArray | null = null;
    for (let t = 0; t < duration; t += step) {
      if (signal.aborted) throw new DOMException("cancelled", "AbortError");
      const at = Math.min(t, duration - 1e-3);
      const bm = await h.frame(at, { scale });
      const c = new OffscreenCanvas(bm.width, bm.height);
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(bm, 0, 0);
      bm.close();
      const px = g.getImageData(0, 0, c.width, c.height).data;
      if (prev && prev.length === px.length) {
        let sum = 0;
        for (let i = 0; i < px.length; i += 4) sum += Math.abs(px[i] - prev[i]) + Math.abs(px[i + 1] - prev[i + 1]) + Math.abs(px[i + 2] - prev[i + 2]);
        out.push({ t: at, d: sum / ((px.length / 4) * 3 * 255) });
      }
      prev = px;
    }
    return out;
  };

  /**
   * The director's rounds on a program that runs: the page checks what it can measure (lab-gate.ts), renders the
   * contact sheets and stills, he scores them, and below the bar his corrections are written in and run again — until
   * it passes or the rounds end. A round after the first only runs when the one before failed (a pass ends them).
   */
  const reviewRounds = async (built: LabPlan, start: { program: string; got: SceneInfo }, use: Chosen[], rounds: number, mine: AbortSignal) => {
    const stop = () => {
      if (mine.aborted) throw new DOMException("cancelled", "AbortError");
    };
    let { program, got } = start;
    const done: Review[] = [];
    for (let round = 1; round <= rounds; round++) {
      const h = host.current!;
      // how heavy this scene is here decides how many frames the review is allowed to draw
      const cost = await frameCost(h, got.duration, 1, mine);
      const perSheet = cost > 400 ? 9 : cost > 150 ? 15 : 24;
      // three full stills (the hook, the middle, the end) — five only for a long piece: each is ~1.2k tokens he reads
      const shotTimes = cost > 400 || got.duration <= 20 ? reviewTimes(got.duration).filter((_, i) => i % 2 === 0) : reviewTimes(got.duration);
      const gate = labGate({ duration: got.duration, sound: Boolean(got.sound), cues: readCues(got.cues, got.duration).map((c) => c.t), changes: built.shots.map((x) => x.from), motion: await motionOf(h, got.duration, cost, mine), footage: Boolean(source) });
      if (gate.length) workLine(`🔎 فحص الصفحة قبل المراجعة: ${gate.length === 1 ? "ملاحظة وحدة" : `${gate.length} ملاحظات`} أعطيها لحيدرا ماكس.`);
      workLine(`🎬 الجولة ${round} من ${rounds}: أصوّر أوراق التلامس واللقطات…`);
      const half = got.duration / 2;
      // 24 frames a sheet as 4 × 6 (it was 3 × 8: a sheet that tall was shrunk by the API to ~100-px cells, the words in
      // them unreadable to him); fewer frames stay 3 across
      const cols = perSheet >= 24 ? 4 : 3;
      const sheets = [await contactSheet(h, 0, half, perSheet, cols), await contactSheet(h, half, got.duration, perSheet, cols)];
      // the third sheet: every shot change seen one frame before, on, and after the cut
      const cuts = cutTimes(built.shots.map((x) => x.from), got.duration, 30, cost > 400 ? 3 : 5);
      if (cuts.length) sheets.push(await sheetAt(h, cuts, 3));
      const times = shotTimes;
      const shots = await stills(h, times, got.duration);
      stop();
      workLine("🧐 حيدرا ماكس يراجع كمخرج قاسي…");
      const r = await call<{ review: Review; code: string; problems: string[] }>("lab_review", { plan: built, seconds: built.seconds, assets: listOf(use), code: program, sheets, stills: shots, times, gate, round, maxRounds: rounds, reviewOnly: true, ...soundBody() }, undefined, mine);
      stop();
      done.push(r.review);
      setReviews([...done]);
      post({ k: "review", review: r.review, round }, r.review.verdict);
      if (r.review.pass) break;
      post({ k: "work", title: "✍️ أطبّق ملاحظات المخرج", lines: [] });
      // what the fix needs of the review, compact: the verdict, the worst problems with their exact fixes, the scores below the bar
      const below = Object.fromEntries(Object.entries(r.review.scores).filter(([, v]) => v < PASS));
      const next = await buildRunning(built, program, `Apply this visual review, preserving the approved plan and everything that already works: ${JSON.stringify({ verdict: r.review.verdict, worst: r.review.worst, below })}`, use, mine);
      stop();
      program = next.program;
      got = next.got;
      setCode(program);
      setInfo(got);
    }
    return { program, got };
  };

  /** a finished piece goes on the timeline by itself (not a see-through one: that is a file to download) */
  const placing = () => autoPlace && encodes !== false && !(transparent && !source);
  /** A finished build or review: ready, its sound, a version — then the final render onto the timeline by itself (the
   * owner: «نبي النتايج عالتايملاين على طول»), or, when it can't go there by itself, its draft video. */
  const finish = (built: LabPlan, program: string, got: SceneInfo, more: string[] = []) => {
    setStage("ready");
    void seekTo(Math.min(got.duration * 0.3, 2), got);
    void refreshSound(got);
    const n = keepVersion(built, program, params, more);
    // rendered on the next render, with the piece's state as it is now (the film plays in the conversation too)
    if (placing()) setPlaceNext(n);
    // the draft video comes by itself: quick, without motion blur, with its sound — watched right in the conversation
    else void renderDraft(n, got);
  };

  /** Builds, then the director's rounds: render sheets and stills, he scores and rewrites, until it passes. `review:
   * false` — a change from the conversation: built and run with no review round (a small change does not need the
   * whole review again), and «🧐 راجعه» is offered to run one. */
  const planNow = plan;
  const build = async (given?: LabPlan, o: { quiet?: boolean; fresh?: boolean; previous?: string; errors?: string; title?: string; review?: boolean } = {}): Promise<boolean> => {
    const plan = given ?? planNow;
    if (!plan) return false;
    if (voiceOn && !take && !source) {
      setError("سجّل صوتك أول (في بطاقة السيناريو)، وبعدها حيدرا ماكس يبني الحركة على كلامك.");
      return false;
    }
    const built = sized(plan);
    if (built.seconds !== plan.seconds) setPlan(built);
    setError(null);
    abort.current?.abort();
    abort.current = new AbortController();
    const mine = abort.current.signal;
    const stop = () => {
      if (mine.aborted) throw new DOMException("cancelled", "AbortError");
    };
    setLog([]);
    setReviews([]);
    setStage("building");
    setNow(0);
    post({ k: "work", title: o.title ?? (code ? "🔧 أعدّل المشهد" : "🎬 أبني المشهد"), lines: [] });
    try {
      const use = o.previous ? chosen : await makePictures(built);
      stop();
      let { program, got } = await buildRunning(built, o.previous ?? (o.fresh ? "" : code), o.errors ?? "", use, mine);
      stop();
      setCode(program);
      setInfo(got);
      setTransparentCode(transparent);
      const asked = REVIEW_MODES[reviewMode].rounds;
      const rounds = o.review === false ? 0 : asked;
      if (rounds > 0) setStage("reviewing");
      else workLine("✅ اجتاز فحص التشغيل.");
      ({ program, got } = await reviewRounds(built, { program, got }, use, rounds, mine));
      finish(built, program, got, rounds === 0 && asked > 0 ? [REVIEW_ONE] : []);
      return true;
    } catch (e) {
      // a build cancelled while another step already began leaves that step's stage alone
      const current = abort.current?.signal === mine;
      if (e instanceof DOMException && e.name === "AbortError") {
        if (current || !mine.aborted) tell("⏹️ أوقفت الشغل.");
      } else {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        workLine(`⚠️ ${msg}`);
      }
      if (current) setStage(code ? "ready" : "plan");
      return false;
    } finally {
      if (abort.current?.signal === mine) setLiveCode("");
    }
  };

  /** «🧐 راجعه»: one review round on the piece as it is now (a change from the conversation is built without one). */
  const reviewNow = async () => {
    if (!host.current || !info || !plan || !code) return;
    setError(null);
    abort.current?.abort();
    abort.current = new AbortController();
    const mine = abort.current.signal;
    setLog([]);
    setReviews([]);
    setStage("reviewing");
    setNow(0);
    post({ k: "work", title: "🧐 أراجع المشهد", lines: [] });
    try {
      const built = sized(plan);
      const out = await reviewRounds(built, { program: code, got: info }, chosen, 1, mine);
      // it passed as it is: the same version stays; a correction is a new version
      if (out.program === code) setStage("ready");
      else finish(built, out.program, out.got);
    } catch (e) {
      const current = abort.current?.signal === mine;
      if (e instanceof DOMException && e.name === "AbortError") {
        if (current || !mine.aborted) tell("⏹️ أوقفت الشغل.");
      } else {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        workLine(`⚠️ ${msg}`);
      }
      if (current) setStage("ready");
    } finally {
      if (abort.current?.signal === mine) setLiveCode("");
    }
  };

  /** «🎞️ المسودة»: the version rendered fast (no motion blur, its sound mixed in) and played in the conversation. */
  const renderDraft = async (n: number, got: SceneInfo | null = info) => {
    const h = host.current;
    if (!h || !got || encodes === false) return;
    stopDraft();
    const ctl = new AbortController();
    draftAbort.current = ctl;
    try {
      setDraftAt({ n, p: 0 });
      const audio = await makeSound({ got }).catch(() => null);
      const blob = await renderVideo(h, { duration: got.duration, fps: 30, blur: 0, sub: 1, audio }, (pp) => setDraftAt({ n, p: pp }), ctl.signal);
      const url = URL.createObjectURL(blob);
      pageLinks.current.push(url);
      setDrafts((d) => ({ ...d, [n]: url }));
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) workLine(`⚠️ المسودة: ${e instanceof Error ? e.message : e}`);
    } finally {
      if (draftAbort.current === ctl) {
        draftAbort.current = null;
        setDraftAt(null);
      }
    }
  };
  // the draft videos and the cover live as links on this page: let go of them only when the lab itself goes
  const pageLinks = useRef<string[]>([]);
  useEffect(() => () => pageLinks.current.forEach((u) => URL.revokeObjectURL(u)), []);

  /** «↩️ رجّع لهالنسخة»: an earlier version back on the page (nothing is lost: the newer ones stay in the list). */
  const backTo = async (v: Version) => {
    setError(null);
    try {
      setPlan(v.plan);
      setCode(v.code);
      setParams(v.params);
      const g = await loadCode(v.code, v.plan, v.params);
      setInfo(g);
      setStage("ready");
      void seekTo(Math.min(g.duration * 0.3, 2), g);
      void refreshSound(g);
      post({ k: "version", n: v.n, title: v.plan.title }, `↩️ رجّعت النسخة ${v.n}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  /** «🖼️ الكفر»: designed in code by the owner's cover skill from the film's own frames, looked at full size and at the
   * profile grid's 12 %, scored and fixed; the finished picture goes to the library (and can be downloaded). */
  const makeCover = async (wish = "") => {
    const h = host.current;
    if (!h || !info || !plan) return;
    setError(null);
    abort.current?.abort();
    abort.current = new AbortController();
    const mine = abort.current.signal;
    setStage("building");
    setNow(0);
    post({ k: "work", title: "🖼️ أصمم الكفر", lines: [] });
    const coverHost = new SceneHost();
    try {
      // three frames of the film (the hook, the middle, the payoff) — the person's face comes from these, never redrawn
      const at = [Math.min(info.duration * 0.12, 1.2), info.duration * 0.5, Math.max(0, info.duration - 1.2)];
      const frames = await stills(h, at, info.duration);
      const bitmaps: { id: string; bitmap: ImageBitmap }[] = [];
      for (const [i, d] of frames.entries()) bitmaps.push({ id: `f${i + 1}`, bitmap: await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${d}`)).blob()) });
      const fonts = [sceneFont("head", plan.fonts.head), sceneFont("body", plan.fonts.body)].filter((f): f is NonNullable<typeof f> => Boolean(f));
      const body = { plan, wish };
      let program = "", why = "", headline = "", last: CoverScores | null = null;
      const draw = async (code: string) => {
        await coverHost.load(code, { w: width, h: height, fps: 30, assets: bitmaps, fonts, params: {} });
        return coverHost.frame(0, { scale: 1 });
      };
      for (let round = 1; ; round++) {
        // write (or fix) until it draws
        for (let attempt = 0; attempt < 3; attempt++) {
          if (!program || why) {
            workLine(attempt === 0 && !program ? "✍️ حيدرا ماكس يكتب الكفر بالكود…" : "🛠️ يصلّح الكفر…");
            const r = await call<{ code: string; problems: string[]; headline: string; notes: string }>("lab_cover_write", { ...body, frames, ...(program ? { code: program, errors: why } : {}) }, (raw) => setLiveCode(partialField(raw, "code")));
            setLiveCode("");
            program = r.code;
            headline = r.headline || headline;
            if (r.notes) workLine(`📝 ${r.notes}`);
            if (r.problems.length) {
              why = `The program breaks the machine's rules: ${r.problems.join("; ")}`;
              continue;
            }
          }
          try {
            (await draw(program)).close();
            why = "";
            break;
          } catch (e) {
            why = `Drawing the cover threw: ${e instanceof Error ? e.message : e}`;
            workLine(`⚠️ ${e instanceof Error ? e.message.slice(0, 160) : e}`);
          }
        }
        if (why) throw new Error("ما قدر حيدرا ماكس يرسم الكفر بدون خطأ. جرّب مرة ثانية.");
        if (mine.aborted) throw new DOMException("cancelled", "AbortError");
        // what he looks at: the cover full size, at the grid's 12 % and in its crops
        const bm = await draw(program);
        const views = await coverViews(bm, width, height);
        bm.close();
        workLine(`🧐 يشوف الكفر بحجمه وبحجم شبكة البروفايل (الجولة ${round})…`);
        const r = await call<{ review: CoverScores; code: string; problems: string[] }>("lab_cover_review", { ...body, code: program, views, round });
        last = r.review;
        if (r.review.pass || round >= COVER_ROUNDS || !r.code) break;
        program = r.code;
        why = r.problems.length ? `The program breaks the machine's rules: ${r.problems.join("; ")}` : "";
      }
      // the finished cover: a PNG of the project's size, into the library (and kept with the conversation)
      const final = await draw(program);
      const png = await bitmapPng(final);
      final.close();
      const file = new File([png], `كفر - ${(plan.title || "موشن").replace(/[\\/:*?"<>|]/g, "").slice(0, 40)}.png`, { type: "image/png" });
      let assetId: string | null = null;
      if (onUpload) {
        try {
          assetId = (await onUpload(file)).id;
        } catch (e) {
          workLine(`⚠️ ما انحفظ في المكتبة: ${e instanceof Error ? e.message : e}`);
        }
      }
      const link = URL.createObjectURL(png);
      pageLinks.current.push(link);
      setCoverUrl(link);
      setCover({ code: program, headline, assetId, review: last });
      post({ k: "cover", assetId, headline, review: last }, last?.verdict ?? "", ["نزّل الكفر", "غيّر العنوان"]);
      setStage("ready");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") workLine("⏹️ أوقفت الشغل.");
      else {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        workLine(`⚠️ ${msg}`);
      }
      setStage("ready");
    } finally {
      coverHost.destroy();
      setLiveCode("");
    }
  };

  // the sound plays with the preview, from where the picture is
  useEffect(() => {
    if (!playing || !soundtrack) return;
    preview.current ??= new SoundPreview();
    preview.current.play(soundtrack, t);
    return () => preview.current?.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, soundtrack]);
  // the preview: frames from the page, as fast as it draws them
  useEffect(() => {
    if (!playing || !host.current || !info) return;
    let stop = false;
    const start = performance.now() - t * 1000;
    (async () => {
      while (!stop) {
        const now = ((performance.now() - start) / 1000) % info.duration;
        try {
          const bm = await host.current!.frame(now, { scale: Math.min(1, 540 / Math.max(width, height)) });
          const c = viewCanvas.current;
          if (c) {
            c.width = bm.width;
            c.height = bm.height;
            c.getContext("2d")!.drawImage(bm, 0, 0);
          }
          bm.close();
          setT(now);
        } catch {
          stop = true;
          setPlaying(false);
        }
      }
    })();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, info]);
  const seekTo = async (v: number, got: SceneInfo | null = info) => {
    setT(v);
    if (!host.current || !got) return;
    try {
      const bm = await host.current.frame(v, { scale: Math.min(1, 540 / Math.max(width, height)) });
      const c = viewCanvas.current;
      if (c) {
        c.width = bm.width;
        c.height = bm.height;
        c.getContext("2d")!.drawImage(bm, 0, 0);
      }
      bm.close();
    } catch {
      /* shown in the log */
    }
  };
  // a scene restored from this device: loaded again (without a new review) to be watched and exported
  const reopen = async () => {
    if (!code || !plan) return;
    setError(null);
    try {
      const g = await loadCode(code, plan);
      setInfo(g);
      void seekTo(Math.min(g.duration * 0.3, 2), g);
      void refreshSound(g);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  /** «فرّغ الخلفية الآن»: the scene is already built with an opaque background — rewritten to drop it, keeping everything else. */
  const stripBackground = async () => {
    if (!plan || !code) return;
    setError(null);
    abort.current?.abort();
    abort.current = new AbortController();
    const mine = abort.current.signal;
    setStage("building");
    setNow(0);
    try {
      const { program, got } = await buildRunning(plan, code, "The person asked for a transparent background AFTER this scene was already built. Rewrite it to drop every full-frame background fill, backdrop shape, gradient or vignette that covers the whole canvas — the canvas must stay transparent where nothing is drawn (never call scene({ background: … }) with a colour, never fillRect the whole frame). Keep the subject, its motion, timing, type and sound cues exactly as they are; only the backdrop goes.", chosen, mine);
      if (mine.aborted) throw new DOMException("cancelled", "AbortError");
      setCode(program);
      setInfo(got);
      setTransparentCode(true);
      setStage("ready");
      void refreshSound(got);
      void seekTo(Math.min(got.duration * 0.3, 2), got);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") say1("⏹️ أوقفت الشغل.");
      else setError(e instanceof Error ? e.message : String(e));
      if (abort.current?.signal === mine) setStage("ready");
    }
  };

  const exportFilm = async (o: { n?: number } = {}) => {
    if (!host.current || !info || !plan) return;
    const n = o.n ?? versions.find((v) => v.code === code)?.n ?? null;
    setError(null);
    setPlaying(false);
    setStage("rendering");
    setNow(0);
    setProgress(0);
    setRenderAt(null);
    // the final render has the scene to itself: a draft still drawing stops, and so does any step before it
    stopDraft();
    abort.current?.abort();
    abort.current = new AbortController();
    post({ k: "work", title: "⬇️ الرندر النهائي بضبابية الحركة", lines: [] });
    const signal = abort.current.signal;
    try {
      const frames = Math.max(1, Math.round(info.duration * 30));
      // what one frame really costs on THIS device with THIS scene, measured before committing to hundreds of them
      const sub = info.blur > 0 ? 6 : 1;
      const ms = await frameCost(host.current, info.duration, sub, signal);
      const plannedMs = ms * frames;
      // on the person's own video the piece is always the transparent layer (their clips and the camera stay in the timeline)
      const overlay = Boolean(source && footMeta);
      const makingTransparent = overlay || (transparent && transparentCode && !source);
      // the film's sound, mixed for it (ElevenLabs' music made now when chosen) and muxed INTO the file
      let audio = overlay ? null : soundtrack;
      if (overlay) {
        // no sound inside the layer: their voice is in their clips, and the piece's hits and whooshes go on sound tracks as clips
      } else if (musicMode === "eleven" && plan.music && !makingTransparent) {
        tell("🎵 أصنع الموسيقى على الإيقاع…");
        try {
          const a = await makeMusicAsset(projectId, `${plan.music}. ${plan.bpm} BPM, instrumental, builds to a clear peak and resolves on the last beat.`, Math.max(10_000, Math.round(info.duration * 1000)));
          audio = (await makeSound({ got: info, music: a.url ?? null })) ?? audio;
        } catch (e) {
          tell(`⚠️ الموسيقى: ${e instanceof Error ? e.message : e} — أكمل بدونها.`);
        }
      } else if (!audio) audio = await makeSound({ got: info }).catch(() => null);
      tell(makingTransparent ? `🎞️ أرندر ${frames} إطارًا بخلفية شفافة (WebM) · ${mmss(plannedMs)} تقريبًا على جهازك.` : `🎞️ أرندر ${frames} إطارًا · ${mmss(plannedMs)} تقريبًا على جهازك.`);
      const started = performance.now();
      const blob = await renderVideo(
        host.current,
        { duration: info.duration, fps: 30, blur: info.blur, sub, transparent: makingTransparent, audio },
        (p: number, frame: number, total: number) => {
          setProgress(p);
          const spent = performance.now() - started;
          setRenderAt({ frame, frames: total, leftMs: frame > 0 ? (spent / frame) * (total - frame) : plannedMs });
        },
        signal,
      );
      const stem = (plan.title || "motion").replace(/[\\/:*?"<>|]/g, "").slice(0, 50);
      if (makingTransparent && !overlay) {
        // ملف شفاف منفصل (مو للتايملاين — ما فيه خلفية أصلًا يركّب عليها الصوت والموسيقى): ينزل على الجهاز لتركيبه بعدين
        download(blob, `${stem}-شفاف.webm`);
        setStage("ready");
        setRenderAt(null);
        tell("✅ نزل ملف WebM بخلفية شفافة على جهازك. ركّبه على أي خلفية في برنامج المونتاج اللي تبيه.");
        return;
      }
      const file = overlay ? new File([blob], `${stem}.webm`, { type: "video/webm" }) : new File([blob], `${stem}.mp4`, { type: "video/mp4" });
      if (alsoDownload) download(blob, overlay ? `${stem}.webm` : `${stem}.mp4`);
      // the film itself plays in the conversation, on its version
      if (n != null) {
        const url = URL.createObjectURL(blob);
        pageLinks.current.push(url);
        setDrafts((d) => ({ ...d, [n]: url }));
      }
      // the sound is already inside the film: nothing placed twice (a silent scene keeps the old way: its cues on tracks)
      // on the person's video the piece takes the clip's place: it lands where the clip starts, and the clip is muted
      // the scene goes with the film, so it stays editable on the timeline (a film opened again replaces its old one)
      const lab: LabSource = { v: 1, plan, code, params, fields: info.params ?? [], picks, choices, musicMode, brief, footage: sources.length ? sources : null, footMeta: foot?.meta ?? null, personOn, chat: chat.slice(-400) };
      // the piece already on the timeline (put there before, or opened again from it) is the one this film replaces
      const replacing = placedId ?? initialSource?.assetId ?? null;
      const title = plan.title;
      const inside = audio ? ` وصوته داخله (المؤثرات${take || source ? " وصوتك" : ""}${musicMode !== "none" ? " والموسيقى" : ""})` : "";
      // the camera as keyframes on their clips (piece time = the clips one after the other, whatever gaps lie between them)
      const camera = () => {
        let at = 0;
        const clips = sources.map((c) => {
          const speed = c.speed > 0 ? c.speed : 1, len = (c.out - c.in) / speed;
          const x = { id: c.clipId, start: source!.start + at, in: c.in, out: c.out, speed };
          at += len;
          return x;
        });
        return cameraKeys(clips, source!.start, plan.cameraCuts ?? [], foot?.meta.face ?? [], info.duration);
      };
      const placed = onFilm(file, audio ? [] : readCues(info.cues, info.duration), null, source && !replacing ? { at: source.start, muteClipIds: overlay ? [] : sources.map((c) => c.clipId), ...(overlay && plan.cameraCuts?.length ? { camera: camera() } : {}) } : undefined, { source: lab, replaceAssetId: replacing });
      setStage("ready");
      setRenderAt(null);
      tell(replacing ? "⬆️ أرفع النسخة الجديدة وأبدّل فيها القطعة اللي في التايملاين…" : "⬆️ أرفع المقطع وأنزّله في التايملاين عند مؤشر الوقت…");
      void placed.then(
        (id) => {
          if (!id) return say2("⚠️ ما نزل المقطع في التايملاين (الرفع ما تم). قل «صدّره للتايملاين» وأعيده.");
          setPlacedId(id);
          post({ k: "placed", assetId: id, replaced: replacing, title }, replacing ? `✅ بدّلت «${title}» في التايملاين بالنسخة الجديدة${inside}.` : `✅ «${title}» صار على التايملاين${inside}.`);
        },
        (e: unknown) => say2(`⚠️ ما نزل المقطع في التايملاين: ${e instanceof Error ? e.message : e}`),
      );
    } catch (e) {
      setRenderAt(null);
      if (!(e instanceof DOMException && e.name === "AbortError")) setError(e instanceof Error ? e.message : String(e));
      else tell("⏹️ أوقفت الرندر.");
      setStage("ready");
    }
  };

  /** «✏️ النصوص والألوان»: the scene loaded again with the person's values (the preview shows them; the export uses them) */
  const applyParams = async (values: Record<string, string>) => {
    if (!code || !plan) return;
    setError(null);
    try {
      const g = await loadCode(code, plan, values);
      setInfo(g);
      void seekTo(t, g);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const say2 = (text: string, options?: string[]) => setChat((c) => [...c, { role: "assistant", text, at: Date.now(), ...(options?.length ? { options } : {}) }]);
  /** «✨ مراجع»: pictures and videos from the device, read here (a video becomes its frames in order). */
  const addRefs = async (files: File[], use: LabRef["use"]) => {
    setRefsBusy(true);
    try {
      for (const f of files.slice(0, Math.max(0, REFS_MAX - refs.length))) {
        try {
          const video = f.type.startsWith("video/");
          const got = video ? await videoRefOf(f) : { seconds: 0, frames: [{ t: 0, data: await refOf(f) }] };
          const ref = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, kind: video ? ("video" as const) : ("image" as const), name: f.name.slice(0, 60), seconds: got.seconds, use, frames: got.frames };
          setRefs((r) => [...r, ref].slice(-REFS_MAX));
          say2(`${use === "use" ? "📋" : "✨"} وصلني ${video ? `الفيديو «${ref.name}» (${Math.round(got.seconds)} ث، قريت منه ${got.frames.length} لقطات بالترتيب)` : `الصورة «${ref.name}»`} ${use === "use" ? "— بقلّده: أسلوبه وترتيبه وحركته، بكلامك أنت." : "— أستلهم منه الألوان والخط والإيقاع والحركة، مو محتواه."}`);
        } catch (e) {
          say2(`⚠️ ما قدرت أقرا «${f.name}»: ${e instanceof Error ? e.message : e}`);
        }
      }
      if (files.length > REFS_MAX - refs.length) say2(`المراجع بالكثير ${REFS_MAX}؛ شِل واحد لو تبي تضيف غيره.`);
    } finally {
      setRefsBusy(false);
    }
  };
  /** «🌐 ابحث»: a real web search (like Claude's own); what it found is shown and goes with the next step. */
  const searchWeb = async (query: string) => {
    workLine(`🌐 أبحث في الإنترنت: «${query.slice(0, 80)}»…`);
    let r: { text: string; sources: string[]; coins: number; worth?: number };
    try {
      r = await postJson<{ text: string; sources: string[]; coins: number; worth?: number }>(
        `/api/jawad/editor/projects/${projectId}`,
        { action: "lab_search", model: claude.id, query, about: plan ? `${plan.title} — ${plan.idea}` : brief.slice(0, 600) },
        abort.current?.signal,
      );
    } catch (e) {
      if (abort.current?.signal.aborted) throw new DOMException("cancelled", "AbortError");
      // a search that failed never stops the conversation: حيدرا ماكس answers without it
      workLine(`⚠️ ما قدرت أبحث الحين (${e instanceof Error ? e.message : e}) — أكمل بدون البحث.`);
      return "";
    }
    setSpent((s) => s + Math.max(0, Number(r.worth ?? r.coins) || 0));
    post({ k: "search", query, text: r.text, sources: r.sources });
    const found = `${r.text}${r.sources.length ? `\nالمصادر: ${r.sources.join(" ، ")}` : ""}`;
    setResearch(found);
    return found;
  };
  /** The quick replies that are the lab's own buttons (pressed: the step runs here, no question to حيدرا ماكس needed). */
  const direct = (message: string): (() => Promise<unknown>) | null => {
    if (/^اعتمد( الخطة)?( و)?ابن/.test(message) && plan && !busy) return () => build(plan, { fresh: true });
    if (/^صدّ?ره|^رندر|^نزّ?له في التايملاين/.test(message) && info && !busy) return exportFilm;
    if (/^صمّ?م الكفر$/.test(message) && info && !busy) return () => makeCover();
    if (message === REVIEW_ONE && info && code && plan && !busy) return reviewNow;
    if (/^نزّ?ل الكفر$/.test(message) && coverUrl) return async () => download(await (await fetch(coverUrl)).blob(), `كفر - ${(plan?.title || "موشن").slice(0, 40)}.png`);
    // «خلّ اللون ذهبي» on a colour (or a text) the scene exposes as a param: set here and drawn again, with NO call to
    // حيدرا ماكس (it was a whole paid rewrite of the program); anything less sure goes to him
    // a plain «اللون» on a piece with several colours is its accent (the plan's)
    const ready = Boolean(info?.params?.length && code && plan && !busy);
    const quick = ready ? quickParams(message, info!.params!, params, plan!.palette?.accent) : null;
    if (quick)
      return async () => {
        setParams(quick.values);
        await applyParams(quick.values);
        say2(`${quick.field.type === "color" ? "🎨" : "✏️"} غيّرت «${quick.field.label}» إلى ${quick.field.type === "color" ? quick.value : `«${quick.value}»`} على طول. تقدر تعدّله أكثر من «✏️ النصوص والألوان».`);
      };
    // a colour or a text that could go on several of them: the person picks which (each pick is set here too)
    const pick = ready ? quickChoices(message, info!.params!, params, plan!.palette?.accent) : null;
    if (pick) return async () => say2("على أي واحد بالضبط؟ اختر:", pick);
    return null;
  };
  /** «💬»: one message of the conversation — حيدرا ماكس answers and decides: the scenario, a change (a new version), the
   * cover or the final render. */
  const send = async (raw?: string) => {
    const message = (raw ?? chatText).trim();
    if (!message || busy) return;
    setChatText("");
    const history = chat.filter((m) => m.text).slice(-400).map((m) => ({ role: m.role, text: m.text }));
    setChat((c) => [...c, { role: "user", text: message, at: Date.now() }]);
    setError(null);
    const own = direct(message);
    if (own) return void (await own());
    // the first message of an empty lab that is plainly a brief goes straight to the scenario: the conversation step
    // before it only ever answered «plan» with the same words (a question, a search, a greeting still go to him)
    if (!plan && !code && !history.some((m) => m.role === "user") && !searchOn && !asksToSearch(message) && plainBrief(message)) return void (await makePlan({ brief: message }));
    abort.current?.abort();
    abort.current = new AbortController();
    setStage("planning");
    setNow(0);
    try {
      // «🌐»: asked to search (the button, or «ابحث…» in the message) — the web first, then حيدرا ماكس answers with it
      let found = searchOn || asksToSearch(message) ? await searchWeb(message) : "";
      setSearchOn(false);
      type ChatReply = { reply: string; action: "none" | "plan" | "code" | "cover" | "render"; brief: string; code: string; problems: string[]; options?: string[]; search?: string; patchFailed?: string };
      // `whole`: asked again after his patch (exact edits on the program, applied on the server) did not apply
      const ask = (whole?: { patchFailed: string }) =>
        call<ChatReply>("lab_chat", {
          ...(whole ? { whole: true, patchFailed: whole.patchFailed } : {}),
          message,
          history,
          plan,
          code,
          params,
          seconds: plan?.seconds ?? seconds,
          assets: assetList,
          attached_video: sources.map((s) => ({ name: s.name.slice(0, 60), seconds: Math.round(footageSeconds(s) * 10) / 10 })),
          refs: refsBody,
          ...(found ? { research: found } : {}),
          ...soundBody(),
        });
      let r = await ask();
      // he decided the answer needs the web (like Claude does): he searches, then answers with what he found
      if (r.search && !found) {
        if (r.reply) say2(r.reply);
        found = await searchWeb(r.search);
        // with nothing found he has already said his piece (asking him again would only ask to search again)
        r = found ? await ask() : { ...r, reply: "" };
      }
      // a change answered as a patch that did not apply on the program: asked once more, for the whole program
      if (r.action === "code" && r.patchFailed) {
        workLine("↩️ التعديل الصغير ما انطبق على المشهد؛ أطلبه كامل…");
        r = await ask({ patchFailed: r.patchFailed });
        if (r.action === "code" && !r.code) r = { ...r, action: "none" };
      }
      if (r.reply) say2(r.reply, r.action === "none" ? r.options : undefined);
      if (r.action === "plan") {
        // the scenario first: it comes as a card and waits for «اعتمد وابنِ» (the owner's skills: never build before it)
        const p = await makePlan({ brief: r.brief, quiet: true });
        if (!p) throw new Error("ما قدرت أكتب السيناريو.");
      } else if (r.action === "code" && plan) {
        // a note: only what was named changes, and it is a NEW version (the one they saw stays in the list)
        setStage("ready");
        // with no review round (it ran them all again for a small change); «🧐 راجعه» runs one when they want it
        await build(plan, { previous: r.code, errors: r.problems.length ? `The program breaks the machine's rules: ${r.problems.join("; ")}` : "", title: "🔧 أطبّق ملاحظتك", review: false });
      } else if (r.action === "cover") {
        setStage("ready");
        await makeCover(r.brief);
      } else if (r.action === "render") {
        setStage("ready");
        await exportFilm();
      } else setStage(code ? "ready" : plan ? "plan" : "brief");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") say2("⏹️ وقفت.");
      else say2(`⚠️ ${e instanceof Error ? e.message : String(e)}`);
      setStage(code ? "ready" : plan ? "plan" : "brief");
    }
  };

  /** A new piece from حيدرا ماكس's brief (the person asked him for motion): its clip and length set, the brief is the
   * piece's first turn, and the scenario is written by itself — then waits for «اعتمد وابنِ», or is built by itself
   * when the person's message already said enough (`auto`). It lands on the timeline as a NEW clip. */
  const start = (o: { brief: string; seconds?: number; clipId?: string | null; clipIds?: string[]; auto?: boolean }) => {
    const words = o.brief.trim();
    if (!words) return;
    // a piece being made is stopped: the new one is what was asked now
    abort.current?.abort();
    stopDraft();
    setFootIds(o.clipIds?.length ? o.clipIds : o.clipId ? [o.clipId] : []);
    setFoot(null);
    if (o.clipId || o.clipIds?.length) {
      setVoiceOn(false);
      setTransparent(false);
    }
    if (o.seconds) setSeconds(nearestSeconds(o.seconds));
    setPlacedId(null);
    setError(null);
    autoBuild.current = Boolean(o.auto);
    setChat((c) => [...c, { role: "user", text: words, at: Date.now(), auto: true }]);
    setAutoBrief(words);
  };

  /** A timeline clip chosen (or let go) as the video the piece is built on; what was learnt about the old choice is dropped. */
  const toggleFoot = (clipId: string) => {
    setFootIds((ids) => (ids.includes(clipId) ? ids.filter((x) => x !== clipId) : [...ids, clipId]));
    setFoot(null);
    setVoiceOn(false);
    setTransparent(false);
  };
  /** ⏫ a video from the device: up to the project's library (once), then it is the video the piece is built on. */
  const attachVideos = async (files: File[]) => {
    if (!onUpload) return;
    for (const f of files.slice(0, 2)) {
      try {
        say2(`⏫ أرفع الفيديو «${f.name}» لمكتبة المشروع…`);
        const a = await onUpload(f);
        if (a.kind !== "video" || !a.url) throw new Error("هذا الملف مو فيديو.");
        const ms = a.durationMs ?? 0;
        if (ms < 2000) throw new Error("الفيديو أقصر من ثانيتين.");
        const src: FootageSource = { clipId: `up-${a.id}`.slice(0, 40), assetId: a.id, name: a.name, url: a.url, in: 0, out: ms, speed: 1, start: 0, hasAudio: a.hasAudio };
        setExtra((x) => [...x.filter((y) => y.id !== a.id), a]);
        setSavedFoots((s) => [...s.filter((c) => c.clipId !== src.clipId), src]);
        setFootIds((ids) => (ids.includes(src.clipId) ? ids : [...ids, src.clipId]));
        setFoot(null);
        setVoiceOn(false);
        setTransparent(false);
      } catch (e) {
        say2(`⚠️ ما قدرت أرفع «${f.name}»: ${e instanceof Error ? e.message : e}`);
      }
    }
  };
  // the videos the piece is built on are told in the conversation the moment they are loaded (from the timeline, the
  // device, or حيدرا ماكس's opening on a clip), so the person sees what حيدرا ماكس has in front of him
  const told = useRef(new Set<string>());
  useEffect(() => {
    const fresh = sources.filter((s) => !told.current.has(s.clipId));
    if (!fresh.length) return;
    fresh.forEach((s) => told.current.add(s.clipId));
    const names = fresh.map((s) => `«${s.name.slice(0, 40)}» (${Math.round(footageSeconds(s))} ث)`).join("، ");
    const tm = setTimeout(() => say2(`🎥 حمّلت ${fresh.length > 1 ? "الفيديوهات" : "الفيديو"} ${names}${fresh.every((s) => s.clipId.startsWith("up-")) ? " من جهازك" : " من التايملاين"}. قل لي وش الموشن اللي تبيه عليه، وأكتب لك السيناريو من كلامك داخل الفيديو.`, ["اكتب السيناريو", "مونتاج موشن احترافي على كلامي"]), 0);
    return () => clearTimeout(tm);
  }, [sources]);

  /** 📎 a picture from the device: up to the library, then the scene can draw it (a logo, a product…) */
  const attachFiles = async (files: File[]) => {
    if (!onUpload) return;
    for (const f of files.slice(0, 4)) {
      try {
        say2(`⏫ أرفع «${f.name}»…`);
        const a = await onUpload(f);
        setExtra((x) => [...x, a]);
        setPicks((p) => [...p.filter((id) => id !== a.id), a.id].slice(-12));
        say2(`📎 وصلت «${a.name}». قل لي وين تبيها (مثلًا: «حط الشعار في النهاية كبير»).`);
      } catch (e) {
        say2(`⚠️ ما قدرت أرفع «${f.name}»: ${e instanceof Error ? e.message : e}`);
      }
    }
  };

  // a film opened from the timeline with new values and «طبّق»: loaded, then rendered straight away (the pill shows it)
  useEffect(() => {
    if (!initialSource?.auto || autoDone.current || !code || !plan) return;
    const tm = setTimeout(() => {
      if (!info) {
        if (stage === "ready") void reopen();
        return;
      }
      autoDone.current = true;
      void exportFilm();
    }, 0);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSource, code, plan, info, stage]);

  const busy = stage === "planning" || stage === "building" || stage === "reviewing" || stage === "rendering";
  useEffect(() => {
    if (!busy) return;
    // the clock of the step running now (it restarts with each stage)
    const from = Date.now();
    const tick = setInterval(() => setNow(Date.now() - from), 1000);
    return () => clearInterval(tick);
  }, [busy, stage]);
  const elapsed = busy ? mmss(now) : "";
  const stageAr = stage === "planning" ? "يخطّط" : stage === "building" ? "يكتب الكود" : stage === "reviewing" ? "يراجع" : stage === "rendering" ? "يرندر" : "";
  // what this conversation's piece is doing, told to the conversations' list and the pill while the window is closed
  const statusLabel = busy ? `${stageAr}${stage === "rendering" ? ` ${Math.round(progress * 100)}٪${renderAt ? ` · يبقى ${mmss(renderAt.leftMs)}` : ""}` : ` ${elapsed}`}` : "جاهز";
  const hasWork = Boolean(plan || code || chat.length);
  const tabTitle = plan?.title || brief.trim().slice(0, 28);
  useEffect(() => onStatus?.({ busy, label: statusLabel, work: hasWork, title: tabTitle }), [onStatus, busy, statusLabel, hasWork, tabTitle]);

  // a scenario approved by itself (the person's message said enough): built now, with the piece's state as it is
  useEffect(() => {
    if (!buildNext || busy || !plan) return;
    const tm = setTimeout(() => {
      setBuildNext(false);
      void build(plan, { fresh: true });
    }, 0);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildNext, busy, plan]);
  // a finished version: its final render (motion blur, its sound) goes on the timeline by itself
  useEffect(() => {
    if (placeNext == null || busy || !info || !code || !plan) return;
    const tm = setTimeout(() => {
      setPlaceNext(null);
      void exportFilm({ n: placeNext });
    }, 0);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeNext, busy, info, code, plan]);

  // don't lose a build, a review round or a render to an accidental tab close
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const cancel = () => {
    // this really stops the work now: the request in flight is dropped and the loop breaks at its next step
    abort.current?.abort();
    stopDraft();
    setPlaceNext(null);
    setBuildNext(false);
    setStage(code ? "ready" : plan ? "plan" : "brief");
  };
  /** «↩️ تراجع» on a placed film: off the timeline (the clip it replaced back), and the piece points at that one again */
  const unplace = (i: number, card: Extract<Card, { k: "placed" }>) => {
    if (!onUnplace?.(card.assetId, card.replaced)) return say2("ما قدرت أشيله من التايملاين (يمكن انحذف أو تغيّر). استخدم ↩️ تراجع في المحرر.");
    setPlacedId(card.replaced);
    setChat((c) => c.map((m, k) => (k === i && m.card?.k === "placed" ? { ...m, card: { ...m.card, undone: true } } : m)));
  };

  const pillClass = (on: boolean) => `mlab-pill${on ? "" : ""}`;
  const lastOptions = (() => {
    const m = [...chat].reverse().find((x) => x.role === "assistant");
    return !busy && m?.options?.length ? m.options : [];
  })();
  const lastWork = (() => {
    for (let i = chat.length - 1; i >= 0; i--) if (chat[i].card?.k === "work") return i;
    return -1;
  })();
  const urlOf = (id: string | null) => (id ? ([...extra, ...assets].find((a) => a.id === id)?.url ?? null) : null);
  const currentN = versions.find((v) => v.code === code)?.n ?? null;

  /** One card of the conversation: the lab's steps (the scenario, the work, the pictures, a version, a review, the cover). */
  const cardView = (card: Card, i: number): ReactNode => {
    switch (card.k) {
      case "plan": {
        const p = card.plan;
        const isCurrent = plan?.title === p.title && JSON.stringify(plan?.shots) === JSON.stringify(p.shots);
        return (
          <div className="mlab-card flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="mlab-label">📝 السيناريو</span>
                <h3 className="!text-xl">{p.title}</h3>
                <p className="m-0">{p.idea}</p>
              </div>
              <div className="flex gap-1.5" aria-label="الألوان">
                {Object.values(p.palette).map((c, k) => (
                  <span key={k} className="h-7 w-7 rounded-full border border-white/20" style={{ background: c }} title={c} />
                ))}
              </div>
            </div>
            {card.say && <p className="m-0 font-bold" style={{ color: "var(--jw-accent)" }}>🤖 {card.say}</p>}
            <p className="mlab-tip m-0">
              🎣 الهوك: {p.hook} · ✨ اللحظة المبهرة: {p.wow} · 🔤 {FONT_BY_ID.get(p.fonts.head)?.ar ?? p.fonts.head} / {FONT_BY_ID.get(p.fonts.body)?.ar ?? p.fonts.body} · {p.seconds} ث · {p.bpm} BPM
            </p>
            {!!chosenOptions(p.choices).length && (
              <div className="mlab-chips">
                {chosenOptions(p.choices).map(({ group, option }) => (
                  <span key={`${group.id}-${option.id}`} className="mlab-chip">
                    {group.ar}: {option.ar}
                  </span>
                ))}
              </div>
            )}
            <ol className="mlab-shots">
              {p.shots.map((x, k) => (
                <li key={k}>
                  <b className="tabular-nums" dir="ltr">
                    {x.from.toFixed(1)}–{x.to.toFixed(1)}s
                  </b>{" "}
                  {x.frame && <span className="mlab-chip">{FRAME_AR[x.frame]}</span>} {x.what} {x.text && <span className="font-bold">«{x.text}»</span>} <span className="mlab-tip">· {x.motion} · {x.camera}{x.transition ? ` · ${x.transition}` : ""}</span>
                </li>
              ))}
            </ol>
            {!!p.pictures?.length && (
              <p className="mlab-tip m-0">🖼️ يرسمها GPT Image 2 قبل الكود (بدون كتابة فيها): {p.pictures.map((q) => `«${q.name}»`).join("، ")}</p>
            )}
            {isCurrent && voiceOn && !source && (stage === "plan" || stage === "ready") && <LabVoice script={p.narration.map((n) => n.text)} model={claude.id} value={take} onChange={(v) => (setTake(v), setSoundtrack(null))} disabled={busy} />}
            {isCurrent && !code && (stage === "plan" || stage === "ready") && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="jw-btn jw-btn-primary !min-h-12 !text-base" disabled={busy || (voiceOn && !take && !source)} onClick={() => void build(p, { fresh: true })}>
                  🎬 {voiceOn && !take && !source ? "سجّل صوتك أول ↑" : "اعتمد وابنِ"}
                </button>
                <label className="mlab-tip flex items-center gap-2">
                  🔍 المراجعة
                  <select className="jw-input !min-h-10 !py-1" value={reviewMode} disabled={busy} onChange={(e) => setReviewMode(e.target.value as ReviewMode)}>
                    {(Object.keys(REVIEW_MODES) as ReviewMode[]).map((m) => (
                      <option key={m} value={m}>
                        {REVIEW_MODES[m].label}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="jw-btn !min-h-12" disabled={busy} onClick={() => (onWrite ? onWrite("عدّل السيناريو: ") : setChatText("عدّل السيناريو: "))}>
                  ✏️ عدّل
                </button>
              </div>
            )}
          </div>
        );
      }
      case "work": {
        const live = i === lastWork && busy;
        const lines = liveCode.split("\n");
        return (
          <div className="mlab-card flex flex-col gap-2">
            <b className="flex items-center gap-2">
              {live && <span className="jw-spinner !h-3.5 !w-3.5" aria-hidden />} {card.title} {live && <span className="mlab-tip tabular-nums">{elapsed}</span>}
            </b>
            {!!card.lines.length && (
              <ul className="mlab-log m-0">
                {card.lines.map((l, k) => (
                  <li key={k}>{l}</li>
                ))}
              </ul>
            )}
            {live && liveCode && (
              <div className="flex flex-col gap-1">
                <span className="mlab-tip">🧑‍💻 حيدرا ماكس يكتب الحين · {lines.length} سطر</span>
                <pre className="mlab-code" dir="ltr">{lines.slice(-36).join("\n")}</pre>
              </div>
            )}
          </div>
        );
      }
      case "search":
        return (
          <div className="mlab-card flex flex-col gap-2">
            <b>🌐 بحثت في الإنترنت عن «{card.query.slice(0, 80)}»</b>
            <p className="m-0 whitespace-pre-wrap leading-7">{card.text || "ما لقيت شي مفيد في البحث."}</p>
            {!!card.sources.length && (
              <ul className="m-0 flex flex-col gap-1 ps-4 text-xs">
                {card.sources.map((u) => (
                  <li key={u} dir="ltr" className="truncate text-start">
                    <a href={u} target="_blank" rel="noreferrer" className="underline opacity-80">
                      {u.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70)}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      case "pictures":
        return (
          <div className="mlab-card flex flex-col gap-2">
            <b>🖼️ صور المشهد من GPT Image 2</b>
            <div className="flex flex-wrap gap-2">
              {card.items.map((it, k) => {
                const u = urlOf(it.assetId);
                return (
                  <figure key={k} className="m-0 flex w-24 flex-col items-center gap-1 text-center text-xs">
                    {u ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={u} alt={it.name} className="h-24 w-24 rounded-lg object-cover" />
                    ) : (
                      <span className="flex h-24 w-24 items-center justify-center rounded-lg bg-white/5">{it.error ? "⚠️" : "🖼️"}</span>
                    )}
                    <figcaption className="mlab-tip">{it.error ? it.error.slice(0, 60) : it.name}</figcaption>
                  </figure>
                );
              })}
            </div>
          </div>
        );
      case "version": {
        const v = versions.find((x) => x.n === card.n);
        const isNow = currentN === card.n;
        const url = drafts[card.n];
        return (
          <div className="mlab-card flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b>🎞️ النسخة {card.n} · {card.title}</b>
              {isNow ? <span className="mlab-chip">المعروضة الحين</span> : v && <button type="button" className="jw-btn !min-h-9" disabled={busy} onClick={() => void backTo(v)}>↩️ رجّع لهالنسخة</button>}
            </div>
            {url ? (
              <video src={url} controls playsInline className="max-h-[52vh] w-full rounded-xl bg-black" style={{ aspectRatio: `${width} / ${height}` }} />
            ) : isNow && (stage === "rendering" || placeNext === card.n) ? (
              <p className="m-0 font-bold">⬇️ أرندره وأنزّله في التايملاين… {Math.round(progress * 100)}٪{renderAt ? ` · إطار ${renderAt.frame} من ${renderAt.frames} · يبقى ${mmss(renderAt.leftMs)}` : ""}</p>
            ) : draftAt?.n === card.n ? (
              <p className="m-0 font-bold">🎞️ أجهّز المسودة… {Math.round(draftAt.p * 100)}٪</p>
            ) : isNow && info ? (
              <button type="button" className="jw-btn !min-h-10" disabled={busy || encodes === false} onClick={() => void renderDraft(card.n)}>
                🎞️ اعرض مسودة فيديو
              </button>
            ) : (
              !v && <p className="mlab-tip m-0">نسخة قديمة (ما عادت محفوظة).</p>
            )}
            {isNow && info && !busy && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className="jw-btn jw-btn-primary !min-h-11" onClick={() => void exportFilm()}>
                  {placedId ? "♻️ الرندر النهائي من جديد ← يبدّل اللي في التايملاين" : "⬇️ الرندر النهائي ← التايملاين"}
                </button>
                <button type="button" className="jw-btn !min-h-11" onClick={() => void makeCover()}>
                  🖼️ صمّم الكفر
                </button>
              </div>
            )}
          </div>
        );
      }
      case "review":
        return (
          <div className="mlab-card flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <b>🧐 درجات المخرج — الجولة {card.round}</b>
              <span className="font-bold" style={{ color: card.review.pass ? "var(--jw-ok)" : "var(--jw-muted)" }}>{card.review.pass ? `✅ وصل المعيار (كلها ≥ ${PASS})` : `أقل درجة ${card.review.low}`}</span>
            </div>
            <ul className="mlab-score m-0 list-none p-0">
              {RUBRIC.map((r) => {
                // a review kept from before a criterion was added has no score for it: «—», never an empty bar
                const v = (card.review.scores as Partial<Record<string, number>>)[r.id];
                const has = typeof v === "number" && Number.isFinite(v);
                return (
                  <li key={r.id}>
                    <span className="w-20 shrink-0 mlab-tip">{r.ar}</span>
                    {has ? (
                      <span className="bar">
                        <span className="block h-full rounded-full" style={{ width: `${v * 10}%`, background: v >= PASS ? "var(--jw-ok)" : "var(--jw-accent)" }} />
                      </span>
                    ) : (
                      <span className="flex-1" />
                    )}
                    <b className="w-5 text-end tabular-nums">{has ? v : "—"}</b>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      case "cover": {
        const u = (cover && cover.assetId === card.assetId && coverUrl) || urlOf(card.assetId);
        return (
          <div className="mlab-card flex flex-col gap-2">
            <b>🖼️ الكفر{card.headline ? ` · «${card.headline}»` : ""}</b>
            {u && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={u} alt="الكفر" className="max-h-[52vh] w-auto self-start rounded-xl" />
            )}
            {card.review && (
              <ul className="mlab-score m-0 list-none p-0">
                {COVER_RUBRIC.map((r) => (
                  <li key={r.id}>
                    <span className="w-20 shrink-0 mlab-tip">{r.ar}</span>
                    <span className="bar">
                      <span className="block h-full rounded-full" style={{ width: `${card.review!.scores[r.id] * 10}%`, background: card.review!.scores[r.id] >= COVER_PASS ? "var(--jw-ok)" : "var(--jw-accent)" }} />
                    </span>
                    <b className="w-5 text-end tabular-nums">{card.review!.scores[r.id]}</b>
                  </li>
                ))}
              </ul>
            )}
            <p className="mlab-tip m-0">{card.assetId ? "انحفظ في مكتبة المشروع. " : ""}ارفعه غلاف للريل من إنستقرام (تعديل الغلاف ← من الألبوم).</p>
            {u && (
              <button type="button" className="jw-btn !min-h-10 self-start" onClick={async () => download(await (await fetch(u)).blob(), `كفر - ${(plan?.title || "موشن").slice(0, 40)}.png`)}>
                ⬇️ نزّل الكفر
              </button>
            )}
          </div>
        );
      }
      case "placed":
        return (
          <div className="mlab-card flex flex-wrap items-center justify-between gap-2">
            <b>{card.undone ? `↩️ شلت «${card.title}» من التايملاين${card.replaced ? " ورجّعت اللي قبله" : ""}.` : `🎬 «${card.title}» على التايملاين${card.replaced ? " (بدّل النسخة اللي قبله)" : " عند مؤشر الوقت"}`}</b>
            {!card.undone && onUnplace && (
              <button type="button" className="jw-btn !min-h-9" onClick={() => unplace(i, card)} title={card.replaced ? "يرجّع النسخة اللي كانت قبل في التايملاين" : "يشيل المقطع من التايملاين"}>
                ↩️ تراجع
              </button>
            )}
          </div>
        );
    }
  };

  // the lab's panels under حيدرا ماكس's conversation: what is set by hand, what is attached, the piece's own settings
  const panels = (
    <div className="flex flex-col gap-3">
      {encodes === false && !!chat.length && (
        <p role="alert" className="mlab-error m-0">
          ⚠️ متصفحك ما يقدر يصدّر فيديو بمقاس {width}×{height} (غالبًا Safari على الآيفون أو الآيباد). تقدر تتكلم مع حيدرا ماكس عن الموشن، لكن المسودة والتصدير للتايملاين يحتاجون Chrome أو Edge على كمبيوتر.
        </p>
      )}
      {busy && lastWork < 0 && (
        <div className="mlab-bubble him flex items-center gap-2">
          <span className="jw-spinner !h-3.5 !w-3.5" aria-hidden /> {log[log.length - 1] ?? `حيدرا ماكس ${stageAr}…`} {elapsed}
        </div>
      )}
      {!!chosen.length && !!chat.length && (
        <div className="mlab-chips">
          {chosen.map((c) => (
            <span key={c.asset.id} className="mlab-chip">
              📎 {c.short}: {c.asset.name.slice(0, 20)}
            </span>
          ))}
        </div>
      )}
      {drawer && (
        <div className="mlab-card flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <b>⚙️ تجهيزات الموشن (اختيارية — حيدرا ماكس يفهم كل هذا من كلامك بعد)</b>
            <button type="button" className="jw-btn !min-h-9" onClick={() => setDrawer(false)} aria-label="سكّر التجهيزات">
              ×
            </button>
          </div>
          {!!footageClips.length && (
            <div className="flex flex-col gap-2">
              <span className="mlab-label">🎥 على فيديوك</span>
              <div className="mlab-pills">
                <button type="button" className="mlab-pill" aria-pressed={!source} disabled={busy} onClick={() => (setFootIds([]), setFoot(null))}>
                  بدون فيديو
                </button>
                {footageClips.map((c) => {
                  const n = footIds.indexOf(c.clipId);
                  return (
                    <button key={c.clipId} type="button" className="mlab-pill" aria-pressed={n >= 0} disabled={busy} title={c.name} onClick={() => toggleFoot(c.clipId)}>
                      {n >= 0 ? `${n + 1} ✓` : "🎥"} {c.name.slice(0, 24)} · {Math.round(footageSeconds(c))} ث
                    </button>
                  );
                })}
              </div>
              {source && (
                <label className="flex items-start gap-3">
                  <input type="checkbox" className="mt-1.5 h-4 w-4" checked={personOn} onChange={(e) => setPersonOn(e.target.checked)} disabled={busy} />
                  <span>
                    <b>✂️ الكلام ورا الراس</b> <span className="mlab-tip block">يقص الشخص من الفيديو مرة وحدة للمقطع، عشان الكلمة الكبيرة تنحط وراك.</span>
                  </span>
                </label>
              )}
              {source && <p className="m-0 font-bold" style={{ color: "var(--jw-ok)" }}>✓ المشهد بطول {sources.length > 1 ? `مقاطعك الـ${sources.length}` : "مقطعك"} ({footageTotal(sources).toFixed(1)} ث) وبصوتك الأصلي.</p>}
            </div>
          )}
          <div hidden={!!source}>
            <span className="mlab-label">المدة</span>
            <div className="mlab-pills">
              {SECONDS.map((x) => (
                <button key={x} type="button" disabled={busy} className={pillClass(seconds === x)} aria-pressed={seconds === x} onClick={() => setSeconds(x)}>
                  {x} ث
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="mlab-label">الحماس</span>
            <div className="mlab-pills">
              {INTENSITY.map(([v, ar]) => (
                <button key={v} type="button" disabled={busy} className={pillClass(intensity === v)} aria-pressed={intensity === v} onClick={() => setIntensity(v)}>
                  {ar}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="mlab-label">ألوان وخطوط العلامة</span>
            <input className="jw-input w-full" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="#0b3d2e و #d4af37، خط عريض" disabled={busy} />
          </label>
          <div className="flex flex-col gap-2">
            <span className="mlab-label">🔊 الصوت</span>
            <label className="flex items-start gap-3" hidden={!!source}>
              <input type="checkbox" className="mt-1.5 h-4 w-4" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} disabled={busy} />
              <span>
                <b>🎙️ بصوتي</b> <span className="mlab-tip block">حيدرا ماكس يكتب لك نص قصير في السيناريو، تسجّله، حيدرا ماكس ينظّفه، والحركة تنبني على كلامك.</span>
              </span>
            </label>
            <div className="mlab-pills">
              {MUSIC_MODES.filter((m) => m.id !== "own" || imported).map((m) => (
                <button key={m.id} type="button" disabled={busy} className="mlab-pill" aria-pressed={musicMode === m.id} title={m.tip} onClick={() => setMusicMode(m.id)}>
                  {m.ar}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2">
            <span className="mlab-label !m-0">🔍 مراجعة المخرج</span>
            <select className="jw-input !min-h-10 !py-1" value={reviewMode} disabled={busy} onChange={(e) => setReviewMode(e.target.value as ReviewMode)}>
              {(Object.keys(REVIEW_MODES) as ReviewMode[]).map((m) => (
                <option key={m} value={m}>
                  {REVIEW_MODES[m].label} — {REVIEW_MODES[m].description}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mlab-label">✨ مراجع للإلهام: صور أو فيديوهات عاجبتك (حتى {REFS_MAX})</span>
            <input type="file" accept="image/*,video/*" multiple disabled={busy || refsBusy} onChange={(e) => (void addRefs([...(e.target.files ?? [])], "inspire"), (e.target.value = ""))} />
            {!!refs.length && <span className="block mt-1 font-bold" style={{ color: "var(--jw-ok)" }}>{refs.length} مرجع جاهز</span>}
          </label>
          <details className="mlab-group">
            <summary>
              <span>🎨 الأسلوب من العينات</span>
              {chosenCards.length ? <span className="picked">✓ {chosenCards.length}</span> : <span className="free">خلّه لحيدرا ماكس</span>}
            </summary>
            <div className="mt-2">
              <Gallery choices={choices} onChange={setChoices} disabled={busy} />
            </div>
          </details>
        </div>
      )}
      {attachOpen && (
        <div className="mlab-card flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="mlab-label !m-0">🎥 فيديو يبني عليه الموشن</span>
            <button type="button" className="jw-btn !min-h-9" onClick={() => setAttachOpen(false)} aria-label="سكّر المرفقات">
              ×
            </button>
          </div>
          {!!footageClips.length && (
            <div className="mlab-pills">
              {footageClips.map((c) => {
                const n = footIds.indexOf(c.clipId);
                return (
                  <button key={c.clipId} type="button" className="mlab-pill" aria-pressed={n >= 0} disabled={busy} title={`${c.name} — من التايملاين`} onClick={() => toggleFoot(c.clipId)}>
                    {n >= 0 ? `${n + 1} ✓` : "🎞️"} {c.name.slice(0, 24)} · {Math.round(footageSeconds(c))} ث · من التايملاين
                  </button>
                );
              })}
            </div>
          )}
          {!footageClips.length && <p className="mlab-tip m-0">ما فيه مقاطع فيديو على التايملاين تصلح (٢ ثانية فأكثر وبسرعتها العادية). حط مقطع فيها واخترها هنا، أو ارفع فيديو من جهازك.</p>}
          {onUpload && (
            <label className="jw-btn !min-h-10 cursor-pointer">
              ⏫ ارفع فيديو من جهازك
              <input type="file" accept="video/*" multiple hidden disabled={busy} onChange={(e) => (void attachVideos([...(e.target.files ?? [])]), setAttachOpen(false), (e.target.value = ""))} />
            </label>
          )}
          <span className="mlab-label">✨ مراجع: صور أو فيديوهات تعجبك (ما تدخل في الموشن، حيدرا ماكس يتعلّم منها)</span>
          <div className="flex flex-wrap gap-2">
            <label className="jw-btn !min-h-10 cursor-pointer" title="ياخذ منها الألوان والخط والإيقاع والحركة، مو محتواها">
              ✨ استلهم منها
              <input type="file" accept="image/*,video/*" multiple hidden disabled={busy || refsBusy} onChange={(e) => (void addRefs([...(e.target.files ?? [])], "inspire"), setAttachOpen(false), (e.target.value = ""))} />
            </label>
            <label className="jw-btn !min-h-10 cursor-pointer" title="يقلّد أسلوبها وترتيبها وحركتها لقطة بلقطة، بكلامك أنت">
              📋 قلّدها
              <input type="file" accept="image/*,video/*" multiple hidden disabled={busy || refsBusy} onChange={(e) => (void addRefs([...(e.target.files ?? [])], "use"), setAttachOpen(false), (e.target.value = ""))} />
            </label>
          </div>
          <span className="mlab-label">🖼️ صور تنحط داخل الموشن (شعار، منتج…)</span>
          {onUpload && (
            <label className="jw-btn !min-h-10 cursor-pointer">
              ⏫ ارفع صورة من جهازك
              <input type="file" accept="image/*" multiple hidden disabled={busy} onChange={(e) => (void attachFiles([...(e.target.files ?? [])]), setAttachOpen(false))} />
            </label>
          )}
          {!!images.length && (
            <div className="flex flex-wrap gap-2">
              {images.map((a) => {
                const on = picks.includes(a.id);
                return (
                  <button key={a.id} type="button" className="mlab-thumb" aria-pressed={on} disabled={busy} onClick={() => setPicks(on ? picks.filter((x) => x !== a.id) : [...picks, a.id].slice(0, 12))} title={a.name}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.url!} alt={a.name} />
                    {on && <span className="tag">a{picks.indexOf(a.id) + 1}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      {(!!refs.length || refsBusy) && (
        <div className="flex flex-wrap items-center gap-2" aria-label="المراجع">
          {refs.map((r) => (
            <span key={r.id} className="mlab-thumb relative" title={`${r.name} — ${r.use === "use" ? "قلّدها" : "استلهم منها"} (اضغط للتبديل)`}>
              <button type="button" disabled={busy} className="block" onClick={() => setRefs((x) => x.map((y) => (y.id === r.id ? { ...y, use: y.use === "use" ? "inspire" : "use" } : y)))}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`data:image/jpeg;base64,${r.frames[0].data}`} alt={r.name} />
                <span className="tag">{r.use === "use" ? "📋" : "✨"}{r.kind === "video" ? ` 🎞️ ${Math.round(r.seconds)}ث` : ""}</span>
              </button>
              <button type="button" disabled={busy} aria-label={`شيل المرجع ${r.name}`} className="absolute -top-1 -start-1 rounded-full bg-black/70 px-1.5 text-xs" onClick={() => setRefs((x) => x.filter((y) => y.id !== r.id))}>
                ×
              </button>
            </span>
          ))}
          {refsBusy && <span className="mlab-tip">⏳ أقرا المرجع…</span>}
        </div>
      )}
      {error && (
        <p role="alert" className="mlab-error m-0">
          {error}
        </p>
      )}
      {!info && code && !busy && (
        <button type="button" className="jw-btn jw-btn-primary !min-h-11 self-start" onClick={reopen}>
          ▶️ شغّل المشهد المحفوظ
        </button>
      )}
      {info && (
        <details className="mlab-card">
          <summary className="cursor-pointer font-bold">🎛️ القطعة: المعاينة، النصوص والألوان، والصوت</summary>
          <div className="mt-3 flex flex-col gap-3">
            <div className="mlab-preview aspect-[9/16] max-h-[46vh] w-full" style={width > height ? { aspectRatio: `${width} / ${height}`, height: "auto" } : undefined}>
              <canvas ref={viewCanvas} />
            </div>
            <div className="flex items-center gap-2" dir="ltr">
              <button type="button" className="jw-btn !min-h-10" disabled={stage === "rendering"} onClick={() => setPlaying((v) => !v)} aria-label={playing ? "وقّف" : "شغّل"}>
                {playing ? "⏸" : "▶"}
              </button>
              <input type="range" className="flex-1" min={0} max={info.duration} step={0.01} value={t} disabled={playing || stage === "rendering"} onChange={(e) => void seekTo(Number(e.target.value))} aria-label="الوقت" />
              <span className="w-16 text-end tabular-nums text-sm">{t.toFixed(2)}s</span>
            </div>
            {!!info.params?.length && (
              <div className="flex flex-col gap-3">
                <b>✏️ النصوص والألوان</b>
                <p className="mlab-tip m-0">عدّل أي نص أو لون، واضغط «طبّق». ينحفظ مع المقطع، وتعدّله بعدين من التايملاين بعد.</p>
                {info.params.map((f) => (
                  <label key={f.id} className="flex items-center gap-2">
                    <span className="w-28 shrink-0 text-sm font-bold">{f.label}</span>
                    {f.type === "color" ? (
                      <input type="color" className="h-9 w-14" value={/^#[0-9a-f]{6}$/i.test(params[f.id] ?? f.value) ? (params[f.id] ?? f.value) : "#000000"} disabled={busy} onChange={(e) => setParams((p) => ({ ...p, [f.id]: e.target.value }))} />
                    ) : (
                      <input className="jw-input flex-1" value={params[f.id] ?? f.value} disabled={busy} onChange={(e) => setParams((p) => ({ ...p, [f.id]: e.target.value }))} />
                    )}
                  </label>
                ))}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="jw-btn jw-btn-primary !min-h-11" disabled={busy} onClick={() => void applyParams(params)}>
                    ♻️ طبّق في المعاينة
                  </button>
                  <button type="button" className="jw-btn !min-h-11" disabled={busy || !Object.keys(params).length} onClick={() => (setParams({}), void applyParams({}))}>
                    ↺ رجّع الأصل
                  </button>
                </div>
              </div>
            )}
            <b>⬇️ الرندر النهائي</b>
            <p className="m-0 font-bold" role="status">
              {soundBusy ? "🔊 أجهّز الصوت…" : soundtrack ? `🔊 الصوت يطلع مع الفيديو: مؤثرات بالكود${source ? " + صوتك من الفيديو" : take ? " + صوتك" : ""}${musicMode === "code" ? " + موسيقى بالكود" : musicMode === "eleven" ? " (وموسيقى ElevenLabs تنصنع وقت التصدير)" : ""}.` : "🔇 المشهد ما كتب له صوت. قل لحيدرا ماكس «أضف صوت»."}
            </p>
            <div className="mlab-pills">
              {MUSIC_MODES.filter((m) => m.id !== "own" || imported).map((m) => (
                <button key={m.id} type="button" disabled={stage === "rendering"} className="mlab-pill" aria-pressed={musicMode === m.id} title={m.tip} onClick={() => setMusicMode(m.id)}>
                  {m.ar}
                </button>
              ))}
            </div>
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1.5 h-4 w-4" checked={alsoDownload} onChange={(e) => setAlsoDownload(e.target.checked)} disabled={stage === "rendering"} />
              <span>
                <b>⬇️ ونزّل نسخة على جهازي</b> <span className="mlab-tip block">MP4 بصوته، جاهز تنشره مباشرة.</span>
              </span>
            </label>
            <label className="flex items-start gap-3" hidden={!!source}>
              <input type="checkbox" className="mt-1.5 h-4 w-4" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} disabled={stage === "rendering"} />
              <span>
                <b>🪄 خلفية شفافة</b> <span className="mlab-tip block">يصدّر WebM منفصل بدون خلفية تنزّله وتركّبه بنفسك — ما يدخل التايملاين.</span>
              </span>
            </label>
            {transparent && !source && !transparentCode && (
              <button type="button" className="jw-btn w-full !min-h-11" disabled={busy} onClick={stripBackground}>
                🪄 فرّغ خلفية هذا المشهد الآن
              </button>
            )}
            <button type="button" className="jw-btn jw-btn-primary !min-h-12 !text-base w-full" disabled={busy || (transparent && !source && !transparentCode)} onClick={() => void exportFilm()}>
              {stage === "rendering"
                ? `أرندر ${Math.round(progress * 100)}٪${renderAt ? ` · إطار ${renderAt.frame} من ${renderAt.frames} · يبقى ${mmss(renderAt.leftMs)}` : ""}`
                : transparent && !source
                  ? "⬇️ صدّر الملف الشفاف ونزّله"
                  : placedId
                    ? "♻️ صدّره وبدّل المقطع اللي في التايملاين"
                    : "⬇️ صدّره ونزّله في التايملاين"}
            </button>
          </div>
        </details>
      )}
    </div>
  );

  const view: LabView = {
    chat,
    card: (i) => (chat[i]?.card ? cardView(chat[i].card!, i) : null),
    busy,
    status: busy ? `حيدرا ماكس ${stageAr} ${stage === "rendering" ? `${Math.round(progress * 100)}٪` : elapsed}` : "",
    options: lastOptions,
    title: name || tabTitle,
    hasPiece: Boolean(plan || code || chat.length),
    active: busy || stage === "plan",
    panels,
    send,
    start,
    cancel,
    drawer,
    toggleDrawer: () => setDrawer((v) => !v),
    attach: attachOpen,
    toggleAttach: () => setAttachOpen((v) => !v),
    search: searchOn,
    toggleSearch: () => setSearchOn((v) => !v),
    spent,
    serverMissing,
    placeholder: searchOn ? "🌐 وش تبي حيدرا ماكس يدوّر عليه في الإنترنت؟" : code ? "ملاحظتك على الموشن: «خلّ اللون ذهبي»، «أسرع شوي»… (يغيّر اللي تقوله بس، ويبدّله في التايملاين)" : "وش الموشن اللي تبيه؟",
  };
  // his code that drives the lab between renders (a request he answered with a motion piece) reads the latest view
  useEffect(() => {
    if (handle) handle.current = view;
  });
  return render(view);
}
