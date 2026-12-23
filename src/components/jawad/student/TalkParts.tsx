"use client";

// The pieces of صادق's messages (StudentTalk): the choices as buttons (the opening's four as cards), the exam points, a
// drawing made in code, whether the student explained it right, a test to answer here, and its correction. Every button
// is also a phrase the student can type (config/jawad/student-talk.ts).

import { useState } from "react";
import type { TalkCheck, TalkDrawing, TalkMsg, TalkOption } from "@config/jawad/student-talk";
import { drawingHtml } from "@/lib/jawad/student/drawing";
import type { Chapter, Question } from "@/lib/jawad/student/model";
import { isChoice, LETTERS } from "@/lib/jawad/student/quiz";
import Coined from "@/components/Coined";
import Riyal from "@/components/Riyal";
import type { OutputView } from "./client";

/** **bold** and ==highlight== as the writer marks them, and a price («¤2.50») with the coin's logo. */
export const rich = (s: string) =>
  s.split(/(\*\*[^*]+\*\*|==[^=]+==)/g).map((part, i) =>
    part.startsWith("**") ? <b key={i}>{part.slice(2, -2)}</b> : part.startsWith("==") ? <mark key={i} className="rounded bg-amber-200/70 px-0.5">{part.slice(2, -2)}</mark> : <Coined key={i} text={part} size={13} />,
  );

// ───────────────────────────── the choices ─────────────────────────────

const ROWS: Record<"study" | "file", string> = { study: "كمّل المذاكرة", file: "حوّلها لملف" };

