"use client";

// «💾 تلويناتي»: the grade on this clip (its layers and its colour correction) saved with a name on the person's account,
// and every grade they saved, put on this clip in one press (one undo). Kept on the server: every project, every device.

import { useEffect, useState } from "react";
import type { Clip } from "@/lib/editor/model";
import type { Grade } from "@/lib/editor/grade";
import type { Run } from "./Inspector";

interface Saved {
  id: string;
  name: string;
  grades: Grade[];
  color: Clip["color"];
}

export default function SavedGrades({ clip, run, flash, locked }: { clip: Clip; run: Run; flash: (m: string, bad?: boolean) => void; locked: boolean }) {
  const [list, setList] = useState<Saved[] | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/jawad/editor/grades", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { list: [] }))
      .then((j: { list?: Saved[] }) => live && setList(j.list ?? []))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, []);
  const call = async (init: RequestInit, url = "/api/jawad/editor/grades") => {
    setBusy(true);
    try {
      const r = await fetch(url, init);
      const j = (await r.json().catch(() => ({}))) as { list?: Saved[]; error?: string };
      if (!r.ok) throw new Error(j.error ?? "ما قدرنا نحفظ.");
      setList(j.list ?? []);
      return true;
    } catch (e) {
      flash(e instanceof Error ? e.message : "ما قدرنا نحفظ.", true);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!name.trim()) return;
    if (!clip.grades.length && !clip.color) return flash("ما فيه تلوين على هذا المقطع للحين.", true);
    if (await call({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, grades: clip.grades, color: clip.color }) })) {
      flash(`حفظت «${name.trim()}» في تلويناتك.`);
      setNaming(false);
      setName("");
    }
  };
  return (
    <div className="space-y-2 rounded-xl border border-jw-line p-2" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <b className="text-sm">💾 تلويناتي</b>
        {!naming && (
          <button type="button" className="rounded-full border border-jw-line px-2 py-0.5 text-[11px] hover:border-jw-accent" disabled={locked || busy} onClick={() => setNaming(true)} title="احفظ تلوين هذا المقطع باسم، واستخدمه على أي مقطع بعدين">
            ＋ احفظ هذا التلوين
          </button>
        )}
      </div>
      {naming && (
        <div className="flex gap-1">
          <input className="jw-input min-w-0 flex-1 text-sm" autoFocus value={name} maxLength={40} placeholder="اسم التلوين، مثلًا: ستوديو دافئ" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void save()} />
          <button type="button" className="jw-btn-primary px-3 text-sm" disabled={busy || !name.trim()} onClick={() => void save()}>
            احفظ
          </button>
          <button type="button" className="px-2 text-sm text-jw-muted" onClick={() => setNaming(false)}>
            ✕
          </button>
        </div>
      )}
      {list === null ? (
        <p className="text-[11px] text-jw-faint">نجيب تلويناتك…</p>
      ) : list.length ? (
        <div className="flex flex-wrap gap-1">
          {list.map((g) => (
            <span key={g.id} className="group inline-flex items-center rounded-full border border-jw-line text-[11px]">
              <button type="button" className="px-2 py-0.5 hover:text-jw-accent" disabled={locked} title={`حط «${g.name}» على هذا المقطع`} onClick={() => run({ type: "update_clip", clipId: clip.id, patch: { grades: structuredClone(g.grades), color: g.color ? structuredClone(g.color) : null } }, { label: `تلوين: ${g.name}` })}>
                {g.name}
              </button>
              <button type="button" className="hidden px-1 text-jw-faint hover:text-red-500 group-hover:inline" disabled={busy} aria-label={`احذف ${g.name}`} title="احذفه من تلويناتي" onClick={() => window.confirm(`تحذف «${g.name}» من تلويناتك؟`) && void call({ method: "DELETE" }, `/api/jawad/editor/grades?id=${encodeURIComponent(g.id)}`)}>
                ✕
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-jw-faint">لوّن المقطع بطريقتك، واحفظه هنا باسم، وتحطه على أي مقطع بضغطة.</p>
      )}
    </div>
  );
}
