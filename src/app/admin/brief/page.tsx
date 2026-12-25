import Link from "next/link";
import { notFound } from "next/navigation";
import { loadBrief } from "@/lib/admin/brief";
import { changeText, dayName, funnelOf, num, partOf, type BriefDays } from "@/lib/admin/brief-rules";
import { requireUser } from "@/lib/auth";
import { fmtSar } from "@config/coins";
import { isAdmin } from "@config/site";
import SendBrief from "./SendBrief";

export const metadata = { title: "تقرير الصباح | لوحة التحكم" };
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const TABS: { id: string; label: string; days: BriefDays; before: string }[] = [
  { id: "1d", label: "أمس", days: 1, before: "اليوم اللي قبله" },
  { id: "7d", label: "آخر ٧ أيام", days: 7, before: "الـ7 أيام اللي قبلها" },
  { id: "30d", label: "آخر ٣٠ يوم", days: 30, before: "الـ30 يوم اللي قبلها" },
];

const sar = (h: number) => fmtSar(Math.round(h));
const UNREAD = "ما انقرت";

/** One line: what it is, its number, and under them its change. */
function Row({ label, n, prev, part, show = num, strong }: { label: string; n: number | null; prev?: number | null; part?: number | null; show?: (n: number) => string; strong?: boolean }) {
  const change = changeText(n, prev, show);
  return (
    <li className="flex items-center justify-between gap-3 border-t border-line py-2 first:border-t-0">
      <div className="min-w-0">
        <p className={strong ? "font-extrabold" : "font-bold"}>{label}</p>
        {part !== null && part !== undefined && <p className="text-xs text-muted">{part}% من اللي قبلها</p>}
      </div>
      <div className="shrink-0 text-end">
        <p className={`font-extrabold tabular-nums ${n === null ? "text-sm text-muted" : strong ? "text-2xl" : "text-xl"}`} dir={n === null ? undefined : "ltr"}>{n === null ? UNREAD : show(n)}</p>
        {change && <p className="text-xs font-bold text-muted">{change}</p>}
      </div>
    </li>
  );
}

