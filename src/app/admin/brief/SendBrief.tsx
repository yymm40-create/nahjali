"use client";

import { useState } from "react";
import { postJson } from "@/lib/fetch";

/** «أرسله لي الحين»: yesterday's message to the owner's Telegram. */
export default function SendBrief() {
  const [state, setState] = useState<"" | "busy" | "sent">("");
  const [err, setErr] = useState("");
  async function send() {
    setState("busy");
    setErr("");
    try {
      await postJson("/api/admin/brief");
      setState("sent");
    } catch (e) {
      setErr((e as Error).message);
      setState("");
    }
  }
  return (
    <div className="space-y-1">
      <button type="button" className="btn btn-primary min-h-11 px-5" disabled={state === "busy"} onClick={() => void send()}>
        {state === "busy" ? "يرسل…" : "📲 أرسله لي الحين"}
      </button>
      <p className="text-xs font-bold text-muted" role="status">{state === "sent" ? "✅ وصلك على تيليجرام." : "يرسل تقرير أمس على تيليجرام. ويوصلك بروحه كل يوم الساعة 8 الصبح."}</p>
      {err && <p className="text-sm font-bold text-red-500">{err}</p>}
    </div>
  );
}
