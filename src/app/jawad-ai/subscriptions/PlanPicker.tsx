"use client";

// «الاشتراكات»: the person's own plans (today's share left, renew in one tap), then every plan by group — weekly or
// monthly — with what it gives each day and in all, and one button to pay on our checkout page.

import { useState } from "react";
import Riyal from "@/components/Riyal";
import { FILM_TERMS, PERIOD_DAYS, PERIOD_LABEL, SUBSCRIPTIONS, SUB_GROUPS, filmPlanGives, secondsText, subPrice, type SubPeriod, type SubPlan } from "@config/jawad/subscriptions";
import type { SubToday } from "@/lib/jawad/server/subscriptions";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("ar", { timeZone: "Asia/Riyadh", day: "numeric", month: "long" });

/** What a plan gives a day, and in the whole period (video past 100 seconds in minutes). */
function gives(p: SubPlan, period: SubPeriod): { day: string[]; all: string[]; slow: string[] } {
  const n = PERIOD_DAYS[period];
  // «باقات صانع الأفلام»: the number of videos first, the share and the free slow lane together
  if (p.group === "film") {
    const f = filmPlanGives(p);
    return {
      day: [`حتى ${f.videosDay} فيديو (${secondsText(f.secondsDay)})`, `${f.picturesDay} صورة`, `${f.replies} رد`],
      all: [`${f.videosDay * n} فيديو`, `${f.picturesDay * n} صورة`, `${f.replies * n} رد`],
      slow: [`نصها فوري (${f.videosFast} فيديو و${f.picturesDay / 2} صورة)، والنص الثاني مجاني بانتظار بسيط. الردود بعد حصتها بالسعر العادي`],
    };
  }
  const day: string[] = [];
  const all: string[] = [];
  const slow: string[] = [];
  if (p.images) {
    day.push(`${p.images.daily} صورة`);
    all.push(`${p.images.daily * n} صورة`);
    slow.push(`${p.images.daily} صورة`);
  }
  if (p.video) {
    day.push(`${secondsText(p.video.daily)} فيديو`);
    all.push(`${secondsText(p.video.daily * n)} فيديو`);
    slow.push(`${secondsText(p.video.daily)} على موديل أرخص`);
  }
  if (p.robots) {
    day.push(`حوالي ${p.robots.replies} رد`);
    all.push(`حوالي ${p.robots.replies * n} رد`);
    slow.push(`${SUBSCRIPTIONS.robotSlowReplies} رد مع «الخفيف»`);
  }
  return { day, all, slow };
}

