import { requireDesignerUser } from "@/lib/designer/access";
import { handle, UserError } from "@/lib/api";
import { imitateExport } from "@/lib/designer/imitate";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const UUID = /^[0-9a-f-]{36}$/i;

/** «المصمم الذكي» · «🎯 قلّد تصميم»: the layers put together as one PNG (the file the page saves). Body: `chatId`. */
export const POST = handle(async (req: Request) => {
  const { user } = await requireDesignerUser();
  const b = (await req.json().catch(() => ({}))) as { chatId?: unknown };
  if (typeof b.chatId !== "string" || !UUID.test(b.chatId)) throw new UserError("طلب غير صحيح.", 400);
  const png = await imitateExport(user, b.chatId);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
});
