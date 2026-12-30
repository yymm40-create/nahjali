"use client";

// «📐 تخطيط الفيديو» of one generation on the director's page: ask the director for the plan, watch it on the 3D stage,
// correct it in words, and approve it — the page records it (MP4) and it goes with this generation's video as the
// reference for the camera, the places, the actions and their real speed (config/film-plan.ts).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Spinner from "@/components/Spinner";
import { postJson } from "@/lib/fetch";
import { putSigned } from "@/lib/r2-relay";
import { aspectOf, cutsTooFast, isGeneralPlan, nudgeShot, PLAN_NUDGES, shotCast, type PlanNudge, type VideoPlan } from "@config/film-plan";
import { VIDEO_MODELS, type VideoModel } from "@config/film";
import type { PlanStage } from "@/components/film/plan-stage";
import { track } from "@/lib/feature-track";
import type { TemplateChoice } from "@/lib/film/video-plan";
import PlanTemplates from "./PlanTemplates";

export interface PlanAsset { id: string; status: string; meta: Record<string, unknown>; url: string }

const FPS = 24;

/** Records the plan frame by frame into an MP4 (the same stage, off screen, at the recording's size). */
async function recordPlan(plan: VideoPlan, ratio: string, onProgress: (p: number) => void): Promise<Blob> {
  const [{ createPlanStage, planVideoSize }, mb] = await Promise.all([import("@/components/film/plan-stage"), import("mediabunny")]);
  const { w, h } = planVideoSize(ratio);
  const codec = await mb.getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width: w, height: h });
  if (!codec) throw new Error("متصفحك ما يقدر يسجّل الفيديو. جرّب كروم على الكمبيوتر.");
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const stage = createPlanStage(canvas, plan, w, h);
  try {
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
    const video = new mb.CanvasSource(canvas, { codec, bitrate: mb.QUALITY_MEDIUM });
    output.addVideoTrack(video, { frameRate: FPS });
    await output.start();
    const frames = Math.round(plan.duration * FPS);
    for (let f = 0; f < frames; f++) {
      stage.seek(f / FPS);
      await video.add(f / FPS, 1 / FPS);
      if (f % 6 === 0) onProgress(f / frames);
    }
    video.close();
    await output.finalize();
    const buf = (output.target as InstanceType<typeof mb.BufferTarget>).buffer;
    if (!buf) throw new Error("تعذّر حفظ تسجيل التخطيط.");
    return new Blob([buf], { type: "video/mp4" });
  } finally {
    stage.dispose();
  }
}

