"use client";

// «مقطع جديد» — any member of the community (and the owner) adds a clip or a lecture, in four steps kept in the link (?step=…):
//   1. the source: a YouTube link (its title and channel from YouTube's oEmbed, through our server; its length from the
//      player itself, in the person's browser) or a video file (its length from the file; it starts going up at once)
//   2. short or long, and an optional stretch (from … to …)
//   3. the parts: the automatic split (each part inside the kind's limit), with the cuts the owner may move
//   4. the words: title, speaker, topic, about, «أهم اللحظات» — then «انشر»
// The server checks everything again (a member: 10 a day, a file up to 500 MB; the owner: no limit, 4 GB). A file that
// is never published is stopped and deleted on leaving. Only the owner may add a clip hidden.

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mahdiFetch } from "@/lib/mahdi/client/fetch";
import { dropTubeUpload, readVideoFile, uploadTubeCover, uploadTubeFile, type TubeUploadRef } from "@/lib/mahdi/client/tube-upload";
import { pointsByPart } from "@/lib/mahdi/tube/clean";
import { ADD_STEPS, addHref, resolveAddStep, TUBE, watchHref, type AddStep } from "@/lib/mahdi/tube/links";
import { checkParts, fmtClock, parseClock, partsNeeded, partsLabel, partTitle, splitParts, TUBE_MAX } from "@/lib/mahdi/tube/split";
import { maxBytesFor, maxBytesLabel, TUBE_OPEN } from "@/lib/mahdi/tube/open";
import { TUBE_LIMITS, tubeFileType, type TubeKind } from "@/lib/mahdi/tube/types";
import { thumbOf } from "@/lib/mahdi/tube/youtube";
import Icon from "../Icon";
import PageHead from "../social/PageHead";
import { Empty, ErrorState, Skeleton } from "../social/States";
import PointsEditor, { pointsOf, type PointDraft } from "./PointsEditor";
import TubePlayer from "./TubePlayer";
import { useTube } from "./TubeProvider";

type Source =
  | { kind: "youtube"; id: string; start: number; title: string; author: string }
  | { kind: "file"; file: File; url: string; cover: Blob | null };

interface CutDraft {
  start: string;
  end: string;
}

type Upload = { state: "idle" } | { state: "up"; ratio: number } | { state: "done"; path: string } | { state: "failed"; error: string };

const STEP_NAMES: Record<AddStep, string> = { source: "المصدر", kind: "النوع", parts: "الأجزاء", info: "المعلومات" };

const draftsOfSpans = (spans: { startSec: number; endSec: number }[]): CutDraft[] => spans.map((s) => ({ start: fmtClock(s.startSec), end: fmtClock(s.endSec) }));

function Steps({ step }: { step: AddStep }) {
  const k = ADD_STEPS.indexOf(step);
  return (
    <div className="space-y-1">
      <div className="tube-steps" aria-hidden="true">
        {ADD_STEPS.map((s, i) => (
          <span key={s} data-on={i <= k ? "" : undefined} />
        ))}
      </div>
      <p className="m-hint">
        الخطوة {k + 1} من {ADD_STEPS.length}: {STEP_NAMES[step]}
      </p>
    </div>
  );
}

