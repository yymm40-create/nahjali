// A code entered by a signed-in person: «الأكواد» (its own sections, time and gift) or «الكود السري». One place for the
// question on the site (/api/access/code) and for «عندي كود» in the conversation of «الطالب الذكي». Server only.

import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { codeFromRow, forgetAccess, hasAnyAccess } from "@/lib/access";
import { codeOpen, codeWelcome, type Perm } from "@config/access";
import { giftCoinsOnce } from "@/lib/coins";
import { openByCode } from "@/lib/course/open-code";

const TRIES_PER_HOUR = 8;

export interface Redeemed {
  ok: true;
  open: boolean;
  opened?: Perm[];
  /** the first entry (its gift is given once) */
  first?: boolean;
  /** what it gave, in plain words */
  welcome?: string[];
}

/** The code as typed, then in capitals or small letters (a phone's keyboard starts with a capital; digits may be Arabic). */
export const codeSpellings = (code: string) => {
  const ascii = code.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  return [...new Set([code, ascii, ascii.toUpperCase(), ascii.toLowerCase()])];
};

export async function redeemCode(user: { id: string; email?: string | null }, typed: unknown): Promise<Redeemed> {
  const email = (user.email ?? "").toLowerCase();
  if (!email) throw new UserError("حسابك بدون إيميل.", 400);
  const code = String(typed ?? "").trim();
  if (!code || code.length > 64) throw new UserError("اكتب الكود.", 400);
  const db = createAdminClient();

  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db.from("site_code_tries").select("user_id", { count: "exact", head: true }).eq("user_id", user.id).gte("at", since);
  if ((count ?? 0) >= TRIES_PER_HOUR) throw new UserError("محاولات كثيرة؛ جرّب بعد ساعة.", 429);

  // one of the owner's codes («الأكواد»): its own sections, its own time (the exact text first)
  const spellings = codeSpellings(code);
  const { data: found } = await db.from("site_codes").select("*").in("code", spellings);
  const own = [...((found ?? []) as Record<string, unknown>[])].sort((a, b) => spellings.indexOf(String(a.code)) - spellings.indexOf(String(b.code)))[0];
  if (own) {
    const row = codeFromRow(own);
    // this person's own entry, and the number of people counted by the database: a code said in a reel is entered by more
    // people than one read brings (1000 rows)
    const { data: had } = await db.from("site_code_uses").select("at").eq("code_id", row.id).eq("email", email).maybeSingle();
    let people = 0;
    if (!had && row.maxUses) {
      const { count: n, error: e1 } = await db.from("site_code_uses").select("email", { count: "exact", head: true }).eq("code_id", row.id);
      if (e1) throw e1;
      people = n ?? 0;
    }
    const use = had ? { codeId: row.id, email, at: had.at as string } : { codeId: row.id, email, at: new Date().toISOString() };
    if (!row.enabled) throw new UserError("هذا الكود مو شغّال حاليًا.", 403);
    if (row.expiresAt && new Date(row.expiresAt).getTime() <= Date.now()) throw new UserError("انتهت صلاحية هذا الكود.", 403);
    if (!had && row.maxUses && people >= row.maxUses) throw new UserError("هذا الكود وصل لأقصى عدد من الأشخاص.", 403);
    if (!codeOpen(row, use)) throw new UserError("انتهت صلاحيتك على هذا الكود.", 403);
    // entering again never renews the hours: the first entry stays
    if (!had) {
      const { error: e0 } = await db.from("site_code_uses").insert({ code_id: row.id, email, at: use.at });
      if (e0) throw e0;
      // the code's gift (migration 0083): the riyals go to the wallet once per person; if they can't, the entry is undone
      // so the person can try again, and nothing is half-given
      if (row.giftSar > 0) {
        try {
          const given = await giftCoinsOnce(user.id, row.giftSar * 100, `code-gift:${row.id}`, `هدية كود «${row.label}»`);
          if (given) await db.from("site_code_uses").update({ gifted_halalas: row.giftSar * 100 }).eq("code_id", row.id).eq("email", email);
        } catch (e) {
          await db.from("site_code_uses").delete().eq("code_id", row.id).eq("email", email);
          throw e;
        }
      }
    }
    forgetAccess(email);
    // what it gave, in plain words (the gift line only the first time)
    const welcome = codeWelcome({ ...row, giftSar: had ? 0 : row.giftSar });
    return { ok: true, open: await hasAnyAccess(email), opened: row.perms, first: !had, welcome };
  }

  // «كود فتح الدورة»: the course opens on this account as a purchase opens it
  const course = await openByCode(user, code);
  if (course) return { ok: true, open: await hasAnyAccess(email), welcome: [`🎓 انفتحت لك دورة «${course.title}»`, "تلقاها في «دوراتي»"] };

  const { data: s, error } = await db.from("site_secret").select("code,code_id,enabled").eq("id", 1).maybeSingle();
  if (error || !s?.enabled || !s.code || s.code !== code) {
    await db.from("site_code_tries").insert({ user_id: user.id });
    throw new UserError("الكود غير صحيح.", 403);
  }
  const { error: e2 } = await db.from("site_code_grants").upsert({ email, code_id: s.code_id, created_at: new Date().toISOString() });
  if (e2) throw e2;
  forgetAccess(email);
  return { ok: true, open: await hasAnyAccess(email) };
}
