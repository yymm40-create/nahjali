import type { Metadata, Viewport } from "next";
import { Readex_Pro } from "next/font/google";
import { coinBalance } from "@/lib/coins";
import { createClient } from "@/lib/supabase/server";
import { getUsername } from "@/lib/username";
import { cookies, headers } from "next/headers";
import { jawadSession, jawadVisibleTo, freeFor } from "@/lib/jawad/server/access";
import { loadRuntime } from "@/lib/jawad/server/runtime";
import { barSections } from "@/lib/jawad/server/bar";
import { giveSignupGift } from "@/lib/gift";
import { attachReferrer } from "@/lib/referral/server";
import { REFERRAL } from "@config/referral";
import { hasPurchased } from "@/lib/credits/orders";
import { signupFreeImageAvailable } from "@/lib/jawad/server/free-image";
import { loadCreditSettings } from "@/lib/credits/settings";
import SubscribePopup from "@/components/jawad/SubscribePopup";
import ConnectPopup from "@/components/jawad/ConnectPopup";
import OfferBar from "@/components/jawad/OfferBar";
import UnlimitedBar from "@/components/jawad/UnlimitedBar";
import SubsBar from "@/components/jawad/subscriptions/SubsBar";
import { subsToday } from "@/lib/jawad/server/subscriptions";
import { UNLIMITED, UNLIMITED_PASSES } from "@config/jawad/unlimited";
import { loadSettings as loadCourseSettings } from "@/lib/course/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { COURSE, saleBarAt } from "@config/course";
import InDevelopment from "@/components/jawad/InDevelopment";
import JawadHeader from "@/components/jawad/JawadHeader";
import RobotGuide from "@/components/jawad/RobotGuide";
import { JAWAD_PATH_HEADER, SITE_URL } from "@config/site";
import { JAWAD } from "@config/jawad/brand";
import "./jawad.css";
import "./sections.css";
import "./director/director.css";
import "./unlimited/unlimited.css";

const readex = Readex_Pro({ variable: "--font-readex", subsets: ["arabic", "latin"], weight: ["300", "400", "500", "600", "700"] });

/**
 * Every page names its one true address (SEO audit, 14 November 2026): the same pages also answer on the old address
 * (nahjali.vercel.app) and with any query («?code=», «?pack=»…), so each points search engines at its path on the main
 * address. The path comes from the proxy (JAWAD_PATH_HEADER); a page that sets its own `alternates` wins.
 */
export async function generateMetadata(): Promise<Metadata> {
  const path = (await headers()).get(JAWAD_PATH_HEADER) || "/jawad-ai";
  return {
    title: { default: `${JAWAD.nameEn} · ${JAWAD.nameAr}`, template: `%s · ${JAWAD.nameEn}` },
    description: JAWAD.tagline,
    applicationName: JAWAD.nameEn,
    alternates: { canonical: `${SITE_URL}${path.replace(/\/+$/, "") || "/jawad-ai"}` },
    openGraph: { title: `${JAWAD.nameEn} · ${JAWAD.nameAr}`, description: JAWAD.tagline, siteName: JAWAD.nameEn, locale: "ar_SA", type: "website" },
    twitter: { card: "summary_large_image", title: `${JAWAD.nameEn} · ${JAWAD.nameAr}`, description: JAWAD.tagline },
  };
}

export const viewport: Viewport = { themeColor: "#05070f", colorScheme: "light dark" };

/** The packages popup leaves a wallet with this much (¤10, in halalas) or more alone. */
const POPUP_BELOW_HALALAS = 1000;

/** What the bar over the site says: the clock course's limited price, with its name and when it ends (null when none runs). */
async function courseSaleBar() {
  try {
    const s = await loadCourseSettings();
    const now = Date.now();
    const r = saleBarAt(s, now);
    if (!r) return null;
    const { data: c } = await createAdminClient().from("learn_courses").select("title").eq("id", r.courseId).eq("published", true).maybeSingle();
    if (!c) return null;
    const until = new Date(r.endsAt).toLocaleString("ar-SA-u-ca-gregory-nu-latn", { timeZone: "Asia/Riyadh", weekday: "long", hour: "numeric", minute: "2-digit" });
    return { href: `${COURSE.base}/${r.courseId}`, price: r.price, was: r.was, endsAt: r.endsAt, serverNow: now, until, name: String(c.title ?? "") };
  } catch {
    return null;
  }
}

/**
 * «الجواد الذكي!» | JAWAD AI: its own identity, header and sections bar, separate from «نهج علي» (the site's chrome
 * steps aside for /jawad-ai, see SiteChrome). Same sign-in, same coins.
 */