function Add({ admin }: { admin: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const { reload } = useTube();

  const [source, setSource] = useState<Source | null>(null);
  const [mode, setMode] = useState<"youtube" | "file">("youtube");
  const [link, setLink] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [duration, setDuration] = useState(0);
  const [typedLength, setTypedLength] = useState("");

  const [kind, setKind] = useState<TubeKind>("long");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [cuts, setCuts] = useState<CutDraft[]>([]);

  const [title, setTitle] = useState("");
  const [speaker, setSpeaker] = useState("");
  const [topic, setTopic] = useState("");
  const [about, setAbout] = useState("");
  const [points, setPoints] = useState<PointDraft[]>([]);
  const [published, setPublished] = useState(true);
  const [busy, setBusy] = useState(false);

  // the file's upload: it starts as soon as the file is picked, and is stopped and deleted if never published
  const [upload, setUpload] = useState<Upload>({ state: "idle" });
  const ref = useRef<TubeUploadRef | null>(null);
  const cover = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const done = useRef(false);
  const waiters = useRef<((path: string | null) => void)[]>([]);

  const drop = useCallback(() => {
    abort.current?.abort();
    if (ref.current && !done.current) dropTubeUpload(ref.current, cover.current);
    ref.current = null;
    cover.current = null;
  }, []);
  useEffect(() => {
    window.addEventListener("pagehide", drop);
    return () => {
      window.removeEventListener("pagehide", drop);
      drop();
    };
  }, [drop]);
  // the object link of a picked file lives as long as it is picked
  useEffect(() => {
    const url = source?.kind === "file" ? source.url : null;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [source]);

  const step = resolveAddStep(params.get("step"), { source: Boolean(source) && duration > 0, parts: cuts.length > 0 });
  const go = (s: AddStep) => {
    setError("");
    router.push(addHref(s), { scroll: true });
  };

  // ———— step 1 ————
  async function readLink() {
    setReading(true);
    setError("");
    try {
      const r = await mahdiFetch<{ id: string; start: number; title: string; author: string }>(`/api/mahdi/tube/meta?url=${encodeURIComponent(link.trim())}`);
      drop();
      setUpload({ state: "idle" });
      setDuration(0);
      setTypedLength("");
      setSource({ kind: "youtube", id: r.id, start: r.start, title: r.title, author: r.author });
      setTitle(r.title.slice(0, TUBE_LIMITS.title));
      setSpeaker(r.author.slice(0, TUBE_LIMITS.speaker));
    } catch (e) {
      setError((e as Error).message);
    }
    setReading(false);
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    setError("");
    if (!tubeFileType(file.type, file.name)) return setError("نوع الملف غير مقبول: MP4 أو MOV أو WebM.");
    if (file.size > maxBytesFor(admin)) return setError(`الملف أكبر من ${maxBytesLabel(admin)}.`);
    drop();
    done.current = false;
    setReading(true);
    const info = await readVideoFile(file);
    setReading(false);
    setSource({ kind: "file", file, url: URL.createObjectURL(file), cover: info.cover });
    setDuration(Math.floor(info.seconds));
    setTypedLength("");
    setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, TUBE_LIMITS.title));
    setSpeaker("");
    // up it goes, while the owner fills the next steps
    const ctrl = new AbortController();
    abort.current = ctrl;
    setUpload({ state: "up", ratio: 0 });
    if (info.cover) void uploadTubeCover(info.cover).then((p) => !ctrl.signal.aborted && (cover.current = p));
    uploadTubeFile(file, (ratio) => !ctrl.signal.aborted && setUpload({ state: "up", ratio }), ctrl.signal, (r) => (ref.current = r))
      .then((path) => {
        if (ctrl.signal.aborted) return;
        setUpload({ state: "done", path });
        for (const w of waiters.current.splice(0)) w(path);
      })
      .catch((e) => {
        if (ctrl.signal.aborted) return;
        setUpload({ state: "failed", error: (e as Error).message });
        for (const w of waiters.current.splice(0)) w(null);
      });
  }

  const onMeta = useCallback((m: { duration: number }) => setDuration((d) => d || Math.floor(m.duration)), []);
  const typed = parseClock(typedLength);

  // ———— step 2 ————
  const fromSec = from.trim() ? parseClock(from) : 0;
  const toSec = to.trim() ? parseClock(to) : duration;
  const rangeError =
    fromSec === null || toSec === null ? "اكتب الوقت مثل 1:30 أو 1:02:03." : toSec > duration ? `النهاية بعد آخر المقطع (${fmtClock(duration)}).` : toSec - fromSec < 1 ? "النهاية لازم تكون بعد البداية." : "";
  const rangeLength = !rangeError && fromSec !== null && toSec !== null ? toSec - fromSec : 0;

  function toParts() {
    if (rangeError || fromSec === null) return setError(rangeError);
    setCuts(draftsOfSpans(splitParts(rangeLength, kind, fromSec)));
    go("parts");
  }

  // ———— step 3 ————
  const spans = useMemo(() => cuts.map((c) => ({ startSec: parseClock(c.start) ?? -1, endSec: parseClock(c.end) ?? -1 })), [cuts]);
  const partsError = cuts.length ? checkParts(spans, kind, duration) : "";
  const setCut = (i: number, key: keyof CutDraft, value: string) =>
    setCuts((list) =>
      list.map((c, j) => {
        if (j === i) return { ...c, [key]: value };
        // moving a cut moves both sides of it: the end of one part is the start of the next
        if (key === "end" && j === i + 1 && c.start === list[i].end) return { ...c, start: value };
        if (key === "start" && j === i - 1 && c.end === list[i].start) return { ...c, end: value };
        return c;
      }),
    );
  const resplit = (count?: number) => fromSec !== null && setCuts(draftsOfSpans(splitParts(rangeLength, kind, fromSec, count)));

  // ———— step 4 ————
  function waitUpload(): Promise<string | null> {
    if (upload.state === "done") return Promise.resolve(upload.path);
    if (upload.state !== "up") return Promise.resolve(null);
    return new Promise((ok) => waiters.current.push(ok));
  }

  async function publish() {
    if (!source) return;
    const typedPoints = pointsOf(points);
    if (typedPoints.error) return setError(typedPoints.error);
    const spread = pointsByPart(typedPoints.points, spans);
    if (spread.outside.length) return setError(`اللحظة ${fmtClock(spread.outside[0].at)} برّا الأجزاء.`);
    const wrong = checkParts(spans, kind, duration);
    if (wrong) return setError(wrong);
    setBusy(true);
    setError("");
    try {
      let filePath: string | null = null;
      if (source.kind === "file") {
        filePath = await waitUpload();
        if (!filePath) throw new Error("ما اكتمل رفع الملف؛ ارجع للخطوة الأولى واختره مرة ثانية.");
      }
      const r = await mahdiFetch<{ id: string }>("/api/mahdi/tube", {
        method: "POST",
        json: {
          title,
          about,
          kind,
          speaker,
          topic,
          source: source.kind,
          youtubeId: source.kind === "youtube" ? source.id : null,
          filePath,
          coverPath: source.kind === "file" ? cover.current : null,
          durationSec: duration,
          published: admin ? published : true,
          parts: spans.map((s, i) => ({ ...s, title: "", points: spread.byPart[i] })),
        },
      });
      done.current = true;
      await reload();
      router.replace(watchHref(r.id));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const uploadLine =
    upload.state === "up" ? (
      <div className="space-y-1" aria-live="polite">
        <p className="m-hint m-num">يترفع الملف… {Math.round(upload.ratio * 100)}٪ (كمّل الخطوات، يكمّل الرفع وراك)</p>
        <span className="m-bar block">
          <span style={{ width: `${Math.round(upload.ratio * 100)}%` }} />
        </span>
      </div>
    ) : upload.state === "done" ? (
      <p className="m-hint flex items-center gap-1">
        <Icon name="check" size={16} /> انرفع الملف
      </p>
    ) : upload.state === "failed" ? (
      <p className="m-error" role="alert">
        {upload.error}
      </p>
    ) : null;

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-10">
      <PageHead
        title="مقطع جديد"
        sub={admin ? "يظهر لكل الأعضاء في «المهدي تيوب»." : `يظهر لكل الأعضاء باسمك. تقدر تضيف ${TUBE_OPEN.perDay} مقاطع باليوم، والملف حتى ${maxBytesLabel(false)}.`}
      />
      <Steps step={step} />

      {step === "source" && (
        <section className="m-card space-y-4 p-4">
          <div className="flex justify-center">
            <div className="m-slider" data-n="2" role="tablist" aria-label="المصدر" style={{ "--k": mode === "youtube" ? 0 : 1 } as React.CSSProperties}>
              <span className="m-slider-knob" aria-hidden="true" />
              <button type="button" role="tab" aria-selected={mode === "youtube"} onClick={() => setMode("youtube")}>
                رابط يوتيوب
              </button>
              <button type="button" role="tab" aria-selected={mode === "file"} onClick={() => setMode("file")}>
                ملف فيديو
              </button>
            </div>
          </div>

          {mode === "youtube" ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void readLink();
              }}
            >
              <input className="m-field min-w-0 flex-1" dir="ltr" inputMode="url" placeholder="https://youtu.be/…" value={link} onChange={(e) => setLink(e.target.value)} aria-label="رابط المقطع" />
              <button type="submit" className="m-btn m-btn-primary shrink-0" disabled={reading || !link.trim()}>
                {reading ? "لحظة…" : "اقرأ الرابط"}
              </button>
            </form>
          ) : (
            <label className="tube-drop">
              <Icon name="upload" size={30} />
              <span className="font-semibold">{reading ? "نقرأ الملف…" : "اختر ملف فيديو"}</span>
              <span className="m-hint">MP4 أو MOV أو WebM، حتى {maxBytesLabel(admin)}</span>
              <input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" className="sr-only" onChange={(e) => void pickFile(e.target.files?.[0])} />
            </label>
          )}

          {source?.kind === "youtube" && (
            <div className="space-y-3">
              {/* the player tells the length (and lets the owner check it is the right video) */}
              <TubePlayer key={source.id} source={{ kind: "youtube", id: source.id }} title={source.title || "المقطع"} start={0} end={TUBE_LIMITS.maxDuration} startAt={source.start} hasNext onMeta={onMeta} />
              <p className="font-semibold">{source.title || "مقطع يوتيوب"}</p>
              {source.author && <p className="m-hint">{source.author}</p>}
            </div>
          )}
          {source?.kind === "file" && (
            <div className="space-y-3">
              <div className="tube-frame">
                <video src={source.url} controls playsInline preload="metadata" aria-label={source.file.name} />
              </div>
              <p className="font-semibold">{source.file.name}</p>
              {uploadLine}
            </div>
          )}

          {source && (
            <p className="m-hint m-num" aria-live="polite">
              {duration > 0 ? `الطول: ${fmtClock(duration)}` : "نقرأ طول المقطع…"}
            </p>
          )}
          {source && !duration && (
            <div className="flex items-end gap-2">
              <label className="block flex-1">
                <span className="m-label">ما بان الطول؟ اكتبه</span>
                <input className="m-field m-num" dir="ltr" placeholder="1:02:03" value={typedLength} onChange={(e) => setTypedLength(e.target.value)} />
              </label>
              <button type="button" className="m-btn m-btn-ghost" disabled={!typed} onClick={() => typed && setDuration(typed)}>
                اعتمد
              </button>
            </div>
          )}

          {error && (
            <p className="m-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="m-btn m-btn-primary w-full"
            disabled={!source || duration < 1}
            onClick={() => {
              setKind(duration <= TUBE_MAX.short ? "short" : "long");
              setFrom(source?.kind === "youtube" && source.start > 0 && source.start < duration ? fmtClock(source.start) : "");
              setTo("");
              go("kind");
            }}
          >
            التالي
          </button>
        </section>
      )}

      {step === "kind" && (
        <section className="m-card space-y-4 p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {(["short", "long"] as const).map((k) => (
              <button key={k} type="button" className="m-option text-start" aria-pressed={kind === k} onClick={() => setKind(k)}>
                <span className="block font-semibold">{k === "short" ? "قصير" : "طويل (محاضرة)"}</span>
                <span className="m-hint block">{k === "short" ? "يظهر في «القصار»، كل جزء حتى 3 دقايق" : "يظهر في «الطوال»، كل جزء حتى ساعة"}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="m-label">من (اختياري)</span>
              <input className="m-field m-num" dir="ltr" placeholder="0:00" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="block">
              <span className="m-label">إلى (اختياري)</span>
              <input className="m-field m-num" dir="ltr" placeholder={fmtClock(duration)} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
          {rangeError ? (
            <p className="m-error" role="alert">
              {rangeError}
            </p>
          ) : (
            <p className="m-hint m-num">
              {fmtClock(rangeLength)} ·{" "}
              {partsNeeded(rangeLength, kind) > 1 ? `يتقسّم ${partsLabel(partsNeeded(rangeLength, kind))} تحت مقطع واحد` : "جزء واحد"}
            </p>
          )}
          {source?.kind === "file" && uploadLine}
          <div className="flex gap-2">
            <button type="button" className="m-btn m-btn-ghost" onClick={() => router.back()}>
              رجوع
            </button>
            <button type="button" className="m-btn m-btn-primary flex-1" disabled={Boolean(rangeError)} onClick={toParts}>
              التالي
            </button>
          </div>
        </section>
      )}

      {step === "parts" && (
        <section className="m-card space-y-4 p-4">
          <p className="m-hint">تقدر تحرّك نقاط القص. نهاية كل جزء هي بداية اللي بعده.</p>
          <div className="space-y-2">
            {cuts.map((c, i) => {
              const s = spans[i];
              const bad = s.startSec < 0 || s.endSec < 0 || s.endSec - s.startSec < 1 || s.endSec - s.startSec > TUBE_MAX[kind];
              return (
                <div key={i} className="tube-cut" data-bad={bad ? "" : undefined}>
                  <span className="m-num font-semibold">{cuts.length > 1 ? partTitle(i + 1, cuts.length) : "المقطع"}</span>
                  <input className="m-field m-num" dir="ltr" value={c.start} onChange={(e) => setCut(i, "start", e.target.value)} aria-label={`بداية الجزء ${i + 1}`} />
                  <input className="m-field m-num" dir="ltr" value={c.end} onChange={(e) => setCut(i, "end", e.target.value)} aria-label={`نهاية الجزء ${i + 1}`} />
                  <span className="m-num m-hint">{s.endSec > s.startSec && s.startSec >= 0 ? fmtClock(s.endSec - s.startSec) : "—"}</span>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="m-btn m-btn-ghost m-btn-sm" disabled={cuts.length >= Math.min(TUBE_LIMITS.maxParts, rangeLength)} onClick={() => resplit(cuts.length + 1)}>
              <Icon name="plus" size={16} /> زد جزء
            </button>
            <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => resplit()}>
              رجّع التقسيم التلقائي
            </button>
          </div>
          {partsError && (
            <p className="m-error" role="alert">
              {partsError}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" className="m-btn m-btn-ghost" onClick={() => router.back()}>
              رجوع
            </button>
            <button type="button" className="m-btn m-btn-primary flex-1" disabled={Boolean(partsError)} onClick={() => go("info")}>
              التالي
            </button>
          </div>
        </section>
      )}

      {step === "info" && (
        <section className="m-card space-y-4 p-4">
          {source?.kind === "youtube" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbOf(source.id)} alt="" className="tube-frame object-cover" referrerPolicy="no-referrer" />
          )}
          <label className="block">
            <span className="m-label">العنوان</span>
            <input className="m-field" value={title} maxLength={TUBE_LIMITS.title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="m-label">المتحدث</span>
              <input className="m-field" value={speaker} maxLength={TUBE_LIMITS.speaker} onChange={(e) => setSpeaker(e.target.value)} />
            </label>
            <label className="block">
              <span className="m-label">الموضوع (اختياري)</span>
              <input className="m-field" value={topic} maxLength={TUBE_LIMITS.topic} placeholder="مثل: رجب" onChange={(e) => setTopic(e.target.value)} />
            </label>
          </div>
          <label className="block">
            <span className="m-label">عن المقطع (اختياري)</span>
            <textarea className="m-field min-h-24" value={about} maxLength={TUBE_LIMITS.about} onChange={(e) => setAbout(e.target.value)} />
          </label>
          <div className="space-y-2">
            <p className="m-label">أهم اللحظات (اختياري)</p>
            <p className="m-hint">الوقت من بداية المقطع الأصلي، مثل 1:30.</p>
            <PointsEditor drafts={points} onChange={setPoints} />
          </div>
          {admin && (
            <label className="flex items-center gap-3 font-semibold">
              <input type="checkbox" className="size-5" checked={published} onChange={(e) => setPublished(e.target.checked)} />
              ظاهر للأعضاء الحين
            </label>
          )}
          <p className="m-hint m-num">
            {kind === "short" ? "قصير" : "طويل"} · {cuts.length > 1 ? partsLabel(cuts.length) : "جزء واحد"} · {fmtClock(spans.reduce((sum, s) => sum + Math.max(0, s.endSec - s.startSec), 0))}
          </p>
          {source?.kind === "file" && uploadLine}
          {error && (
            <p className="m-error" role="alert">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" className="m-btn m-btn-ghost" disabled={busy} onClick={() => router.back()}>
              رجوع
            </button>
            <button type="button" className="m-btn m-btn-primary flex-1" disabled={busy || !title.trim() || upload.state === "failed"} onClick={() => void publish()}>
              {busy ? (upload.state === "up" ? "ننتظر الرفع…" : "لحظة…") : "انشر"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

export default function TubeAdd() {
  const { data, error, reload } = useTube();
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />;
  if (!data) return <Skeleton kind="rows" count={3} />;
  if (!data.canAdd)
    return (
      <Empty icon="video" title="انضم للمجتمع أول" body="أي عضو في المجتمع يقدر يضيف مقاطع، وتظهر للكل باسمه. فعّل الانضمام من «الخصوصية» وارجع هنا.">
        <Link href="/mahdi/more/privacy" className="m-btn m-btn-primary">
          الخصوصية
        </Link>
        <Link href={TUBE} className="m-btn m-btn-ghost">
          المهدي تيوب
        </Link>
      </Empty>
    );
  if (!data.ready)
    return (
      <Empty icon="video" title="القسم مو جاهز" body={data.admin ? "شغّل ملف SQL رقم 0138 (mahdi_tube) في Supabase، وبعدها تقدر تضيف." : "«المهدي تيوب» يجهّز، ارجع بعد شوي."}>
        <Link href={TUBE} className="m-btn m-btn-ghost">
          رجوع
        </Link>
      </Empty>
    );
  return <Add admin={data.admin} />;
}
