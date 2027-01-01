"use client";

// «دورة الجواد الذكي» — the sales page, made for the phone first (most buyers pay from one): the end result, the owner's reel and, right
// under it, ONE big buying panel (the price that climbs with the clock, struck usual price, the gift of زهرات, a count down and a big
// button); then the problem, the three days, what removes the risk and how to pay, as full-width bands instead of boxes; a bar with the
// price and the button stays at the bottom of a phone's screen. The payment (since 5 November 2026, the owner: the new way everywhere):
// sign in, name and phone, then Moyasar's own page (card, mada, Apple Pay); coming back, the course is unlocked by itself. Public:
// anyone with the link sees it; paying needs an account.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import AgreeTerms from "@/components/jawad/AgreeTerms";
import Coined from "@/components/Coined";
import Riyal from "@/components/Riyal";
import FriendShare from "@/components/jawad/course/FriendShare";
import { COURSE, codedOffer, countdown, embedOf, hasLifetimeAccess, isLadder, offersAt, pairOffer, PRODUCT_ACCESS, PRODUCT_LABEL, type Offer, type Product, type Seats } from "@config/course";
import { LEARN } from "@config/learn";
import type { FriendLink } from "@/lib/course/friend";
import type { PublicPage } from "@/lib/course/pages";
import type { PublicCourse } from "@/lib/course/settings";
import { thumbOf } from "@/lib/storage/public";

export interface OrderView {
  id: string;
  product: Product;
  /** 2 = one payment for two people */
  seats: Seats;
  status: "started" | "transferred" | "confirmed" | "rejected";
  amount: number;
  bonus: number;
  lockedUntil: string;
  name: string;
  phone: string;
}
export interface Unlocked {
  /** the owner has seen the money (else: the transfer is waiting for him) */
  confirmed: boolean;
  products: Product[];
  groupLink: string;
  recordedLink: string;
  /** paid for two: the link the second person takes their place from */
  friend?: FriendLink | null;
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? "تعذّر تنفيذ الطلب.");
  return j;
}


/** riyals (49.99) → halalas, without the float's 4998.999… */
const hal = (sar: number) => Math.round(sar * 100);

/** A price drawn the way the whole site draws one: the coin's logo and the amount (no currency word), the usual price struck, the saving. */
function Price({ o, size = 26 }: { o: Offer; size?: number }) {
  return (
    <div className="cr-price">
      <Riyal halalas={hal(o.price)} was={o.was > o.price ? hal(o.was) : null} size={size} className="cr-now" />
    </div>
  );
}

/** The count down as four numbers (days only when there are any). */
function Timer({ ms }: { ms: number }) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const parts: [number, string][] = [[Math.floor(s / 86400), "يوم"], [Math.floor((s % 86400) / 3600), "ساعة"], [Math.floor((s % 3600) / 60), "دقيقة"], [s % 60, "ثانية"]];
  const shown = parts.filter(([n], i) => i > 0 || n > 0);
  return (
    <span className="cr-timer" dir="ltr" role="timer" aria-label={`الوقت المتبقي ${countdown(ms)}`}>
      {shown.map(([n, label]) => (
        <span key={label} className="cr-tick"><b>{String(n).padStart(2, "0")}</b><i>{label}</i></span>
      ))}
    </span>
  );
}

