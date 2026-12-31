"use client";

// «🎥 فيديو الشخص» on a character's card (the owner, 31 December 2026): a short phone video of a real person → the clear
// still frames he is drawn from («صوره، نفس ملامحه»), and a short piece of it that goes with his scenes as a reference
// video. The file is read in the browser (person-cut.ts, loaded when a video is chosen); src/lib/film/person-video.ts
// says which generators take it.

import { useEffect, useRef, useState } from "react";
import Coined from "@/components/Coined";
import { uploadReference } from "@/components/jawad/studio/upload";
import { credits } from "@/lib/film/credits";
import { pickStills, STILL_LABEL, type StillView } from "@/lib/film/person-stills";
import { PERSON_VIDEO, personVideosFor, personVideosUsd, type PersonClip } from "@/lib/film/person-video";
import { coinStr, courseHalalas } from "@config/coins";
import type { CoursePriceView } from "@config/course-price";
import type { VideoResolution } from "@config/film";
import { MAX_PHOTOS, type AnimeElement, type AnimeScene, type AnimeState } from "@config/film-anime-studio";
import type { PersonSource, SeenFrame } from "./person-cut";

export type ClipView = PersonClip & { url: string | null };
type Act = (body: Record<string, unknown>, label?: string) => Promise<unknown | null>;

