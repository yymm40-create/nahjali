"use client";

import { useState } from "react";
import { uploadOwnVoice } from "@/app/film/own-voice";
import { postJson } from "@/lib/fetch";

export interface VoiceTrackView { genId: string; url: string | null; name: string; seconds: number }

/**
 * «تسجيل واحد للحوار كله» of a scene (or of a one-generation group): the person's own recording of its dialogue or of the
 * shouted line that switches a power on. It goes with the video as the reference sound (src/lib/film/voice-track.ts).
 */
export default function OwnVoice({ endpoint, genId, track, blocked, busy, onDone }: { endpoint: string; genId: string; track?: VoiceTrackView; /** why it cannot go with this video */ blocked?: string | null; busy: boolean; onDone: () => void }) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const run = async (work: () => Promise<unknown>) => {
    setError("");
    setWorking(true);
    try {
      await work();
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  };
  const off = busy || working;
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold leading-5 text-muted">{blocked ?? "الحوار بترتيب جمله، أو الصيحة اللي تشغّل الطاقة. ينرسل مع الفيديو والشفايف تتحرك عليه."}</p>
      {track && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="w-full truncate font-bold sm:w-auto sm:flex-1" dir="ltr">{track.name}{track.seconds ? ` · ${track.seconds}s` : ""}</span>
          {track.url && <audio controls preload="none" src={track.url} className="h-8 w-40" />}
          <button type="button" className="btn btn-ghost min-h-8 px-3 text-xs" disabled={off} onClick={() => void run(() => postJson(endpoint, { action: "voice_remove", genId }))}>🗑 شيله</button>
        </div>
      )}
      <label className={`btn btn-ghost min-h-9 w-full text-xs ${off ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
        {working ? "⏳ لحظة…" : track ? "📁 بدّل التسجيل" : "📁 ارفع التسجيل"}
        <input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac" className="sr-only" disabled={off} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void run(() => uploadOwnVoice(endpoint, genId, f, { url: "voice_url", confirm: "voice_confirm" })); }} />
      </label>
      {error && <p className="error-box">{error}</p>}
    </div>
  );
}
