import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CourseLanding, { type OrderView, type Unlocked } from "@/components/jawad/course/CourseLanding";
import { myCourse } from "@/lib/course/orders";
import { loadPages } from "@/lib/course/page-store";
import { publicPage } from "@/lib/course/pages";
import { loadSettings, publicView } from "@/lib/course/settings";
import { jawadSession } from "@/lib/jawad/server/access";
import { loadTree, type CourseView } from "@/lib/learn/server";
import { moyasarEnabled } from "@/lib/credits/moyasar";
import { DEFAULT_SETTINGS, isLadder, isProduct, type Product } from "@config/course";
import { JAWAD } from "@config/jawad/brand";
import "../course.css";

export const dynamic = "force-dynamic";

const nowMs = () => Date.now();

const forSale = async (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [c] = await loadTree({ courseId: id, onlyPublished: true }).catch(() => []);
  return c?.priceSar ? c : null;
};
/** its own page, if the owner wrote one (without it the page is as it always was) */
const ownPage = async (c: CourseView) => publicPage(c, (await loadPages([c.id]).catch(() => null))?.get(c.id.toLowerCase())).catch(() => null);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const c = await forSale((await params).id);
  if (!c) return { title: "الدورة" };
  // the link shared in a message shows the course's picture, and the day its lessons open while they are not up yet
  const page = await ownPage(c);
  const description = [c.summary, page?.opens && `الدروس تفتح ${page.opens}.`].filter(Boolean).join(" ");
  return { title: c.title, description, openGraph: { title: c.title, description, type: "website", ...(page?.coverUrl ? { images: [{ url: page.coverUrl }] } : {}) } };
}

/** One course's own sales page (/jawad-ai/course/<id>): its name, its price, its buyers. Another course has another page; an old one stays on sale while it is shown and priced. */
export default async function CourseSalePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ buy?: string; paid?: string; unpaid?: string; cancelled?: string }> }) {
  const [{ id }, { buy, paid: paidBack, unpaid, cancelled }] = await Promise.all([params, searchParams]);
  const course = await forSale(id);
  if (!course || !course.priceSar) notFound();
  const [{ user }, s, page] = await Promise.all([jawadSession(), loadSettings(), ownPage(course)]);
  const mine = user ? await myCourse(user.id).catch(() => null) : null;
  const own = (mine?.orders ?? []).filter((o) => o.courseId === course.id);
  const orders: OrderView[] = own.map((o) => ({ id: o.id, product: o.product, status: o.status, amount: o.amount, bonus: o.bonus, lockedUntil: o.lockedUntil, name: o.name, phone: o.phone }));
  const confirmed = own.some((o) => o.status === "confirmed");
  // the clock course («دورة صانع المحتوى»): its own words, its terms, and its live group for the live / whole-course buyers
  const ladder = isLadder(s, course.id);
  const paid = own.filter((o) => o.status === "transferred" || o.status === "confirmed");
  const products: Product[] = [...new Set(own.filter((o) => o.status === "confirmed").flatMap((o): Product[] => (o.product === "combo" ? ["combo", "live", "recorded"] : [o.product])))];
  const groupLink = ladder && paid.some((o) => o.product === "live" || o.product === "combo") ? s.groupLink : "";
  const unlocked: Unlocked | null = paid.length ? { confirmed, products: ladder ? products : confirmed ? ["recorded"] : [], groupLink, recordedLink: "" } : null;
  // paying is by card through Moyasar (the bank way is off): it is open whenever Moyasar is set up
  const pub = { ...publicView(s), payable: moyasarEnabled() };
  const view = ladder
    ? { ...pub, risks: s.ladderRisks.length ? s.ladderRisks : pub.risks }
    : { ...pub, headline: course.title, subhead: course.summary || DEFAULT_SETTINGS.subhead, problem: "", days: [], terms: "", ...(page ? { risks: page.risks } : {}) };
  return <CourseLanding s={view} own={page} courseId={course.id} title={course.title} price={course.priceSar} was={course.wasSar ?? course.priceSar} serverNow={nowMs()} user={user?.email ? { email: user.email } : null} orders={orders} unlocked={unlocked} buy={isProduct(buy) ? buy : null} loginHref={`${JAWAD.base}/login`} back={paidBack ? "paid" : unpaid ? "unpaid" : cancelled ? "cancelled" : null} />;
}