export default async function JawadLayout({ children }: { children: React.ReactNode }) {
  const [rt, { user, owner }, h] = await Promise.all([loadRuntime(), jawadSession(), headers()]);
  // In development: only those «السماح» lets in (and the owners) see the platform; the sign-in page stays open
  const allowed = await jawadVisibleTo(user);
  const path = h.get(JAWAD_PATH_HEADER) ?? "";
  // (the dashboard keeps its own owner check: a plain JAWAD 404 for everyone else)
  const preview = !allowed && path !== `${JAWAD.base}/login` && path !== `${JAWAD.base}/username` && !path.startsWith(`${JAWAD.base}/admin`) && path !== `${JAWAD.base}/course` && !path.startsWith(`${JAWAD.base}/learn`) && !path.startsWith(`${JAWAD.base}/review/`);
  // the launch night's gift (once per account, until the offer ends), before the balance is read
  if (user && !preview) await giveSignupGift(user);
  // «ادعُ واربح»: a new account that came by a person's link gets its inviter saved, once
  if (user) await attachReferrer(user, (await cookies()).get(REFERRAL.cookie)?.value);
  const [balance, username] = user && !preview
    ? await Promise.all([coinBalance(user.id), getUsername(await createClient(), user.id).catch(() => null)])
    : [null, null];
  // «صانع الألعاب», «صانع المحتوى», «المصمم الذكي» and «زهراء» follow their own switches (see barSections)
  // the packages in a popup (SubscribePopup): only for a SIGNED-IN person who has not bought a package, is not on the house, has
  // less than ¤10 in the wallet and has no free first picture left to try — a visitor who is not signed in never sees it
  const needsPacks =
    user && !preview && !owner && balance != null && balance < POPUP_BELOW_HALALAS && !(await freeFor(user)) && !(await hasPurchased(user.id).catch(() => false)) && !(await signupFreeImageAvailable(user.id, user.created_at).catch(() => false)) &&
    // a plan or the film maker's free trial running: nothing to top up yet
    !(await subsToday(user.id).catch(() => [])).some((x) => x.live);
  const popupPacks = needsPacks
    ? (await loadCreditSettings().catch(() => null))?.packs.map((p) => ({ id: p.id, name: p.name, price: p.price, credit: p.credit, tag: p.tag })) ?? []
    : [];
  // the limited course price, for everyone (not on the course page, which already shows it, nor on the dashboard)
  // «لامحدود» is always on sale (14 December 2026): its bar is on every page but the dashboard and its own — the course's limited
  // price, while one runs, takes its place
  const sale = path.startsWith(JAWAD.base + "/admin") || path.startsWith(COURSE.base) ? null : await courseSaleBar();
  const unlimitedOn = !sale && !path.startsWith(JAWAD.base + "/admin") && !path.startsWith(UNLIMITED.path);
  const bar = { ...rt, sections: await barSections(rt, user, owner) };
  return (
    <div className={`jw ${readex.variable}`} dir="rtl" lang="ar" data-jw-theme="light" suppressHydrationWarning>
      {/* «عرض الديسكتوب» and «الخلفية: سوداء» remembered on this device: applied before the first paint (LayoutToggle, ThemeToggle).
          The colours are the «كوبالت» identity (jawad.css), so the old accent setting no longer paints the platform. */}
      <script dangerouslySetInnerHTML={{ __html: "try{var r=document.currentScript.parentElement;if(localStorage.getItem('jw-layout')==='wide')r.classList.add('jw-wide');if(localStorage.getItem('jw-theme')==='dark')r.dataset.jwTheme='dark'}catch(e){}" }} />
      <a href="#jw-main" className="sr-only z-50 rounded-lg bg-jw-accent px-3 py-2 text-white focus:not-sr-only focus:fixed focus:start-3 focus:top-3">
        تخطَّ إلى المحتوى
      </a>
      {unlimitedOn && <UnlimitedBar href={UNLIMITED.path} from={Math.min(...UNLIMITED_PASSES.map((p) => Math.ceil(p.price24 / 2)))} />}
      {sale && <OfferBar {...sale} />}
      {/* «الاشتراكات»: today's share left, and the renewal two days before the end (only for whoever has a plan) */}
      {user && !path.startsWith(JAWAD.base + "/admin") && <SubsBar />}
      <JawadHeader rt={bar} user={user} owner={owner || (user ? await freeFor(user) : false)} boss={owner} balance={balance} username={username} preview={!allowed} version={(process.env.VERCEL_GIT_COMMIT_SHA ?? "dev").slice(0, 7)} />
      <main id="jw-main">{preview ? <InDevelopment logoUrl={rt.brand.logoUrl} customLogo={rt.brand.customLogo} /> : children}</main>
      {/* the page's robot introduces itself (a movable bubble afterwards) */}
      {!preview && <RobotGuide />}
      {popupPacks.length > 0 && <SubscribePopup packs={popupPacks} />}
      {/* «لامحدود»: nothing covers the offer's own pages */}
      {/* a visitor who has not signed in does not get it: it opened over the front page's «وش تبي تصنع؟» box (the owner, 25 December 2026) */}
      {!preview && user && !path.startsWith(UNLIMITED.path) && <ConnectPopup packsFirst={popupPacks.length > 0} />}
    </div>
  );
}
