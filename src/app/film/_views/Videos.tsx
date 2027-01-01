import { klingDraftOpen } from "@/lib/film/director";
import { generationOrder } from "@config/film-continuity";
import { credits } from "@/lib/film/credits";
import Coined from "@/components/Coined";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireFilmUser, requireProject } from "@/lib/film/access";
import { rangeEditOf } from "@/lib/film/range-edit-server";
import { checkVideos, directorVersions, directorVideos, purgeOldVideos } from "@/lib/film/director";
import { voiceReadiness } from "@/lib/film/voice-track";
import { voicesReady } from "@/lib/film/voices";
import { realFaceReady } from "@/lib/jawad/server/providers/realface";
import { sandReady } from "@/lib/jawad/server/providers/sand";
import { falReady } from "@/lib/jawad/server/providers/fal";
import { projectCost } from "@/lib/film/usage";
import { latestJob } from "@/lib/film/sheets";
import { FILM_BUCKET } from "@/lib/film/types";
import { VIDEO_MODELS, type VideoModel } from "@config/film";
import { can } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { dialogueSource, startingMode } from "@/lib/film/dialogue-source";
import { loadRuntime } from "@/lib/jawad/server/runtime";
import VideosWorkspace from "../[id]/videos/VideosWorkspace";
import { projectKind } from "@config/film";
import { adReferenceVideo } from "@/lib/film/ad-brand";
import { plansOf } from "@/lib/film/video-plan";
import { unlimitedStatus } from "@/lib/jawad/server/unlimited";
import { subsToday } from "@/lib/jawad/server/subscriptions";
import { FILM_TRIAL_PLAN } from "@config/jawad/subscriptions";