export default function CourseLanding({ s, own = null, courseId, title, price, was, serverNow, user, orders, unlocked, buy, two = false, loginHref, back }: { s: PublicCourse; /** the course's own page: its picture, when its lessons open, what the student does in it, the price for two */ own?: PublicPage | null; courseId: string; title: string; price: number; was: number; serverNow: number; user: { email: string } | null; orders: OrderView[]; unlocked: Unlocked | null; buy: Product | null; /** back from signing in to pay for two */ two?: boolean; loginHref: string; /** coming back from the payment page: paid (unlocked already), not paid yet, or the buyer cancelled */ back: "paid" | "unpaid" | "cancelled" | null }) {
  const router = useRouter();
  const [skew] = useState(() => serverNow - Date.now());
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + skew), 1000);
    return () => clearInterval(t);
  }, [skew]);
  const ladder = isLadder(s, courseId);
  const cur = useMemo(() => offersAt(s, now, price, was, courseId), [s, now, price, was, courseId]);
  const video = useMemo(() => (s.videoFileUrl ? null : embedOf(s.videoUrl)), [s.videoFileUrl, s.videoUrl]);

  // in the course already (bought, the second of two, or added by the owner); the clock course sells more than one thing
  const inside = !ladder && !!unlocked?.confirmed;
  // «اثنين مع بعض» in one payment (the clock course's live group is a place each, so there each buys their own)
  const pair = own?.pair && !ladder ? own.pair : null;
  // coming back from signing in (?buy=…&two=1): the payment sheet is already open
  const [sheet, setSheet] = useState<{ product: Product; two: boolean } | null>(() => (buy && user && !inside && offersAt(s, serverNow, price, was, courseId).offers.some((o) => o.product === buy) ? { product: buy, two: two && !!pair } : null));
  const last = orders[0];
  const [name, setName] = useState(last?.name ?? "");
  const [phone, setPhone] = useState(last?.phone ?? "");
  const [busy, setBusy] = useState(false);
  // the terms are agreed to before the subscription starts
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  // «عندك كود خصم؟»: the code and the price it gives (checked by the server)
  const [codeText, setCodeText] = useState("");
  const [coded, setCoded] = useState<{ code: string; price: number } | null>(null);
  async function applyCode() {
    setError("");
    setCoded(null);
    if (!codeText.trim()) return;
    try {
      const r = await post<{ code: string; price: number; opened?: { link: string } }>("/api/course/code", { courseId, code: codeText });
      // «كود فتح الدورة»: nothing to pay, the course is open on this account now
      if (r.opened) window.location.href = r.opened.link;
      else setCoded(r);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function pay(product: Product, forTwo = false) {
    setError("");
    if (!user) {
      router.push(`${loginHref}?next=${encodeURIComponent(`${COURSE.base}/${courseId}?buy=${product}${forTwo ? "&two=1" : ""}`)}`);
      return;
    }
    setSheet({ product, two: forTwo });
  }
  async function start() {
    if (!sheet) return;
    setBusy(true);
    setError("");
    try {
      const what = sheet.two ? { pair: true } : { code: coded?.code, product: coded && ladder ? "combo" : sheet.product };
      const r = await post<{ url: string }>("/api/course/moyasar", { courseId, name, phone, ...what });
      // Moyasar's own page: the button stays busy while the browser leaves
      window.location.href = r.url;
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  // (a payment for two that was only started says nothing about buying for one)
  const statusOf = (p: Product) => orders.find((o) => (o.product === p && (o.seats === 1 || o.status !== "started")) || (o.product === "combo" && o.status === "confirmed"));
  const left = cur.endsAt ? cur.endsAt - now : null;
  // on the clock course a code buys the whole course (live + recorded) at its price, whatever was picked
  const sheetProduct: Product | null = sheet ? (coded && ladder ? "combo" : sheet.product) : null;
  const offerBase = sheet ? cur.offers.find((o) => o.product === sheet.product) : null;
  const offer = sheet?.two && offerBase && pair ? pairOffer(offerBase, pair.price, price) : coded && ladder ? codedOffer(s, now, coded.price, price, was, courseId) : offerBase && coded ? { ...offerBase, price: coded.price, was: Math.max(offerBase.was, offerBase.price) } : offerBase;

  // the offer being bought: the one chosen, else the one with a gift, else the first
  const [picked, setPicked] = useState<Product | null>(null);
  const sel = cur.offers.find((o) => o.product === picked) ?? cur.offers.find((o) => o.bonus > 0) ?? cur.offers[0] ?? null;
  const mine = sel ? statusOf(sel.product) : null;
  const canBuy = !!sel && s.payable && !inside && mine?.status !== "confirmed" && mine?.status !== "transferred";
  const go = () => sel && pay(sel.product);

  // the bottom bar of a phone gives way while the big panel (or the last call) is on the screen
  const buyRef = useRef<HTMLElement>(null);
  const endRef = useRef<HTMLElement>(null);
  const [atBuy, setAtBuy] = useState(false);
  useEffect(() => {
    const els = [buyRef.current, endRef.current].filter(Boolean) as Element[];
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const seen = new Set<Element>();
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          if (e.isIntersecting) seen.add(e.target);
          else seen.delete(e.target);
        }
        setAtBuy(seen.size > 0);
      },
      { threshold: 0.3 },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [cur.phase]);

  const NUM = ["١", "٢", "٣", "٤", "٥", "٦"];
  const urgency = left !== null && (
    <p className="cr-urgent">
      ⏳ هذا السعر ينتهي بعد <b dir="ltr">{countdown(left)}</b>
      {cur.next ? <> — <Coined text={cur.next} size={13} /></> : null}
    </p>
  );
  // «تسجيل مبكر»: sold before its lessons are up, so the day they open is told beside every button that leads to paying
  const opens = own?.opens ?? "";
  const early = opens && (
    <p className="cr-early">
      <b>📅 الدروس تفتح {opens}</b>
      <span>
        هذا تسجيل مبكر، والدروس ما نزلت للحين. تشترك اليوم، وتلقاها في «دوراتي» يوم تنزل.
        {sel && sel.was > sel.price && <> وبعد ما تنزل يصير السعر <Coined text={`¤${sel.was}`} size={13} />.</>}
      </span>
    </p>
  );
  const cta = (extra = "") =>
    inside || mine?.status === "confirmed" ? (
      <div className="cr-state ok">✅ اشتراكك مؤكد</div>
    ) : mine?.status === "transferred" ? (
      <div className="cr-state">⏳ تحويلك قيد التأكيد</div>
    ) : (
      <button type="button" className={`cr-cta ${extra}`} disabled={!canBuy} onClick={go}>
        <span className="cr-cta-main">{mine?.status === "started" ? "كمّل الدفع" : "اشترك الآن"}</span>
        <svg className="cr-arrow" width="22" height="22" viewBox="0 0 24 24" aria-hidden><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    );

  return (
    <div className="cr" dir="rtl">
      {unlocked && (
        <section className="cr-ok" aria-live="polite">
          <div className="cr-in">
            <h2>{unlocked.confirmed ? "✅ اشتراكك مؤكد" : "⏳ تحويلك قيد التأكيد"}</h2>
            <p>
              {unlocked.confirmed ? `أهلًا فيك في «${title}».` : "وصلنا طلبك، ونتأكد من التحويل."}{" "}
              {ladder && !unlocked.products.some(hasLifetimeAccess) && unlocked.products.includes("live")
                ? "رابط مجموعة البث المباشر تحت."
                : unlocked.confirmed ? (opens ? `الدروس تفتح ${opens}، وتلقاها في «دوراتي».` : "دورتك جاهزة في «دوراتي».") : "بعد ما يتأكد المالك من التحويل تظهر دورتك في «دوراتي» مباشرة."}
            </p>
            <div className="cr-actions">
              {unlocked.groupLink && <a className="cr-btn cr-primary" href={unlocked.groupLink} target="_blank" rel="noreferrer">{unlocked.confirmed ? "ادخل المجموعة" : "اطلب الانضمام للمجموعة"}</a>}
              {unlocked.recordedLink && unlocked.products.includes("recorded") && <a className="cr-btn" href={unlocked.recordedLink} target="_blank" rel="noreferrer">افتح الدورة المسجلة</a>}
              {unlocked.confirmed && (!ladder || unlocked.products.some(hasLifetimeAccess)) && <Link className="cr-btn cr-primary" href={LEARN.base}>📚 افتح دوراتي</Link>}
            </div>
            {unlocked.friend && (
              <div className="cr-friend">
                {unlocked.friend.taken ? (
                  <p><b>👥 الشخص الثاني دخل الدورة ✅</b></p>
                ) : (
                  <>
                    <p><b>👥 بقى الشخص الثاني</b><br />أرسل له هذا الرابط: يفتحه ويسجّل دخوله، وتنفتح له الدورة على حسابه.</p>
                    <FriendShare url={unlocked.friend.url} title={title} />
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {back === "unpaid" && (
        <section className="cr-ok" aria-live="polite">
          <div className="cr-in">
            <h2>⏳ ما وصلنا تأكيد الدفع للحين</h2>
            <p>إذا انخصم المبلغ من بطاقتك فلا تدفع مرة ثانية؛ حدّث الصفحة بعد دقيقة، وإذا ما ظهر اشتراكك تواصل معنا وبنأكده لك.</p>
          </div>
        </section>
      )}
      {back === "cancelled" && (
        <section className="cr-ok" aria-live="polite">
          <div className="cr-in">
            <h2>تم إلغاء الدفع</h2>
            <p>ما انخصم منك شي. تقدر تكمل الاشتراك متى ما تبي.</p>
          </div>
        </section>
      )}

      <header className="cr-hero">
        <div className="cr-in">
          {own?.coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- the course's picture, already made small by /files/thumb
            <img className="cr-cover" src={thumbOf(own.coverUrl, 960) ?? own.coverUrl} alt={title} fetchPriority="high" />
          )}
          <span className="cr-kicker cr-reveal">{ladder ? `${title} · مباشرة + مسجلة` : opens ? "الدورة · مسجلة · تسجيل مبكر" : "الدورة · مسجلة"}</span>
          <h1 className="cr-reveal" style={{ ["--i" as string]: 1 }}>{s.headline}</h1>
          <p className="cr-sub cr-reveal" style={{ ["--i" as string]: 2 }}>{s.subhead}</p>
          {ladder && s.liveWhen && <p className="cr-sub cr-reveal" style={{ ["--i" as string]: 2 }}>🗓️ <b>البث المباشر:</b> {s.liveWhen}</p>}

          <section className="cr-buy cr-reveal" style={{ ["--i" as string]: 3 }} id="buy" ref={buyRef} aria-label="الاشتراك">
            {cur.phase === "soon" || !sel ? (
              <div className="cr-soon">
                <b>🔔 التسجيل يفتح قريبًا</b>
                <span>مع نزول الريل على حسابي. جهّز نفسك.</span>
              </div>
            ) : (
              <>
                <div className="cr-ribbon">
                  <span>{opens ? "سعر التسجيل المبكر" : "سعر الدورة"}</span>
                  {left !== null && <Timer ms={left} />}
                </div>
                <div className="cr-buy-body">
                  {cur.offers.length > 1 ? (
                    <div className="cr-choices" role="radiogroup" aria-label="اختر نوع الدورة">
                      {cur.offers.map((o) => {
                        const on = o.product === sel.product;
                        return (
                          <button key={o.product} type="button" role="radio" aria-checked={on} className={`cr-choice${on ? " on" : ""}`} onClick={() => setPicked(o.product)}>
                            <span className="cr-radio" aria-hidden />
                            <span className="cr-ctext">
                              <b>{o.label}</b>
                              <small>{PRODUCT_ACCESS[o.product]}</small>
                              {o.bonus > 0 && <em>🌸 + هدية {o.bonus} زهرة</em>}
                            </span>
                            <span className="cr-cprice">
                              <Riyal halalas={hal(o.price)} size={22} className="cr-cn" />
                              {o.was > o.price && <s dir="ltr">{o.was}</s>}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="cr-single">
                      <h2>{sel.label}</h2>
                      <p className="cr-mute">{PRODUCT_ACCESS[sel.product]}</p>
                      <Price o={sel} size={44} />
                    </div>
                  )}
                  {sel.bonus > 0 && <p className="cr-gift">🌸 {cur.offers.length > 1 ? "مع هذا الخيار هدية" : "هدية معك:"} {sel.bonus} زهرة (= <Coined text={`¤${sel.bonus}`} size={14} /> رصيد مجاني في الجواد)</p>}
                  {early}
                  {own?.needs && <p className="cr-needs">{own.needs}</p>}
                  {cta()}
                  {own?.pair && !inside && (
                    <div className="cr-pair">
                      <p>
                        👥 <b>اثنين مع بعض؟</b> <Coined text={`¤${own.pair.price}`} size={14} /> للواحد
                        {own.pair.later > 0 && <>، وبعد ما تنزل <Coined text={`¤${own.pair.later}`} size={14} /> للواحد</>}
                      </p>
                      {pair && (
                        <>
                          <button type="button" className="cr-btn cr-both" disabled={!canBuy} onClick={() => pay(sel.product, true)}>ادفع <Coined text={`¤${pair.price * 2}`} size={16} /> عن الاثنين</button>
                          <p className="cr-mute">واحد منكم يدفع، ويطلع له رابط يرسله للثاني، وتنفتح له الدورة على حسابه.</p>
                        </>
                      )}
                      {own.pair.ask ? (
                        <a className={pair ? "cr-mute cr-ask" : "cr-btn"} href={own.pair.ask} target="_blank" rel="noreferrer">{pair ? "كل واحد يدفع عن نفسه؟ اطلبوا الكود بالواتساب" : "💬 اطلبوا الكود بالواتساب"}</a>
                      ) : (
                        !pair && <span className="cr-mute">تواصلوا معنا ونعطيكم الكود.</span>
                      )}
                    </div>
                  )}
                  {!s.payable && <p className="cr-urgent">الدفع يفتح بعد قليل.</p>}
                  {urgency}
                  <ul className="cr-trust">
                    <li>🔒 دفع آمن بالبطاقة · مدى · Apple Pay</li>
                    {hasLifetimeAccess(sel.product) && <li>♾️ تسجيل الدورة مدى الحياة</li>}
                    {sel.product !== "recorded" && <li>🎥 حضور مباشر{ladder && s.liveWhen ? ` · ${s.liveWhen}` : ""}</li>}
                    {hasLifetimeAccess(sel.product) ? <li>📚 تظهر في «دوراتي» مباشرة بعد الدفع{opens && "، والدروس يوم تنزل"}</li> : <li>💬 رابط مجموعة البث بعد الدفع</li>}
                  </ul>
                </div>
              </>
            )}
          </section>

          {(s.videoFileUrl || video) && (
            <div className="cr-video">
              {s.videoFileUrl ? (
                <video src={s.videoFileUrl} poster={s.posterUrl ?? undefined} controls playsInline preload="metadata" />
              ) : video?.kind === "file" ? (
                <video src={video.url} poster={s.posterUrl ?? undefined} controls playsInline preload="metadata" />
              ) : (
                <iframe src={video?.url} title="مقطع الدورة" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen loading="lazy" />
              )}
            </div>
          )}
        </div>
      </header>

      {s.problem && <section className="cr-band">
        <div className="cr-in">
          <h2 className="cr-h" data-k="المشكلة · ٠١">وش المشكلة؟</h2>
          <p className="cr-lead">{s.problem}</p>
        </div>
      </section>}

      {s.days.length > 0 && <section className="cr-band cr-alt">
        <div className="cr-in">
          <h2 className="cr-h" data-k="المحتوى · ٠٢">وش بتتعلم؟</h2>
          <ol className="cr-line">
            {s.days.map((d, i) => (
              <li key={i}>
                <span className="cr-num" aria-hidden>{NUM[i] ?? i + 1}</span>
                <div>
                  <h3>{d.title}</h3>
                  <ul>{d.points.map((p, j) => <li key={j}>{p}</li>)}</ul>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>}

      {own && own.points.length > 0 && (
        <section className="cr-band">
          <div className="cr-in">
            <h2 className="cr-h" data-k="المحتوى">وش بتسوي في الدورة؟</h2>
            <ol className="cr-line cr-points">
              {own.points.map((p, i) => (
                <li key={i}>
                  <span className="cr-num" aria-hidden>{NUM[i] ?? i + 1}</span>
                  <h3>{p}</h3>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {s.risks.length > 0 && (
        <section className="cr-band">
          <div className="cr-in">
            <h2 className="cr-h" data-k="الضمان · ٠٣">تشترك وأنت مطمّن</h2>
            <ul className="cr-checks">{s.risks.map((r, i) => <li key={i}><span aria-hidden>✓</span>{r}</li>)}</ul>
          </div>
        </section>
      )}

      {s.terms && (
        <section className="cr-band cr-alt" id="terms">
          <div className="cr-in">
            <h2 className="cr-h" data-k="الشروط · ٠٤">شروط الدورة</h2>
            <p className="cr-lead">{s.terms}</p>
          </div>
        </section>
      )}

      <section className="cr-band cr-alt">
        <div className="cr-in">
          <h2 className="cr-h" data-k="الدفع · ٤ خطوات">كيف تدفع؟</h2>
          <ol className="cr-steps">
            <li><b>١</b>سجّل دخولك في الموقع (عشان نسجّل إيميلك).</li>
            <li><b>٢</b>اكتب اسمك ورقم جوالك، واضغط «اشترك الآن».</li>
            <li><b>٣</b>تفتح لك صفحة الدفع الآمنة: ادفع بالبطاقة أو مدى أو Apple Pay.</li>
            <li><b>٤</b>أول ما يتم الدفع يتأكد اشتراكك تلقائيًا وتظهر لك الدورة مباشرة في «دوراتي».{opens && ` والدروس تفتح فيها ${opens}.`}</li>
          </ol>
        </div>
      </section>

      {cur.phase !== "soon" && sel && !unlocked && (
        <section className="cr-final" ref={endRef} aria-label="ابدأ الآن">
          <div className="cr-in">
            <h2>جاهز تبدأ؟</h2>
            <div className="cr-final-price">
              <span className="cr-mute">{sel.label}</span>
              <Price o={sel} size={34} />
            </div>
            {opens && <p className="cr-mute">📅 الدروس تفتح {opens}</p>}
            {cta()}
            {urgency}
          </div>
        </section>
      )}

      {cur.phase !== "soon" && sel && !unlocked && canBuy && (
        <div className={`cr-sticky${atBuy ? " hide" : ""}`} aria-hidden={atBuy}>
          <div className="cr-sprice">
            <Riyal halalas={hal(sel.price)} size={22} className="cr-sn" />
            {left !== null && <small dir="ltr">ينتهي بعد {countdown(left)}</small>}
          </div>
          <button type="button" className="cr-cta cr-cta-sm" onClick={go} tabIndex={atBuy ? -1 : 0}>اشترك الآن</button>
        </div>
      )}

      {sheet && (
        <div className="cr-modal" role="dialog" aria-modal="true" aria-label="الدفع">
          <div className="cr-sheet">
            <button type="button" className="cr-x" aria-label="إغلاق" onClick={() => setSheet(null)}>✕</button>
            {(
              <>
                <h3>{PRODUCT_LABEL[sheetProduct ?? sheet.product]}{sheet.two && " · لشخصين"}</h3>
                {offer && (
                  <div className="cr-sheet-price">
                    <Price o={offer} size={30} />
                    {offer.bonus > 0 && <p className="cr-gift">🌸 + هدية {offer.bonus} زهرة</p>}
                  </div>
                )}
                {opens && <p className="cr-early"><b>📅 الدروس تفتح {opens}</b></p>}
                {sheet.two && <p className="cr-gift">👥 تدفع الحين عنك وعن الشخص الثاني. أول ما يتم الدفع يطلع لك رابط ترسله له، ويفتح الدورة على حسابه.</p>}
                {!sheet.two && <div className="flex gap-2">
                  <input dir="ltr" value={codeText} onChange={(e) => { setCodeText(e.target.value); setCoded(null); }} placeholder="كود الخصم (إن وجد)" maxLength={40} />
                  <button type="button" className="cr-btn" disabled={!codeText.trim()} onClick={() => void applyCode()}>طبّق</button>
                </div>}
                {!sheet.two && coded && <p className="cr-gift">✅ انطبق الكود{ladder ? " على الدورة كاملة (مباشرة + مسجلة)" : ""}، سعرك <Coined text={`¤${coded.price}`} size={14} /></p>}
                <label>الاسم الثلاثي<input value={name} onChange={(e) => setName(e.target.value)} placeholder="اسمك الكامل" autoComplete="name" maxLength={80} /></label>
                <label>رقم الجوال (واتساب)<input dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="05xxxxxxxx" autoComplete="tel" /></label>
                <label>الإيميل<input dir="ltr" value={user?.email ?? ""} readOnly /></label>
                {error && <p className="cr-error" role="alert">{error}</p>}
                {s.terms && <p className="cr-mute">⚠️ {s.terms}</p>}
                <AgreeTerms on={agree} onChange={setAgree} what="الاشتراك" />
                <button type="button" className="cr-cta" disabled={busy || !agree || name.trim().length < 2 || phone.trim().length < 8} onClick={() => void start()}>{busy ? "…" : <span className="cr-cta-main">💳 ادفع بالبطاقة</span>}</button>
              </>
            )}
          </div>
        </div>
      )}
      <p className="cr-foot"><Link href={COURSE.base}>← كل الدورات</Link> · <Link href="/jawad-ai">الجواد الذكي</Link></p>
    </div>
  );
}
