// «🎬 استوديو الإعلانات» on a made ad (config/film-ad.ts): «🔁 نسخة من إعلانك» — a new project copied from the ad up to its
// approved screenplay (lib/film/rewind forkProject: nothing paid is copied twice), where the screenwriter changes ONE thing
// and keeps everything else — and «🔮 توقّع أداء الإعلان», Claude's honest score of the screenplay before anything is
// generated. Server only.

import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { callClaudeJson, claudeCost } from "./anthropic";
import { forkProject } from "./rewind";
import { scriptAction, scriptVersions } from "./script";
import { adPlanOf } from "./ad-brand";
import { journeyIntakeText, normalizeJourneyIntake } from "./intake";
import { AD_PREDICT_PARTS, AD_PREDICT_RULES, adVariant, adVariantOrder } from "@config/film-ad";
import type { FilmProject } from "./types";

const db = () => createAdminClient();
const clip = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** The ad's newest screenplay (the approved one first). */
async function adScreenplay(projectId: string): Promise<string> {
  const versions = await scriptVersions(projectId);
  const screenplays = versions.filter((v) => v.kind === "screenplay");
  return (screenplays.filter((v) => v.status === "approved").at(-1) ?? screenplays.at(-1))?.body ?? "";
}

/**
 * «🔁 نسخة من إعلانك»: a copy of the ad up to its approved screenplay, named for its change, and the screenwriter's order
 * in it (the copy's next screenplay changes only that). The original is left as it is. Returns the copy's id.
 */
export async function makeAdVariant(project: FilmProject, user: { id: string; email?: string | null }, changeRaw: unknown, noteRaw: unknown): Promise<{ id: string }> {
  if (!adPlanOf(project)) throw new UserError("النسخ للإعلانات بس.", 400);
  const change = adVariant(changeRaw);
  if (!change) throw new UserError("اختر وش تبي يتغير في النسخة.", 400);
  const note = clip(noteRaw, 400);
  if (change.note && !note) throw new UserError(`اكتب ${change.id === "language" ? "اللغة أو اللهجة" : change.id === "offer" ? "العرض أو السعر" : change.id === "audience" ? "الجمهور أو السوق" : "التغيير"} اللي تبيه.`, 400);
  const versions = await scriptVersions(project.id);
  if (!versions.some((v) => v.kind === "screenplay" && v.status === "approved")) throw new UserError("اعتمد سيناريو الإعلان أول، وبعدها سوّ منه نسخ.", 409);
  const { id } = await forkProject(project, "screenwriter");
  const title = `${project.title.replace(/ \((من هنا|نسخة)[^)]*\)$/, "")} (نسخة: ${change.ar})`.slice(0, 80);
  await db().from("film_projects").update({ title }).eq("id", id);
  const { data: copy } = await db().from("film_projects").select("*").eq("id", id).single();
  if (!copy) throw new UserError("تعذّر فتح النسخة؛ جرّب مرة ثانية.", 502);
  await scriptAction(copy as FilmProject, user, { action: "revise", text: adVariantOrder(change, note, project.title), mode: "direct" });
  return { id };
}

const PREDICT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["score", "verdict", "parts", "risks", "fixes"],
  properties: {
    score: { type: "integer" },
    verdict: { type: "string" },
    parts: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "score", "why"], properties: { id: { type: "string", enum: AD_PREDICT_PARTS.map((p) => p.id) }, score: { type: "integer" }, why: { type: "string" } } } },
    risks: { type: "array", items: { type: "string" } },
    fixes: { type: "array", items: { type: "string" } },
  },
} as const;

export interface AdPrediction {
  score: number;
  verdict: string;
  parts: { id: string; ar: string; score: number; why: string }[];
  risks: string[];
  fixes: string[];
}

/** A prediction as kept and shown (scores clamped, each part once in the list's order). */
export function normalizePrediction(raw: unknown): AdPrediction {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const n = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  const parts = Array.isArray(r.parts) ? (r.parts as Record<string, unknown>[]) : [];
  return {
    score: n(r.score, 100),
    verdict: clip(r.verdict, 300),
    parts: AD_PREDICT_PARTS.flatMap((p) => {
      const hit = parts.find((x) => x && x.id === p.id);
      return hit ? [{ id: p.id, ar: p.ar, score: n(hit.score, 10), why: clip(hit.why, 300) }] : [];
    }),
    risks: (Array.isArray(r.risks) ? r.risks : []).map((x) => clip(x, 300)).filter(Boolean).slice(0, 6),
    fixes: (Array.isArray(r.fixes) ? r.fixes : []).map((x) => clip(x, 400)).filter(Boolean).slice(0, 5),
  };
}

/** «🔮 توقّع أداء الإعلان»: Claude's score of the ad's newest screenplay with its plan (kept with the project). */
export async function predictAd(project: FilmProject): Promise<{ prediction: AdPrediction; usd: number }> {
  if (!adPlanOf(project)) throw new UserError("التوقّع للإعلانات بس.", 400);
  const screenplay = await adScreenplay(project.id);
  if (!screenplay.trim()) throw new UserError("خل السيناريست يكتب سيناريو الإعلان أول.", 409);
  let plan = "";
  try {
    plan = journeyIntakeText(normalizeJourneyIntake(project.intake));
  } catch {
    plan = "";
  }
  const r = await callClaudeJson<AdPrediction>({
    system: AD_PREDICT_RULES,
    turns: [{ role: "user", content: [plan ? `## خطة الإعلان\n${plan}` : "", project.target_duration_sec ? `المدة: ${project.target_duration_sec} ثانية` : "", `## سيناريو الإعلان\n${screenplay.slice(0, 30000)}`].filter(Boolean).join("\n\n") }],
    schema: PREDICT_SCHEMA,
    maxTokens: 3000,
    effort: "medium",
  });
  const prediction = normalizePrediction(r.data);
  // kept with the project's ad plan, so the page shows the last one
  const intake = project.intake && typeof project.intake === "object" ? (project.intake as Record<string, unknown>) : {};
  await db().from("film_projects").update({ intake: { ...intake, adPrediction: { ...prediction, at: new Date().toISOString() } } }).eq("id", project.id);
  return { prediction, usd: claudeCost(r.usage) };
}
