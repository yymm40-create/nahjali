"use client";

import { useState } from "react";
import type { JourneyIntake } from "@/lib/film/intake";
import RobotFace from "@/components/RobotFace";
import { lessonFormat } from "@config/film-lesson";
import { adFormat, adHook, adMotion, adObjective } from "@config/film-ad";

export default function JourneyIntakeCard({ intake, busy, confirmLabel = "صح، اعتمد وابدأ الرحلة", onRecheck, onConfirm, onEdit }: { intake: JourneyIntake; busy: boolean; confirmLabel?: string; onRecheck: (answers: Record<string, string>) => void; onConfirm: () => void; onEdit: () => void }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const blocking = intake.questions.filter((question) => question.required);
  const answered = blocking.every((question) => answers[question.id]?.trim());
  return (
    <section className="space-y-3 rounded-2xl border-2 border-[var(--film-blue)] bg-white/90 p-4" aria-live="polite">
      <header className="flex items-center gap-2">
        <RobotFace id="sajjad" size={28} />
        <div><p className="font-black">سجاد · هذا اللي فهمته</p><p className="text-xs font-bold text-muted">لن يبدأ السيناريو قبل تأكيدك.</p></div>
      </header>
      <p className="whitespace-pre-wrap text-sm font-bold leading-7">{intake.understanding}</p>
      {intake.lesson && <LessonPlanCard plan={intake.lesson} />}
      {intake.ad && <AdPlanCard plan={intake.ad} />}
      {intake.fixedFacts.length > 0 && <List title="ثوابت ما تتغير" items={intake.fixedFacts} />}
      {intake.characters.length > 0 && <List title="الشخصيات" items={intake.characters.map((item) => `${item.name}: ${item.description}`)} />}
      {intake.places.length > 0 && <List title="البيئات" items={intake.places.map((item) => `${item.name}: ${item.description}`)} />}
      {intake.scenePlan.length > 0 && !intake.lesson && !intake.ad && (
        <details className="rounded-xl bg-[var(--film-soft)] p-3" open={intake.scenePlan.length <= 8}>
          <summary className="cursor-pointer text-sm font-black">خريطة المشاهد ({intake.scenePlan.length})</summary>
          <ol className="mt-2 space-y-2 text-xs font-bold leading-6">{intake.scenePlan.map((scene) => <li key={scene.number}><b>{scene.number}. {scene.title}</b> — {scene.summary}{scene.goal && <> · الهدف: {scene.goal}</>}{scene.transition && <> · الانتقال: {scene.transition}</>}</li>)}</ol>
        </details>
      )}
      {intake.episodePlan.length > 0 && (
        <details className="rounded-xl bg-[var(--film-soft)] p-3">
          <summary className="cursor-pointer text-sm font-black">الخطة الأولية للحلقات ({intake.episodePlan.length})</summary>
          <ol className="mt-2 space-y-2 text-xs font-bold leading-6">{intake.episodePlan.map((episode) => <li key={episode.number}><b>{episode.number}. {episode.title}</b> — {episode.summary}<br />المشاهد: {episode.scenes.join("، ")}</li>)}</ol>
        </details>
      )}
      {intake.questions.length > 0 && (
        <div className="space-y-3 rounded-2xl border-2 border-[var(--film-hl)] bg-[var(--film-soft)] p-3">
          <p className="font-black">ناقصني منك هذي الأشياء عشان ما أخمّن:</p>
          {intake.questions.map((question) => (
            <div key={question.id} className="space-y-1.5">
              <p className="text-sm font-extrabold">{question.question}</p>
              {question.why && <p className="text-xs font-bold text-muted">ليش مهم؟ {question.why}</p>}
              <div className="flex flex-wrap gap-1.5">{question.options.map((option) => <button key={option} type="button" className={`rounded-full border px-3 py-1 text-xs font-bold ${answers[question.id] === option ? "border-[var(--film-blue)] bg-[var(--film-blue)] text-white" : "border-black/15 bg-white"}`} onClick={() => setAnswers((current) => ({ ...current, [question.id]: option }))}>{option}</button>)}</div>
              <input className="field text-sm" placeholder="أو اكتب جوابك" value={question.options.includes(answers[question.id] ?? "") ? "" : (answers[question.id] ?? "")} onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))} />
            </div>
          ))}
          <button type="button" className="btn btn-primary w-full" disabled={busy || !answered} onClick={() => onRecheck(answers)}>{busy ? "سجاد يراجع…" : "أرسل الأجوبة وخله يثبت الفهم"}</button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary min-h-11 flex-1" disabled={busy || blocking.length > 0} onClick={onConfirm}>{busy ? "لحظة…" : confirmLabel}</button>
        <button type="button" className="btn btn-ghost min-h-11" disabled={busy} onClick={onEdit}>عدّل فكرتي</button>
      </div>
    </section>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return <div className="rounded-xl bg-surface-2 p-3"><p className="text-sm font-black">{title}</p><ul className="mt-1 list-inside list-disc space-y-1 text-xs font-bold leading-6">{items.map((item) => <li key={item}>{item}</li>)}</ul></div>;
}

