"use client";

// «قوالب الموشن»'s window: pick a template → its settings with a live Remotion preview → «حطه في التايملاين» renders it
// in this browser (WebCodecs, no server) as a see-through WebM and hands the file back. Opened again from a clip on the
// timeline it starts from that clip's own settings, and the new file takes the old one's place.

import { useMemo, useState } from "react";
import { Player } from "@remotion/player";
import { renderTemplate } from "./render";
import { MOTION_TEMPLATES, overPicture, templateById, type TplProps } from "./templates";

export interface TplSource {
  id: string;
  props: TplProps;
  seconds: number;
}

export default function TemplateWindow({ width, height, fps, start, background, onClose, onDone }: { width: number; height: number; fps: number; /** a clip opened again: its template and settings */ start?: TplSource | null; /** a carousel slide's picture under the template (an MP4 comes out) */ background?: string | null; onClose: () => void; onDone: (file: File, tpl: TplSource) => void | Promise<void> }) {
  const [id, setId] = useState<string | null>(start?.id ?? null);
  const tpl = id ? templateById(id) : null;
  const [props, setProps] = useState<TplProps>(() => (start ? { ...(templateById(start.id)?.defaults ?? {}), ...start.props } : {}));
  const [seconds, setSeconds] = useState<number>(start?.seconds ?? 0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const secs = seconds || tpl?.seconds || 3;
  const frames = Math.max(1, Math.round(secs * fps));
  // the preview keeps the project's shape, fitted into the window
  const scale = Math.min(300 / width, 420 / height);
  const pick = (tid: string) => {
    const t = templateById(tid);
    if (!t) return;
    setId(tid);
    setProps({ ...t.defaults });
    setSeconds(t.seconds);
  };
  const inputProps = useMemo(() => props, [props]);

  const render = async () => {
    if (!tpl) return;
    setError("");
    setBusy("نجهّز…");
    try {
      const file = await renderTemplate({ id: tpl.id, props, seconds: secs, width, height, fps, background, onProgress: (p) => setBusy(`نرندر على جهازك… ${Math.round(p * 100)}٪`) });
      await onDone(file, { id: tpl.id, props, seconds: secs });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "ما قدرنا نرندر القالب على هذا الجهاز.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/60 p-3" dir="rtl" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col gap-3 overflow-hidden rounded-2xl border border-jw-line bg-jw-surface p-4 text-jw-text shadow-2xl">
        <div className="flex items-center justify-between">
          <b>🎬 قوالب الموشن</b>
          <button type="button" className="rounded px-2 hover:bg-jw-surface-3" onClick={onClose} disabled={!!busy} aria-label="سكّر">
            ✕
          </button>
        </div>
        {!tpl ? (
          <div className="grid grid-cols-2 gap-2 overflow-auto sm:grid-cols-3">
            {MOTION_TEMPLATES.map((t) => (
              <button key={t.id} type="button" className="rounded-xl border border-jw-line p-3 text-start hover:border-jw-accent" onClick={() => pick(t.id)}>
                <div className="text-2xl">{t.icon}</div>
                <b className="block">{t.name}</b>
                <span className="text-xs text-jw-muted">{t.hint}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 gap-3 overflow-hidden max-sm:flex-col">
            {/* (left-to-right around the player: inside a right-to-left page its scaled canvas would be placed off the box) */}
            <div dir="ltr" className="shrink-0 self-center overflow-hidden rounded-xl" style={{ width: width * scale, height: height * scale, background: "repeating-conic-gradient(#2a2d35 0% 25%, #1d1f25 0% 50%) 50% / 24px 24px" }}>
              <Player component={background ? overPicture(tpl.Component, background) : tpl.Component} inputProps={inputProps} durationInFrames={frames} fps={fps} compositionWidth={width} compositionHeight={height} style={{ width: width * scale, height: height * scale }} controls loop autoPlay acknowledgeRemotionLicense />
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto">
              {!start && (
                <button type="button" className="self-start text-xs text-jw-muted underline" onClick={() => setId(null)}>
                  ← قالب ثاني
                </button>
              )}
              <b>
                {tpl.icon} {tpl.name}
              </b>
              <label className="flex items-center justify-between gap-2 text-sm">
                <span>المدة (ثانية)</span>
                <input type="number" className="jw-input w-24" min={0.5} max={60} step={0.1} value={secs} onChange={(e) => setSeconds(Math.max(0.5, Math.min(60, Number(e.target.value) || tpl.seconds)))} />
              </label>
              {tpl.fields.map((fd) => (
                <label key={fd.key} className="flex items-center justify-between gap-2 text-sm">
                  <span className="shrink-0">{fd.label}</span>
                  {fd.type === "color" ? (
                    <input type="color" value={String(props[fd.key] ?? "#ffffff")} onChange={(e) => setProps((p) => ({ ...p, [fd.key]: e.target.value }))} />
                  ) : fd.type === "number" ? (
                    <input type="number" className="jw-input w-28" min={fd.min} max={fd.max} step={fd.step} value={Number(props[fd.key] ?? 0)} onChange={(e) => setProps((p) => ({ ...p, [fd.key]: Number(e.target.value) }))} />
                  ) : (
                    <input type="text" className="jw-input min-w-0 flex-1" value={String(props[fd.key] ?? "")} onChange={(e) => setProps((p) => ({ ...p, [fd.key]: e.target.value }))} />
                  )}
                </label>
              ))}
              {error && <p className="error-box text-sm">{error}</p>}
              <button type="button" className="jw-btn-primary mt-auto" disabled={!!busy} onClick={() => void render()}>
                {busy ?? (background ? "✅ حطه على الشريحة" : start ? "✅ حدّث المقطع في التايملاين" : "⬇️ حطه في التايملاين")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
