"use client";

import { ANIME_MODELS, type AnimeScene, type AnimeState } from "@config/film-anime-studio";
import { VIDEO_MODELS, VOICE_FILES } from "@config/film";
import { linesOf, outgrown, tightLines, voiceBlock, voicesFor } from "@/lib/film/voices-first";
import OwnVoice, { type VoiceTrackView } from "./OwnVoice";

/** Each line's finished voice, by the line's key. */
export type VoicesView = Record<string, { url: string | null; ms: number; changed: boolean }>;
/** The generators that take finished voices, for the person who is choosing one. */
export const VOICED_MODELS = ANIME_MODELS.filter((m) => VOICE_FILES[m]).map((m) => VIDEO_MODELS[m].label);

/**
 * «🎙️ أصوات الحوار» of a generation (a scene, or a one-generation group of `scenes`): its lines' finished voices, which go
 * with its video so that each character speaks in his own. The better way, never a gate (the owner, 29 December 2026).
 */
export default function SceneVoices({ endpoint, s, scenes, elements, voices, track, act, onVoices, disabled, onDone }: {
  endpoint: string;
  /** the scene as it is generated (`prompt`: the one that will be sent, when the page has it) */
  s: AnimeScene;
  scenes: AnimeScene[];
  elements: AnimeState["elements"];
  voices: VoicesView;
  /** his own one recording of the dialogue: it goes in their place */
  track?: VoiceTrackView;
  act: (body: Record<string, unknown>, label?: string) => Promise<unknown>;
  /** opens «🎙️ الأصوات» */
  onVoices: () => void;
  disabled: boolean;
  onDone: () => void;
}) {
  const lines = linesOf(elements, scenes, voices);
  const go = voicesFor(s, scenes, lines);
  const blocked = voiceBlock(s);
  const own = !!track && !blocked;
  const ready = lines.length - go.missing.length;
  const tight = go.pack && !own && s.prompt ? tightLines(s.prompt, lines) : [];
  const names = tight.map((l) => `«${l.line.length > 32 ? `${l.line.slice(0, 32)}…` : l.line}»`).join("، ");
  const label = VIDEO_MODELS[s.model].label;
  const goes = go.pack && !own;
  return (
    <div className={`space-y-2 rounded-xl border p-2 ${goes ? "border-teal bg-teal/5" : "border-line"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-xs font-extrabold leading-5">
          🎙️ أصوات الحوار{lines.length ? ` · ${ready} من ${lines.length} جاهزة` : ""}
          <span className="block font-bold text-muted">{!lines.length ? "ما فيه حوار هنا." : blocked ?? "الأفضل تجهّزها قبل التوليد: تنرسل معه، ويتكلم كل واحد بصوته وشفايفه عليه. مب إجباري، بدونها يتكلم المولّد بأصوات من عنده."}</span>
        </p>
        {go.missing.some((l) => !l.off) && <button type="button" className="btn btn-ghost min-h-8 px-3 text-xs" disabled={disabled} onClick={onVoices}>🎙️ {ready ? "كمّل الباقي" : "جهّز الأصوات"}</button>}
      </div>
      {lines.length > 0 && (
        <ol className="max-h-64 space-y-1 overflow-y-auto">
          {lines.map((l) => {
            const v = voices[l.key];
            return (
              <li key={l.key} className="flex flex-wrap items-center gap-2 text-xs leading-6">
                <span className="min-w-40 flex-1"><b>{l.speaker}:</b> {l.line}</span>
                {l.ms && v?.url ? <audio controls preload="none" src={v.url} aria-label={`صوت: ${l.line}`} className="h-8 w-44" /> : <span className="font-bold text-muted">{l.off ? "مطفية من مشهدها" : v?.changed ? "تغيّرت الجملة بعد صوتها" : "بدون صوت"}</span>}
              </li>
            );
          })}
        </ol>
      )}
      {ready > 0 && !blocked && !own && (
        <label className="flex items-center gap-2 text-xs font-extrabold">
          <input type="checkbox" checked={s.voices !== false} disabled={disabled} onChange={(e) => void act({ action: "voices_send", genId: s.id, on: e.target.checked }, "🎙️ أحفظ…")} /> أرسلها مع التوليد
        </label>
      )}
      {own ? <p className="text-xs font-bold">🎧 ينرسل تسجيلك الواحد بدالها.</p> : go.pack ? <p className="text-xs font-bold">✅ {go.missing.length ? `الجاهزة تنرسل مع التوليد، والباقي يقوله ${label} بصوت من عنده.` : "تنرسل مع التوليد."}</p> : go.why === "off" ? <p className="text-xs font-bold text-muted">ما راح تنرسل. تقدر تركّبها بعد التوليد من «🎚️ مونتاج الصوت».</p> : go.text && ready > 0 && !blocked ? <p className={`text-xs font-bold leading-6 ${go.why === "long" ? "text-red-700" : "text-muted"}`}>{go.why === "long" ? "⏱️ " : ""}{go.text}</p> : null}
      {!own && go.longer && <button type="button" className="btn btn-ghost min-h-8 px-3 text-xs" disabled={disabled} onClick={() => void act({ action: "scene_save", scene: { id: go.longer!.scene, seconds: go.longer!.seconds } }, "⏱️ أطوّل المشهد…")}>⏱️ طوّل {go.longer.scene.split("-").pop()} لين {go.longer.seconds} ث</button>}
      {tight.length > 0 && <p className="text-xs font-bold leading-6 text-amber-800">⏱️ {names} أطول من {tight.length > 1 ? "لقطاتها" : "لقطتها"} بالبرومبت. {outgrown(s.prompt, s.promptVoices, lines) ? "المخرج يكتبه من جديد على أصواتك أول ما تضغط «ولّد»." : "اضغط «✍️ خل المخرج يكتب البرومبت» يكتبه على أصواتك، أو طوّل اللقطة بيدك."}</p>}
      {(goes || own) && s.model === "pixverse-v7" && <p className="text-xs font-bold leading-6 text-red-700">⚠️ PixVerse أحيانًا ما ينطق الجملة القصيرة. إذا طلعت بدون صوت ركّبها من «🎚️ مونتاج الصوت»، أو ولّدها على HappyWan.</p>}
      <details open={!!track}>
        <summary className="cursor-pointer text-xs font-extrabold">عندك تسجيل واحد {lines.length ? "للحوار كله" : "لصيحة أو كلام"}؟</summary>
        <div className="pt-2"><OwnVoice endpoint={endpoint} genId={s.id} track={track} blocked={blocked} busy={disabled} onDone={onDone} /></div>
      </details>
    </div>
  );
}
