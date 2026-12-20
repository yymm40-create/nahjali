"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { postJson } from "@/lib/fetch";

/** «مشروع أنمي جديد»: its name and idea; the project opens on its tabs (الملخص · السكربت · العناصر · المشاهد…). */
export default function NewAnime() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="fs-glass space-y-2 rounded-2xl p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          const r = await postJson<{ id: string }>("/api/film/anime", { title, idea });
          router.push(`/jawad-ai/anime/${r.id}`);
        } catch (x) {
          setError(x instanceof Error ? x.message : "تعذّر.");
          setBusy(false);
        }
      }}
    >
      <input className="w-full rounded-xl border border-black/10 bg-white/70 p-2 text-sm font-bold" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="اسم العمل" required />
      <textarea className="w-full rounded-xl border border-black/10 bg-white/70 p-2 text-sm font-bold" rows={3} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="الفكرة باختصار (تقدر تكتب السكربت كامل بعدين)" />
      {error && <p className="text-sm font-bold text-red-700">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={busy || !title.trim()}>{busy ? "⏳…" : "🌸 ابدأ مشروع أنمي"}</button>
    </form>
  );
}
