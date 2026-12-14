"use client";

// «✂️ عدّل قطعة»: the take in a player with a bar under it; the person drags the two marks (or presses «البداية من هنا» /
// «النهاية هنا» while watching), writes what to change in that piece and adds pictures, adds more pieces the same way,
// sees the price and sends. Each piece is cut here, re-made by HappyWan's «تعديل فيديو» and laid back in place (the
// rest of the take and its timing untouched); the result is a new take of the same generation.

import { useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/fetch";
import { putSigned } from "@/lib/r2-relay";
import Coined from "@/components/Coined";
import { credits } from "@/lib/film/credits";
import { fmtSec, padRange, planRanges, RANGE_EDIT, rangeEditUsd } from "@/lib/film/range-edit";
import { DEFAULT_VIDEO_RESOLUTION, VIDEO_OPEN_RESOLUTIONS, type VideoResolution } from "@config/film";
import { cutPiece, fetchBlob, spliceTake, type SpliceInput } from "./splice";

interface Draft {
  id: string;
  from: number;
  to: number;
  note: string;
  pictures: File[];
}

const uid = () => Math.random().toString(36).slice(2);
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export default function RangeEdit({ projectId, assetId, url, resolution, onClose, onSent }: { projectId: string; assetId: string; url: string; resolution: string; onClose: () => void; onSent: () => void }) {
  const player = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [sec, setSec] = useState(0);
  const [mark, setMark] = useState({ from: 0, to: 2 });
  const [note, setNote] = useState("");
  const [pictures, setPictures] = useState<File[]>([]);
  const [list, setList] = useState<Draft[]>([]);
  const [keepSound, setKeepSound] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const res: VideoResolution = VIDEO_OPEN_RESOLUTIONS.includes(resolution as VideoResolution) ? (resolution as VideoResolution) : DEFAULT_VIDEO_RESOLUTION;

  const padded = sec ? padRange(mark.from, mark.to, sec) : null;
  const plan = sec && list.length ? planRanges(list, sec) : null;
  const price = plan?.ok ? rangeEditUsd(plan.ranges, res) : 0;

  // dragging a mark: the nearer one follows the finger, and the player shows that moment
  const drag = useRef<"from" | "to" | null>(null);
  const timeAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    // the bar runs right to left like the page (RTL): 0 s on the right
    const x = (r.right - clientX) / r.width;
    return Math.round(Math.max(0, Math.min(1, x)) * sec * 10) / 10;
  };
  const move = (clientX: number) => {
    if (!drag.current || !sec) return;
    const t = timeAt(clientX);
    setMark((m) => (drag.current === "from" ? { from: Math.min(t, m.to - 0.1), to: m.to } : { from: m.from, to: Math.max(t, m.from + 0.1) }));
    if (player.current) player.current.currentTime = t;
  };
  useEffect(() => {
    const up = () => (drag.current = null);
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, []);

  const pct = (t: number) => `${sec ? (t / sec) * 100 : 0}%`;
  const now = () => Math.round((player.current?.currentTime ?? 0) * 10) / 10;

  function add() {
    if (!padded || !note.trim()) return;
    setList([...list, { id: uid(), from: mark.from, to: mark.to, note: note.trim().slice(0, RANGE_EDIT.noteMax), pictures }]);
    setNote("");
    setPictures([]);
    const next = Math.min(sec, mark.to + 0.1);
    setMark({ from: next, to: Math.min(sec, next + 2) });
  }

  async function submit() {
    if (!plan?.ok) return;
    setError("");
    try {
      setBusy("نقص القطع…");
      const take = await fetchBlob(url);
      // the plan is in time order; each draft keeps its pictures
      const drafts = [...list].sort((a, b) => a.from - b.from);
      const pieces: Blob[] = [];
      for (const r of plan.ranges) pieces.push(await cutPiece(take, r.from, r.to));
      const mimes = drafts.flatMap((d) => d.pictures.map((p) => p.type));
      const { uploads } = await postJson<{ uploads: { pieces: { path: string; token: string }[]; pictures: { path: string; token: string }[] } }>(`/api/film/projects/${projectId}/director`, { action: "range_edit_urls", assetId, pieces: pieces.length, pictures: mimes });
      setBusy("نرفع القطع…");
      for (const [i, b] of pieces.entries()) {
        if (!(await putSigned(uploads.pieces[i].token, b, "video/mp4"))?.ok) throw new Error("تعذّر رفع القطعة؛ تأكد من الإنترنت وجرّب.");
      }
      let n = 0;
      const refs: string[][] = [];
      for (const d of drafts) {
        const mine: string[] = [];
        for (const p of d.pictures) {
          const u = uploads.pictures[n++];
          if (!(await putSigned(u.token, p, p.type))?.ok) throw new Error("تعذّر رفع الصورة؛ جرّب مرة ثانية.");
          mine.push(u.path);
        }
        refs.push(mine);
      }
      setBusy("نرسلها…");
      await postJson(`/api/film/projects/${projectId}/director`, {
        action: "range_edit",
        assetId,
        videoSec: sec,
        keepSound,
        edits: plan.ranges.map((r, i) => ({ from: r.from, to: r.to, note: r.note, piece: uploads.pieces[i].path, refs: refs[i] })),
      });
      onSent();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border-2 border-teal p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-extrabold">✂️ عدّل قطعة من الفيديو</p>
        <button className="btn btn-ghost min-h-9 px-3 text-sm" onClick={onClose} disabled={!!busy}>سكّر</button>
      </div>
      <video ref={player} src={url} controls playsInline className="w-full rounded-xl" onLoadedMetadata={(e) => setSec(Math.round(e.currentTarget.duration * 10) / 10)} />
      {sec > 0 && (
        <>
          <div
            ref={bar}
            className="relative h-10 touch-none select-none rounded-lg bg-surface-2"
            onPointerDown={(e) => {
              const t = timeAt(e.clientX);
              drag.current = Math.abs(t - mark.from) <= Math.abs(t - mark.to) ? "from" : "to";
              move(e.clientX);
            }}
            onPointerMove={(e) => move(e.clientX)}
            aria-label="شريط القطعة"
          >
            {list.map((d) => (
              <span key={d.id} className="absolute inset-y-1 rounded bg-gold/40" style={{ right: pct(d.from), width: pct(d.to - d.from) }} />
            ))}
            <span className="absolute inset-y-0 rounded bg-teal/40" style={{ right: pct(mark.from), width: pct(mark.to - mark.from) }} />
            <span className="absolute inset-y-0 w-1.5 -translate-x-1/2 rounded bg-teal" style={{ right: pct(mark.from) }} />
            <span className="absolute inset-y-0 w-1.5 translate-x-1/2 rounded bg-teal" style={{ right: pct(mark.to) }} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <button className="btn btn-secondary min-h-9 px-3 text-sm" onClick={() => setMark((m) => ({ from: Math.min(now(), m.to - 0.1), to: m.to }))}>📍 البداية من هنا</button>
            <button className="btn btn-secondary min-h-9 px-3 text-sm" onClick={() => setMark((m) => ({ from: m.from, to: Math.max(now(), m.from + 0.1) }))}>📍 النهاية هنا</button>
            <span dir="ltr" className="chip">{fmtSec(mark.from)}s → {fmtSec(mark.to)}s</span>
            {padded?.padded && <span className="text-xs text-muted">أقل شي {RANGE_EDIT.minSec} ث؛ بنوسّعها لـ {fmtSec(padded.from)}–{fmtSec(padded.to)} ث</span>}
          </div>
          <textarea className="field min-h-16 text-sm" maxLength={RANGE_EDIT.noteMax} value={note} onChange={(e) => setNote(e.target.value)} placeholder="وش يتغيّر في هالقطعة؟ مثلًا: غيّر الجهاز للي بالصورة" />
          <label className="block text-sm font-bold">
            🖼️ صور مرجعية (اختياري، لين {RANGE_EDIT.maxRefs})
            <input
              type="file"
              accept={IMAGE_TYPES.join(",")}
              multiple
              className="mt-1 block text-xs"
              onChange={(e) => setPictures([...(e.target.files ?? [])].filter((f) => IMAGE_TYPES.includes(f.type)).slice(0, RANGE_EDIT.maxRefs))}
            />
          </label>
          {pictures.length > 0 && <p className="text-xs text-muted">{pictures.length} صورة: تنسمّى «Image 1»… بترتيبها</p>}
          <button className="btn btn-secondary w-full" disabled={!padded || !note.trim() || list.length >= RANGE_EDIT.maxEdits || !!busy} onClick={add}>
            ➕ أضف التعديل ({list.length}/{RANGE_EDIT.maxEdits})
          </button>
        </>
      )}
      {list.length > 0 && (
        <ol className="space-y-2">
          {list.map((d, i) => {
            const p = padRange(d.from, d.to, sec);
            return (
              <li key={d.id} className="flex items-start justify-between gap-2 rounded-xl border border-line p-2 text-sm">
                <span>
                  <b>{i + 1}. </b>
                  <span dir="ltr">{fmtSec(p?.from ?? d.from)}–{fmtSec(p?.to ?? d.to)}s</span>
                  {p?.padded ? " (توسّعت)" : ""} · {d.note}
                  {d.pictures.length ? ` · 🖼️ ${d.pictures.length}` : ""}
                </span>
                <button className="btn btn-ghost min-h-8 px-2 text-xs" disabled={!!busy} onClick={() => setList(list.filter((x) => x.id !== d.id))}>✕</button>
              </li>
            );
          })}
        </ol>
      )}
      {list.length > 0 && (
        <>
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={keepSound} onChange={(e) => setKeepSound(e.target.checked)} />
            خلّ صوت الفيديو الأصلي (شيلها لو تبي صوت جديد للقطع)
          </label>
          {plan && !plan.ok && <p className="error-box">{plan.error}</p>}
          <button className="btn btn-primary w-full" disabled={!plan?.ok || !!busy} onClick={submit}>
            {busy || (
              <>
                أرسل {list.length} تعديل · ≈ <Coined text={credits(price, "video")} />
              </>
            )}
          </button>
          <p className="text-xs text-muted">HappyWan يعدّل كل قطعة بنفس طولها، ونرجّعها مكانها؛ الباقي ما يتغيّر. السعر: ثواني القطعة × ٢ بسعر ثانية HappyWan. الأصلي يبقى، والجديد ينضاف محاولة ثانية.</p>
        </>
      )}
      {error && <p className="error-box">{error}</p>}
    </div>
  );
}

/** The new take put together here once every edited piece is back, then uploaded (runs once per take on the page). */
export function SpliceRunner({ projectId, assetId, splice, onDone }: { projectId: string; assetId: string; splice: SpliceInput & { error?: string }; onDone: () => void }) {
  const [p, setP] = useState(0);
  const [error, setError] = useState(splice.error ?? "");
  const [run, setRun] = useState(splice.error ? 0 : 1);
  // the links are signed again on every page refresh: the put-together started keeps the ones it began with
  const input = useRef(splice);
  const done = useRef(onDone);
  useEffect(() => {
    input.current = splice;
    done.current = onDone;
  });
  useEffect(() => {
    if (!run) return;
    let stop = false;
    (async () => {
      try {
        setError("");
        const blob = await spliceTake(input.current, (x) => !stop && setP(x));
        const { upload } = await postJson<{ upload: { path: string; token: string } }>(`/api/film/projects/${projectId}/director`, { action: "range_edit_splice_url", assetId });
        if (!(await putSigned(upload.token, blob, "video/mp4"))?.ok) throw new Error("تعذّر رفع الفيديو؛ تأكد من الإنترنت.");
        await postJson(`/api/film/projects/${projectId}/director`, { action: "range_edit_splice_done", assetId, path: upload.path });
        if (!stop) done.current();
      } catch (e) {
        const msg = (e as Error).message;
        if (stop) return;
        setError(msg);
        void postJson(`/api/film/projects/${projectId}/director`, { action: "range_edit_splice_done", assetId, failed: msg }).catch(() => {});
      }
    })();
    return () => {
      stop = true;
    };
  }, [run, projectId, assetId]);
  return (
    <div className="grid aspect-video place-items-center gap-2 rounded-xl bg-surface-2 p-3 text-center">
      {error ? (
        <>
          <p className="error-box">ما تركّب الفيديو: {error}</p>
          <button className="btn btn-secondary min-h-10 px-4 text-sm" onClick={() => setRun((r) => r + 1)}>🔁 ركّب من جديد</button>
        </>
      ) : (
        <p className="text-sm font-bold">✂️ القطع المعدّلة وصلت؛ نركّبها مكانها… {Math.round(p * 100)}٪ (خلّ الصفحة مفتوحة)</p>
      )}
    </div>
  );
}