/** The plan playing on the stage, with play/pause and a scrub bar. */
function PlanPlayer({ plan, ratio, onShot }: { plan: VideoPlan; ratio: string; onShot?: (i: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<PlanStage | null>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const tRef = useRef(0);
  const aspect = aspectOf(ratio);

  useEffect(() => {
    let alive = true;
    void import("@/components/film/plan-stage").then(({ createPlanStage }) => {
      if (!alive || !ref.current) return;
      const w = 640, h = Math.round(640 / aspect);
      ref.current.width = w;
      ref.current.height = h;
      stageRef.current = createPlanStage(ref.current, plan, w, h);
      stageRef.current.seek(tRef.current);
    });
    return () => {
      alive = false;
      stageRef.current?.dispose();
      stageRef.current = null;
    };
  }, [plan, aspect]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      tRef.current = (tRef.current + (now - last) / 1000) % plan.duration;
      last = now;
      stageRef.current?.seek(tRef.current);
      setT(tRef.current);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, plan.duration]);

  const shot = plan.shots.findIndex((s) => t < s.to);
  useEffect(() => onShot?.(Math.max(0, shot)), [shot, onShot]);
  // the grey figures have no colours: who each one is, as the generator is told
  const who = useMemo(() => plan.shots.map((_, i) => shotCast(plan, i, aspect).map((x) => x.name.trim())), [plan, aspect]);
  return (
    <div className="space-y-1.5">
      <canvas ref={ref} className="mx-auto w-full rounded-lg bg-black" style={{ aspectRatio: String(aspect), maxWidth: `calc(75dvh * ${aspect})` }} />
      <div className="flex items-center gap-2" dir="ltr">
        <button className="btn btn-ghost min-h-8 px-3 text-xs" onClick={() => setPlaying((p) => !p)}>{playing ? "⏸" : "▶"}</button>
        <input
          type="range" min={0} max={plan.duration} step={0.01} value={t} className="flex-1"
          onChange={(e) => {
            setPlaying(false);
            tRef.current = Number(e.target.value);
            setT(tRef.current);
            stageRef.current?.seek(tRef.current);
          }}
        />
        <span className="w-24 text-xs font-bold tabular-nums">{t.toFixed(1)} / {plan.duration}s</span>
      </div>
      {shot >= 0 && plan.shots[shot]?.name && <p className="text-xs font-bold text-muted">🎥 لقطة {shot + 1} من {plan.shots.length}: {plan.shots[shot].name}</p>}
      {shot >= 0 && who[shot]?.length > 0 && <p className="text-xs font-bold text-muted">🧍 من اليسار لليمين: {who[shot].join("، ")}</p>}
    </div>
  );
}

export default function VideoPlanCard({ projectId, genId, ratio, plan: asset, cast, busy, onDone, endpoint, blocked = null, auto = false, model, fastPace = false }: { /** the generator it goes to (a cut too fast for it is said) */ model?: VideoModel; /** «أوبننق أنمي» is the scene's own pace */ fastPace?: boolean; projectId: string; genId: string; ratio: string; plan?: PlanAsset; /** this generation's characters (sheet id and name): which ready templates suit it */ cast: { id: string; name: string }[]; busy: boolean; onDone: () => void; /** «ستوديو الأنمي»: with no plan here the director makes one by himself before the generation */ auto?: boolean; /** «ستوديو الأنمي»: its own endpoint (the same actions), where a ready plan video can be put up too */ endpoint?: string; /** why the plan can't go with this video */ blocked?: string | null }) {
  const [working, setWorking] = useState<"" | "plan" | "template" | "record" | "upload">("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [fixing, setFixing] = useState(false);
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);
  // the scene's own pace until the person says otherwise here
  const [chosenFast, setFast] = useState<boolean | null>(null);
  const fast = chosenFast ?? fastPace;
  const closeTemplates = useCallback(() => setPicking(false), []);
  // «تعديل سريع»: the person's own changes, drawn at once and saved free (no Claude); they need a new approval. A new plan
  // from the director is a new asset, and the page gives the card a new key for it (so the draft starts from it)
  const [draft, setDraft] = useState<VideoPlan | undefined>(asset?.meta.plan as VideoPlan | undefined);
  const [edited, setEdited] = useState(false);
  const [saving, setSaving] = useState<"" | "saving" | "saved">("");
  const [shotIdx, setShotIdx] = useState(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const plan = draft;
  const approved = asset?.status === "approved" && !edited;
  const api = endpoint ?? `/api/film/projects/${projectId}/director`;
  const own = Boolean(asset?.meta.own);

  const ask = async (body: Record<string, unknown>) => {
    setError("");
    setWorking("plan");
    try {
      await postJson(api, { action: "plan", genId, ...body });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
    }
  };

  /** «📚 ابدأ من لقطة جاهزة»: the server builds and saves the template's plan (free), and it is on the stage at once. */
  const pickTemplate = async (choice: TemplateChoice) => {
    // a plan the director was paid for (or the person's own video) is not lost by one press
    if (asset && !asset.meta.template && !window.confirm("القالب بياخذ مكان التخطيط الحالي، والحالي ما يرجع. تكمل؟")) return;
    setError("");
    // a quick change of the old plan still waiting to be saved must not land on the new one
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    setWorking("template");
    try {
      const r = await postJson<{ plan: VideoPlan }>(api, { action: "plan_template", genId, ...choice });
      track("film.plan_template_use");
      setDraft(r.plan);
      setEdited(true);
      setSaving("");
      setPicking(false);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
    }
  };

  const approve = async () => {
    if (!plan) return;
    setError("");
    setWorking("record");
    setProgress(0);
    try {
      // a quick change not saved yet is saved first, so the recording and the saved plan are the same
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
        await postJson(api, { action: "plan_save", genId, plan });
      }
      const blob = await recordPlan(plan, ratio, setProgress);
      const { upload } = await postJson<{ upload: { path: string; token: string } }>(api, { action: "plan_video_url", genId });
      const put = await putSigned(upload.token, blob, "video/mp4");
      if (!put?.ok) throw new Error("تعذّر رفع تسجيل التخطيط؛ تأكد من الإنترنت وجرّب.");
      await postJson(api, { action: "plan_video_confirm", genId, path: upload.path, seconds: plan.duration });
      setEdited(false);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
    }
  };

  /** «ارفع فيديو تخطيط جاهز»: the person's own grey previs goes as it is. */
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      if (file.type !== "video/mp4") throw new Error("ارفع فيديو MP4.");
      const seconds = await new Promise<number>((ok, no) => {
        const v = document.createElement("video");
        const src = URL.createObjectURL(file);
        const end = (f: () => void) => { URL.revokeObjectURL(src); f(); };
        v.preload = "metadata";
        v.onloadedmetadata = () => end(() => ok(v.duration));
        v.onerror = () => end(() => no(new Error("الفيديو ما انقرا.")));
        v.src = src;
      });
      if (!(seconds > 0 && seconds <= 60)) throw new Error("التخطيط لازم يكون دقيقة أو أقل.");
      setWorking("upload");
      const { upload: up } = await postJson<{ upload: { path: string; token: string } }>(api, { action: "plan_video_url", genId, own: true });
      const put = await putSigned(up.token, file, "video/mp4");
      if (!put?.ok) throw new Error("تعذّر رفع التخطيط؛ تأكد من الإنترنت وجرّب.");
      await postJson(api, { action: "plan_video_confirm", genId, path: up.path, seconds });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
    }
  };

  /** The person's own free change: on the stage at once, saved a moment later. */
  const change = (next: VideoPlan) => {
    setDraft(next);
    setEdited(true);
    setSaving("saving");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      postJson(api, { action: "plan_save", genId, plan: next })
        .then(() => setSaving("saved"))
        .catch((e: Error) => { setSaving(""); setError(e.message); });
    }, 700);
  };

  const off = busy || Boolean(working);
  const templates = (label: string) => (
    <button className="btn btn-ghost min-h-9 w-full text-xs" disabled={off} onClick={() => { setError(""); setPicking(true); track("film.plan_templates_open"); }}>{label}</button>
  );
  return (
    <div className={`space-y-2 rounded-xl border p-2 ${approved ? "border-teal bg-teal/5" : plan ? "border-[var(--film-blue)] bg-[var(--film-blue)]/5" : "border-line"}`}>
      <p className="text-xs font-extrabold leading-5">
        📐 تخطيط الفيديو {auto ? "(المخرج يسويه بروحه، وتقدر تشوفه وتعدّله)" : "(اختياري)"}
        <span className="block font-bold text-muted">المخرج يبني المشهد ثري دي من شيتاتك: المكان مجسمات، والشخصيات تمشي وتركض وتضرب بمفاصلها وبسرعتها الحقيقية، والكاميرا والقطعات بثوانيها. تشوفها وتعدّلها بالكلام، ولما تعتمدها تنرسل مع فيديو هذا التوليد. المولّد ياخذ منها المكان والحركة والسرعة والكاميرا، ويرسم الوجوه والملابس والستايل من صورك. ثواني التسجيل تنحسب مع سعر الفيديو.</span>
      </p>
      {working === "plan" && <div className="flex items-center gap-2 text-xs font-bold"><Spinner /> المخرج يخطط اللقطة ويبني مجسمات المكان… (دقيقة إلى ثلاث)</div>}
      {blocked && (plan || own) && <p className="text-xs font-bold leading-6 text-red-700">⚠️ {blocked}</p>}
      {working === "upload" && <div className="flex items-center gap-2 text-xs font-bold"><Spinner /> نرفع التخطيط…</div>}
      {own && asset?.url && (
        <>
          <video src={asset.url} controls muted playsInline className="max-h-[75dvh] w-full rounded-lg bg-black" />
          <p className="text-xs font-extrabold text-teal">✅ فيديو تخطيطك · ينرسل مع فيديو {genId} مرجعًا للكاميرا والقطعات ومسار الحركة</p>
          <button className="btn btn-ghost min-h-9 w-full text-xs" disabled={off} onClick={() => ask({ on: false })}>🗑 شيل التخطيط</button>
        </>
      )}
      {!plan && !working && (
        <div className="flex flex-wrap gap-2">
          <label className="flex w-full items-center gap-2 text-xs font-bold"><input type="checkbox" checked={fast} disabled={off} onChange={(e) => setFast(e.target.checked)} /> ⚡ تقطيع أوبننق أنمي: لقطات قصيرة وسريعة، وسكتة قبل الضربة الكبيرة (مع تخطيط المخرج)</label>
          {templates("📚 اختر حركة كاميرا جاهزة (مجانًا)")}
          <button className="btn btn-ghost min-h-9 flex-1 text-xs" disabled={off} onClick={() => ask({ on: true, fast })}>📐 خل المخرج يخططها من قصتك (من رصيدك)</button>
          {endpoint && (
            <label className="btn btn-ghost min-h-9 flex-1 cursor-pointer text-xs">
              ⬆️ {own ? "بدّل الفيديو" : "ارفع فيديو تخطيط جاهز (MP4)"}
              <input type="file" accept="video/mp4" className="sr-only" aria-label="فيديو تخطيط جاهز" disabled={off} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void upload(f); }} />
            </label>
          )}
        </div>
      )}
      {plan && (
        <>
          {plan.summary && <p className="text-xs font-bold leading-6">{plan.summary}</p>}
          {!!plan.models?.length && <p className="text-xs font-bold leading-6 text-muted">🧱 مجسمات المشهد ({plan.models.length}): {plan.models.map((m) => m.name).join("، ")}{plan.models.some((m) => !m.parts.length) ? ` · ${plan.models.filter((m) => !m.parts.length).length} طلع بشكل بسيط، اكتب تعديل وينبني من جديد` : ""}</p>}
          <PlanPlayer plan={plan} ratio={ratio} onShot={setShotIdx} />
          {cutsTooFast(plan, model) && <p className="text-xs font-bold leading-6 text-red-700">⚠️ {plan.shots.length} {plan.shots.length > 10 ? "لقطة" : "لقطات"} في {plan.duration} ثانية سريعة على {VIDEO_MODELS[model!].label}: يدمج اللقطات مع بعض. HappyWan أضبط للتقطيع السريع.</p>}
          {!working && (isGeneralPlan(plan)
            ? <button className="btn btn-ghost min-h-9 w-full text-xs" disabled={off} onClick={() => change({ ...plan, look: "mannequin" })}>🕺 حوّله ثري دي (مجانًا): المولّد ياخذ منه الحركة وسرعتها الحقيقية</button>
            : <button className="btn btn-ghost min-h-9 w-full text-xs" disabled={off} onClick={() => change({ ...plan, look: "general" })}>🩶 حوّله للشكل الرمادي العام (مجانًا): المولّد ياخذ منه المسار والكاميرا بس</button>
          )}
          {!working && (
            <div className="space-y-1 rounded-lg bg-surface-2 p-2">
              <p className="text-xs font-extrabold">⚡ تعديل سريع على لقطة {shotIdx + 1} (مجاني، بدون المخرج){saving === "saving" ? " · نحفظ…" : saving === "saved" ? " · انحفظ ✓" : ""}</p>
              <div className="flex flex-wrap gap-1">
                {(Object.keys(PLAN_NUDGES) as PlanNudge[]).map((op) => (
                  <button key={op} className="btn btn-ghost min-h-8 px-2 text-xs" disabled={off} onClick={() => change(nudgeShot(plan, shotIdx, op))}>{PLAN_NUDGES[op]}</button>
                ))}
              </div>
            </div>
          )}
          {approved && <p className="text-xs font-extrabold text-teal">✅ معتمد · ينرسل مع فيديو {genId} مرجعًا للكاميرا والقطعات ومسار الحركة</p>}
          {working === "record" && <div className="flex items-center gap-2 text-xs font-bold"><Spinner /> نسجّل التخطيط… {Math.round(progress * 100)}٪</div>}
          {!fixing && !working && (
            <div className="flex flex-wrap gap-2">
              {!approved && <button className="btn btn-primary min-h-9 flex-1 text-xs" disabled={off} onClick={approve}>✅ اعتمد التخطيط</button>}
              <button className="btn btn-ghost min-h-9 flex-1 text-xs" disabled={off} onClick={() => setFixing(true)}>✏️ عدّل بالكلام</button>
              <button className="btn btn-ghost min-h-9 px-3 text-xs" disabled={off} onClick={() => ask({ on: false })}>🗑 شيل التخطيط</button>
            </div>
          )}
          {!fixing && !working && templates("📚 بدّل القالب (مجانًا)")}
          {fixing && !working && (
            <div className="space-y-2">
              <textarea className="input min-h-20 w-full text-sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلًا: قرّب الكاميرا من وجهه في أول لقطة، وخلّ النقزة أعلى، والكورة تدخل يسار الحارس" />
              <div className="flex gap-2">
                <button className="btn btn-primary min-h-9 flex-1 text-xs" disabled={off || !note.trim()} onClick={() => { void ask({ on: true, note }); setFixing(false); setNote(""); }}>📐 عدّل التخطيط (رخيص)</button>
                <button className="btn btn-ghost min-h-9 px-3 text-xs" onClick={() => setFixing(false)}>إلغاء</button>
              </div>
            </div>
          )}
        </>
      )}
      {picking && <PlanTemplates cast={cast} ratio={ratio} busy={off} replaces={Boolean(asset)} error={error} onPick={pickTemplate} onClose={closeTemplates} />}
      {error && !picking && <p className="error-box">{error}</p>}
    </div>
  );
}
