import Link from "next/link";
import ContestWinners from "@/components/jawad/ContestWinners";
import ContestCard from "@/components/jawad/ContestCard";
import AdsGrid from "@/components/jawad/AdsGrid";
import Home from "@/components/jawad/Home";
import Landing, { type LandingTool } from "@/components/jawad/Landing";
import { loadCreditSettings } from "@/lib/credits/settings";
import { unitPrices } from "@/lib/credits/yields";
import { liveAds } from "@/lib/jawad/server/ads";
import { canUseJawad, freeFor, jawadLogin, jawadSession } from "@/lib/jawad/server/access";
import { signupFreeImageAvailable, signupFreeImageEligible } from "@/lib/jawad/server/free-image";
import { guestTryOpen } from "@/lib/jawad/server/guest-try";
import { loadRuntime } from "@/lib/jawad/server/runtime";
import { barSections } from "@/lib/jawad/server/bar";
import { worksPage } from "@/lib/jawad/server/works";
import type { WorkItem } from "@/lib/jawad/labels";
import { JAWAD } from "@config/jawad/brand";
import { COURSE } from "@config/course";
import { DEFAULT_CREDIT_SETTINGS } from "@config/credits";
import { LEARN } from "@config/learn";
import { unifiedStudioNavigation } from "@config/jawad/sections";
import { readTryStart } from "@config/jawad/share-loop";
import { subNow } from "@config/jawad/subscriptions";
import { SECTIONS } from "@config/sections";
import { thumbOf } from "@/lib/storage/public";
import { madeLast30Days } from "@/lib/jawad/server/social-proof";
import { SITE_URL } from "@config/site";
import { SHARE } from "@config/share";
import { firstStepLinks } from "@config/jawad/first-steps";
import { referralSettings } from "@/lib/referral/server";

export const dynamic = "force-dynamic";

/**
 * The front page in search results (SEO audit, 14 November 2026): what the site is and the words people search with —
 * an Arabic studio for pictures, video and films with AI — instead of only the brand's two names.
 */
export const metadata = {
  title: { absolute: "الجواد الذكي | استوديو عربي للصور والفيديو والأفلام بالذكاء الاصطناعي" },
  description: "اصنع صورًا وفيديوهات وأفلامًا وتصاميم وكاروسيل بالذكاء الاصطناعي بالعربي: GPT Image وSeedance وKling وغيرها في مكان واحد، تدفع بالريال بدون اشتراك، وأول صورة مجانًا.",
};

/** What search engines read about the platform (schema.org): the organisation, the site, and the web app itself. */
const STRUCTURED = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: "الجواد الذكي", alternateName: "JAWAD AI", url: `${SITE_URL}/jawad-ai`, logo: `${SITE_URL}/jawad-ai/logo.png`, sameAs: [`https://www.instagram.com/${SHARE.account}/`] },
    { "@type": "WebSite", "@id": `${SITE_URL}/#site`, name: "الجواد الذكي", alternateName: "JAWAD AI", url: `${SITE_URL}/jawad-ai`, inLanguage: "ar", publisher: { "@id": `${SITE_URL}/#org` } },
    {
      "@type": "WebApplication",
      name: "الجواد الذكي",
      url: `${SITE_URL}/jawad-ai`,
      applicationCategory: "MultimediaApplication",
      operatingSystem: "Web",
      inLanguage: "ar",
      description: "استوديو عربي لصناعة الصور والفيديو والصوت والتصاميم والأفلام بالذكاء الاصطناعي.",
      publisher: { "@id": `${SITE_URL}/#org` },
    },
  ],
}).replace(/</g, "\\u003c");

const BLURB: Record<string, string> = {
  "studio:image": "صور من النص أو من مراجعك، بالنسب والدقة التي تختارها.",
  "studio:video": "فيديو من النص أو من إطار أول وأخير أو مراجع متعددة.",
  "studio:audio": "كلام منطوق بأصوات مختلفة ووصف أداء منفصل.",
  anime: "مشهد أو فيلم أنمي: جيبلي، شينكاي، شونين، ساينن، شوجو وغيرها، بأي مولد فيديو.",
  film: "فيلم أو مسلسل بحلقاته ومشاهده: من الفكرة إلى السيناريو والشيتات والمقاطع، خطوة بخطوة.",
  student: "ارفع مادتك الدراسية: ملخص، شرح، كتاب PDF، عرض PPTX، تسجيل صوتي واختبار.",
  editor: "مونتاج من الجوال أو الكمبيوتر: قص وترتيب ونصوص، وتصدير 720p أو 1080p.",
};

