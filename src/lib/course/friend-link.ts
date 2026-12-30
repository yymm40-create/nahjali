// «ادفع عن الاثنين»: the address where the second person takes the place that was paid for them. It is the order's number with a
// signature of it, so nothing is stored and nobody can make one up; whether the place is still free is asked of the order itself
// (friend.ts). Letters and digits only, so no chat app breaks it. Server only.

import { createHmac, timingSafeEqual } from "node:crypto";
import { COURSE } from "@config/course";
import { SITE_URL } from "@config/site";

const secret = () => process.env.JAWAD_WEBHOOK_SECRET || createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update("course-friend").digest("hex");
const sign = (id: string) => createHmac("sha256", secret()).update(`course-friend:${id}`).digest("hex").slice(0, 24);

export function friendToken(orderId: string): string {
  const id = orderId.toLowerCase().replace(/-/g, "");
  return `${id}${sign(id)}`;
}
export const friendPath = (orderId: string) => `${COURSE.friend}/${friendToken(orderId)}`;
/** The whole link, to send in a message. */
export const friendUrl = (orderId: string) => `${SITE_URL}${friendPath(orderId)}`;

/** The order a link is for, or null when it is not ours (or was not copied whole). */
export function readFriendToken(raw: unknown): string | null {
  const m = typeof raw === "string" ? /^([0-9a-f]{32})([0-9a-f]{24})$/.exec(raw.trim().toLowerCase()) : null;
  if (!m || !timingSafeEqual(Buffer.from(sign(m[1])), Buffer.from(m[2]))) return null;
  return m[1].replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
