import { NextResponse } from "next/server";
import { handle, requireApiUser, UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { forgetAccess } from "@/lib/access";
import { setAtCostEmail } from "@/lib/at-cost";
import { isPerm, newCodeText, normalizePerms } from "@config/access";
import { isClaudeModelKey } from "@config/claude-models";
import { ABOVE_YOU, isAdmin, mayActOn } from "@config/site";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Owners only — «السماح», the site's one list of who may use what:
 *   { action: "set", email, perms, unlimited? }   adds the email (or changes what it may use; `unlimited`: free, nothing is charged)
 *   { action: "remove", email }       takes it off the list (everything closes for it)
 *   { action: "code", code, enabled } «الكود السري»: a new code (closes it for all who came in by the old one), or on/off
 *   { action: "uncode", email }       closes it for one person who came in by the code
 *   { action: "red", email, on }      «🔴 النقود الحمراء»: puts the email on (or takes it off) the platform's-own-price list — 0٪ profit,
 *                                     no rounding to half a riyal (only to the halala), a red coin
 */
export const POST = handle(async (req: Request) => {
  const user = await requireApiUser();
  if (!isAdmin(user.email)) throw new UserError("غير مسموح.", 404);
  const body = (await req.json().catch(() => ({}))) as { action?: string; email?: string; perms?: unknown; code?: unknown; enabled?: unknown; unlimited?: unknown; on?: unknown };
  if (body.action === "code") return NextResponse.json(await setCode(body.code, body.enabled));
  if (typeof body.action === "string" && body.action.startsWith("codes_")) return NextResponse.json(await codes(body.action, body as Record<string, unknown>));
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) throw new UserError("اكتب إيميل صحيح.", 400);
  if (!mayActOn(user.email, email)) throw new UserError(ABOVE_YOU, 403);
  if (isAdmin(email)) throw new UserError("هذا من أصحاب الموقع: كل شي مفتوح له دائمًا.", 400);
  const db = createAdminClient();

  if (body.action === "set") {
    if (!Array.isArray(body.perms)) throw new UserError("طلب غير صحيح.", 400);
    const perms = [...new Set(body.perms.filter(isPerm))];
    const row: Record<string, unknown> = { email, perms, updated_at: new Date().toISOString() };
    if (typeof body.unlimited === "boolean") row.unlimited = body.unlimited;
    const { error } = await db.from("site_access").upsert(row);
    if (error?.message?.includes("unlimited")) throw new UserError("خانة «بلا حدود» ما انضافت للحين: شغّل ملف SQL رقم 0045 في Supabase.", 500);
    if (error) throw new UserError("جدول السماح ما انضاف للحين: شغّل ملف SQL رقم 0035 في Supabase.", 500);
  } else if (body.action === "red") {
    await setAtCostEmail(email, body.on !== false, user.email ?? user.id).catch(() => {
      throw new UserError("تعذّر حفظ قائمة النقود الحمراء.", 500);
    });
  } else if (body.action === "uncode") {
    await db.from("site_code_grants").delete().eq("email", email);
  } else if (body.action === "remove") {
    const { error } = await db.from("site_access").delete().eq("email", email);
    if (error) throw new UserError("جدول السماح ما انضاف للحين: شغّل ملف SQL رقم 0035 في Supabase.", 500);
  } else {
    throw new UserError("طلب غير معروف.", 400);
  }
  forgetAccess(email);
  return NextResponse.json({ ok: true });
});

async function setCode(code: unknown, enabled: unknown) {
  const db = createAdminClient();
  const { data: now } = await db.from("site_secret").select("code").eq("id", 1).maybeSingle();
  if (!now) throw new UserError("جدول الكود ما انضاف للحين: شغّل ملف SQL رقم 0035 في Supabase.", 500);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof code === "string") {
    const c = code.trim();
    if (c.length < 4 || c.length > 64) throw new UserError("الكود من ٤ إلى ٦٤ حرف.", 400);
    // a new code: a new id, so whoever came in by the old one is closed again
    if (c !== now.code) Object.assign(patch, { code: c, code_id: crypto.randomUUID() });
  }
  if (typeof enabled === "boolean") patch.enabled = enabled;
  const { error } = await db.from("site_secret").update(patch).eq("id", 1);
  if (error) throw error;
  forgetAccess();
  return { ok: true };
}

const NO_TABLE = "جدول الأكواد ما انضاف للحين: شغّل ملف SQL رقم 0041 في Supabase.";
const whole = (v: unknown, min: number, max: number) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < min || n > max) throw new UserError(`الرقم لازم بين ${min} و${max}.`, 400);
  return n;
};

/** The gift columns (migration 0083). */
const GIFT_KEYS = ["gift_sar", "at_cost", "claude_model", "video_gens"];
const NO_GIFT = "هدايا الأكواد ما انضافت للحين: شغّل ملف SQL رقم 0083 في Supabase.";
/** The free limit inside «الطالب الذكي» (migration 0146), from riyals (halves and quarters allowed) to halalas. */
const NO_STUDENT_GIFT = "الحد المجاني في «الطالب الذكي» ما انضاف للحين: شغّل ملف SQL رقم 0146 في Supabase.";
function studentGift(v: unknown) {
  if (v === null || v === undefined || v === "") return 0;
  const n = Math.round(Number(v) * 100);
  if (!Number.isFinite(n) || n < 0 || n > 100_000) throw new UserError("الحد المجاني لازم بين 0 و1000.", 400);
  return n;
}
/**
 * The gift part of a code from the owner's form: `giftSar` (0–1000 riyals), `atCost`, `claudeModel` (a key or empty) and
 * `videoGens` (a number or empty = no ceiling), and `studentGift` (riyals free inside «الطالب الذكي»). With `onlySent`, only what the request carries (for an update).
 */
