"use client";

// «📐 تخطيط الفيديو» of one generation on the director's page: ask the director for the plan, watch it on the 3D stage,
// correct it in words, and approve it — the page records it (MP4) and it goes with this generation's video as the
// reference for the camera, the places, the actions and their real speed (config/film-plan.ts).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Spinner from "@/components/Spinner";
import { postJson } from "@/lib/fetch";
import { putSigned } from "@/lib/r2-relay";
import { aspectOf, cutsTooFast, dropLayers, hideLayers, nudgeShot, planLayers, withLayers, PLAN_NUDGES, shotCast, type PlanLook, type PlanNudge, type VideoPlan } from "@config/film-plan";
import { VIDEO_MODELS, type VideoModel } from "@config/film";
import type { PlanStage } from "@/components/film/plan-stage";
import { track } from "@/lib/feature-track";
import type { PlanJob, TemplateChoice } from "@/lib/film/video-plan";
import PlanTemplates from "./PlanTemplates";

export interface PlanAsset { id: string; status: string; meta: Record<string, unknown>; url: string }

/** What is being written on a plan stays when the person goes to another scene and comes back (this visit; the plan it is about). */
const drafts = new Map<string, { asset: string; notes: Record<number, string> }>();

const FPS = 24;

/** «شكل الشخصيات»: how the plan draws its people, and what the generator takes from them. */
const LOOKS: [PlanLook, string, string][] = [
  ["mannequin", "🕺 ثري دي كامل", "المولّد ياخذ منه الكاميرا والحركة وسرعتها الحقيقية."],
  ["general", "🩶 بدون يدين ورجول", "المولّد ياخذ الكاميرا والسرعة والمكان ويطورها، ويسوي حركة الجسم كلها من عنده."],
  ["noarms", "🦵 بدون يدين بس", "الرجلين تبين عشان الخطوة والقفزة تجي بمكانها وثانيتها. المولّد ياخذ الكاميرا والسرعة والمكان ويطورها، واليدين من عنده. اللي باليد مثل السيف ما يبين هنا، فاكتبه بالبرومبت."],
  ["nolegs", "✋ بدون رجول بس", "اليدين تبين عشان المسكة واللقفة تجي بمكانها وثانيتها. المولّد ياخذ الكاميرا والسرعة والمكان ويطورها، والرجلين من عنده."],
];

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
function PlanPlayer({ plan, ratio, onShot, jump, selected, onPick }: { /** the layer framed on the picture */ selected?: string | null; /** a press on the picture: what is drawn there */ onPick?: (uid: string | null) => void; plan: VideoPlan; ratio: string; onShot?: (i: number) => void; /** go to this second (a new object each time) */ jump?: { t: number } | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<PlanStage | null>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const tRef = useRef(0);
  const aspect = aspectOf(ratio);
  const markRef = useRef<string | null>(null);
  useEffect(() => {
    markRef.current = selected ?? null;
    stageRef.current?.mark(markRef.current);
    stageRef.current?.seek(tRef.current);
  }, [selected]);

  useEffect(() => {
    let alive = true;
    void import("@/components/film/plan-stage").then(({ createPlanStage }) => {
      if (!alive || !ref.current) return;
      const w = 640, h = Math.round(640 / aspect);
      ref.current.width = w;
      ref.current.height = h;
      stageRef.current = createPlanStage(ref.current, plan, w, h);
      stageRef.current.mark(markRef.current);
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

  useEffect(() => {
    if (!jump) return;
    tRef.current = jump.t;
    stageRef.current?.seek(jump.t);
  }, [jump]);

  const press = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), stage = stageRef.current;
    if (!stage || !onPick) return;
    setPlaying(false);
    stage.seek(tRef.current);
    onPick(stage.pick(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2));
  };

  const shot = plan.shots.findIndex((s) => t < s.to);
  useEffect(() => onShot?.(Math.max(0, shot)), [shot, onShot]);
  // the grey figures have no colours: who each one is, as the generator is told
  const who = useMemo(() => plan.shots.map((_, i) => shotCast(plan, i, aspect).map((x) => x.name.trim())), [plan, aspect]);
  return (
    <div className="space-y-1.5">
      <canvas ref={ref} onClick={press} className={`mx-auto w-full rounded-lg bg-black ${onPick ? "cursor-pointer" : ""}`} style={{ aspectRatio: String(aspect), maxWidth: `calc(75dvh * ${aspect})` }} />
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

export default function VideoPlanCard({ projectId, genId, ratio, plan: asset, cast, busy, onDone, endpoint, blocked = null, auto = false, readyOnly = false, model, fastPace = false, job }: { /** «تجربة الدورة»: only what is free — a ready template and the quick changes — and it guides the prompt, never goes as a video */ readyOnly?: boolean; /** the plan being written in the background, or why the last one failed */ job?: PlanJob; /** the generator it goes to (a cut too fast for it is said) */ model?: VideoModel; /** «أوبننق أنمي» is the scene's own pace */ fastPace?: boolean; projectId: string; genId: string; ratio: string; plan?: PlanAsset; /** this generation's characters (sheet id and name): which ready templates suit it */ cast: { id: string; name: string }[]; busy: boolean; onDone: () => void; /** «ستوديو الأنمي»: with no plan here the director makes one by himself before the generation */ auto?: boolean; /** «ستوديو الأنمي»: its own endpoint (the same actions), where a ready plan video can be put up too */ endpoint?: string; /** why the plan can't go with this video */ blocked?: string | null }) {
  const [doing, setWorking] = useState<"" | "plan" | "template" | "record" | "upload">("");
  // a plan asked for here, until the page hears of its job
  const [sent, setSent] = useState<{ before?: string } | null>(null);
  const working = doing || (job?.status === "running" || (sent && job?.id === sent.before) ? "plan" : "");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  // «خل فالتعديل من البداية مربوط بكل لقطة نص للتعديل»: a line under each shot (0: for the whole plan, or before there is one)
  const draftKey = `${projectId}:${genId}`;
  const [notes, setNotes] = useState<Record<number, string>>(() => { const d = drafts.get(draftKey); return d && d.asset === (asset?.id ?? "") ? d.notes : {}; });
  const write = (shot: number, text: string) => {
    const next = { ...notes, [shot]: text };
    setNotes(next);
    drafts.set(draftKey, { asset: asset?.id ?? "", notes: next });
  };
  const written = Object.entries(notes).filter(([, x]) => x.trim());
  // the shot being worked on: its free buttons stay under it while the film plays
  const [picked, setPicked] = useState(0);
  const [jump, setJump] = useState<{ t: number } | null>(null);
  const [picking, setPicking] = useState(false);
  // the scene's own pace until the person says otherwise here
  const [chosenFast, setFast] = useState<boolean | null>(null);
  const fast = chosenFast ?? fastPace;
  const closeTemplates = useCallback(() => setPicking(false), []);
  // «تعديل سريع»: the person's own changes, drawn at once and saved free (no Claude); they need a new approval. A new plan
  // from the director is a new asset, and the page gives the card a new key for it (so the draft starts from it)
  const [draft, setDraft] = useState<VideoPlan | undefined>(() => (asset?.meta.plan ? withLayers(asset.meta.plan as VideoPlan) : undefined));
  // what he pressed on the picture (or in the layers), and the plans before each free change
  const [selected, setSelected] = useState<string | null>(null);
  const [past, setPast] = useState<VideoPlan[]>([]);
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
      // a quick change not saved yet is saved first: the director edits what is on the stage
      if (saveTimer.current && plan) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
        if (body.on) await postJson(api, { action: "plan_save", genId, plan });
      }
      await postJson(api, { action: "plan", genId, ...body });
      if (body.on) setSent({ before: job?.id });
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
      setDraft(withLayers(r.plan));
      setPast([]);
      setSelected(null);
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
  const change = (next: VideoPlan, undo = false) => {
    if (undo) setPast((p) => p.slice(0, -1));
    else if (plan) setPast((p) => [...p, plan]);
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

  const sendOrders = () => void ask({ on: true, note: notes[0]?.trim() || undefined, notes: written.filter(([k]) => k !== "0").map(([k, text]) => ({ shot: Number(k), text })), shot: shotIdx + 1 });
  const off = busy || Boolean(working);
  const layers = useMemo(() => (plan ? planLayers(plan) : []), [plan]);
  const layer = layers.find((l) => l.uid === selected);
  // (twelve chairs are one line in the list, and each alone on the picture)
  const alike = layer ? layers.filter((l) => l.type === layer.type && l.name === layer.name).map((l) => l.uid) : [];
  const groups = [...layers.reduce((m, l) => m.set(`${l.type}:${l.name}`, [...(m.get(`${l.type}:${l.name}`) ?? []), l]), new Map<string, typeof layers>()).values()];
  const hidden = plan?.shots[shotIdx]?.hide ?? [];
  const pickLayer = (uid: string | null) => { setSelected(uid); setPicked(shotIdx); };
  const orderOn = () => {
    if (!layer) return;
    write(shotIdx + 1, `${notes[shotIdx + 1]?.trim() ? `${notes[shotIdx + 1].trim()}\n` : ""}«${layer.name} ${layer.uid}»: `);
    setPicked(shotIdx);
    document.querySelector<HTMLTextAreaElement>(`#plan-${CSS.escape(genId)}-${shotIdx + 1}`)?.focus();
  };
  const templates = (label: string) => (
    <button className="btn btn-ghost min-h-9 w-full text-xs" disabled={off} onClick={() => { setError(""); setPicking(true); track("film.plan_templates_open"); }}>{label}</button>
  );
  return (
    <div className={`space-y-2 rounded-xl border p-2 ${approved ? "border-teal bg-teal/5" : plan ? "border-[var(--film-blue)] bg-[var(--film-blue)]/5" : "border-line"}`}>
      <p className="text-xs font-extrabold leading-5">
        📐 تخطيط الفيديو {auto ? "(المخرج يسويه بروحه، وتقدر تشوفه وتعدّله)" : "(اختياري)"}
        <span className="block font-bold text-muted">{readyOnly ? "اختر حركة كاميرا جاهزة، وشوفها ثري دي وعدّلها بالأزرار مجانًا. المخرج يكتب برومبت الفيديو عليها: اللقطات وثوانيها وحركة الكاميرا ووين يوقف كل واحد." : "المخرج يبني المشهد ثري دي من شيتاتك: المكان مجسمات، والشخصيات تمشي وتركض وتضرب بمفاصلها وبسرعتها الحقيقية، والكاميرا والقطعات بثوانيها. تشوفها وتعدّلها بالكلام، ولما تعتمدها تنرسل مع فيديو هذا التوليد. المولّد ياخذ منها المكان والحركة والسرعة والكاميرا، ويرسم الوجوه والملابس والستايل من صورك. ثواني التسجيل تنحسب مع سعر الفيديو."}</span>
      </p>
      {working === "plan" && <div className="flex items-center gap-2 text-xs font-bold"><Spinner /> {plan ? "المخرج يعدّل التخطيط…" : "المخرج يخطط اللقطات ويبني مجسمات المكان…"} (دقيقة إلى ثلاث). يكمل بروحه حتى لو رحت لمشهد ثاني أو سكرت الصفحة.</div>}
      {readyOnly && !working && asset?.status === "approved" && !edited && <p className="text-xs font-bold leading-6 text-red-700">⚠️ هذا التخطيط ينرسل كفيديو، وهذا مو من ضمن التجربة المجانية. بدّله بقالب جاهز أو شيله.</p>}
      {blocked && !readyOnly && (plan || own) && <p className="text-xs font-bold leading-6 text-red-700">⚠️ {blocked}</p>}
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
          {!readyOnly && <label className="flex w-full items-center gap-2 text-xs font-bold"><input type="checkbox" checked={fast} disabled={off} onChange={(e) => setFast(e.target.checked)} /> ⚡ تقطيع أوبننق أنمي: لقطات قصيرة وسريعة، وسكتة قبل الضربة الكبيرة (مع تخطيط المخرج)</label>}
          {!readyOnly && <textarea className="input min-h-16 w-full text-sm" value={notes[0] ?? ""} disabled={off} onChange={(e) => write(0, e.target.value)} aria-label="وش تبي في التخطيط" placeholder="وش تبي في التخطيط؟ (اختياري) مثلًا: ٤ لقطات، تبدأ واسعة من فوق، وآخر لقطة قريبة على وجهه" />}
          {templates("📚 اختر حركة كاميرا جاهزة (مجانًا)")}
          {!readyOnly && <button className="btn btn-ghost min-h-9 flex-1 text-xs" disabled={off} onClick={() => ask({ on: true, fast, note: notes[0]?.trim() || undefined })}>📐 خل المخرج يخططها من قصتك (من رصيدك)</button>}
          {endpoint && !readyOnly && (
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
          <PlanPlayer plan={plan} ratio={ratio} onShot={setShotIdx} jump={jump} selected={selected} onPick={working ? undefined : pickLayer} />
          {!working && (
            <div className="space-y-2 rounded-lg bg-surface-2 p-2" data-plan-layers>
              {layer ? (
                <div className="space-y-1.5 rounded-lg border border-[#ffb300] p-2">
                  <p className="text-xs font-extrabold leading-5">👆 محدد: {layer.name}{hidden.includes(layer.uid) ? " (مشال من هاللقطة)" : ""}</p>
                  <div className="flex flex-wrap gap-1">
                    {hidden.includes(layer.uid)
                      ? <button className="btn btn-ghost min-h-9 px-2 text-xs" disabled={off} onClick={() => change(hideLayers(plan, shotIdx, [layer.uid], false))}>↩️ رجّعه في لقطة {shotIdx + 1}</button>
                      : <button className="btn btn-primary min-h-9 px-2 text-xs" disabled={off} onClick={() => { change(hideLayers(plan, shotIdx, [layer.uid])); setSelected(null); }}>🚫 شله من لقطة {shotIdx + 1}</button>}
                    {alike.length > 1 && <button className="btn btn-ghost min-h-9 px-2 text-xs" disabled={off} onClick={() => { change(hideLayers(plan, shotIdx, alike)); setSelected(null); }}>🚫 شل كل «{layer.name}» ({alike.length}) من لقطة {shotIdx + 1}</button>}
                    <button className="btn btn-ghost min-h-9 px-2 text-xs" disabled={off} onClick={() => { change(dropLayers(plan, [layer.uid])); setSelected(null); }}>🗑 شله من كل اللقطات</button>
                    {!readyOnly && <button className="btn btn-ghost min-h-9 px-2 text-xs" disabled={off} onClick={orderOn}>✏️ اكتب تعديل عليه</button>}
                    <button className="btn btn-ghost min-h-9 px-2 text-xs" onClick={() => setSelected(null)}>إلغاء التحديد</button>
                  </div>
                </div>
              ) : <p className="text-xs font-extrabold leading-6">👆 اضغط على أي شي في الرسمة تحدده وتشيله من اللقطة (مجانًا)</p>}
              <details>
                <summary className="cursor-pointer text-xs font-extrabold leading-6">🧩 طبقات لقطة {shotIdx + 1} ({groups.length}){hidden.length ? ` · مشال منها ${hidden.length}` : ""}</summary>
                <div className="flex flex-wrap gap-1 pt-1">
                  {groups.map((g) => {
                    const uids = g.map((l) => l.uid), gone = uids.every((u) => hidden.includes(u));
                    return (
                      <span key={uids[0]} className={`inline-flex items-center rounded-lg border ${uids.includes(selected ?? "") ? "border-[#ffb300]" : "border-line"}`}>
                        <button type="button" className={`min-h-9 px-2 text-xs font-bold ${gone ? "line-through opacity-60" : ""}`} onClick={() => pickLayer(uids[0])}>{g[0].name}{g.length > 1 ? ` ×${g.length}` : ""}</button>
                        <button type="button" className="min-h-9 px-2 text-xs" disabled={off} aria-label={`${gone ? "رجّع" : "شل"} ${g[0].name} ${gone ? "في" : "من"} لقطة ${shotIdx + 1}`} onClick={() => change(hideLayers(plan, shotIdx, uids, !gone))}>{gone ? "🚫" : "👁"}</button>
                      </span>
                    );
                  })}
                </div>
              </details>
              {hidden.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-xs font-bold text-muted">مشال من لقطة {shotIdx + 1}:</span>
                  {layers.filter((l) => hidden.includes(l.uid)).map((l) => (
                    <button key={l.uid} type="button" className="btn btn-ghost min-h-9 px-2 text-xs" disabled={off} onClick={() => change(hideLayers(plan, shotIdx, [l.uid], false))}>↩️ رجّع {l.name}</button>
                  ))}
                </div>
              )}
              {past.length > 0 && <button className="btn btn-ghost min-h-9 w-full text-xs" disabled={off} onClick={() => change(past[past.length - 1], true)}>↩️ تراجع عن آخر تغيير</button>}
            </div>
          )}
          {typeof asset?.meta.said === "string" && !edited && !working && <p className="text-xs font-bold leading-6">🎬 {asset.meta.said}</p>}
          {Array.isArray(asset?.meta.changed) && !edited && !working && <p className="text-xs leading-6 text-muted">✅ اللي تغيّر فعلًا: {(asset.meta.changed as string[]).join("، ")}</p>}
          {cutsTooFast(plan, model) && <p className="text-xs font-bold leading-6 text-red-700">⚠️ {plan.shots.length} {plan.shots.length > 10 ? "لقطة" : "لقطات"} في {plan.duration} ثانية سريعة على {VIDEO_MODELS[model!].label}: يدمج اللقطات مع بعض. HappyWan أضبط للتقطيع السريع.</p>}
          {!working && !readyOnly && (
            <div className="space-y-1" role="group" aria-label="شكل التخطيط" data-plan-looks>
              <p className="text-xs font-extrabold leading-6">🧍 شكل الشخصيات في التخطيط (مجانًا)</p>
              <div className="grid grid-cols-2 gap-1">
                {LOOKS.map(([id, label]) => {
                  const on = (plan.look ?? "mannequin") === id;
                  return <button key={id} type="button" aria-pressed={on} className={`btn ${on ? "btn-primary" : "btn-ghost"} min-h-11 px-2 text-xs`} disabled={off} onClick={() => { if (!on) change({ ...plan, look: id }); }}>{label}</button>;
                })}
              </div>
              <p className="text-xs leading-6 text-muted">{LOOKS.find(([id]) => id === (plan.look ?? "mannequin"))![2]}</p>
            </div>
          )}
          <div className="space-y-2 rounded-lg bg-surface-2 p-2" data-plan-shots>
            <p className="text-xs font-extrabold leading-6">{readyOnly ? "✏️ اضغط على أي لقطة وعدّلها بالأزرار" : "✏️ عدّل أي لقطة: اكتب تحتها وش تبي، واللي ما تكتب فيها تبقى مثل ما هي"}{saving === "saving" ? " · نحفظ…" : saving === "saved" ? " · انحفظ ✓" : ""}</p>
            {plan.shots.map((sh, i) => (
              <div key={i} className={`space-y-1 rounded-lg border p-2 ${i === shotIdx ? "border-[var(--film-blue)]" : "border-line"}`}>
                <button type="button" className="block w-full text-start text-xs font-extrabold leading-5" onClick={() => { setPicked(i); setJump({ t: sh.from + 0.01 }); }}>
                  ▶ لقطة {i + 1} · <span dir="ltr">{sh.from.toFixed(1)}–{sh.to.toFixed(1)}s</span>{sh.name && <span className="block font-bold text-muted">{sh.name}</span>}
                </button>
                {!readyOnly && <textarea id={`plan-${genId}-${i + 1}`} className="input min-h-10 w-full text-sm" rows={1} value={notes[i + 1] ?? ""} disabled={off} onFocus={() => setPicked(i)} aria-label={`تعديل لقطة ${i + 1}`} onChange={(e) => write(i + 1, e.target.value)} placeholder="مثلًا: قرّب من وجهه وخله يركض أسرع" />}
                {i === picked && !working && (
                  <div className="flex flex-wrap gap-1" aria-label="تعديل سريع مجاني">
                    {(Object.keys(PLAN_NUDGES) as PlanNudge[]).map((op) => (
                      <button key={op} className="btn btn-ghost min-h-8 px-2 text-xs" disabled={off} onClick={() => change(nudgeShot(plan, i, op))}>{PLAN_NUDGES[op]}</button>
                    ))}
                    <span className="self-center text-xs text-muted">الأزرار مجانية</span>
                  </div>
                )}
              </div>
            ))}
            {!readyOnly && <textarea className="input min-h-10 w-full text-sm" rows={1} value={notes[0] ?? ""} disabled={off} aria-label="تعديل على التخطيط كله" onChange={(e) => write(0, e.target.value)} placeholder="تعديل على التخطيط كله (زيد لقطة، احذف، رتّب…)" />}
            {!readyOnly && !working && written.length > 0 && <button className="btn btn-primary min-h-9 w-full text-xs" disabled={off} onClick={sendOrders}>📐 نفّذ التعديلات ({written.length}) (من رصيدك)</button>}
          </div>
          {approved && !readyOnly && <p className="text-xs font-extrabold text-teal">✅ معتمد · ينرسل مع فيديو {genId} مرجعًا للكاميرا والقطعات ومسار الحركة</p>}
          {working === "record" && <div className="flex items-center gap-2 text-xs font-bold"><Spinner /> نسجّل التخطيط… {Math.round(progress * 100)}٪</div>}
          {!working && (
            <div className="flex flex-wrap gap-2">
              {!approved && !readyOnly && <button className="btn btn-primary min-h-9 flex-1 text-xs" disabled={off} onClick={approve}>✅ اعتمد التخطيط</button>}
              <button className="btn btn-ghost min-h-9 px-3 text-xs" disabled={off} onClick={() => ask({ on: false })}>🗑 شيل التخطيط</button>
            </div>
          )}
          {!working && templates("📚 بدّل القالب (مجانًا)")}
        </>
      )}
      {picking && <PlanTemplates cast={cast} ratio={ratio} busy={off} replaces={Boolean(asset)} error={error} onPick={pickTemplate} onClose={closeTemplates} />}
      {!picking && !working && (error || job?.error) && <p className="error-box">{error || job?.error}</p>}
    </div>
  );
}
