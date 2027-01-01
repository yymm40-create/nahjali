// The owner's phone, the moment the PLATFORM's own account at a provider refuses work (no balance, overdue, locked, a key):
// people only see «خطأ ٧٨٧» and nobody told the owner, so an empty account went on failing for days (the owner's numbers,
// 25 December 2026: 35 of the last 60 failures were ours). One Telegram message a provider, at most once in ALERT_EVERY_MS,
// with the provider's own words. Server only; `faultProvider` is pure.

import { createAdminClient } from "@/lib/supabase/admin";
import { esc, ownerChat, telegramFull, tgSend } from "@/lib/course/telegram";
import { SITE_URL } from "@config/site";

export const ALERT_EVERY_MS = 2 * 3600_000;

const PROVIDERS: readonly { id: string; name: string; where: string; re: RegExp }[] = [
  // MAGI-2.5's two partners (src/lib/jawad/server/providers/sand.ts writes them without their names)
  { id: "higgsfield", name: "Higgsfield API (MAGI-2.5)", where: "open.higgsfield.ai/billing", re: /\bmagi p1\b/ },
  { id: "wavespeed", name: "WaveSpeed (MAGI-2.5)", where: "wavespeed.ai ← Billing", re: /\bmagi p2\b/ },
  // fal first: it also runs other makers' models, so its failures name them («fal bytedance/seedance…», «fal openai/…»)
  { id: "fal", name: "fal.ai", where: "fal.ai/dashboard/billing", re: /\bfal\b|fal-ai|fal\.run|user is locked|exhausted balance/i },
  { id: "anthropic", name: "Claude (Anthropic)", where: "console.anthropic.com ← Billing", re: /anthropic|claude|x-api-key|credit balance is too low/i },
  { id: "byteplus", name: "BytePlus ModelArk (Seedance)", where: "console.byteplus.com ← Billing", re: /modelark|byteplus|seedance|seedream|AccountOverdue|OverdueBalance|ArrearsError/i },
  { id: "elevenlabs", name: "ElevenLabs", where: "elevenlabs.io ← Subscription", re: /eleven ?labs|quota_exceeded/i },
  { id: "pixverse", name: "PixVerse", where: "platform.pixverse.ai ← Billing", re: /pixverse/i },
  { id: "openai", name: "OpenAI", where: "platform.openai.com ← Billing", re: /openai|gpt-|insufficient_quota|billing_hard_limit|billing_not_active|exceeded your current quota/i },
];

/** Which provider a failure's words speak of («other» when they do not say). Pure. */
export function faultProvider(text: string): { id: string; name: string; where: string } {
  const p = PROVIDERS.find((x) => x.re.test(text));
  return p ? { id: p.id, name: p.name, where: p.where } : { id: "other", name: "مزوّد ما انعرف من الرسالة", where: "" };
}

/** The key one alert claims: a provider and the stretch of time it falls in — a second failure inside it stays quiet. Pure. */
export const alertKey = (providerId: string, now = Date.now()) => `faultalert:${providerId}:${Math.floor(now / ALERT_EVERY_MS)}`;

const when = () => new Date().toLocaleString("ar-SA-u-ca-gregory-nu-latn", { timeZone: "Asia/Riyadh", dateStyle: "short", timeStyle: "short" });

/** Tells the owner (once a provider per stretch). Never throws: an alert never stands in the way of the work. */
export async function alertPlatformFault(text: string): Promise<void> {
  try {
    if (!telegramFull()) return;
    const p = faultProvider(text);
    const { error } = await createAdminClient().from("jawad_settings").insert({ key: alertKey(p.id), value: { at: new Date().toISOString(), why: text.slice(0, 300) }, updated_by: "fault-alert" });
    if (error) return;
    const lines = [
      `🚨 <b>حساب المنصة عند ${esc(p.name)} رافض الشغل</b>`,
      `الناس يشوفون «خطأ ٧٨٧» وما ينخصم منهم شي لين ينصلح.`,
      `📄 <code>${esc(text.replace(/\s+/g, " ").slice(0, 260))}</code>`,
      ...(p.where ? [`💳 الشحن: ${esc(p.where)}`] : []),
      `🧾 ${SITE_URL}/jawad-ai/admin/jobs?status=failed`,
      `🕒 ${when()} · ما يتكرر التنبيه لنفس المزود قبل ساعتين`,
    ];
    await tgSend(ownerChat(), lines.join("\n"));
  } catch (e) {
    console.error("fault alert", e);
  }
}