function gift(b: Record<string, unknown>, onlySent = false): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!onlySent || "giftSar" in b) out.gift_sar = whole(b.giftSar, 0, 1000) ?? 0;
  if (!onlySent || "atCost" in b) out.at_cost = b.atCost === true;
  if (!onlySent || "claudeModel" in b) {
    const m = b.claudeModel;
    if (m !== null && m !== undefined && m !== "" && !isClaudeModelKey(m)) throw new UserError("موديل كلاود غير معروف.", 400);
    out.claude_model = m ? m : null;
  }
  if (!onlySent || "videoGens" in b) out.video_gens = whole(b.videoGens, 0, 1000);
  // sent only when the owner wrote it, so a site that has not run 0146 still makes and changes codes
  if (onlySent ? "studentGift" in b : studentGift(b.studentGift) > 0) out.student_gift_halalas = studentGift(b.studentGift);
  return out;
}

/**
 * «الأكواد» — many codes, each with its own sections and time, standing alone:
 *   codes_new     { label, code?, perms, expiresAt?, validHours?, maxUses?, unlimited?, giftSar?, atCost?, claudeModel?, videoGens?, studentGift? }   a new code (made for you when the text is empty; `unlimited`: free for whoever enters by it;
 *                 the gift: `giftSar` riyals in the wallet once per person, `atCost` everything at the tool's cost, `claudeModel` the dearest Claude model, `videoGens` Seedance 2.0 generations)
 *   codes_set     { id, enabled?, unlimited?, atCost?, giftSar?, claudeModel?, videoGens?, studentGift? }   switch ONE code off or on, or its «بلا حدود», or change its gift (the gift only reaches people who enter after the change)
 *   codes_delete  { id }                                                       remove a code (closes only what it opened)
 *   codes_unuse   { id, email }                                                close ONE person's entry of ONE code
 */
async function codes(action: string, b: Record<string, unknown>) {
  const db = createAdminClient();
  if (action === "codes_new") {
    const label = String(b.label ?? "").trim().slice(0, 80);
    if (!label) throw new UserError("اكتب اسم للكود (مثلًا: «ضيوف الألعاب»).", 400);
    const perms = normalizePerms(b.perms);
    if (!perms.length) throw new UserError("اختر قسم واحد على الأقل يفتحه هذا الكود.", 400);
    let code = String(b.code ?? "").trim();
    if (code && (code.length < 4 || code.length > 64)) throw new UserError("الكود من ٤ إلى ٦٤ حرف.", 400);
    if (!code) code = newCodeText();
    // never the same text as the old all-opening code (the two would be ambiguous)
    const { data: old } = await db.from("site_secret").select("code").eq("id", 1).maybeSingle();
    if (old?.code && old.code === code) throw new UserError("هذا نفس نص «الكود السري» الشامل؛ اختر نص ثاني.", 400);
    let expiresAt: string | null = null;
    if (b.expiresAt) {
      const t = new Date(String(b.expiresAt));
      if (Number.isNaN(t.getTime()) || t.getTime() <= Date.now()) throw new UserError("وقت الانتهاء لازم يكون في المستقبل.", 400);
      expiresAt = t.toISOString();
    }
    // the gift columns are sent only when the owner set a gift, so a site that has not run 0083 still makes ordinary codes
    const g = gift(b);
    const hasGift = Number(g.gift_sar) > 0 || g.at_cost === true || g.claude_model !== null || g.video_gens !== null || "student_gift_halalas" in g;
    const { data, error } = await db
      .from("site_codes")
      .insert({ label, code, perms, expires_at: expiresAt, valid_hours: whole(b.validHours, 1, 8760), max_uses: whole(b.maxUses, 1, 10000), enabled: true, unlimited: b.unlimited === true, ...(hasGift ? g : {}) })
      .select("id,code")
      .single();
    if (error) {
      if (error.code === "23505") throw new UserError("هذا الكود مستخدم؛ اختر نص ثاني.", 409);
      const missing = error.code === "42703" || error.code === "PGRST204";
      throw new UserError(missing && "student_gift_halalas" in g ? NO_STUDENT_GIFT : hasGift && missing ? NO_GIFT : NO_TABLE, 500);
    }
    return { ok: true, id: data.id, code: data.code };
  }
  const id = String(b.id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new UserError("كود غير معروف.", 400);
  if (action === "codes_set") {
    const patch: Record<string, unknown> = {};
    if (typeof b.enabled === "boolean") patch.enabled = b.enabled;
    if (typeof b.unlimited === "boolean") patch.unlimited = b.unlimited;
    Object.assign(patch, gift(b, true));
    if (!Object.keys(patch).length) throw new UserError("طلب غير صحيح.", 400);
    const { error } = await db.from("site_codes").update(patch).eq("id", id);
    if (error) throw new UserError("student_gift_halalas" in patch ? NO_STUDENT_GIFT : Object.keys(patch).some((k) => GIFT_KEYS.includes(k)) ? NO_GIFT : NO_TABLE, 500);
  } else if (action === "codes_delete") {
    const { error } = await db.from("site_codes").delete().eq("id", id);
    if (error) throw new UserError(NO_TABLE, 500);
  } else if (action === "codes_unuse") {
    const email = String(b.email ?? "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) throw new UserError("إيميل غير صحيح.", 400);
    await db.from("site_code_uses").delete().eq("code_id", id).eq("email", email);
    forgetAccess(email);
    return { ok: true };
  } else throw new UserError("طلب غير معروف.", 400);
  // a code changed: every person it concerned gets their sections read again
  forgetAccess();
  return { ok: true };
}
