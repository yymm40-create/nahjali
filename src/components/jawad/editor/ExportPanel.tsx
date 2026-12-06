"use client";

import { useEffect, useRef, useState } from "react";
import { duration, flatten, formatTime, ratioOf, type Ratio, type Timeline } from "@/lib/editor/model";
import { api, postJson } from "@/lib/fetch";
import DockFrame from "./DockFrame";
import Icon from "../Icon";
import { desktop, desktopWritesPicked } from "./desktop";
import { canExport, download, exportVideo, ExportError, type ExportResult } from "./export";
import type { StreamTargetChunk } from "mediabunny";
import {
  exportName,
  exportPlan,
  fmtBytes,
  PLATFORM_IDS,
  PLATFORMS,
  platformCheck,
  platformOpts,
  QUALITY_AR,
  QUALITY_LIST,
  RES_AR,
  RES_HINT,
  RES_LIST,
  sourceFromTimeline,
  sourceLine,
  type ExportFps,
  type ExportQuality,
  type ExportRes,
  type PlatformId,
  type SourceInfo,
} from "@/lib/editor/export-plan";
import { measureSource } from "./source-info";
import { sendInParts } from "./parts";
import type { EditorAsset } from "./types";
import type { Player } from "./player";
import { toSRT } from "./captions";
import { captionTracks } from "@/lib/editor/caption-translate";
import { packProject, saveFile } from "./package";
import { track } from "@/lib/feature-track";

/** what to save: the whole video, the picture without sound, the sound alone, the subtitles, or the frame under the playhead */
type What = "video" | "alpha" | "mute" | "audio" | "srt" | "frame";
const WHATS: { id: What; icon: string; name: string; hint: string }[] = [
  { id: "video", icon: "🎬", name: "الفيديو مع الصوت", hint: "ملف MP4 كامل" },
  { id: "alpha", icon: "🪟", name: "فيديو بخلفية شفافة", hint: "ملف WebM يحفظ الأماكن الفاضية شفافة" },
  { id: "mute", icon: "🔇", name: "الفيديو بدون صوت", hint: "الصورة بروحها MP4" },
  { id: "audio", icon: "🎧", name: "الصوت بروحه", hint: "ملف M4A" },
  { id: "srt", icon: "💬", name: "الكابشن SRT", hint: "ملف الترجمة" },
  { id: "frame", icon: "🖼️", name: "الفريم صورة", hint: "PNG عند المؤشر" },
];

/** the longest video Topaz takes (src/lib/editor/upscale.ts UPSCALE_MAX_MS) */
const UPSCALE_EXPORT_MAX_MS = 5 * 60_000;

type Phase = { k: "idle" } | { k: "running"; p: number } | { k: "done"; r: ExportResult; saved: boolean | null; purgeAt: string | null; local?: boolean; file: string } | { k: "error"; m: string };