/** A finished work's picture (or video poster) for the «آخر أعمالك» strip. */
function thumb(w: WorkItem): { url: string; kind: "image" | "video" | "audio"; href: string; label: string } | null {
  if (w.type === "film") return w.url ? { url: w.url, kind: w.kind, href: w.href, label: w.projectTitle } : null;
  const o = w.outputs.find((x) => x.url);
  if (w.status !== "succeeded" || !o?.url) return null;
  return { url: o.url, kind: o.kind, href: `/jawad-ai/${w.sectionId}?tab=works`, label: w.prompt || w.generatorName };
}

// The visitor's front page: each tool as a card (the section's own name from the dashboard, a line, an icon and a colour)
const TOOL: Record<string, { icon: string; line: string; tint: string }> = {
  "studio:image": { icon: "✨", line: "صور وفيديو وصوت من لوحة واحدة تتغيّر مع اختيارك.", tint: "#7c3aed" },
  "studio:video": { icon: "🎬", line: "فيديو من نص أو صورة، بحركة سينمائية وصوت.", tint: "#22d3ee" },
  "studio:audio": { icon: "🎙️", line: "تعليق صوتي وأصوات وموسيقى ومؤثرات.", tint: "#14b8a6" },
  film: { icon: "🎞️", line: "فيلم أو مسلسل من فكرتك، مشهد بمشهد.", tint: "#e9b546" },
  anime: { icon: "🌸", line: "مشهد أو فيلم أنمي بستايلات الأنمي الأساسية وكل مولدات الفيديو.", tint: "#f472b6" },
  editor: { icon: "✂️", line: "مونتاج من الجوال أو الكمبيوتر، مع «حيدرا ماكس».", tint: "#b8f53d" },
  content: { icon: "✍️", line: "«محمد باقر»: كاروسيل وريلز ومحتوى يبيع.", tint: "#f472b6" },
  designer: { icon: "🎨", line: "«كاظم»: بطاقات وإعلانات بخطوط عربية.", tint: "#a78bfa" },
  photo: { icon: "📸", line: "«زهراء»: تحرير صورك وتصاميمك بلمسة محترف.", tint: "#fb7185" },
  ridha: { icon: "🎚️", line: "استوديو صوت كامل: تسجيل ومكس وأوتوتيون وتنظيف وهارموني 3D.", tint: "#2fd6c3" },
  booklet: { icon: "📘", line: "«عباس» و«زينب»: كتيب جداول وتحفيز بصورة طفلك أو صورتك.", tint: "#38bdf8" },
  student: { icon: "🎒", line: "ملخصات وشرح واختبارات من مادتك.", tint: "#7c3aed" },
  games: { icon: "🎮", line: "«قنبر»: صمّم لعبتك وخلّ الموقع يبنيها وتلعبها برابط.", tint: "#34d399" },
  islamic: { icon: "🕌", line: "أسئلتك الدينية بإجابات من مصادرها.", tint: "#10b981" },
};