export default function PlanPicker({ plans, mine, login, initialPeriod = "month", now }: { plans: SubPlan[]; mine: SubToday[]; login: string | null; initialPeriod?: SubPeriod; /** the server's clock: the offer's prices are judged by it */ now: number }) {
  const [period, setPeriod] = useState<SubPeriod>(initialPeriod);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  async function buy(plan: string, p: SubPeriod) {
    if (login) return window.location.assign(login);
    if (busy) return;
    setBusy(`${plan}:${p}`);
    setErr("");
    try {
      const r = await fetch("/api/jawad/subscriptions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan, period: p }) });
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !j.url) throw new Error(j.error || "ما قدرنا نفتح صفحة الدفع، جرّب مرة ثانية.");
      window.location.assign(j.url);
    } catch (x) {
      setErr(x instanceof Error ? x.message : "صار خطأ، جرّب مرة ثانية.");
      setBusy("");
    }
  }

  return (
    <div className="ul-in space-y-8 pt-6">
      {mine.length > 0 && (
        <section className="space-y-3" aria-label="اشتراكاتك">
          <h2 className="ul-h2">اشتراكاتك</h2>
          {mine.map((s) => {
            const later = !s.live;
            return (
              <div key={`${s.plan}:${s.start}`} className="rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b>{s.name} · {PERIOD_LABEL[s.period]}</b>
                  <span className="text-sm opacity-75">{later ? `يبدأ ${fmtDate(s.start)}` : `لين ${fmtDate(s.end)}`}</span>
                </div>
                {!later && (
                  <p className="mt-2 text-sm">
                    {s.once ? "باقي في تجربتك" : "باقي لك اليوم"}:{" "}
                    {[s.images ? `${s.images.fastLeft} من ${s.images.daily} صورة` : "", s.video ? `${secondsText(s.video.fastLeft)} من ${secondsText(s.video.daily)} فيديو` : "", s.robots ? `${s.robots.exact ? "" : "حوالي "}${s.robots.repliesLeft} من ${s.robots.replies} رد` : ""].filter(Boolean).join(" · ")}
                    <span className="block text-xs opacity-70">{s.once ? "محاولة لمرة وحدة وما تتجدد. بعد ما تخلص، أي شي زيادة ينخصم من محفظتك." : s.only === "film" ? "تتجدد الساعة ١٢ بالليل. بعد الحصة: الصور والفيديو تكمل مجانًا بانتظار بسيط، والردود بالسعر العادي من رصيدك." : "تتجدد الساعة ١٢ بالليل. وإذا خلصت تكمل مجانًا بانتظار بسيط."}</span>
                  </p>
                )}
                {s.endsSoon && s.once && (
                  <a href="#g-film" className="mt-3 inline-block rounded-full bg-[var(--u-accent)] px-4 py-2 text-sm font-bold text-white">🎬 كمّل بباقة صانع الأفلام</a>
                )}
                {s.endsSoon && !s.once && (
                  <button type="button" className="mt-3 rounded-full bg-[var(--u-accent)] px-4 py-2 text-sm font-bold text-white" disabled={!!busy} onClick={() => buy(s.plan, s.period)}>
                    {busy === `${s.plan}:${s.period}` ? "لحظة…" : "🔁 جدد بضغطة (يبدأ لما يخلص الحالي)"}
                  </button>
                )}
              </div>
            );
          })}
        </section>
      )}

      <div className="flex justify-center">
        <div className="ul-seg" role="radiogroup" aria-label="المدة">
          {(["week", "month"] as SubPeriod[]).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={period === p} className={period === p ? "on" : ""} onClick={() => setPeriod(p)}>
              {PERIOD_LABEL[p]}
            </button>
          ))}
        </div>
      </div>
      {err && <p className="ul-err">{err}</p>}

      {SUB_GROUPS.map((g) => {
        const list = plans.filter((p) => p.group === g.key);
        if (!list.length) return null;
        return (
          <section key={g.key} id={`g-${g.key}`} className="scroll-mt-28 space-y-3" aria-label={g.title}>
            <h2 className="ul-h2">{g.icon} {g.title}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {list.map((p) => {
                const x = gives(p, period);
                return (
                  <div key={p.key} className={`flex flex-col gap-2 rounded-2xl bg-white p-4 shadow-sm ${p.basic ? "ring-2 ring-[var(--u-accent)]" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <b>{p.name}</b>
                      {p.basic && <span className="rounded-full bg-[var(--u-accent)] px-2 py-0.5 text-[11px] font-bold text-white">الأساسي</span>}
                    </div>
                    {p.notice && <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-bold text-amber-900" role="note">{p.notice}</p>}
                    <p className="text-sm">
                      <b>يوميًا:</b> {x.day.join(" + ")}
                    </p>
                    <p className="text-sm opacity-80">
                      المجموع في {period === "week" ? "الأسبوع" : "الشهر"}: {x.all.join(" + ")}
                    </p>
                    <p className="text-xs opacity-70">{p.group === "film" ? x.slow.join(" + ") : `بعد حصة اليوم تكمل مجانًا بانتظار: ${x.slow.join(" + ")}`}</p>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                      <Riyal halalas={subPrice(p, period, now).halalas} was={subPrice(p, period, now).was} size={18} className="text-lg font-extrabold" />
                      <button type="button" className="rounded-full bg-[var(--u-accent)] px-4 py-2 text-sm font-bold text-white disabled:opacity-60" disabled={!!busy} onClick={() => buy(p.key, period)}>
                        {busy === `${p.key}:${period}` ? "لحظة…" : `اشترك ${PERIOD_LABEL[period]}`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      <section className="space-y-1 rounded-2xl bg-white p-4 text-xs leading-6 opacity-85" aria-label="الشروط">
        <b className="text-sm">الشروط</b>
        <p>• الحصة يومية: تتجدد كل يوم الساعة ١٢ بالليل بتوقيت الرياض، واللي ما ينستخدم ما يترحّل.</p>
        <p>• الاشتراك يشمل الصور بجودة متوسطة ومقاس عادي، والفيديو 480p لين ١٠ ثواني للمقطع. غير كذا بالسعر العادي من رصيدك.</p>
        <p>• «باقة الكاروسيل» تشتغل في صانع المحتوى بس.</p>
        <p>• يشتغل في كل الأقسام (غير باقة الكاروسيل وباقات صانع الأفلام): الاستوديو، صانع المحتوى، صانع الأفلام، الطالب الذكي، حيدرة كت، وكل روبوت يطلب صور أو فيديو. والزر يكتب لك «مجاني».</p>
        <p>• في الروبوتات: الرد الطويل ياخذ من الحصة أكثر من القصير. خيار «الأصيل» يشمل الرشيق (نص رد) والعبقري (حوالي ضعفين ونص). خيار «الرشيق» للرشيق بس. أما باقات صانع الأفلام: كل رد برد واحد، طويل أو قصير. وفي صانع الأفلام، الردود بعد الحصة بالسعر العادي من رصيدك.</p>
        <p>• التوليد اللي يفشل ما ينحسب. والتجديد يدوي: ننبهك قبل النهاية بيومين.</p>
        <p>• ما فيه استرجاع بعد الشراء.</p>
        <b className="block pt-2 text-sm">شروط باقات صانع الأفلام</b>
        {FILM_TERMS.map((t) => (
          <p key={t}>• {t}</p>
        ))}
      </section>
    </div>
  );
}