import { storage } from "@/lib/storage";
export default async function VideosView({ id, base }: { id: string; base: string }) {
  const { user, allowed } = await requireFilmUser(`${base}/${id}/videos`);
  if (!allowed) redirect(base);
  const project = await requireProject(id, user.id);
  if (project.stage === "screenwriter") redirect(`${base}/${id}/script`);
  if (project.stage === "sheets") redirect(`${base}/${id}/sheets`);

  await purgeOldVideos(project);
  const videosRunning = await checkVideos(project);
  const [versions, videos, cost, job, spoken, handoff] = await Promise.all([
    directorVersions(id),
    directorVideos(id),
    projectCost(id),
    latestJob(id, "director"),
    voiceReadiness(id).catch(() => []),
    // «مصدر الحوار»: the person's answer to the screenwriter's question, every shot starts on it
    createAdminClient().from("film_versions").select("body").eq("project_id", id).eq("stage", "screenwriter").eq("kind", "handoff").eq("status", "approved").order("version", { ascending: false }).limit(1).maybeSingle(),
  ]);
  // «📣 إعلان»: the reference ad's own video, sent with every Wan 3.0 generation
  const refVideo = projectKind(project) === "ad" ? await adReferenceVideo(id) : null;
  // «📐 تخطيط الفيديو»: each generation's approved, recorded plan goes with its video (its seconds are charged too)
  const plans = await plansOf(id);
  const planSecOf = (g: string) => {
    const p = plans.find((x) => x.ref_key === `${g}:P` && x.status === "approved" && x.storage_path);
    return p ? Math.max(1, Math.round(Number(p.meta?.seconds ?? 0) || 0)) : 0;
  };
  const source = dialogueSource((handoff.data as { body?: string } | null)?.body);
  const map = versions.filter((v) => v.kind === "dir_map" && v.status === "approved").at(-1)?.data.generation_map ?? [];
  const approved = versions.filter((v) => v.kind === "dir_generation" && v.status === "approved");
  if (!approved.length) redirect(`${base}/${id}/director`);
  // Generations in the map's order; each with its latest approved version
  // «بداية ونهاية كل لقطة»: a generation that continues another comes after it (the order to make them in)
  const ids = [...new Set([...generationOrder(map), ...approved.map((v) => v.ref_key)])].filter((g) => approved.some((v) => v.ref_key === g));
  const generations = ids.map((g) => {
    const v = approved.filter((x) => x.ref_key === g).at(-1)!;
    // After video notes: the director's understanding as options, then the revised generation awaiting approval
    const q = versions.filter((x) => x.kind === "dir_questions" && x.ref_key === g).at(-1);
    const r = versions.filter((x) => x.kind === "dir_generation" && x.ref_key === g).at(-1);
    return {
      id: g,
      name: map.find((m) => m.id === g)?.name ?? "",
      // «بداية ونهاية كل لقطة»: the generation it continues from (made after it), and where it starts and ends
      after: map.find((m) => m.id === g)?.after ?? "",
      stateIn: map.find((m) => m.id === g)?.state_in ?? "",
      stateOut: map.find((m) => m.id === g)?.state_out ?? "",
      model: v.data.video_model ?? "seedance-2.5",
      durationSec: v.data.duration_sec ?? 10,
      ratio: v.data.ratio ?? "16:9",
      audio: v.data.generate_audio ?? true,
      // how many reference pictures the director attached (each model takes only so many)
      refs: (v.data.references ?? []).length,
      planSec: planSecOf(g),
      // «الأصوات قبل الفيديو»: this shot's spoken lines, and whether each one's audio is made
      lines: spoken.filter((l) => l.genId === g).map((l) => ({ key: l.key, speaker: l.speaker, line: l.line, spoken: l.spoken })),
      questions: q?.status === "awaiting_approval" ? { id: q.id, body: q.body, items: q.data.questions ?? [] } : null,
      revision: r?.status === "awaiting_approval" ? { id: r.id, body: r.body } : null,
    };
  });

  // JAWAD AI's video section, when this person may use it (only inside JAWAD AI): «التعديل الذكي» and its videos
  const rt = base.startsWith("/jawad-ai") ? await loadRuntime() : null;
  const videoSection = rt?.sections.find((s) => s.implementation === "studio:video" && s.enabled);
  const studioPath = videoSection && (await can(user.email, "video")) ? videoSection.path : null;

  // Short-lived links: one to watch, one that downloads the file
  const kept = videos.filter((v) => v.storage_path);
  const watch = kept.length ? ((await storage.from(FILM_BUCKET).createSignedUrls(kept.map((v) => v.storage_path!), 3600)).data ?? []) : [];
  const links: Record<string, { url: string; download: string }> = {};
  for (const [i, v] of kept.entries()) {
    const d = await storage.from(FILM_BUCKET).createSignedUrl(v.storage_path!, 3600, { download: `${project.title}-${v.ref_key}.mp4` });
    links[v.id] = { url: watch[i]?.signedUrl ?? "", download: d.data?.signedUrl ?? "" };
  }

  // «✂️ عدّل قطعة»: a take whose edited pieces are all back is put together in the browser: links to the original and the pieces
  const splices: Record<string, { source: string; videoSec: number; keepSound: boolean; edits: { from: number; to: number; url: string }[]; error?: string }> = {};
  for (const v of videos) {
    const re = rangeEditOf(v);
    if (!re?.splice || v.status !== "generating") continue;
    const src = videos.find((x) => x.id === re.sourceId);
    if (!src?.storage_path || re.edits.some((e) => !e.out)) continue;
    const paths = [src.storage_path, ...re.edits.map((e) => e.out!)];
    const signed = (await storage.from(FILM_BUCKET).createSignedUrls(paths, 3600)).data ?? [];
    if (signed.length !== paths.length || signed.some((x) => !x.signedUrl)) continue;
    splices[v.id] = { source: signed[0].signedUrl, videoSec: re.videoSec, keepSound: re.keepSound, edits: re.edits.map((e, i) => ({ from: e.from, to: e.to, url: signed[i + 1].signedUrl })), ...(re.spliceError ? { error: re.spliceError } : {}) };
  }

  // «تجربة صانع الأفلام» (code ali14): the seconds of Wan 3.0 left in it, shown above the shots (null: no trial running)
  const trial = (await subsToday(user.id).catch(() => [])).find((x) => x.plan === FILM_TRIAL_PLAN.key && x.live);
  const trialSecondsLeft = trial && falReady() ? (trial.video?.fastLeft ?? 0) : null;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        {project.series_id && <Link href={`${base}/${id}`} className="text-sm font-bold text-muted">→ {project.title}</Link>}
        <h1 className={project.series_id ? "display text-4xl" : "display text-2xl"}>🎬 توليد الفيديو</h1>
        <p className="text-sm font-bold text-muted">
          {trialSecondsLeft !== null
            ? "آخر خطوة: اختر مدة كل لقطة وولّد. فيديو تجربتك يطلع بصوته، والأصوات المنفصلة اختيارية وتنخصم من محفظتك."
            : "آخر قرار قبل التوليد: ولّد أصوات كل مقطع أول (تروح مع الفيديو مرجعًا فتتحرك الشفاه عليها)، ثم اختر الجودة وولّد."}{" "}
          الفيديو حتى الآن <span><Coined text={credits(cost.byService.seedance ?? 0, "video")} /></span>
        </p>
      </header>
      <VideosWorkspace
        projectId={id}
        stage={project.stage}
        generations={generations}
        // the lip-sync takes (a feature since removed) are not shown, failed or not
        videos={videos.filter((v) => !v.meta?.lipsync).map((v) => ({
          id: v.id,
          ref_key: v.ref_key,
          status: v.status,
          error: v.error,
          resolution: String(v.meta?.resolution ?? ""),
          ratio: String(v.meta?.ratio ?? ""),
          removed: Boolean(v.meta?.removed_at),
          createdAt: v.created_at,
          url: links[v.id]?.url ?? "",
          download: links[v.id]?.download ?? "",
          note: typeof v.meta?.montage_note === "string" ? (v.meta.montage_note as string) : "",
          edited: Boolean(v.meta?.edited),
          refVideoSec: Number(v.meta?.refVideoSec) || 0,
          // Kling 4.5: a 480p draft «اعتمد بـ1080p» can still finish
          ...(klingDraftOpen(v) ? { draftOpen: true } : {}),
          ...(splices[v.id] ? { splice: splices[v.id] } : {}),
          rangeEdits: rangeEditOf(v)?.edits.map((e) => ({ from: e.from, to: e.to, note: e.note, padded: e.padded })) ?? undefined,
          heldUntil: typeof (v.meta?.held as { until?: unknown } | undefined)?.until === "string" ? String((v.meta!.held as { until: string }).until) : undefined,
        }))}
        // «لامحدود»: the person's running passes (the film's videos under one are free)
        passes={(await unlimitedStatus(user.id).catch(() => [])).map((p) => ({ pass: p.pass, fastLeft: p.fastLeft }))}
        adRefVideoSec={refVideo?.seconds ?? 0}
        videosRunning={videosRunning}
        job={job ? { status: job.status, error: job.error } : null}
        trialVideosLeft={null}
        trialSecondsLeft={trialSecondsLeft}
        editsLeft={null}
        studioPath={studioPath}
        voicesOn={voicesReady()}
        realFaceOn={realFaceReady()}
        wanOn={falReady()}
        magiOn={sandReady()}
        lastModel={[...videos].reverse().map((v) => String(v.meta?.model ?? "")).find((m) => m in VIDEO_MODELS) as VideoModel | undefined}
        dialogueStart={startingMode(source, voicesReady())}
        dialogueSource={source}
        rewind={Boolean(project.series_id)}
      />
      <Link href={`${base}/${id}/edit`} className="card flex items-center gap-3 p-4 font-extrabold">
        <span className="text-2xl" aria-hidden>✂️</span>
        <span className="flex-1">
          الخطوة الأخيرة: المونتاج
          <span className="block text-xs font-bold text-muted">نركّب مقاطعك بترتيب المخرج في نسخة أولى، وتصدّر الفيلم كاملًا.</span>
        </span>
        <span aria-hidden>←</span>
      </Link>
    </div>
  );
}
