import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { GalleryMedia } from "@/components/jawad/gallery/GalleryBrowser";
import Recreate from "@/components/jawad/gallery/Recreate";
import Icon from "@/components/jawad/Icon";
import { jawadSession } from "@/lib/jawad/server/access";
import { sharedWork } from "@/lib/jawad/server/gallery";
import { guestTryOpen } from "@/lib/jawad/server/guest-try";
import { shareInviteOf } from "@/lib/referral/server";
import { JAWAD } from "@config/jawad/brand";
import { SITE_URL } from "@config/site";
import { GALLERY_BASE, shapeOf, tryHref, tryLoginHref } from "@config/jawad/gallery";
import { coverPath, coverSize, joinHref, recreateHref } from "@config/jawad/share-loop";

export const dynamic = "force-dynamic";

const work = cache((slug: string) => sharedWork(slug).catch(() => null));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }, parent: ResolvingMetadata): Promise<Metadata> {
  const { slug } = await params;
  const shared = await work(slug);
  if (!shared) return { title: "الرابط غير متاح", robots: { index: false } };
  const { item, hasCover } = shared;
  const title = item.title || (item.kind === "video" ? "فيديو من الجواد الذكي" : "صورة من الجواد الذكي");
  const description = "صُنع في الاستوديو الإبداعي في الجواد الذكي. جرّب تصنع مثله بنفسك.";
  // what a pasted link shows: the work itself (a video's poster frame when it has one), else the platform's own picture
  const images = hasCover ? [{ url: coverPath(slug), type: "image/jpeg", alt: title, ...coverSize(item.width, item.height) }] : ((await parent).openGraph?.images ?? []);
  const videos = item.kind === "video" ? [{ url: `${SITE_URL}${item.mediaUrl}`, type: "video/mp4", ...(item.width && item.height ? { width: item.width, height: item.height } : {}) }] : undefined;
  return {
    title,
    description,
    // a personal link: never listed by search engines
    robots: { index: false, follow: false },
    openGraph: { title, description, siteName: "الجواد الذكي", locale: "ar_SA", type: "website", images, videos },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

/** A person's own work behind its permanent link (its owner turns it off from «أعمالي»; the site's owner can hide it). */
export default async function SharedWork({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [shared, { user }] = await Promise.all([work(slug), jawadSession()]);
  if (!shared) notFound();
  const { item } = shared;
  const video = item.kind === "video";
  // a visitor: «اصنع مثلها» goes to the front page's free try, and carries the maker («ادعُ واربح»)
  const [tryOn, invite] = user ? [false, null] : await Promise.all([guestTryOpen().catch(() => false), shareInviteOf(shared.makerId)]);
  const ref = invite?.ref ?? null;
  const shape = shapeOf(item.settings);
  const canTry = item.prompt.trim().length > 0;
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-16 pt-6">
      <article className="jw-panel overflow-hidden">
        <GalleryMedia item={item} />
        <div className="space-y-3 p-4">
          <h1 className="text-lg font-semibold leading-snug" dir="auto">{item.title || (item.kind === "video" ? "فيديو من الجواد الذكي" : "صورة من الجواد الذكي")}</h1>
          <div className="flex flex-wrap gap-1">
            <span className="jw-chip" dir="ltr">{item.generatorName}</span>
            {shape && <span className="jw-chip" dir="ltr">{shape}</span>}
          </div>
          <p className="text-sm text-jw-muted">صُنع في «الاستوديو الإبداعي» في الجواد الذكي.{user && canTry ? " اضغط «جرّبه في الجواد» وينفتح لك الاستوديو بنفس المولّد والمقاس والبرومبت، وتضيف صورك أنت." : ""}</p>
          {!user && (
            <div className="space-y-1.5">
              <Recreate slug={slug} href={tryOn ? recreateHref(item, ref) : joinHref(canTry ? tryLoginHref(item.id) : `${JAWAD.base}/login`, ref)} label={tryOn ? "اصنع مثلها مجانًا" : "اصنع مثلها"} />
              {tryOn && <p className="text-center text-xs text-jw-muted">{video ? "تجربتك المجانية صورة وحدة من نفس الفكرة، بدون تسجيل ولا بطاقة. والفيديو بعد ما تسجّل." : "صورة وحدة تجربة، بدون تسجيل ولا بطاقة."}</p>}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {user && canTry && (
              <Link href={tryHref(item.id)} className="jw-btn jw-btn-primary">
                <Icon name="sparkles" size={16} /> جرّبه في الجواد
              </Link>
            )}
            <Link href={GALLERY_BASE} className="jw-btn"><Icon name="grid" size={16} /> معرض الناس</Link>
          </div>
        </div>
      </article>
    </div>
  );
}