/** «🎓 درس لطلابك»: the lesson as سجاد understood it — its shape, its one question and its points in order. */
function LessonPlanCard({ plan }: { plan: NonNullable<JourneyIntake["lesson"]> }) {
  const f = lessonFormat(plan.format);
  return (
    <div className="space-y-1.5 rounded-xl bg-[var(--film-soft)] p-3 text-sm font-bold leading-7">
      <p className="font-black">🎓 خطة الدرس</p>
      {f && <p>{f.icon} الشكل: {f.ar}</p>}
      <p>🎨 الستايل: الانحراف الأسلوبي (بيكسار حديث)</p>
      {plan.question && <p>❓ سؤال الدرس: {plan.question}</p>}
      {plan.audience && <p>👥 الطلاب: {plan.audience}</p>}
      {plan.points.length > 0 && <ol className="list-inside list-decimal space-y-0.5 text-xs">{plan.points.map((p) => <li key={p}>{p}</li>)}</ol>}
    </div>
  );
}

/** «📣 إعلان»: the ad as سجاد understood it — only what the person said and showed, and the reference ad's style. */
function AdPlanCard({ plan }: { plan: NonNullable<JourneyIntake["ad"]> }) {
  const f = adFormat(plan.format);
  const hook = adHook(plan.hookStyle);
  const goal = adObjective(plan.objective);
  const moves = (plan.motions ?? []).map(adMotion).filter((m): m is NonNullable<ReturnType<typeof adMotion>> => !!m);
  return (
    <div className="space-y-1.5 rounded-xl bg-[var(--film-soft)] p-3 text-sm font-bold leading-7">
      <p className="font-black">📣 خطة الإعلان</p>
      {plan.brand && <p>🏷️ البراند: {plan.brand}</p>}
      {plan.product && <p>📦 المنتج: {plan.product}</p>}
      {plan.message && <p>💬 الرسالة: {plan.message}</p>}
      {plan.audience && <p>👥 الجمهور: {plan.audience}</p>}
      {plan.ending && <p>🎬 النهاية: {plan.ending}</p>}
      {f && f.id !== "auto" && <p>{f.icon} النوع: {f.ar}</p>}
      {(plan.hook || hook) && <p>🪝 الهوك{hook ? ` (${hook.ar})` : ""}{plan.hook ? `: ${plan.hook}` : ""}</p>}
      {plan.cta && <p>👉 الدعوة: {plan.cta}</p>}
      {goal && <p>🎯 الهدف: {goal.ar}</p>}
      {plan.language && <p>🗣️ لغة الكلام: {plan.language}</p>}
      {plan.offer && <p>💰 العرض: {plan.offer}</p>}
      {plan.points.length > 0 && <div><p>✅ نقاط البيع:</p><ul className="list-inside list-disc text-xs">{plan.points.map((p) => <li key={p}>{p}</li>)}</ul></div>}
      {moves.length > 0 && <p>🎥 حركات المنتج: {moves.map((m) => m.ar).join("، ")}</p>}
      {plan.colors?.length > 0 && <p className="flex items-center gap-1">🎨 ألوان البراند: {plan.colors.map((c) => <span key={c} className="inline-block size-4 rounded-full border border-black/10" style={{ background: c }} title={c} />)}</p>}
      {plan.voice && <p>🗨️ نبرة البراند: {plan.voice}</p>}
      {plan.productUrl && <p className="break-all">🔗 صفحة المنتج: <span dir="ltr">{plan.productUrl}</span></p>}
      {plan.reference && <p>🔁 الإعلان المرجعي: {plan.reference}</p>}
      {plan.imitate && (
        <details className="text-xs">
          <summary className="cursor-pointer font-black">وش بننقل منه (اللقطات، الكاميرا، الإيقاع)</summary>
          <p className="mt-1 whitespace-pre-wrap leading-6">{plan.imitate}</p>
        </details>
      )}
    </div>
  );
}
