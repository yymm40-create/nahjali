"use client";

import GptImagePicker from "@/components/jawad/GptImagePicker";
import { useBranch } from "./branch";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/jawad/Icon";
import { OUTPUT_KINDS, SOURCE_MODES, type SourceMode } from "@config/jawad/student";
import { kindOffered } from "@config/jawad/khateeb";
import { newKey, post } from "./client";
import { KIND_LOOK, KindSample, STEP_LOOK, Tile } from "./look";
import { ErrorLine, useAsync } from "./ui";
import RobotFace from "@/components/RobotFace";

const STAGE_INDEX: Record<string, number> = { sources: 0, review: 0, understanding: 1, scope: 2, outputs: 2 };

/** «الطالب الذكي» is a conversation (the owner, 20 December 2026). */
const TALK_HOW = [
  { emoji: "💬", grad: STEP_LOOK[0].grad, title: "قل لـ{A} وش تبي", text: "مراجعة، شرح، بحث، تحضير، أو سؤال سريع. اضغط أو اكتب بكلامك، وهالأسئلة كلها ببلاش." },
  { emoji: "📎", grad: STEP_LOOK[1].grad, title: "حط مادتك، واختر وش يقرا", text: "PDF، صور، نص، رابط فيديو، أو خلّه يبحث لك. تحدد الصفحات اللي تبيها بس، فيصير أسرع وأرخص." },
  { emoji: "✨", grad: STEP_LOOK[2].grad, title: "النتيجة في المحادثة", text: "وبعدها إذا تبي: PDF، Word، عرض، صوت، خريطة ذهنية، اختبار، مطوية، أو فيديو شرح بالكود." },
];
const TALK_STARTERS = ["أبي أراجع للاختبار", "اشرح لي درس بطريقة أسهل", "عندي سؤال سريع", "أبي بحث عن موضوع"];

const HOW = [
  { emoji: "📤", grad: STEP_LOOK[0].grad, title: "اسم المادة ومحتواها", text: "اكتب اسمها، وحط ملفاتك: PDF، صور، يوتيوب، تسجيل، نص — أو خلّ {A} يبحث لك." },
  { emoji: "🧠", grad: STEP_LOOK[1].grad, title: "اعتمد الفهم", text: "{A} يفرّغ ويقرأ كل شي، ويقول لك وش فهم، وأنت تعتمد." },
  { emoji: "✨", grad: STEP_LOOK[2].grad, title: "اختر النواتج", text: "ملخص، شرح، اختبار، عرض، صوت… ولكل واحد مستواه (خفيف، متوسط، عميق) وعدد صفحاته." },
];

