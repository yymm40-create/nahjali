"use client";

import { useState } from "react";

/** The person's link with «انسخ» and «أرسله واتساب». */
export default function InviteLink({ link }: { link: string }) {
  const [msg, setMsg] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setMsg("✓ انتسخ الرابط");
    } catch {
      setMsg("ما قدرنا ننسخه. اضغط على الرابط مطوّل وانسخه.");
    }
  };
  const text = `السلام عليكم، جرّب «الجواد الذكي»: صور وفيديو وأفلام بالذكاء الاصطناعي، كله بالعربي. سجّل من هنا:\n${link}`;
  return (
    <div className="space-y-3">
      <input readOnly dir="ltr" value={link} aria-label="رابط الدعوة" className="jw-input w-full" onFocus={(e) => e.currentTarget.select()} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="jw-btn jw-btn-primary !min-h-12" onClick={() => void copy()}>
          📋 انسخ الرابط
        </button>
        <a className="jw-btn !min-h-12" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          💬 أرسله واتساب
        </a>
      </div>
      <p role="status" className="m-0 min-h-5 text-sm font-bold">{msg}</p>
    </div>
  );
}
