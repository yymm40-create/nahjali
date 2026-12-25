"use client";

// «شارك» on a finished picture or video: one press makes its permanent link (when it has none) and opens a small sheet to copy it
// or send it on WhatsApp, with what the maker earns when someone joins through it. A work with several results asks which one
// first: nothing gets a public link that its maker did not press for. «انشر وشارك» (PublishShare) keeps the gallery and the title.

import { useState } from "react";
import Link from "next/link";
import type { JobView } from "@/lib/jawad/labels";
import { track } from "@/lib/feature-track";
import type { GalleryKind } from "@config/jawad/gallery";
import { shareLink, shareText, type ShareInvite } from "@config/jawad/share-loop";
import { REFERRAL } from "@config/referral";
import Dialog from "../Dialog";
import Icon from "../Icon";

export default function ShareWork({ job }: { job: JobView }) {
  const outs = job.outputs.filter((o) => o.kind === "image" || o.kind === "video");
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<string | null>(outs.length === 1 ? outs[0].id : null);
  const [paths, setPaths] = useState<Record<string, string | null>>({});
  const [invite, setInvite] = useState<ShareInvite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function share(outputId: string, on = true) {
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const r = await fetch("/api/jawad/gallery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "share", outputId, on }) });
      const b = (await r.json().catch(() => ({}))) as { item?: { shareUrl: string | null }; invite?: ShareInvite | null; error?: string };
      if (!r.ok || !b.item) return setError(b.error ?? "ما ضبط الرابط. جرّب مرة ثانية.");
      const { shareUrl } = b.item;
      setPaths((p) => ({ ...p, [outputId]: shareUrl }));
      setInvite(b.invite ?? null);
    } catch {
      setError("انقطع الاتصال، جرّب مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  const out = outs.find((o) => o.id === pick);
  const path = pick ? paths[pick] : null;
  const url = path && typeof window !== "undefined" ? shareLink(window.location.origin, path, invite) : "";
  const choose = (id: string) => {
    setPick(id);
    setCopied(false);
    void share(id);
  };
  const copy = async () => {
    track("studio.share_copy");
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("انسخ الرابط:", url);
    }
  };

  return (
    <>
      <button
        type="button"
        className="jw-btn jw-btn-primary !min-h-8 !px-3 text-xs"
        onClick={() => {
          track("studio.share_press");
          setOpen(true);
          // asked again each time: the link may have been turned off from «انشر وشارك»
          if (busy) return;
          if (outs.length === 1) void share(outs[0].id);
          else setPick(null);
        }}
      >
        <Icon name="link" size={14} /> شارك
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="شارك عملك">
        <div className="space-y-3 p-4">
          {outs.length > 1 && (
            <>
              {!pick && <p className="text-sm">أي نتيجة تبي تشاركها؟</p>}
              <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="اختر النتيجة">
                {outs.map((o, i) => (
                  <button key={o.id} type="button" role="radio" aria-checked={o.id === pick} aria-label={`النتيجة ${i + 1}`} disabled={busy} onClick={() => choose(o.id)} className={`size-16 shrink-0 overflow-hidden rounded-lg border ${o.id === pick ? "border-jw-accent" : "border-jw-line"}`}>
                    {o.url && o.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={o.url} alt="" className="size-full object-cover" />
                    ) : (
                      <span className="grid size-full place-items-center text-xs">{i + 1}</span>
                    )}
                  </button>
                ))}
              </div>
            </>
          )}

          {busy && <div className="flex justify-center py-4" role="status" aria-label="لحظة"><span className="jw-spinner" /></div>}
          {error && <p className="text-sm text-jw-danger" role="alert">{error}</p>}

          {!busy && out && path && (
            <>
              <input readOnly dir="ltr" value={url} aria-label="رابط العمل" className="jw-input w-full text-xs" onFocus={(e) => e.currentTarget.select()} />
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="jw-btn jw-btn-primary !min-h-12" onClick={() => void copy()}>
                  <Icon name={copied ? "check" : "copy"} size={16} /> {copied ? "انتسخ" : "انسخ الرابط"}
                </button>
                <a className="jw-btn !min-h-12" href={`https://wa.me/?text=${encodeURIComponent(shareText(out.kind as GalleryKind, url))}`} target="_blank" rel="noreferrer" onClick={() => track("studio.share_whatsapp")}>
                  <Icon name="external" size={16} /> أرسله واتساب
                </a>
              </div>
              {invite && invite.percent > 0 && (
                <p className="text-sm">
                  اللي يسجّل حساب جديد من رابطك، لك <b>{invite.percent}٪</b> من اللي يدفعه بالبطاقة خلال {invite.windowDays} يوم، رصيد في حسابك. <Link href={REFERRAL.path} className="underline">التفاصيل</Link>
                </p>
              )}
              <p className="text-xs text-jw-muted">
                أي أحد عنده الرابط يشوف العمل ويقدر يجرّب نفس البرومبت، وصورك المراجع ما تظهر.{invite ? " والرابط فيه اسم المستخدم حقك." : ""}{" "}
                <button type="button" className="underline" onClick={() => void share(out.id, false)}>اقفل الرابط</button>
              </p>
            </>
          )}
          {!busy && out && !path && (
            <button type="button" className="jw-btn jw-btn-primary w-full" onClick={() => void share(out.id)}>
              <Icon name="link" size={15} /> سوّ الرابط
            </button>
          )}
        </div>
      </Dialog>
    </>
  );
}