/** Owner only: the morning's brief — the road from a visit to a payment, the money, the failures and what needs him. */
export default async function BriefPage({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const user = await requireUser("/admin/brief");
  if (!isAdmin(user.email)) notFound();
  const asked = (await searchParams).r;
  const tab = TABS.find((t) => t.id === asked) ?? TABS[0];
  const b = await loadBrief(tab.days);
  const { now, prev } = b;
  const m = now.money;
  const f = now.failures;

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <h1 className="text-2xl font-extrabold">☀️ تقرير الصباح</h1>
        <nav className="flex flex-wrap gap-2" aria-label="الفترة">
          {TABS.map((t) => (
            <Link key={t.id} href={`/admin/brief?r=${t.id}`} className={`chip ${t.id === tab.id ? "!border-teal !bg-teal/10 font-extrabold" : ""}`} aria-current={t.id === tab.id ? "page" : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
        <p className="text-sm text-muted">
          {tab.days === 1 ? dayName(b.span.last) : `من ${dayName(b.span.first)} إلى ${dayName(b.span.last)}`}. التغيّر مقارنة مع {tab.before}.
        </p>
      </header>

      <section className="card p-4">
        <h2 className="mb-2 text-xl font-extrabold">🪜 من الزيارة للدفع</h2>
        <ol>
          {funnelOf(b).map((s) => <Row key={s.label} label={s.label} n={s.n} prev={s.prev} part={s.part} />)}
        </ol>
        <ul className="mt-2 border-t border-line pt-2">
          <Row label="كل اللي ولّدوا (جدد وقدامى)" n={now.makers} prev={prev.makers} />
          <Row label="دخلوا عن طريق دعوة" n={now.invites?.joined ?? null} prev={prev.invites?.joined ?? null} />
          <Row label="مدعوّين دفعوا" n={now.invites?.paid ?? null} prev={prev.invites?.paid ?? null} />
        </ul>
        {!!now.newUnknown && <p className="mt-2 text-xs text-muted">وفيه {num(now.newUnknown)} حساب جديد ما عرفنا هو للجواد أو لأجل المهدي، فما انعدّ فوق.</p>}
        <p className="mt-2 text-xs text-muted">كل خطوة تنعدّ بروحها في الفترة، مو نفس الناس بالضبط. النسبة ما تطلع إذا كانت الخطوة أكثر من اللي قبلها. استخدامك أنت ما ينعدّ في التوليد.</p>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-xl font-extrabold">💰 الفلوس (بالريال)</h2>
        {!m ? (
          <p className="error-box">أرقام الفلوس ما انقرت الحين. حدّث الصفحة بعد شوي.</p>
        ) : (
          <>
            <ul>
              <Row label="الصافي" n={m.net} prev={prev.money?.net} show={sar} strong />
              <Row label="الدخل" n={m.income} prev={prev.money?.income} show={sar} />
              {m.kinds.map((k) => <Row key={k.label} label={`${k.label} (${num(k.count)})`} n={k.halalas} prev={prev.money ? (prev.money.kinds.find((x) => x.label === k.label)?.halalas ?? 0) : null} show={sar} />)}
              <Row label="تكلفة استخدام الناس" n={m.peopleCost} prev={prev.money?.peopleCost} show={sar} />
              <Row label="تكلفة استخدامك أنت" n={m.ownersCost} prev={prev.money?.ownersCost} show={sar} />
              <Row label="ناس بدوا الدفع وما كمّلوا" n={now.unfinished} prev={prev.unfinished} />
            </ul>
            {m.unknown > 0 && <p className="error-box mt-2">{num(m.unknown)} دفعة بالبطاقة ما قدرنا نقرأ مبلغها من Moyasar الحين، فما انحسبت في الدخل.</p>}
          </>
        )}
        <p className="mt-2 text-xs text-muted">«بدوا الدفع» لشحن الرصيد والدورات بس: الاشتراكات ولامحدود ما ينحفظ لها طلب قبل الدفع.</p>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-xl font-extrabold">⚠️ ليش فشل التوليد</h2>
        <ul>
          <Row label={f ? `توليدات فشلت من ${num(f.ended)}` : "توليدات فشلت"} n={f?.failed ?? null} prev={prev.failures?.failed} part={null} strong />
          {f?.causes.map((c) => <Row key={c.label} label={c.label} n={c.count} prev={prev.failures ? (prev.failures.causes.find((x) => x.label === c.label)?.count ?? 0) : null} />)}
        </ul>
        {!!f?.failed && <Link href="/jawad-ai/admin/jobs?status=failed" className="mt-2 inline-block text-sm font-bold text-teal">شوف المهام اللي فشلت ←</Link>}
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-xl font-extrabold">👁️ يحتاج نظرك اليوم</h2>
        {b.needs.length ? (
          <ul className="space-y-2">{b.needs.map((x) => <li key={x} className="rounded-xl border border-line p-3 font-bold">{x}</li>)}</ul>
        ) : (
          !b.unsure && <p className="font-bold text-muted">ما فيه شي تعدّى الحدود أمس.</p>
        )}
        {b.unsure && <p className="error-box mt-2">فيه أرقام ما انقرت الحين، فممكن فيه شي ما طلع هنا. حدّث الصفحة بعد شوي.</p>}
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-xl font-extrabold">🎞️ صانع الأفلام</h2>
        {!now.film ? (
          <p className="error-box">أرقام صانع الأفلام ما انقرت الحين.</p>
        ) : (
          <ol>
            {now.film.map((s, i) => <Row key={s.label} label={s.label} n={s.people} prev={prev.film?.[i].people} part={i ? partOf(s.people, now.film![i - 1].people) : null} />)}
          </ol>
        )}
      </section>

      <SendBrief />
    </div>
  );
}