export default function StudentHome({
  name,
  projects,
  loginHref = null,
}: {
  /** materials this person can still make (null: no limit) */
  name: string;
  /** signed-out visitor: where to sign in before making anything */
  loginHref?: string | null;
  projects: { id: string; title: string; level: string; stage: string; last_activity_at: string; expiresAt: string }[] | null;
}) {
  const { assistant: A, base, face, branch } = useBranch();
  const router = useRouter();
  const formRef = useRef<HTMLElement>(null);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<SourceMode>("files");
  const [focus, setFocus] = useState("");
  const [where, setWhere] = useState("");
  const [auto, setAuto] = useState(true);
  const { busy, error, run } = useAsync();

  // stays "busy" until the next page opens, so the button never looks like it did nothing
  const [going, setGoing] = useState(false);
  // «الطالب الذكي»: every new material is a conversation; what was typed here is its first message
  const [first, setFirst] = useState("");
  // Arrived from JAWAD's home with what they typed: it names the material and the form is brought into view
  useEffect(() => {
    const idea = new URLSearchParams(window.location.search).get("idea")?.trim();
    if (!idea) return;
    window.history.replaceState(null, "", window.location.pathname);
    const t = setTimeout(() => {
      setTitle((cur) => cur || idea.slice(0, 80));
      setFirst((cur) => cur || idea.slice(0, 500));
      document.getElementById("new-material")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const startTalk = (said?: string) => {
    if (loginHref) {
      setGoing(true);
      router.push(loginHref);
      return;
    }
    return run(async () => {
      const r = await post<{ id: string }>("/api/jawad/student/projects", { title: "محادثة جديدة", level: "", audience: "", branch, talk: true });
      const t = (said ?? first).trim();
      if (t) await post(`/api/jawad/student/projects/${r.id}`, { action: "talk", text: t, key: newKey() }).catch(() => null);
      setGoing(true);
      router.push(`${base}/${r.id}`);
    });
  };
  const create = () => {
    if (loginHref) {
      setGoing(true);
      router.push(loginHref);
      return;
    }
    return run(async () => {
      if (mode === "research" && !title.trim() && !focus.trim()) throw new Error(`اكتب اسم المادة أو المعلومات اللي تبي ${A} يبحث عنها.`);
      const r = await post<{ id: string }>("/api/jawad/student/projects", {
        title: title.trim() || focus.trim().slice(0, 80) || `مادة ${new Date().toLocaleDateString("ar-SA", { day: "numeric", month: "long" })}`,
        // no school level or purpose to pick any more (the owner's choice): each output has its own level instead
        level: "",
        audience: "",
        branch,
        brief: { purpose: "understand", purposeNote: "", mode, focus: focus.trim(), where: where.trim(), auto },
      });
      // «صادق يبحث لي»: no material page — the research starts now, and the page carries on by itself to the outputs
      // (a refusal — not enough coins — is shown on the next page, where it can be started again)
      if (mode === "research") await post(`/api/jawad/student/projects/${r.id}`, { action: "research_material", focus: focus.trim() || title.trim(), where: where.trim(), confirm: true, key: newKey() }).catch(() => null);
      setGoing(true);
      // the query keeps both choices even before SQL 0035 (no brief saved)
      const q = [mode === "research" ? "go=research" : "", auto ? "" : "auto=0"].filter(Boolean).join("&");
      router.push(`${base}/${r.id}${q ? `?${q}` : ""}`);
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-16 px-4 py-8 sm:px-6 sm:py-12">
      {/* ───────── hero ───────── */}
      <section className="st-rise grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-5">
          <span className="jw-chip !px-3 !py-1 !text-sm">✨ {name} · JAWAD AI</span>
          {branch === "khateeb" ? (
            <>
              <h1 className="text-4xl leading-tight font-extrabold sm:text-5xl">
                حضّر <span className="st-gradient-text">خطبتك</span>،
                <br />
                واصنع من مادتك أي شيء
              </h1>
              <p className="max-w-xl text-lg text-jw-muted">ارفع مادتك، أو خلّ {A} يبحث ويسأل «الذكاء الإسلامي» من مكتبته بمصادرها، ويكتب لك خطبة المنبر على المنهج — وأنت تعتمد كل خطوة.</p>
            </>
          ) : (
            <>
              <h1 className="text-4xl leading-tight font-extrabold sm:text-5xl">
                ذاكر <span className="st-gradient-text">بذكاء</span>،
                <br />
                واصنع من مادتك أي شيء
              </h1>
              <p className="max-w-xl text-lg text-jw-muted">قل لـ{A} وش تبي، ويقرا بس الصفحات اللي تحددها، ويكتب لك النتيجة في المحادثة. وبعدها إذا تبي، يحولها PDF أو Word أو عرض أو صوت أو اختبار أو فيديو شرح.</p>
            </>
          )}
          {/* «صادق»: the section's assistant, by name */}
          <p className="inline-flex items-center gap-2 rounded-full border border-jw-line bg-jw-surface px-4 py-1.5 text-sm font-bold">
            <RobotFace id={face} size={22} /> معك {A}، مساعدك الذكي: يقرأ ويفهم ويبحث ويصنع
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="jw-btn jw-btn-primary !min-h-12 !px-7 !text-base" onClick={() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}>
              <Icon name="plus" size={18} /> {branch === "khateeb" ? "ابدأ مادة جديدة" : "ابدأ محادثة"}
            </button>
            {loginHref && (
              <a href={loginHref} className="jw-btn !min-h-12 !px-6">
                تسجيل الدخول
              </a>
            )}
            {projects && projects.length > 0 && (
              <a href="#my-materials" className="jw-btn !min-h-12 !px-6">
                موادي ({projects.length})
              </a>
            )}
          </div>
        </div>
        <div className="relative hidden h-72 lg:block" aria-hidden style={{ perspective: 900 }}>
          <div className="st-float absolute top-6 right-10" style={{ animationDuration: "8s" }}>
            <div className="st-book" style={{ transform: "scale(1.5)" }}>
              <span className="back" />
              <span className="pages" />
              <span className="cover" />
            </div>
          </div>
          <div className="st-float absolute top-40 left-6" style={{ animationDelay: "-3s" }}>
            <div className="st-pencil">
              <span className="face" />
              <span className="face b" />
              <span className="face c" />
              <span className="tip" />
              <span className="eraser" />
            </div>
          </div>
          <div className="st-float absolute top-2 left-16" style={{ animationDelay: "-5s", animationDuration: "10s" }}>
            <div className="st-cube">
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
          <div className="st-float absolute right-44 bottom-2" style={{ animationDelay: "-2s" }}>
            <div className="st-star" />
          </div>
        </div>
      </section>

      {/* ───────── how it works ───────── */}
      <section className="space-y-5" aria-labelledby="how">
        <h2 id="how" className="st-section-title text-xl">كيف يعمل؟</h2>
        <ol className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {(branch === "khateeb" ? HOW : TALK_HOW).map((h, i) => (
            <li key={h.title} className="jw-panel st-rise space-y-3 p-5" style={{ animationDelay: `${i * 0.08}s` }}>
              <div className="flex items-center justify-between">
                <Tile emoji={h.emoji} grad={h.grad} />
                <span className="text-3xl font-black text-jw-surface-3">{i + 1}</span>
              </div>
              <b className="block text-lg">{h.title.replaceAll("{A}", A)}</b>
              <p className="text-sm text-jw-muted">{h.text.replaceAll("{A}", A)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ───────── what you can make ───────── */}
      <section className="space-y-5" aria-labelledby="make">
        <h2 id="make" className="st-section-title text-xl">ماذا تصنع من مادتك؟</h2>
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {OUTPUT_KINDS.filter((k) => kindOffered(branch, k.kind)).map((k, i) => (
            <li key={k.kind} className="jw-panel st-rise space-y-3 p-4 transition-transform hover:-translate-y-1" style={{ animationDelay: `${i * 0.06}s` }}>
              <KindSample kind={k.kind} />
              <div className="flex items-center gap-2">
                <Tile emoji={KIND_LOOK[k.kind].emoji} grad={KIND_LOOK[k.kind].grad} size={34} />
                <b>{k.name.replaceAll("صادق", A)}</b>
              </div>
              <p className="text-xs text-jw-muted">{k.blurb.replaceAll("صادق", A)}</p>
            </li>
          ))}
          <li className="st-rise flex flex-col justify-center gap-2 rounded-[22px] p-5 text-white shadow-xl" style={{ background: "linear-gradient(135deg,#7c3aed,#db2777 55%,#f97316)" }}>
            <span className="text-2xl">🪄</span>
            <b className="text-lg">بـ GPT Image 2</b>
            <p className="text-sm text-white/90">عروض تُرسم شرائحها كاملة كلوحات فنية — أجمل بكثير.</p>
          </li>
        </ul>
      </section>

      {/* ───────── new material: a conversation with صادق (the old form stays for «الخطيب الذكي») ───────── */}
      {branch !== "khateeb" && (
        <section ref={formRef} className="jw-panel st-rise mx-auto max-w-3xl space-y-5 p-6 sm:p-8" aria-labelledby="new-material">
          <div className="space-y-1 text-center">
            <RobotFace id={face} size={56} />
            <h2 id="new-material" className="text-2xl font-bold">
              ابدأ محادثة مع {A}
            </h2>
            <p className="text-sm text-jw-muted">قل له وش تبي بكلامك، أو اضغط ابدأ ويسألك هو. أول الأسئلة ببلاش.</p>
          </div>
          <textarea
            className="jw-textarea"
            rows={3}
            value={first}
            onChange={(e) => setFirst(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void startTalk();
              }
            }}
            placeholder={`مثال: أبي ملخص للفصل الثالث من كتاب العلوم للاختبار`}
            aria-label={`رسالتك الأولى إلى ${A}`}
          />
          <div className="flex flex-wrap justify-center gap-2">
            {TALK_STARTERS.map((t) => (
              <button key={t} type="button" className="jw-btn !min-h-9 !rounded-full !px-4 !text-sm" disabled={busy || going} onClick={() => startTalk(t)}>
                {t}
              </button>
            ))}
          </div>
          <GptImagePicker />
          <ErrorLine error={error} />
          <div className="text-center">
            <button type="button" className="jw-btn jw-btn-primary !min-h-12 !px-10 !text-base" onClick={() => startTalk()} disabled={busy || going}>
              {busy || going ? <span className="jw-spinner !border-white/40 !border-t-white" aria-hidden /> : <Icon name="sparkles" size={18} />}
              {loginHref ? "سجّل دخولك وابدأ" : going ? "جارٍ الفتح…" : "ابدأ المحادثة"}
            </button>
          </div>
        </section>
      )}
      {branch === "khateeb" && (
      <section ref={formRef} className="jw-panel st-rise mx-auto max-w-3xl space-y-6 p-6 sm:p-8" aria-labelledby="new-material">
        <div className="space-y-1 text-center">
          <span className="text-4xl" aria-hidden>
            🎒
          </span>
          <h2 id="new-material" className="text-2xl font-bold">
            مادة جديدة
          </h2>
          <p className="text-sm text-jw-muted">اكتب اسم المادة واختر من وين المحتوى، وبعدها تحط ملفاتك.</p>
        </div>
        {/* «نسخة GPT Image»: the pictures of the student's outputs (pages, slides, maps, illustrations) follow this pick */}
        <GptImagePicker />
        <div>
          <label className="jw-label" htmlFor="st-title">اسم المادة</label>
          <input id="st-title" className="jw-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: علوم — الفصل الثالث: الخلية" />
        </div>
        <div className="space-y-2">
          <span className="jw-label">من وين المحتوى؟</span>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="مصدر المعلومات">
            {SOURCE_MODES.map((x) => (
              <button key={x.id} type="button" role="radio" aria-checked={mode === x.id} onClick={() => setMode(x.id)} className={`rounded-2xl border p-3 text-start transition-all ${mode === x.id ? "border-transparent bg-white ring-4 ring-violet-300" : "border-jw-line bg-white hover:-translate-y-0.5"}`}>
                <b className="block text-sm">{x.label}</b>
                <span className="block text-[11px] text-jw-muted">{x.hint}</span>
              </button>
            ))}
          </div>
          {mode !== "files" && (
            <textarea className="jw-textarea" rows={3} value={focus} onChange={(e) => setFocus(e.target.value)} placeholder={`وش المعلومات اللي تبي ${A} يبحث عنها؟ مثال: دورة حياة الخلية بمنهج الصف الثاني متوسط، مع أمثلة`} aria-label={`ما يبحث عنه ${A}`} />
          )}
          {mode === "research" && (
            <div className="space-y-1">
              <span className="text-sm font-semibold">وين يبحث؟ (اختياري)</span>
              <textarea className="jw-textarea" rows={2} value={where} onChange={(e) => setWhere(e.target.value)} placeholder={`الصق رابط موقع أو أكثر، أو اكتب المصدر (مثل: منهج وزارة التربية). يلتزم فيها ${A} ولا يبحث في غيرها.`} aria-label={`وين يبحث ${A}`} />
              <p className="text-[11px] text-jw-faint">بعد «ابدأ» يبحث {A} ويكتب المادة ويفهمها لحاله، وتوصل على طول لاختيار النواتج. البحث يُخصم بسعره الفعلي.</p>
            </div>
          )}
        </div>
        <AutoSwitch on={auto} onChange={setAuto} />
        <ErrorLine error={error} />
        <div className="text-center">
          <button type="button" className="jw-btn jw-btn-primary !min-h-12 !px-10 !text-base" onClick={create} disabled={busy || going}>
            {busy || going ? <span className="jw-spinner !border-white/40 !border-t-white" aria-hidden /> : <Icon name="sparkles" size={18} />}
            {loginHref ? "سجّل دخولك وابدأ" : going ? "جارٍ الفتح…" : "ابدأ"}
          </button>
          {loginHref && <p className="mt-2 text-xs text-jw-muted">التصفح مفتوح للجميع. لتصنع من مادتك سجّل دخولك أولًا، وترجع هنا مباشرة.</p>}
        </div>
      </section>
      )}

      {/* ───────── my materials ───────── */}
      {!loginHref && (
      <section id="my-materials" aria-labelledby="mine" className="space-y-5">
        <h2 id="mine" className="st-section-title text-xl">موادي</h2>
        {projects === null ? (
          <p className="jw-panel p-5 text-sm text-jw-muted">القسم قيد التجهيز.</p>
        ) : projects.length === 0 ? (
          <p className="jw-panel p-5 text-center text-sm text-jw-muted">ما عندك مواد بعد — ابدأ أول مادة من الأعلى 👆</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => {
              const i = STAGE_INDEX[p.stage] ?? 0;
              return (
                <li key={p.id}>
                  <Link href={`${base}/${p.id}`} className="jw-panel block space-y-3 p-5 transition-transform hover:-translate-y-1">
                    <div className="flex items-center gap-3">
                      <Tile emoji={STEP_LOOK[i].emoji} grad={STEP_LOOK[i].grad} size={40} />
                      <div className="min-w-0">
                        <b className="block truncate">{p.title || "مادة"}</b>
                        <span className="text-xs text-jw-muted">{p.level || "—"}</span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2 overflow-hidden rounded-full bg-jw-surface-3">
                        <div className="h-full rounded-full" style={{ width: `${((i + 1) / 3) * 100}%`, background: "var(--st-grad)" }} />
                      </div>
                      <span className="text-xs text-jw-muted">المرحلة: {STEP_LOOK[i].label}</span>
                    </div>
                    <span className="block text-[11px] text-jw-faint">تُحذف {new Date(p.expiresAt).toLocaleDateString("ar")} إن لم تُستخدم</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      )}
    </div>
  );
}

/** «صادق يكمل تلقائيًا»: on, he reads, understands and makes everything by himself; off, the student moves each step. */
export function AutoSwitch({ on, onChange, compact = false }: { on: boolean; onChange: (on: boolean) => void; compact?: boolean }) {
  const { assistant: A } = useBranch();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`flex w-full items-center gap-3 rounded-2xl border bg-white text-start transition-all ${compact ? "p-2 !w-auto" : "p-3"} ${on ? "border-violet-200" : "border-jw-line"}`}
    >
      <span className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-violet-600" : "bg-jw-surface-3"}`} aria-hidden>
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${on ? "right-0.5" : "right-5"}`} />
      </span>
      <span className="min-w-0">
        <b className="block text-sm">🤖 {A} يكمل الخطوات تلقائيًا: {on ? "شغّال" : "طافي"}</b>
        {!compact && <span className="block text-[11px] text-jw-muted">{on ? "يقرأ ويفهم ويصنع لحاله، وأنت تشوف النتيجة." : "أنت تنتقل كل خطوة بنفسك: تراجع الفهم وخطة كل ناتج وتعتمدها قبل التصنيع."}</span>}
      </span>
    </button>
  );
}