const LENGTHS = [3, 4, 5, 7, 10];
const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs font-bold ${on ? "border-pink-500 bg-pink-100" : "border-black/10"}`;
const AGREED = "لازم صاحب الفيديو يكون موافق.";

/** The button that takes the person's video from the device. */
export function PickVideo({ label, onFile, disabled, className = "btn text-xs" }: { label: string; onFile: (f: File) => void; disabled: boolean; className?: string }) {
  return (
    <label className={`${className} cursor-pointer ${disabled ? "pointer-events-none opacity-60" : ""}`} title="فيديو قصير لشخص حقيقي: نرسمه منه بستايل العمل، وينرسل مع مشاهده">
      <input type="file" accept="video/*,.mov,.mp4,.m4v" className="sr-only" disabled={disabled} onChange={(x) => { const f = x.target.files?.[0]; x.target.value = ""; if (f) onFile(f); }} />
      {label}
    </label>
  );
}

/** A character's video: the saved one with what it is for, or a new one being prepared (`file`, kept by the card). */
export default function PersonVideo({ e, clip, photos, file, setFile, act, disabled }: { e: AnimeElement; clip?: ClipView; /** his own pictures already there */ photos: number; file: File | null; setFile: (f: File | null) => void; act: Act; disabled: boolean }) {
  if (file) return <Prepare key={`${file.name}:${file.size}:${file.lastModified}`} e={e} file={file} photos={photos} had={!!clip} act={act} disabled={disabled} onClose={() => setFile(null)} />;
  if (!clip) return null;
  const set = (patch: Record<string, boolean>) => act({ action: "element_clip_set", id: e.id, ...patch }, "💾 أحفظ…");
  return (
    <div className="space-y-1" data-person-video={e.id}>
      <p className="text-xs font-bold text-muted">🎥 فيديوه ({clip.seconds} ث{clip.sound ? "، مع صوته" : ""})</p>
      <div className="flex flex-wrap items-start gap-2">
        {clip.url ? <video src={clip.url} controls muted={!clip.sound} playsInline preload="metadata" className="h-40 w-24 rounded-lg bg-black object-contain" /> : <span className="block h-40 w-24 rounded-lg bg-black/10" />}
        <div className="min-w-0 flex-1 space-y-1">
          <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={!clip.off} disabled={disabled} onChange={(x) => set({ on: x.target.checked })} /> ينرسل مع التوليد</label>
          <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={!!clip.clothes} disabled={disabled} onChange={(x) => set({ clothes: x.target.checked })} /> خذ لبسه بعد</label>
          <p className="text-xs text-muted">ينرسل مع شيته في مشاهده على HappyWan وWan 3.0 وPixVerse V7، عشان شكله وحركته بس.</p>
          <div className="flex flex-wrap gap-1">
            <PickVideo label="🔁 بدّله" onFile={setFile} disabled={disabled} />
            <button type="button" className="btn text-xs text-red-700" disabled={disabled} onClick={() => act({ action: "element_clip_remove", id: e.id }, "🗑️ أشيل الفيديو…")}>🗑️ شيله</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Prepare({ e, file, photos, had, act, disabled, onClose }: { e: AnimeElement; file: File; photos: number; had: boolean; act: Act; disabled: boolean; onClose: () => void }) {
  const room = Math.max(0, MAX_PHOTOS - photos);
  const [source, setSource] = useState<PersonSource | null>(null);
  const [frames, setFrames] = useState<SeenFrame[]>([]);
  // the chosen moments in their order (the first is the main picture), and what each was chosen for
  const [picked, setPicked] = useState<number[]>([]);
  const [views, setViews] = useState<Map<number, StillView>>(new Map());
  const [seconds, setSeconds] = useState<number>(PERSON_VIDEO.defaultSec);
  const [from, setFrom] = useState(0);
  const [clothes, setClothes] = useState(false);
  const [sound, setSound] = useState(false);
  const [busy, setBusy] = useState("🔎 أقرا الفيديو…");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const player = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    let opened: PersonSource | null = null;
    const link = URL.createObjectURL(file);
    box.current?.scrollIntoView({ block: "nearest" });
    void (async () => {
      setPreview(link);
      try {
        const cut = await import("./person-cut");
        opened = await cut.openPerson(file);
        if (gone) return opened.close();
        setSource(opened);
        const seen = await cut.lookAt(opened, (p) => !gone && setBusy(`🔎 أختار أوضح الصور… ${Math.round(p * 100)}٪`));
        if (gone) return;
        const best = pickStills(seen, room);
        // (the chosen ones first, then the rest as they come in the video)
        setFrames([...best.flatMap((b) => seen.filter((f) => f.t === b.t)), ...seen.filter((f) => !best.some((b) => b.t === f.t))]);
        setPicked(best.map((b) => b.t));
        setViews(new Map(best.map((b) => [b.t, b.view])));
        // the piece starts just before his front picture, so his face is in it
        const len = Math.min(PERSON_VIDEO.defaultSec, Math.floor(opened.seconds));
        setSeconds(len);
        setFrom(Math.round(Math.max(0, Math.min(opened.seconds - len, (best[0]?.t ?? opened.start) - opened.start - 0.3)) * 10) / 10);
        setBusy("");
      } catch (err) {
        if (gone) return;
        setError(err instanceof Error ? err.message : "تعذّر قراءة الفيديو.");
        setBusy("");
      }
    })();
    return () => {
      gone = true;
      opened?.close();
      URL.revokeObjectURL(link);
    };
    // (one file, read once: another one mounts another panel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  const most = source ? Math.max(0, Math.floor((source.seconds - seconds) * 10) / 10) : 0;
  const start = Math.min(from, most);
  const show = (t: number) => {
    const v = player.current;
    if (v && Number.isFinite(v.duration)) v.currentTime = t;
  };
  const toggle = (t: number) => setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : p.length < room ? [...p, t] : p));

  async function save() {
    if (!source) return;
    setError("");
    try {
      const cut = await import("./person-cut");
      setBusy("🎞️ أجهّز القطعة… 0٪");
      const piece = await cut.cutPerson(source, { from: start, seconds, sound }, (p) => setBusy(`🎞️ أجهّز القطعة… ${Math.round(p * 100)}٪`));
      const stills = await cut.stillFiles(source, picked);
      setBusy("⬆️ أرفع الفيديو…");
      const fileId = await cut.uploadPiece(piece);
      if (!(await act({ action: "element_clip", id: e.id, fileId, sound, clothes }, "🎥 أحفظ الفيديو…"))) return setBusy("");
      for (const [i, f] of stills.entries()) {
        setBusy(`⬆️ أرفع الصور… ${i + 1} من ${stills.length}`);
        const up = await uploadReference(f, "image");
        if (!(await act({ action: "element_photo", id: e.id, fileId: up.id, use: "keep" }, "🖼️ أحفظ الصور…"))) break;
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّر حفظ الفيديو.");
      setBusy("");
    }
  }

  const ready = !!source && frames.length > 0;
  return (
    <div ref={box} className="space-y-3 rounded-xl border border-pink-300 bg-white/80 p-3" data-person-prepare={e.id}>
      <div className="flex items-center justify-between gap-2">
        <b className="text-sm">🎥 {e.name} من فيديو</b>
        <button type="button" className="text-xs font-bold text-muted" disabled={!!busy && ready} onClick={onClose}>✕ إلغاء</button>
      </div>
      {error && <p className="text-xs font-bold leading-6 text-red-700" role="alert">{error}</p>}
      {busy && <p className="text-xs font-bold" role="status">{busy}</p>}
      {ready && (
        <>
          <div className="space-y-1">
            <p className="text-xs font-bold">١. الصور اللي نرسمه منها {room > 0 && <span className="text-muted">({picked.length} من {room}، والأولى هي الأهم)</span>}</p>
            {room > 0 ? (
              <div className="flex gap-1 overflow-x-auto pb-1">
                {frames.map((f) => {
                  const n = picked.indexOf(f.t);
                  return (
                    <button key={f.t} type="button" disabled={!!busy || disabled} aria-pressed={n >= 0} title={views.get(f.t) ? STILL_LABEL[views.get(f.t)!] : "اختر هذي الصورة"} onClick={() => toggle(f.t)} className={`relative shrink-0 overflow-hidden rounded-lg border-2 ${n >= 0 ? "border-pink-500" : "border-transparent opacity-70"}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- a frame made in the browser */}
                      <img src={f.thumb} alt="" className="h-28 w-auto max-w-40 object-cover" />
                      {n >= 0 && <span className="absolute right-1 top-1 grid h-5 min-w-5 place-items-center rounded-full bg-pink-500 px-1 text-[11px] font-bold text-white">{n + 1}</span>}
                      {n >= 0 && views.get(f.t) && views.get(f.t) !== "other" && <span className="absolute inset-x-0 bottom-0 bg-black/60 text-center text-[10px] font-bold text-white">{STILL_LABEL[views.get(f.t)!]}</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted">عنده {MAX_PHOTOS} صور، فيبقى عليها. تبي صور من الفيديو؟ شيل وحدة منها أول.</p>
            )}
          </div>
          <div className="space-y-1">
            <p className="text-xs font-bold">٢. القطعة اللي تنرسل مع التوليد</p>
            <div className="flex flex-wrap items-start gap-3">
              <video ref={player} src={preview} muted playsInline preload="auto" className="h-44 max-w-[45%] rounded-lg bg-black object-contain" onLoadedMetadata={() => show(start)} />
              <div className="min-w-32 flex-1 space-y-2">
                <div className="flex flex-wrap gap-1">
                  {LENGTHS.filter((n) => n <= source.seconds).map((n) => <button key={n} type="button" className={chip(n === seconds)} aria-pressed={n === seconds} disabled={!!busy || disabled} onClick={() => setSeconds(n)}>{n} ث</button>)}
                </div>
                {most > 0 && (
                  <label className="block text-xs font-bold">
                    من الثانية {start.toLocaleString("en")}
                    <input type="range" min={0} max={most} step={0.1} value={start} disabled={!!busy || disabled} className="w-full" onChange={(x) => { setFrom(Number(x.target.value)); show(Number(x.target.value)); }} />
                  </label>
                )}
                <p className="text-xs text-muted">ثوانيه تنحسب مع سعر الفيديو: الأقصر أرخص.</p>
                <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={clothes} disabled={!!busy || disabled} onChange={(x) => setClothes(x.target.checked)} /> خذ لبسه بعد</label>
                {source.audio && <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={sound} disabled={!!busy || disabled} onChange={(x) => setSound(x.target.checked)} /> خذ صوته بعد</label>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" disabled={!!busy || disabled || (room > 0 && photos === 0 && !picked.length)} onClick={() => void save()}>✅ {had ? "بدّل الفيديو" : "احفظ"}</button>
            <span className="text-xs font-bold text-muted">{AGREED}</span>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Before «ولّد»: whose video goes with these generations and what it adds, or why it does not, in one plain line each.
 * `plan`: the seconds of the plan video that goes with a generation. `gift`: the free film, or paid beside it. `price`: at
 * «سعر الدورة» when it is on.
 */
export function PersonLines({ state, clips, gens, drawn, resolution, takes = 1, gift, price }: { state: AnimeState; clips?: Record<string, ClipView>; gens: { s: AnimeScene; plan: number }[]; drawn: (key: string) => boolean; resolution: VideoResolution; takes?: number; gift?: "free" | "paid"; price?: CoursePriceView | null }) {
  if (!clips || !Object.keys(clips).length) return null;
  const all = gens.map(({ s, plan }) => ({ s, ...personVideosFor(state, s, clips, { plan, drawn, free: gift === "free" }) }));
  const go = all.filter((x) => x.go.length);
  const stay = [...new Set(all.flatMap((x) => x.stay.map((y) => y.text)))];
  if (!go.length && !stay.length) return null;
  const names = [...new Set(go.flatMap((x) => x.go.map((g) => `${g.e.name} (${g.seconds} ث)`)))];
  const usd = go.reduce((n, x) => n + personVideosUsd(x.s.model, resolution, x.seconds), 0) * takes;
  const made = go.length > 1 ? `${go.length} توليدات` : takes > 1 ? `${takes} محاولات` : "التوليد";
  return (
    <div className="space-y-1 text-xs font-bold leading-6" data-person-lines>
      {go.length > 0 && (
        <p>
          🎥 فيديو {names.join(" و")} ينرسل مع {made}، لشكله وحركته بس. يزيد السعر ≈ <Coined text={price?.state === "on" && price.pricing ? coinStr(courseHalalas(usd, price.pricing)) : credits(usd, "video")} />، {gift === "paid" ? "ومعه التوليد كله من رصيدك." : "وما يدخل في «لامحدود»."}
        </p>
      )}
      {stay.map((t) => <p key={t} className="text-muted">🎥 {t}</p>)}
    </div>
  );
}
