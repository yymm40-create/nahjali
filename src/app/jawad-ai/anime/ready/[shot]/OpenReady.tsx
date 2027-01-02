"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/fetch";

/** Makes the project once and goes to it (in this page's place: «back» returns to the teaching file). */
export default function OpenReady({ shot, title, poster }: { shot: string; title: string; poster: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const begun = useRef(false);
  const open = useCallback(async () => {
    try {
      const { id } = await postJson<{ id: string }>("/api/film/anime/ready", { shot });
      router.replace(`/jawad-ai/anime/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر.");
    }
  }, [shot, router]);
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    void open();
  }, [open]);
  return (
    <div className="mx-auto max-w-lg px-3 pb-24 pt-10">
      <div className="an-gift space-y-3" role="status">
        {/* eslint-disable-next-line @next/next/no-img-element -- the shot's poster from public/ */}
        <img src={poster} alt="" className="aspect-video w-full rounded-xl object-cover" />
        <b>{title}</b>
        <p>{error || "⏳ نجهّز لك المشروع بصوره وإعداداته والبرومبت…"}</p>
        {error && (
          <div className="an-row">
            <button type="button" className="an-chip on" onClick={() => { setError(""); void open(); }}>🔁 جرّب مرة ثانية</button>
          </div>
        )}
      </div>
    </div>
  );
}
