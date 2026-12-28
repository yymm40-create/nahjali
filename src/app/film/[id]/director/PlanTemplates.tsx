"use client";

// «📚 لقطات جاهزة»: the sheet of ready camera-and-blocking patterns (config/film-plan-templates.ts) of «📐 تخطيط الفيديو».
// Each shows a still of its key moment drawn by the plan's own stage, one after another once the sheet is open.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Spinner from "@/components/Spinner";
import type { PlanPlace } from "@config/film-plan";
import { buildTemplate, PLACE_LABELS, PLAN_TEMPLATES, planCast, templateBlock, templateNeeds, type PlanTemplate } from "@config/film-plan-templates";
import type { TemplateChoice } from "@/lib/film/video-plan";

/** The stills already drawn on this page: template, how many characters and the aspect → a picture. */
const stills = new Map<string, string>();
const STILL_SECONDS = 10;

/** One template's key moment, with as many (unnamed) characters as the generation has, or the nearest it holds. */
async function drawStill(t: PlanTemplate, count: number, ratio: string): Promise<string> {
  const id = `${t.id}|${count}|${ratio}`;
  const old = stills.get(id);
  if (old) return old;
  const { createPlanStage, planVideoSize } = await import("@/components/film/plan-stage");
  const size = planVideoSize(ratio), k = 360 / Math.max(size.w, size.h), w = Math.round(size.w * k), h = Math.round(size.h * k);
  const plan = buildTemplate(t, { cast: planCast(Array.from({ length: count }, (_, i) => ({ id: `CHR-0${i + 1}`, name: String(i + 1) }))), duration: STILL_SECONDS, ratio });
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const stage = createPlanStage(canvas, plan, w, h);
  try {
    stage.seek(t.still * STILL_SECONDS);
    const url = canvas.toDataURL("image/jpeg", 0.8);
    stills.set(id, url);
    return url;
  } finally {
    stage.dispose();
    // a browser holds few drawing contexts at once: this one is given back now, so the plan's own stage never loses its
    canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

export default function PlanTemplates({ cast, ratio, busy, replaces, error, onPick, onClose }: { cast: { id: string; name: string }[]; ratio: string; busy: boolean; /** a plan is there now: the template takes its place */ replaces: boolean; error: string; onPick: (choice: TemplateChoice) => void; onClose: () => void }) {
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const [hero, setHero] = useState("");
  const [place, setPlace] = useState("");
  const [picked, setPicked] = useState("");
  const count = cast.length;

  useEffect(() => {
    let alive = true;
    void (async () => {
      for (const t of PLAN_TEMPLATES) {
        // a breath between two stills, so the page never freezes
        await new Promise((r) => setTimeout(r, 30));
        if (!alive) return;
        try {
          const url = await drawStill(t, Math.min(t.max, Math.max(t.min, count)), ratio);
          if (alive) setPictures((p) => ({ ...p, [t.id]: url }));
        } catch {
          return; // no 3D on this device: the names and lines are enough to choose
        }
      }
    })();
    return () => { alive = false; };
  }, [count, ratio]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  return createPortal(
    <div dir="rtl" role="dialog" aria-modal="true" aria-label="لقطات جاهزة" className="fixed inset-0 z-[300] flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[88dvh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-t-3xl border border-line bg-surface p-4 text-ink sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-extrabold leading-6">
            📚 لقطات جاهزة (مجانًا)
            <span className="block text-xs font-bold text-muted">اختر وحدة وتطلع لك على طول بشخصياتك ومدة لقطتك، وبعدها عدّلها واعتمدها مثل أي تخطيط. المكان يطلع بأشكال بسيطة، بدون مجسمات من شيتاتك.{replaces ? " القالب ياخذ مكان التخطيط الحالي." : ""}</span>
          </p>
          <button type="button" className="btn btn-ghost min-h-9 px-3 text-xs" onClick={onClose} aria-label="إغلاق">✕</button>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-bold">
          {count > 1 && (
            <label className="flex items-center gap-1">البطل
              <select className="min-h-9 rounded-xl border border-line bg-surface px-2" value={hero} onChange={(e) => setHero(e.target.value)}>
                {cast.map((c, i) => <option key={c.id} value={i ? c.id : ""}>{c.name}</option>)}
              </select>
            </label>
          )}
          <label className="flex items-center gap-1">المكان
            <select className="min-h-9 rounded-xl border border-line bg-surface px-2" value={place} onChange={(e) => setPlace(e.target.value)}>
              <option value="">تلقائي</option>
              {(Object.keys(PLACE_LABELS) as PlanPlace[]).map((k) => <option key={k} value={k}>{PLACE_LABELS[k]}</option>)}
            </select>
          </label>
        </div>
        {error && <p className="error-box">{error}</p>}
        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
          {PLAN_TEMPLATES.map((t: PlanTemplate) => {
            const why = templateBlock(t, cast) ?? (place && !t.places.includes(place as PlanPlace) ? `ما يناسب «${PLACE_LABELS[place as PlanPlace]}»` : null);
            return (
              <button key={t.id} type="button" disabled={busy || Boolean(why)} onClick={() => { setPicked(t.id); onPick({ template: t.id, hero, place }); }} className={`space-y-1 rounded-2xl border border-line p-2 text-start ${why ? "opacity-50 grayscale" : "hover:border-[var(--film-blue)]"}`}>
                <span className="relative grid aspect-video w-full place-items-center overflow-hidden rounded-lg bg-surface-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- drawn here on the page, never a file */}
                  {busy && picked === t.id ? <Spinner /> : pictures[t.id] ? <img src={pictures[t.id]} alt="" className="absolute inset-0 h-full w-full object-contain" /> : <span className="text-xl">🎥</span>}
                </span>
                <span className="block text-sm font-extrabold">{t.name}</span>
                <span className="block text-xs font-bold leading-5 text-muted">{t.use}</span>
                <span className="block text-xs font-bold leading-5">{why ? `⚠️ ${why}` : `👥 ${templateNeeds(t)}`}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
