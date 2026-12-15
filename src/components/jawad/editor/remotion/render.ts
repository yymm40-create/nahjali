"use client";

// «🎬 قوالب الموشن»: one template rendered in this browser (WebCodecs) into a see-through WebM file.
import { renderMediaOnWeb } from "@remotion/web-renderer";
import { overPicture, templateById, type TplProps } from "./templates";

/** `background`: a picture under the template (a carousel slide) — then an ordinary MP4 instead of a see-through WebM */
export async function renderTemplate(o: { id: string; props: TplProps; seconds: number; width: number; height: number; fps: number; background?: string | null; onProgress?: (p: number) => void }): Promise<File> {
  const tpl = templateById(o.id);
  if (!tpl) throw new Error("ما لقينا هذا القالب.");
  const props = { ...tpl.defaults, ...o.props };
  const { getBlob } = await renderMediaOnWeb({
    composition: { id: `rmt-${tpl.id}`, component: o.background ? overPicture(tpl.Component, o.background) : tpl.Component, durationInFrames: Math.max(1, Math.round(o.seconds * o.fps)), fps: o.fps, width: o.width, height: o.height },
    inputProps: props,
    ...(o.background ? { container: "mp4" as const, videoCodec: "h264" as const } : { container: "webm" as const, videoCodec: "vp9" as const, transparent: true }),
    muted: true,
    onProgress: ({ progress }) => o.onProgress?.(progress),
  });
  const blob = await getBlob();
  const label = String(props.main ?? props.title1 ?? props.text ?? props.name ?? props.label ?? "").slice(0, 24);
  // (the name ends in .webm so the editor knows it may be see-through and draws what is under it)
  return o.background ? new File([blob], `${tpl.name}.mp4`, { type: "video/mp4" }) : new File([blob], `${tpl.name}${label ? ` · ${label}` : ""}.webm`, { type: "video/webm" });
}