/** «صدّر»: 720p or 1080p, made in this browser; then the file downloads. */
export default function ExportPanel({
  dock,
  open,
  onClose,
  projectId,
  title,
  kind,
  tl,
  assets,
  flush,
  range,
  onRange,
  player,
  onExported,
  onUpscaleExport,
  onReshape,
  onShareReview,
  shareFirst = false,
}: {
  /** the editor's right column (a computer) */
  dock?: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  projectId: string;
  title: string;
  kind: string;
  tl: Timeline;
  assets: EditorAsset[];
  flush: () => Promise<void>;
  /** «منطقة التصدير» (In → Out), or none */
  range: { from: number; to: number } | null;
  onRange: (r: { from: number; to: number } | null) => void;
  player: Player | null;
  onExported: (purgeAt: string | null) => void;
  /** «رفع دقة الفيديو كامل»: the finished file goes up and is upscaled whole; the page saves the result when it is ready (none: not offered) */
  onUpscaleExport?: (file: File, target: "4k" | "1080p", name: string) => void;
  /** «مقاس جاهز للمنصة»: the project's shape changed to the platform's (the project settings' own «المقاس»; none: not offered) */
  onReshape?: (ratio: Ratio) => void;
  /** «صدّر وشارك للمراجعة»: the finished whole video goes up to the project's review link (none: not offered) */
  onShareReview?: (file: File) => void;
  /** opened from «تعليقات المراجعة»'s «صدّر وشارك»: the main button shares too */
  shareFirst?: boolean;
}) {
  const [res, setRes] = useState<ExportRes>(1080);
  const [quality, setQuality] = useState<ExportQuality>("high");
  const [fpsFrom, setFpsFrom] = useState<ExportFps>("project");
  // «مقاس جاهز للمنصة»: the platform last picked (shown as chosen while its settings are untouched)
  const [platform, setPlatform] = useState<PlatformId | null>(null);
  // the typed bitrate («مخصص»), kept while the person edits it
  const [mbps, setMbps] = useState(12);
  const [phase, setPhase] = useState<Phase>({ k: "idle" });
  const [what, setWhat] = useState<What>("video");
  // the whole project, or its In → Out part
  const [part, setPart] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  // «رفع دقة الفيديو كامل»: after the export, the whole file is upscaled by Topaz (not clip by clip)
  const [upTarget, setUpTarget] = useState<"4k" | "1080p" | null>(null);
  // «نفس المصدر»: the biggest video of the timeline — its size from the project's own files, its frame rate and
  // bitrate measured in the browser once (the first time a «نفس المصدر» choice is made)
  const [source, setSource] = useState<SourceInfo | null>(() => sourceFromTimeline(tl, assets));
  const measured = useRef(false);
  const wantSource = res === "source" || quality === "source" || fpsFrom === "source";
  // «احفظ المشروع في جهازي»: what it is doing, or what went wrong
  const [packing, setPacking] = useState<{ busy: boolean; text: string; bad?: boolean } | null>(null);
  const total0 = duration(tl);
  const use = part && range && range.to > range.from ? range : null;
  // the subtitles of one caption track (a translation is a file of its own), or all of them together
  const [srtTrack, setSrtTrack] = useState("");
  const capTracks = captionTracks(tl);
  const srtId = capTracks.some((t) => t.id === srtTrack) ? srtTrack : "";
  const srt = toSRT(tl, srtId || undefined, use);
  const pack = async () => {
    setPacking({ busy: true, text: "نجهّز المشروع…" });
    try {
      await flush();
      const r = await packProject({ title: title || "مونتاج", kind, tl, assets }, (text) => setPacking({ busy: true, text }));
      saveFile(r.blob, r.name);
      setPacking({ busy: false, text: `نزل «\u2068${r.name}\u2069» على جهازك. افتحه في أي جهاز من «افتح مشروع محفوظ».` });
    } catch (e) {
      setPacking({ busy: false, text: e instanceof Error ? e.message : "تعذّر حفظ المشروع.", bad: true });
    }
  };
  const abort = useRef<AbortController | null>(null);
  // «مكان الحفظ»: the file the export will be written to, picked before it starts (Chrome, Edge and the desktop program);
  // elsewhere it just downloads like before
  const [saveTo, setSaveTo] = useState<SaveHandle | null>(null);
  const [freeBytes, setFreeBytes] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (!open) return;
    // the last export's file in the browser's storage (already saved from there) stops taking room on the disk
    void clearTemp().catch(() => {});
    let off = false;
    const d = desktop();
    void (d?.diskFree ? d.diskFree() : Promise.resolve(null)).then((b) => !off && setFreeBytes(typeof b === "number" ? b : null)).catch(() => !off && setFreeBytes(null));
    return () => {
      off = true;
    };
  }, [open]);
  const total = use ? use.to - use.from : total0;
  const plan = exportPlan(tl, { res, quality, fps: fpsFrom }, source, total);
  const estBytes = what === "audio" ? Math.round((plan.audioBitrate * total) / 8000) : what === "mute" ? Math.round((plan.bitrate * total) / 8000) : plan.bytes;
  const pickPlatform = (id: PlatformId) => {
    const o = platformOpts(id, tl);
    setPlatform(id);
    setRes(o.res);
    setQuality(o.quality);
    if (typeof o.quality === "object") setMbps(o.quality.mbps);
    setFpsFrom(o.fps);
    track("editor.export_preset");
  };
  const platformOn = (() => {
    if (!platform) return null;
    const o = platformOpts(platform, tl);
    return o.res === res && o.fps === fpsFrom && typeof quality === "object" && typeof o.quality === "object" && quality.mbps === o.quality.mbps ? platform : null;
  })();
  const fits = platformOn ? platformCheck(platformOn, tl, total) : null;
  const stem = exportName(title, plan).replace(/\.mp4$/i, "") + (use ? `-${formatTime(use.from).replace(/[:.]/g, "-")}_${formatTime(use.to).replace(/[:.]/g, "-")}` : "");
  const name = `${stem}.${what === "audio" ? "m4a" : what === "alpha" ? "webm" : "mp4"}`;
  const picture = what === "video" || what === "mute" || what === "alpha";
  // whole-video upscale: only for the video with sound, made by the site (not the desktop program's local files), up to 5 minutes, and when it isn't 4K already
  const longSide = Math.max(plan.width, plan.height);
  const upWhy = !onUpscaleExport ? null : desktop() ? "برنامج حيدرا ماكس على الكمبيوتر يحفظ الملفات عندك بس، وما تروح لخادم رفع الدقة؛ استخدم المتصفح." : total > UPSCALE_EXPORT_MAX_MS ? "رفع الدقة لفيديو حتى ٥ دقائق؛ حدّد منطقة أقصر (In و Out)." : longSide >= 3800 ? "التصدير الحين 4K أصلًا؛ اختر دقة أقل (مثل 1080p) وارفعها بعدين." : null;
  const upOn = !!onUpscaleExport && what === "video" && !upWhy && upTarget !== null && (upTarget === "4k" || longSide < 1800);
  // the file's own frame rate and bitrate, read from the file itself (only when «نفس المصدر» is wanted)
  const matchSource = async () => {
    if (measured.current) return;
    measured.current = true;
    const base = sourceFromTimeline(tl, assets);
    if (!base) return;
    const file = assets.find((a) => a.kind === "video" && a.width === base.width && a.height === base.height && a.status === "ready" && a.url);
    const more = file?.url ? await measureSource(file.url).catch(() => null) : null;
    setSource(more ? { ...base, fps: more.fps ?? base.fps, mbps: more.mbps ?? base.mbps } : base);
  };

  // the instant ones: the subtitles and the frame (no encoding)
  const quick = async () => {
    setNote(null);
    if (what === "srt") {
      if (!srt) return setNote("ما فيه كابشن في " + (use ? "هذي المنطقة." : "المشروع."));
      const lang = srtId ? capTracks.find((t) => t.id === srtId)?.name.replace(/[\\/:*?"<>|]+/g, "-") : null;
      saveFile(new Blob([srt], { type: "application/x-subrip" }), `${stem}${lang ? ` ${lang}` : ""}.srt`);
      track("editor.export.srt");
      return setNote("نزل ملف الكابشن ✓");
    }
    if (!player) return setNote("المعاينة ما جهزت بعد؛ جرّب بعد ثانية.");
    if (player.playing) player.toggle();
    const blob = await player.frameBlob();
    if (!blob) return setNote("ما قدرت أحفظ هذا الفريم. جرّب مرة ثانية.");
    saveFile(blob, `${stem.replace(/-[\d-]+_[\d-]+$/, "")}-${formatTime(player.ms).replace(/[:.]/g, "-")}.png`);
    track("editor.export.frame");
    setNote("نزل الفريم صورة ✓");
  };

  // «صدّر وشارك للمراجعة»: this export goes to the review link when it is done
  const shareAfter = useRef(false);
  const start = async () => {
    if (what === "srt" || what === "frame") return quick();
    if (!canExport()) {
      setPhase({ k: "error", m: "متصفحك ما يدعم التصدير. استخدم Chrome أو Edge (أو Safari حديث)." });
      return;
    }
    // the room on the disk first: a file bigger than what is left would fail at the very end
    if (freeBytes != null && estBytes > freeBytes * 0.95 && !window.confirm(`الملف تقريبًا ${fmtBytes(estBytes)} والمساحة الفاضية في جهازك ${fmtBytes(freeBytes)} بس: ممكن ما يكفي. تكمل التصدير؟`)) return;
    // where it goes: picked now (before the long wait), unless it was picked already
    let target = canPickPlace() ? saveTo : null;
    if (!target && canPickPlace()) {
      target = await pickPlace(name);
      if (!target) return;
      setSaveTo(target);
    }
    const ac = new AbortController();
    abort.current = ac;
    setPhase({ k: "running", p: 0 });
    try {
      await flush();
      let last = 0;
      // Where the file is written as it is made, never held whole in memory: the picked place; if that can't be written
      // (or there is none), a file in the browser's own storage on the disk, saved from there when it is done. Only a
      // browser with neither (Safari, Firefox) still builds it in memory.
      let placed = !!target;
      const sink = async () => {
        if (placed && target) {
          try {
            return await openFile(target);
          } catch {
            placed = false;
          }
        }
        return (await tempFile(name).catch(() => null)) ?? undefined;
      };
      const run = async (list: { id: string; kind: EditorAsset["kind"]; url: string | null; status: string; hasAudio: boolean }[]) =>
        exportVideo(
          flatten(tl),
          list.map((a) => ({ id: a.id, kind: a.kind, url: a.status === "ready" ? a.url : null, hasAudio: a.hasAudio })),
          plan,
          (p) => {
            if (p - last >= 0.005 || p === 1) {
              last = p;
              setPhase({ k: "running", p });
            }
          },
          ac.signal,
          { range: use, audioOnly: what === "audio", mute: what === "mute", transparent: what === "alpha", toFile: await sink() },
        );
      // The links to the files live a few hours: a long session (or a file moved between sequences) can leave one dead,
      // and the browser then says only «Failed to fetch». The links are renewed first, and once more if it still fails.
      // (in the desktop program too: its own files keep their haidara-media:// link from the server, and the files that live
      // online — made by the AI, or uploaded from the site — get fresh links like anywhere else)
      const fresh = async () => (await api<{ assets: EditorAsset[] }>(`/api/jawad/editor/projects/${projectId}`)).assets;
      // a file that couldn't be read (only those words: any other error is shown as it is, so it can be fixed)
      const unreadable = (e: unknown) => e instanceof Error && /failed to fetch|networkerror|load failed|network error|ERR_|fetch.*(fail|abort)/i.test(e.message);
      let r: ExportResult;
      try {
        r = await run(await fresh().catch(() => assets));
      } catch (e) {
        if (!unreadable(e)) throw e;
        last = 0;
        setPhase({ k: "running", p: 0 });
        try {
          r = await run(await fresh());
        } catch (e2) {
          if (unreadable(e2)) {
            const local = desktop() ? " إذا الملف من جهازك، تأكد إنه باقي في مكانه وما انتقل أو انحذف." : "";
            throw new ExportError(`المتصفح ما قدر يقرأ أحد ملفات المشروع (الاتصال انقطع أو الملف ما عاد يُفتح).${local} حدّث الصفحة (F5) وجرّب التصدير مرة ثانية؛ وإذا تكرر، شغّل بلاغ 🐞 وأرسله. (${(e2 as Error).message.slice(0, 120)})`);
          }
          throw e2;
        }
      }
      // (with a picked place the file is already written there, as it was made)
      if (!placed) {
        if (target) setSaveTo(null);
        download(r.blob, name);
      }
      track(`editor.export.${what}`);
      if (shareAfter.current && onShareReview && what === "video" && !use) onShareReview(new File([r.blob], name, { type: "video/mp4" }));
      shareAfter.current = false;
      // «رفع دقة الفيديو كامل»: the same file goes up and is upscaled whole; the 4K file downloads by itself when it is ready
      if (upOn && upTarget && onUpscaleExport) onUpscaleExport(new File([r.blob], name, { type: "video/mp4" }), upTarget, `${stem}-${upTarget === "4k" ? "4K" : "1080p"}.mp4`);
      // only the whole video keeps a copy with the project; a part, a muted picture or the sound alone is just saved
      if (what !== "video" || use) {
        setPhase({ k: "done", r, saved: false, purgeAt: null, local: true, file: name });
        return;
      }
      setPhase({ k: "done", r, saved: null, purgeAt: null, file: name });
      // a copy with the project; if it can't be stored → just not kept
      let saved = false;
      // (the desktop program keeps everything on the computer: no copy goes up)
      if (!desktop()) {
        try {
          const s = await postJson<{ signedUrl?: string; multipart?: { uploadId: string; partSize: number } }>(`/api/jawad/editor/projects/${projectId}`, { action: "export_sign", bytes: r.blob.size });
          if (s.multipart) {
            // a long video: in parts, like large uploads
            await sendInParts(projectId, { id: "export", ...s.multipart }, r.blob, () => {});
            saved = true;
          } else {
            const put = await fetch(s.signedUrl!, { method: "PUT", headers: { "content-type": "video/mp4" }, body: r.blob });
            saved = put.ok;
          }
        } catch {
          saved = false;
        }
      }
      const m = await postJson<{ purgeAt: string | null }>(`/api/jawad/editor/projects/${projectId}`, { action: "exported", saved });
      setPhase({ k: "done", r, saved, purgeAt: m.purgeAt, file: name });
      onExported(m.purgeAt);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") setPhase({ k: "idle" });
      else setPhase({ k: "error", m: err instanceof ExportError ? err.message : `تعذّر التصدير: ${err instanceof Error ? err.message : "خطأ غير متوقع"}` });
    } finally {
      abort.current = null;
    }
  };

  // a finished export is shown only until the window is closed: the next time it opens it is a NEW export (the old one's
  // «نزّله مرة ثانية» used to stay there and hand back the old file even after the project was edited)
  const close = () => {
    if (phase.k === "running") return;
    setPhase({ k: "idle" });
    onClose();
  };
  // (also when the parent closes it without going through «close»: the state is reset as the window opens again)
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && (phase.k === "done" || phase.k === "error")) setPhase({ k: "idle" });
    if (open) setSaveTo(null);
  }

  return (
    <DockFrame dock={dock} open={open} onClose={close} title="تصدير الفيديو">
      <div className="space-y-4 p-4">
        {phase.k === "idle" || phase.k === "error" ? (
          <>
            <div className="space-y-1.5">
              <span className="jw-label">وش تبي تحفظ؟</span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" role="radiogroup" aria-label="نوع الملف">
                {WHATS.map((w) => (
                  <button key={w.id} type="button" role="radio" aria-checked={what === w.id} className={`rounded-lg border px-2 py-2 text-start text-xs ${what === w.id ? "border-jw-accent bg-jw-accent/10" : "border-jw-line hover:border-jw-line-strong"}`} onClick={() => { setWhat(w.id); setNote(null); }}>
                    <b className="block">{w.icon} {w.name}</b>
                    <span className="block text-[10px] leading-4 text-jw-muted">{w.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            {what !== "frame" && (
              <div className="space-y-1.5 rounded-xl border border-jw-line p-2.5">
                <span className="jw-label">منطقة التصدير</span>
                <div className="jw-seg" role="radiogroup" aria-label="منطقة التصدير">
                  <button type="button" role="radio" aria-checked={!use} onClick={() => setPart(false)}>المشروع كله</button>
                  <button type="button" role="radio" aria-checked={!!use} disabled={!range} onClick={() => setPart(true)} title={range ? "" : "حدّد In و Out أول (زر I و O في التايملاين، أو من هنا)"}>
                    الجزء المحدد{range ? ` (${formatTime(range.from)} ← ${formatTime(range.to)})` : ""}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button type="button" className="jw-chip !px-2.5 !py-1 !text-xs" onClick={() => { const m = Math.round(player?.ms ?? 0); onRange({ from: m, to: range && range.to > m ? range.to : total0 }); setPart(true); }}>
                    📍 In عند المؤشر
                  </button>
                  <button type="button" className="jw-chip !px-2.5 !py-1 !text-xs" onClick={() => { const m = Math.round(player?.ms ?? 0); onRange({ from: range && range.from < m ? range.from : 0, to: m }); setPart(true); }}>
                    📍 Out عند المؤشر
                  </button>
                  {range && (
                    <button type="button" className="jw-chip !px-2.5 !py-1 !text-xs" onClick={() => onRange(null)}>
                      ✕ شيل المنطقة
                    </button>
                  )}
                  <span className="text-jw-faint">اختصار: I و O (وAlt+X يشيلها)</span>
                </div>
              </div>
            )}

            {what === "frame" && <p className="rounded-lg bg-jw-surface-2 p-2.5 text-xs leading-6">يحفظ الصورة اللي واقف عليها المؤشر الحين <b dir="ltr">({formatTime(player?.ms ?? 0)})</b> بجودة المشروع الكاملة وبتدريجها، PNG.</p>}
            {what === "srt" && capTracks.length > 1 && (
              <select className="jw-select w-full text-sm" value={srtId} onChange={(e) => setSrtTrack(e.target.value)} aria-label="أي مسار كابشن">
                <option value="">كل مسارات الكابشن مع بعض</option>
                {capTracks.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            )}
            {what === "srt" && <p className="rounded-lg bg-jw-surface-2 p-2.5 text-xs leading-6">{srt ? `ملف ترجمة جاهز${use ? " للمنطقة المحددة (يبدأ من الصفر)" : ""}.` : "ما فيه كابشن للحين؛ سوّه من «الكابشن» أول."}</p>}
            {what === "alpha" && <p className="rounded-lg bg-jw-surface-2 p-2.5 text-xs leading-6">يحفظ الأماكن الفاضية في التايملاين شفافة (ملف WebM بصوته)، عشان تركّبه فوق أي خلفية في برنامج ثاني. الـMP4 ما يقدر يكون شفاف، فيطلع له خلفية سودا. ما يشتغل إلا في Chrome أو Edge على الكمبيوتر.</p>}
            {what === "audio" && <p className="rounded-lg bg-jw-surface-2 p-2.5 text-xs leading-6">الصوت المدموج كله (الكلام والموسيقى والمؤثرات بنفس المستويات) في ملف M4A، مدته <span dir="ltr">{formatTime(total)}</span>.</p>}

            {picture && (<>
            <div className="space-y-1.5">
              <span className="jw-label">مقاس جاهز للمنصة</span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" role="radiogroup" aria-label="مقاس جاهز للمنصة">
                {PLATFORM_IDS.map((id) => {
                  const p = PLATFORMS[id];
                  return (
                    <button key={id} type="button" role="radio" aria-checked={platformOn === id} className={`rounded-lg border px-2 py-1.5 text-start text-xs ${platformOn === id ? "border-jw-accent bg-jw-accent/10" : "border-jw-line hover:border-jw-line-strong"}`} onClick={() => pickPlatform(id)}>
                      <b className="block">{p.icon} {p.label}</b>
                      <span className="block text-[10px] leading-4 text-jw-muted" dir="ltr">{p.ratios[0]} · {p.res}p · {p.fps === "project" ? Math.round(tl.fps) : p.fps}fps</span>
                    </button>
                  );
                })}
              </div>
              {fits?.reshape && (
                <div className="space-y-1.5 rounded-lg bg-jw-warn/10 p-2 text-xs leading-5 text-jw-warn">
                  <p>
                    {PLATFORMS[platformOn!].label} يبي مقاس <b dir="ltr">{fits.reshape}</b> ومشروعك <b dir="ltr">{ratioOf(tl)}</b>. ما نقص شي من نفسنا: الملف يطلع بمقاس مشروعك، والمنصة تحط له حواف أو تقصّه هي.
                  </p>
                  {onReshape && (
                    <button type="button" className="jw-chip !px-2.5 !py-1 !text-xs" onClick={() => onReshape(fits.reshape!)}>
                      ⤢ حوّل مقاس المشروع إلى <span dir="ltr">{fits.reshape}</span> (من «المقاس» في إعدادات المشروع)
                    </button>
                  )}
                </div>
              )}
              {fits?.tooLong && (
                <p className="rounded-lg bg-jw-warn/10 p-2 text-xs leading-5 text-jw-warn">
                  <Icon name="alert" size={13} className="inline" /> المدة <span dir="ltr">{formatTime(total)}</span>: {fits.tooLong}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="jw-label">الدقة</span>
              <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="الدقة">
                {RES_LIST.map((r) => (
                  <button
                    key={String(r)}
                    type="button"
                    role="radio"
                    aria-checked={res === r}
                    title={RES_HINT[String(r)]}
                    className={`rounded-lg border px-2 py-1.5 text-start text-xs ${res === r ? "border-jw-accent bg-jw-accent/10" : "border-jw-line hover:border-jw-line-strong"}`}
                    onClick={() => {
                      setRes(r);
                      if (r === "source") void matchSource();
                    }}
                  >
                    <b className="block">{RES_AR[String(r)]}</b>
                    <span className="block text-[10px] leading-4 text-jw-muted">{RES_HINT[String(r)]}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="jw-label">جودة الصورة (البت ريت)</span>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="جودة الصورة">
                {QUALITY_LIST.map((q) => (
                  <button
                    key={q}
                    type="button"
                    role="radio"
                    aria-checked={quality === q}
                    className={`jw-chip !px-2.5 !py-1 !text-xs ${quality === q ? "!border-jw-accent !bg-jw-accent/15" : ""}`}
                    onClick={() => {
                      setQuality(q);
                      if (q === "source") void matchSource();
                    }}
                  >
                    {QUALITY_AR[q]}
                  </button>
                ))}
                <button
                  type="button"
                  role="radio"
                  aria-checked={typeof quality === "object"}
                  className={`jw-chip !px-2.5 !py-1 !text-xs ${typeof quality === "object" ? "!border-jw-accent !bg-jw-accent/15" : ""}`}
                  onClick={() => setQuality({ mbps })}
                >
                  مخصص
                </button>
              </div>
              {typeof quality === "object" && (
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="number"
                    min={1}
                    max={200}
                    step={1}
                    className="jw-input !min-h-8 w-20 text-xs"
                    value={mbps}
                    onChange={(e) => {
                      const v = Math.min(200, Math.max(1, Number(e.target.value) || 1));
                      setMbps(v);
                      setQuality({ mbps: v });
                    }}
                    aria-label="البت ريت بالميجابت في الثانية"
                  />
                  <span className="text-jw-muted">ميجابت/ثانية — أعلى رقم = جودة أعلى وملف أكبر</span>
                </label>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="jw-label">الفريم ريت</span>
              <div className="jw-seg" role="radiogroup" aria-label="الفريم ريت">
                <button type="button" role="radio" aria-checked={fpsFrom === "project"} onClick={() => setFpsFrom("project")}>
                  مثل المشروع ({Math.round(tl.fps)})
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={fpsFrom === "source"}
                  onClick={() => {
                    setFpsFrom("source");
                    void matchSource();
                  }}
                >
                  نفس المصدر{source?.fps ? ` (${Math.round(source.fps)})` : ""}
                </button>
                {typeof fpsFrom === "number" && (
                  <button type="button" role="radio" aria-checked>
                    {fpsFrom} (للمنصة)
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              className="w-full rounded-xl border border-jw-accent/50 bg-jw-accent/5 p-2 text-start text-xs leading-5"
              onClick={() => {
                setRes("source");
                setQuality("source");
                setFpsFrom("source");
                void matchSource();
              }}
            >
              <b className="text-jw-accent">🎯 المدخل = المخرج</b>
              <span className="block text-jw-muted">ضغطة واحدة: نفس دقة المقطع الأصلي وفريم ريته وبت ريته — بلا تصغير ولا نزول جودة.</span>
            </button>

            {what === "video" && onUpscaleExport && (
              <div className="space-y-1.5 rounded-xl border border-jw-line p-2.5">
                <span className="jw-label">⬆️ رفع الدقة للفيديو كامل (Topaz)</span>
                {upWhy ? (
                  <p className="text-[11px] leading-5 text-jw-muted">{upWhy}</p>
                ) : (
                  <>
                    <div className="jw-seg" role="radiogroup" aria-label="رفع الدقة للفيديو كامل">
                      <button type="button" role="radio" aria-checked={upTarget === null} onClick={() => setUpTarget(null)}>بدون</button>
                      <button type="button" role="radio" aria-checked={upTarget === "4k"} onClick={() => setUpTarget("4k")}>إلى 4K</button>
                      {longSide < 1800 && (
                        <button type="button" role="radio" aria-checked={upTarget === "1080p"} onClick={() => setUpTarget("1080p")}>إلى 1080p</button>
                      )}
                    </div>
                    <p className="text-[11px] leading-5 text-jw-muted">
                      {upTarget ? "بعد التصدير يطلع الفيديو كله (مو مقطع مقطع) لرفع الدقة، وتنزل لك النسخة المرفوعة لحالها لما تخلص (دقايق على حسب الطول). خلّ الصفحة مفتوحة؛ وإذا سكرتها ترجع تكمل لما تفتح المشروع." : "اختر الدقة وصدّر: الفيديو كامل يرتفع مرة وحدة بدل ما ترفع كل مقطع بروحه."}
                    </p>
                  </>
                )}
              </div>
            )}
            <p className="rounded-lg bg-jw-surface-2 p-2.5 text-sm leading-6">
              الملف الطالع: <b className="text-jw-ink" dir="ltr">{plan.width}×{plan.height}</b> · <b className="text-jw-ink" dir="ltr">{plan.fps} ف/ث</b> · <b className="text-jw-ink" dir="ltr">{plan.mbps} ميجابت/ث</b> · MP4
              <span className="block text-xs text-jw-muted">
                المدة <span dir="ltr">{formatTime(total)}</span> · الحجم تقريبًا <span dir="ltr">{fmtBytes(plan.bytes)}</span>
              </span>
              <span className="block text-xs text-jw-faint">المصدر: {sourceLine(source)}</span>
            </p>
            {picture || what === "audio" ? (
              <div className="space-y-1.5 rounded-lg border border-jw-line p-2.5 text-xs leading-5">
                <p>
                  الحجم المتوقع: <b className="text-jw-ink" dir="ltr">{fmtBytes(estBytes)}</b>
                  {freeBytes == null ? (
                    <span className="block text-jw-faint">{freeBytes === undefined ? "أشيك على مساحة جهازك…" : "المتصفح ما يكشف مساحة جهازك؛ في برنامج الجواد على الكمبيوتر (آخر نسخة) تطلع لك هنا."}</span>
                  ) : (
                    <span className={`block ${estBytes > freeBytes * 0.95 ? "text-jw-danger" : "text-jw-ok"}`}>
                      المساحة الفاضية في جهازك: <b dir="ltr">{fmtBytes(freeBytes)}</b> {estBytes > freeBytes * 0.95 ? "⚠️ ما تكفي، فضّ مساحة قبل التصدير" : "✓ تكفي"}
                    </span>
                  )}
                </p>
                {canPickPlace() ? (
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-jw-muted">
                      📁 مكان الحفظ: {saveTo ? <b className="text-jw-ink" dir="auto">{saveTo.name}</b> : "تختاره قبل ما يبدأ التصدير"}
                    </span>
                    <button
                      type="button"
                      className="jw-btn !min-h-7 !px-2.5 text-xs"
                      onClick={async () => {
                        const h = await pickPlace(name);
                        if (h) setSaveTo(h);
                      }}
                    >
                      {saveTo ? "غيّر المكان" : "اختر المكان"}
                    </button>
                  </div>
                ) : (
                  <p className="text-jw-faint">
                    {desktop() ? "📁 يسألك وين تحفظ الملف لما يخلص التصدير. (من نسخة البرنامج 1.2.5 تختار المكان قبل ما يبدأ)" : "📁 متصفحك ما يسمح تختار المكان: الملف ينزل في مجلد التنزيلات."}
                  </p>
                )}
              </div>
            ) : null}
            {tl.tracks.some((t) => t.solo || t.off) && (
              <p className="rounded-lg bg-jw-warn/10 p-2 text-xs leading-5 text-jw-warn">
                فيه مسارات عليها S (سولو) أو H (مطفّية): التصدير يطلع مثل ما تشوفه وتسمعه الحين. شيلها من رؤوس المسارات إذا تبي الكل.
              </p>
            )}
            {plan.noSource && wantSource && <p className="rounded-lg bg-jw-warn/10 p-2 text-xs text-jw-warn">ما فيه مقطع فيديو في التايملاين أطابق مقاسه، فاستخدمت مقاس المشروع.</p>}
            {plan.heavy && (
              <p className="rounded-lg bg-jw-warn/10 p-2 text-xs text-jw-warn">
                <Icon name="alert" size={13} className="inline" /> هذا التصدير ثقيل (دقة عالية أو مشروع طويل): يصير على جهازك ويأخذ وقتًا ويحتاج ذاكرة. لو جهازك ضعيف اختر دقة أقل، وخلّ الصفحة مفتوحة.
              </p>
            )}
            </>)}
            <p className="text-xs text-jw-faint">التصدير يصير داخل متصفحك (بدون انتظار سيرفر). خلّ الصفحة مفتوحة حتى يخلص.</p>
            {phase.k === "error" && <p className="error-box text-sm">{phase.m}</p>}
            <button type="button" className="jw-btn jw-btn-primary w-full" disabled={!total0} onClick={() => { shareAfter.current = shareFirst && what === "video" && !use; void start(); }}>
              <Icon name="download" size={16} /> {what === "srt" ? "نزّل الكابشن" : what === "frame" ? "نزّل الفريم" : what === "audio" ? "صدّر الصوت" : what === "mute" ? "صدّر بدون صوت" : upOn ? "صدّر وارفع الدقة" : "صدّر الحين"}
            </button>
            {shareFirst && onShareReview && what === "video" && !use && <p className="text-xs text-jw-muted">💬 بعد التصدير ينرفع الفيديو لرابط المراجعة كنسخة جديدة.</p>}
            {onShareReview && what === "video" && !use && !shareFirst && (
              <button type="button" className="jw-btn w-full" disabled={!total0} onClick={() => { shareAfter.current = true; void start(); }} title="بعد التصدير ينرفع الفيديو لرابط المراجعة (نسخة جديدة على نفس الرابط)">
                💬 صدّر وشارك للمراجعة
              </button>
            )}
            {note && <p className="text-xs text-jw-ok" aria-live="polite">{note}</p>}
            <div className="space-y-2 rounded-xl border border-jw-line p-3">
              <p className="text-sm font-bold">💾 المشروع نفسه في جهازك</p>
              <p className="text-xs leading-5 text-jw-muted">ملف واحد فيه التايملاين وكل الفيديوهات والأصوات والصور والكابشن: تحتفظ فيه، تفتحه في جهاز ثاني، أو تاخذ ملفاته لبرنامج ثاني.</p>
              <button type="button" className="jw-btn w-full" disabled={packing?.busy} onClick={pack}>
                {packing?.busy ? <span className="jw-spinner" /> : <Icon name="download" size={16} />} {packing?.busy ? packing.text : "احفظ المشروع في جهازي"}
              </button>
              {packing && !packing.busy && <p className={`text-xs ${packing.bad ? "text-jw-danger" : "text-jw-ok"}`}>{packing.text}</p>}
            </div>
          </>
        ) : phase.k === "running" ? (
          <div className="space-y-3">
            <p className="text-sm">نصدّر الفيديو… {Math.round(phase.p * 100)}٪</p>
            <div className="h-2 overflow-hidden rounded-full bg-jw-surface-3">
              <div className="h-full bg-jw-accent transition-[width]" style={{ width: `${Math.max(2, phase.p * 100)}%` }} />
            </div>
            <p className="text-xs text-jw-faint">لا تسكّر الصفحة ولا تبدّل التبويب لين يخلص.</p>
            <button type="button" className="jw-btn w-full" onClick={() => abort.current?.abort()}>
              إلغاء
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-jw-ok">
              <Icon name="check" size={16} className="inline" /> خلص! {saveTo ? <>انحفظ الملف «<span dir="auto">{saveTo.name}</span>» في المكان اللي اخترته.</> : "نزل الملف على جهازك."}
            </p>
            {phase.r.lostSound && <p className="text-xs text-jw-warn">متصفحك ما يقدر يحفظ الصوت في الملف، فطلع بدون صوت. صدّره من Chrome على الكمبيوتر.</p>}
            <button type="button" className="jw-btn w-full" onClick={() => download(phase.r.blob, phase.file)}>
              <Icon name="download" size={16} /> نزّله مرة ثانية
            </button>
            {onShareReview && what === "video" && !use && (
              <button type="button" className="jw-btn w-full" onClick={() => onShareReview(new File([phase.r.blob], phase.file, { type: "video/mp4" }))} title="يرفع هذا الفيديو لرابط المراجعة">
                💬 شارك للمراجعة
              </button>
            )}
            <button type="button" className="jw-btn jw-btn-quiet w-full" onClick={() => { setPhase({ k: "idle" }); onClose(); }}>
              رجوع للمونتاج
            </button>
          </div>
        )}
      </div>
    </DockFrame>
  );
}

// «مكان الحفظ»: the browser's own «حفظ باسم» window (File System Access), where it exists
type SaveHandle = { name: string; createWritable: () => Promise<WritableStream<StreamTargetChunk>>; getFile: () => Promise<File> };
type SavePicker = (o: { suggestedName: string; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<SaveHandle>;
const picker = (): SavePicker | null => (typeof window !== "undefined" && typeof (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker === "function" ? (window as unknown as { showSaveFilePicker: SavePicker }).showSaveFilePicker : null);
function canPickPlace() {
  return !!picker() && desktopWritesPicked();
}
async function pickPlace(name: string): Promise<SaveHandle | null> {
  const ext = name.split(".").pop()?.toLowerCase() ?? "mp4";
  const mime = ext === "m4a" ? "audio/mp4" : ext === "webm" ? "video/webm" : "video/mp4";
  try {
    return await picker()!({ suggestedName: name, types: [{ description: ext.toUpperCase(), accept: { [mime]: [`.${ext}`] } }] });
  } catch {
    // closed without choosing
    return null;
  }
}
/**
 * A file in the browser's own storage (on the disk, not in memory) the export is written into when no picked place can
 * take it; the finished file is then saved from there. The last export's leftover is removed first.
 */
async function clearTemp() {
  const root = await navigator.storage.getDirectory();
  const old: string[] = [];
  for await (const n of (root as unknown as { keys: () => AsyncIterable<string> }).keys()) if (n.startsWith("export-")) old.push(n);
  for (const n of old) await root.removeEntry(n).catch(() => {});
  return root;
}
async function tempFile(name: string) {
  const root = await clearTemp();
  const h = await root.getFileHandle(`export-${Date.now()}-${name}`, { create: true });
  const writable = await (h as unknown as SaveHandle).createWritable();
  return { writable, read: () => h.getFile() };
}
/** the picked file, opened for writing piece by piece (an export run writes it as it is made; each run starts it anew) */
async function openFile(h: SaveHandle) {
  return { writable: await h.createWritable(), read: () => h.getFile() };
}
