import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { isAdmin } from "@config/site";
import ReferralAdmin from "./ReferralAdmin";
import ShareAdmin from "./ShareAdmin";

export const metadata = { title: "الدعوات والمكافآت | لوحة التحكم" };
export const dynamic = "force-dynamic";

/** Owner only: «ادعُ واربح» (the invite links and their percent), then the Instagram-share offer — on/off, the reward, and the claims to confirm. */
export default async function ShareAdminPage() {
  const user = await requireUser("/admin/share");
  if (!isAdmin(user.email)) notFound();
  return (
    <div className="space-y-6">
      <Link href="/admin" className="text-sm font-bold text-muted">→ لوحة التحكم</Link>
      <h1 className="text-2xl font-extrabold">🎁 الدعوات والمكافآت</h1>
      <ReferralAdmin />
      <h2 className="text-2xl font-extrabold">📣 انشرنا واربح</h2>
      <ShareAdmin />
    </div>
  );
}