/** JAWAD AI's home: a visitor gets the front page; a signed-in person gets the same colours: says what to make and starts, their latest works, every section as a card, the packages, the ads. */
export default async function JawadHome({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const now = subNow();
  const [rt, ads, { user, owner }] = await Promise.all([loadRuntime(), liveAds(), jawadSession()]);
  if (!user) {
    // for a cold visitor from an ad: the packages and the owner's WhatsApp, today's unit prices, and whether an account made today
    // gets its first picture free — each one optional, the page never fails on them
    const [settings, units, freeImageOn, made, guestTryOn] = await Promise.all([
      loadCreditSettings().catch(() => null),
      unitPrices().catch(() => null),
      signupFreeImageEligible(new Date().toISOString()).catch(() => false),
      madeLast30Days().catch(() => null),
      guestTryOpen().catch(() => false),
    ]);
    const credits = settings ?? DEFAULT_CREDIT_SETTINGS;
    const tools: LandingTool[] = unifiedStudioNavigation(rt.sections)
      .filter((s) => s.enabled && s.implementation !== "islamic" && s.implementation !== "photo")
      .map((s) => {
        const t = TOOL[s.implementation];
        return t ? { href: s.path, name: s.name, ...t } : null;
      })
      .filter((t): t is LandingTool => !!t);
    const live = rt.generators.filter((g) => g.live);
    // small WebPs kept by the CDN, not the 1–3 MB originals (lib/storage/public → app/files/thumb)
    const samples = [...new Set(live.map((g) => g.sampleUrl).filter((u): u is string => !!u && /\.(png|jpe?g|webp)(\?|$)/i.test(u)))].slice(0, 12).map((u) => thumbOf(u, 480)!);
    // one per name (a generator and its «تعديل فيديو» twin share a family), each with its own page
    const models = live.filter((g, i, a) => a.findIndex((x) => x.name === g.name) === i).slice(0, 14).map((g) => ({ id: g.id, name: g.name }));
    return (
      <>
        {/* the same text for everyone (no person's data), escaped against «</script>» */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: STRUCTURED }} />
        <ContestWinners />
        <Landing loginHref={jawadLogin(JAWAD.base)} samples={samples} tools={tools} models={models} packs={credits.packs} featured={credits.featured} whatsapp={credits.whatsapp} units={units} freeImageOn={freeImageOn} guestTryOn={guestTryOn} tryStart={readTryStart(await searchParams)} made={made} now={now} />
      </>
    );
  }
  const hasAds = Boolean(ads.main || ads.side_top || ads.side_bottom);
  // every branch this person may open (the same as the top bar), the owner's hidden ones too
  const sections = (await barSections(rt, user, owner)).filter((s) => s.enabled || owner);
  const allowed = await canUseJawad(user);
  const freeImageAvailable = !owner && allowed && await signupFreeImageAvailable(user.id, user.created_at) && !(await freeFor(user));
  const recent = allowed ? (await worksPage(user.id, "all", null).catch(() => null))?.items.map(thumb).filter((t): t is NonNullable<typeof t> => Boolean(t)).slice(0, 10) ?? [] : [];
  const meta = (user.user_metadata ?? {}) as { full_name?: string; name?: string };
  const invite = await referralSettings().catch(() => null);
  const first = String(meta.full_name || meta.name || "").trim().split(/\s+/)[0] ?? "";

  return (
    <>
    <ContestWinners />
    <Home
      now={now}
      first={first}
      owner={owner}
      userId={user.id}
      freeImageAvailable={freeImageAvailable}
      sections={sections.map((s) => ({ id: s.id, name: s.name, path: s.path, output: s.output, implementation: s.implementation }))}
      tools={[
        ...sections.map((s) => ({ href: s.path, name: s.name, ...(TOOL[s.implementation] ?? { icon: "✨", line: BLURB[s.implementation] ?? "", tint: "#8b5cf6" }) })),
        // the branches outside the registry: the course and the lessons of those who bought it
        { href: COURSE.base, name: COURSE.name, icon: "🎓", line: "تعلّم تصنع بالذكاء الاصطناعي خطوة بخطوة.", tint: "#fbbf24" },
        { href: LEARN.base, name: "دوراتي", icon: "📺", line: "دروس الدورات اللي اشتركت فيها.", tint: "#60a5fa" },
      ]}
      siteTools={[
        ...SECTIONS.filter((section) => section.key !== "booklet").map((section) => ({ href: section.href, name: section.title, icon: section.icon, line: section.description, tint: "#f2b84b" })),
        ...(owner ? [{ href: "/jawad-ai/admin", name: "مركز الإدارة", icon: "⚙️", line: "المستخدمون، الأسعار، الفروع، المحتوى، والتشغيل من مكان واحد.", tint: "#38bdf8" }] : []),
      ]}
      recent={recent}
      firstSteps={allowed && !owner && recent.length === 0 ? firstStepLinks(sections.find((s) => s.enabled && s.output === "image")?.path, freeImageAvailable) : []}
      invite={invite?.on && invite.percent > 0 ? invite.percent : null}
      contest={<ContestCard />}
      ads={hasAds ? <AdsGrid ads={ads} emptyHint={owner ? <Link href="/jawad-ai/admin/ads" className="text-xs underline">خانة فارغة: أضف إعلانًا</Link> : null} /> : null}
    />
    </>
  );
}
