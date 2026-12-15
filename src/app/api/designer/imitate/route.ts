import { NextResponse } from "next/server";
import { handle, UserError } from "@/lib/api";
import { requireDesignerUser } from "@/lib/designer/access";
import { imitateReady, imitateSplit } from "@/lib/designer/imitate";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const UUID = /^[0-9a-f-]{36}$/i;

/** «المصمم الذكي» · «🎯 قلّد تصميم»: one of the person's uploaded designs taken apart into named layers (a new conversation). */
export const POST = handle(async (req: Request) => {
  const { user } = await requireDesignerUser();
  const b = (await req.json().catch(() => ({}))) as { uploadId?: unknown; wants?: unknown };
  const uploadId = typeof b.uploadId === "string" && UUID.test(b.uploadId) ? b.uploadId : null;
  if (!uploadId) throw new UserError("طلب غير صحيح.", 400);
  if (!imitateReady()) throw new UserError("«قلّد تصميم» غير مفعّل على الخادم حاليًا.", 503);
  const r = await imitateSplit(user, uploadId, typeof b.wants === "string" ? b.wants : "");
  return NextResponse.json(r);
});
