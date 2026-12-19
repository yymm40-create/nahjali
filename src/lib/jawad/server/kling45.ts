// Kling 4.5 on fal: what is sent for each mode. Pure: the job engine (jobs.ts) signs the links, finds a draft's id and
// sends the request. Schemas checked 2026-12-20 (fal.ai/models/kling/v4.5-preview/*): text-to-video (prompt, duration,
// aspect_ratio, resolution), image-to-video (start_image_url / end_image_url, the shape follows the pictures) and
// draft-to-video (draft_id of a 480p result of the same account, at most 14 days old).

import { K45_BASE, K45_RATIOS, k45Res, k45Sec } from "@config/jawad/kling45";
import { ProviderError } from "./providers/common";

type K45Input = { modelId: string; settings: Record<string, unknown>; prompt: string; refs: { kind: string; role: string }[]; urls: string[] };

export function kling45Request(o: K45Input): { model: string; input: Record<string, unknown> } {
  const s = o.settings;
  const prompt = o.prompt.trim();
  const common = { duration: k45Sec(s), resolution: k45Res(s) };
  const at = (role: string) => o.refs.findIndex((r) => r.role === role);
  const first = at("first_frame");
  const last = at("last_frame");
  if (first >= 0 || last >= 0) {
    return {
      model: `${K45_BASE}/image-to-video`,
      input: { ...common, ...(prompt ? { prompt } : {}), ...(first >= 0 ? { start_image_url: o.urls[first] } : {}), ...(last >= 0 ? { end_image_url: o.urls[last] } : {}) },
    };
  }
  if (!prompt) throw new ProviderError("rejected", "اكتب وصف الفيديو.", "kling 4.5: no prompt");
  return { model: `${K45_BASE}/text-to-video`, input: { ...common, prompt, aspect_ratio: K45_RATIOS.includes(String(s.ratio)) ? String(s.ratio) : "16:9" } };
}

/** «اعتمد بـ1080p»: the same shot again at full quality; jobs.ts puts the draft's id in settings.draftId. */
export function kling45FinalRequest(o: K45Input): { model: string; input: Record<string, unknown> } {
  const id = String(o.settings.draftId ?? "");
  if (!id) throw new ProviderError("rejected", "ما لقينا المسودة؛ يمكن انتهت مدتها (١٤ يوم).", "kling 4.5 final: no draft id");
  return { model: `${K45_BASE}/draft-to-video`, input: { draft_id: id } };
}
