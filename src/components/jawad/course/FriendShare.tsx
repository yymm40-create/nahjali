"use client";

import { useState } from "react";
import "./friend.css";

/**
 * The link of the second person, for the one who paid to send: WhatsApp with the message written, and a copy button. Drawn with the
 * buttons of the page it is on (`btn`, and `main` for the first of the two).
 */
export default function FriendShare({ url, title, btn = "cr-btn", main = "cr-primary" }: { url: string; title: string; btn?: string; main?: string }) {
  const [msg, setMsg] = useState("");
  const text = `السلام عليكم، دفعت عنك في «${title}» 🎁\nافتح الرابط وسجّل دخولك، وتنفتح لك الدورة:\n${url}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMsg("✓ انتسخ الرابط");
    } catch {
      setMsg("ما قدرنا ننسخه. اضغط على الرابط مطوّل وانسخه.");
    }
  }
  return (
    <div className="fshare">
      <a className={`${btn} ${main}`} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">💬 أرسله بالواتساب</a>
      <button type="button" className={btn} onClick={() => void copy()}>📋 انسخ الرابط</button>
      <input readOnly dir="ltr" value={url} aria-label="رابط الشخص الثاني" onFocus={(e) => e.currentTarget.select()} />
      <p role="status">{msg}</p>
    </div>
  );
}