/** The choices under a message: the opening's four as cards, then rows of buttons (each row named when there are two). */
export function TalkOptions({ options, disabled, onPick }: { options: TalkOption[]; disabled: boolean; onPick: (id: string) => void }) {
  const main = options.filter((o) => o.group === "main");
  const rows = [
    { key: "study", title: ROWS.study, list: options.filter((o) => o.group === "study") },
    { key: "file", title: ROWS.file, list: options.filter((o) => o.group === "file") },
    { key: "", title: "", list: options.filter((o) => !o.group) },
  ].filter((r) => r.list.length);
  const named = rows.filter((r) => r.title).length > 1;
  return (
    <div className="space-y-2.5" role="group" aria-label="اختر أو اكتب">
      {main.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {main.map((o) => (
            <button key={o.id} type="button" className="rounded-2xl border border-violet-200 bg-white px-4 py-3 text-start shadow-sm transition hover:border-violet-400 hover:bg-violet-50 disabled:opacity-60" disabled={disabled} onClick={() => onPick(o.id)}>
              <b className="block">{o.label}</b>
              {o.hint && <span className="mt-0.5 block text-xs leading-5 text-jw-muted">{o.hint}</span>}
            </button>
          ))}
        </div>
      )}
      {rows.map((r) => (
        <div key={r.key} className="space-y-1.5">
          {named && r.title && <p className="text-xs font-bold text-jw-muted">{r.title}</p>}
          <div className="flex flex-wrap gap-2">
            {r.list.map((o) => (
              <button key={o.id} type="button" className={`jw-btn !min-h-10 !rounded-full !px-4 !text-sm ${o.id === "go" ? "jw-btn-primary" : ""}`} disabled={disabled} onClick={() => onPick(o.id)}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ───────────────────────────── «ركّز على هذي قبل الاختبار» ─────────────────────────────

/** The points likely to come up, each tagged; the panel says it is an expectation from the material, not a statistic. */
export function FocusPanel({ c }: { c: Chapter }) {
  const items = c.blocks.flatMap((b) => b.items);
  const note = c.blocks.find((b) => b.t === "p")?.text;
  const english = /^[A-Za-z]/.test(c.title);
  return (
    <section className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-3 sm:p-4" dir={english ? "ltr" : "rtl"}>
      <h3 className="font-extrabold text-rose-700">📌 {c.title}</h3>
      {note && <p className="mt-0.5 text-xs leading-5 text-jw-muted">{note}</p>}
      <ul className="mt-2.5 space-y-2">
        {items.map((it, i) => (
          <li key={i} className="rounded-xl bg-white px-3 py-2">
            <span className="me-2 inline-block rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-white">{english ? "often asked" : "يتكرر غالبًا"}</span>
            <b dir="auto">{rich(it.title)}</b>
            {it.text && (
              <span className="mt-0.5 block text-sm text-jw-muted" dir="auto">
                {rich(it.text)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ───────────────────────────── a drawing, a verdict ─────────────────────────────

/** Drawn from صادق's labels by our own code; every word in it is escaped there (lib/jawad/student/drawing). */
export const DrawingView = ({ d }: { d: TalkDrawing }) => <div className="overflow-hidden rounded-2xl" dangerouslySetInnerHTML={{ __html: drawingHtml(d) }} />;

const VERDICTS: Record<NonNullable<TalkMsg["verdict"]>, { text: string; look: string }> = {
  right: { text: "✅ عدل عليك", look: "bg-sky-600" },
  partly: { text: "🟠 قريب، ناقصك شي", look: "bg-orange-500" },
  wrong: { text: "❌ مو كذا", look: "bg-rose-600" },
};
export const Verdict = ({ v }: { v: NonNullable<TalkMsg["verdict"]> }) => <span className={`mb-1.5 inline-block rounded-full px-3 py-1 text-sm font-bold text-white ${VERDICTS[v].look}`}>{VERDICTS[v].text}</span>;

// ───────────────────────────── a correction ─────────────────────────────

const MARKS = {
  right: { icon: "✅", look: "border-sky-300 bg-sky-50" },
  partly: { icon: "🟠", look: "border-orange-300 bg-orange-50" },
  wrong: { icon: "❌", look: "border-rose-300 bg-rose-50" },
} as const;

export function CheckCard({ c }: { c: TalkCheck }) {
  const right = c.items.filter((x) => x.mark === "right").length;
  return (
    <article className="jw-panel space-y-3 p-3 sm:p-4" aria-label="التصحيح">
      <header className="flex flex-wrap items-center gap-3">
        <b className="text-2xl text-violet-700">{c.percent}٪</b>
        <span className="text-sm text-jw-muted">
          {right} صح من {c.items.length}
        </span>
        <span className="h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-violet-100" aria-hidden>
          <span className="block h-full rounded-full bg-violet-600" style={{ width: `${c.percent}%` }} />
        </span>
      </header>
      {(c.strong.length > 0 || c.weak.length > 0) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {c.strong.length > 0 && <Points title="💪 نقاط قوتك" list={c.strong} look="bg-sky-50 text-sky-900" />}
          {c.weak.length > 0 && <Points title="🎯 ركّز على هذي (نقاط ضعفك)" list={c.weak} look="bg-rose-50 text-rose-900" />}
        </div>
      )}
      <ol className="space-y-2">
        {c.items.map((x, i) => (
          <li key={i} className={`rounded-xl border px-3 py-2 ${MARKS[x.mark].look}`}>
            <p className="font-semibold" dir="auto">
              {MARKS[x.mark].icon} {x.n}. {rich(x.question)}
            </p>
            <p className="mt-1 text-sm" dir="auto">
              <span className="text-jw-muted">جوابك: </span>
              {x.yours || "ما جاوبت"}
            </p>
            {x.mark !== "right" && (
              <p className="text-sm font-semibold" dir="auto">
                <span className="font-normal text-jw-muted">الجواب الصح: </span>
                {x.correct}
              </p>
            )}
            {x.why && (
              <p className="mt-1 text-sm leading-6" dir="auto">
                <b>ليش؟ </b>
                {rich(x.why)}
              </p>
            )}
          </li>
        ))}
      </ol>
    </article>
  );
}

const Points = ({ title, list, look }: { title: string; list: string[]; look: string }) => (
  <div className={`rounded-xl px-3 py-2 text-sm ${look}`}>
    <b>{title}</b>
    <ul className="mt-1 list-disc space-y-0.5 ps-5">
      {list.map((x) => (
        <li key={x} dir="auto">
          {x}
        </li>
      ))}
    </ul>
  </div>
);

// ───────────────────────────── «اختبرني» ─────────────────────────────

/** The test, answered here. `open`: the latest one and nothing is running (an older one is only read). */
export function TalkQuiz({ o, open, busy, onSubmit }: { o: OutputView; open: boolean; busy: boolean; onSubmit: (answers: Record<string, string>) => void }) {
  const questions = (o.content as { questions?: Question[] } | null)?.questions ?? [];
  const [a, setA] = useState<Record<string, string>>({});
  if (!questions.length) return null;
  const set = (i: number, v: string) => setA((x) => ({ ...x, [i]: v }));
  const done = questions.filter((_, i) => a[i]?.trim()).length;
  return (
    <article className="jw-panel space-y-4 p-3 sm:p-4" aria-label={o.title}>
      <h2 className="font-extrabold" dir="auto">
        🎯 {o.title}
      </h2>
      <ol className="space-y-4">
        {questions.map((q, i) => (
          <li key={i} className="space-y-2">
            <p className="font-semibold" dir="auto">
              {i + 1}. {rich(q.question)}
            </p>
            {isChoice(q) ? (
              <div className={q.type === "tf" ? "flex flex-wrap gap-2" : "grid gap-2 sm:grid-cols-2"} role="radiogroup" aria-label={`السؤال ${i + 1}`}>
                {q.options.map((op, k) => {
                  const on = a[i] === op;
                  return (
                    <button
                      key={op}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={!open || busy}
                      className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-start text-sm transition ${on ? "border-violet-600 bg-violet-600 font-bold text-white" : "border-jw-line-strong bg-white hover:border-violet-400"} disabled:cursor-default`}
                      onClick={() => set(i, op)}
                    >
                      {q.type === "mcq" && <span className={`shrink-0 font-bold ${on ? "" : "text-violet-700"}`}>{LETTERS[k]})</span>}
                      <span dir="auto">{op}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <textarea className="jw-textarea !min-h-16 w-full" rows={2} value={a[i] ?? ""} dir="auto" disabled={!open || busy} placeholder="اكتب جوابك…" aria-label={`جواب السؤال ${i + 1}`} onChange={(e) => set(i, e.target.value)} />
            )}
          </li>
        ))}
      </ol>
      {open && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="jw-btn jw-btn-primary !min-h-11" disabled={busy || !done} onClick={() => onSubmit(a)}>
            ✅ صحّح لي
          </button>
          <span className="text-xs text-jw-muted">
            جاوبت {done} من {questions.length}. الاختيارات تصحيحها ببلاش.
          </span>
        </div>
      )}
    </article>
  );
}

// ───────────────────────────── the code's free limit ─────────────────────────────

/** What is left of a code's free limit, and when it ends. */
export function GiftChip({ gift }: { gift: { left: number; until: string | null } }) {
  return (
    <span className="jw-chip !border-rose-200 !bg-rose-50 !px-3 !py-1 !text-sm" title={gift.until ? `ينتهي ${new Date(gift.until).toLocaleString("ar")}` : undefined}>
      🎁 باقي <Riyal halalas={gift.left} size={13} />
      {gift.until && <span className="text-xs text-jw-muted">لين {new Date(gift.until).toLocaleString("ar", { weekday: "short", hour: "numeric", minute: "2-digit" })}</span>}
    </span>
  );
}
