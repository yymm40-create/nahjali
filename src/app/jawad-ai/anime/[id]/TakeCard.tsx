"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SoundLine, SoundTake } from "@/lib/film/anime-sound";
import { joined, montageOf, ROOMS, unpackLevels, type FoundLine, type Montage, type MontagePlan, type Room } from "@/lib/film/sound-montage";
import { mixTake, soundOf, videoOf, videoWith, type ReadVoice } from "./take-sound";
import TakeWave from "./TakeWave";

const sec = (ms: number) => (ms / 1000).toFixed(1);
/** «أسرع شوي»: one touch, then a little more, then back. */
const FASTER = [1, 1.07, 1.14];
/** A voice this much longer than its mouth is said (ms), and this much is seen. */
const LONG = 250;
const TOO_LONG = 600;

export type Heard = Record<string, ReadVoice>;
/** A take's montage as things are now: what was read of it, the voices its lines have, and what the person set. */
export function workOut(take: SoundTake, lines: Record<string, SoundLine>, heard: Heard, plan: MontagePlan): Montage {
  const r = take.read!;
  const voices = Object.fromEntries(take.lines.flatMap((l) => ((v) => (v && heard[v.id] ? [[l.key, heard[v.id]]] : []))(lines[l.key]?.voice)));
  return montageOf({ lengthMs: r.lengthMs, levels: unpackLevels(r.levels), words: r.words ?? [], lines: take.lines.map((l) => ({ ...l, text: lines[l.key]?.line ?? "" })), voices, plan });
}

function whereIs(f: FoundLine | undefined, lost: boolean, silent: boolean): string {
  if (!f) return lost ? "🔴 ما لقيناها بالمقطع. اضغط «غيّر مكانها» والمس الموجة" : silent ? "تنتظر صوتها" : "ما انقالت بالمقطع";
  const at = `${sec(f.from)} – ${sec(f.to)} ث`;
  if (f.how === "hand") return `${at} · ✋ مكانها بيدك`;
  if (f.how === "guess") return `${at} · 🟠 على وقتها بالبرومبت، حرّكها على الفم`;
  return f.how === "words" && f.sure >= 0.7 ? `${at} · ✅ سمعها هنا` : `${at} · 🟡 تقريبًا هنا، اسمعها وتأكد`;
}

/** One take: its waves read, its lines on them, and how it sounds with its montage. */
export default function TakeCard({ take, lines, heard, plan, onPlan, work, onRead, price, disabled, canRead }: {
  take: SoundTake;
  lines: Record<string, SoundLine>;
  heard: Heard;
  plan: MontagePlan;
  onPlan: (p: MontagePlan) => void;
  /** what is being done on it now */
  work: string | null;
  onRead: (high: boolean) => void;
  price: ReactNode;
  disabled: boolean;
  canRead: boolean;
}) {
  const read = take.read;
  const video = useRef<HTMLVideoElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [placing, setPlacing] = useState<string | null>(null);
  const [cutting, setCutting] = useState<{ from: number | null } | null>(null);
  const [show, setShow] = useState<"own" | "mix" | "bare">("own");
  const [made, setMade] = useState<{ url: string; of: string } | null>(null);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState("");
  const resume = useRef<{ at: number; play: boolean } | null>(null);

  const montage = useMemo(() => (read ? workOut(take, lines, heard, plan) : null), [read, take, lines, heard, plan]);
  const waves = useMemo(() => ({ levels: unpackLevels(read?.levels), bed: unpackLevels(read?.bed) }), [read?.levels, read?.bed]);
  const colorOf = useCallback((key: string) => lines[key]?.color ?? "#78716c", [lines]);
  const textOf = useCallback((key: string) => lines[key]?.line ?? "", [lines]);
  const room: Room = plan.room ?? "light";

  // the montage is made again a moment after anything on it changes, and goes on from the same moment
  const pressed = useRef(false);
  useEffect(() => {
    if (show === "own" || !montage || !read || !take.url) return;
    let gone = false;
    const url = take.url;
    const id = setTimeout(
      async () => {
        setBuilding(true);
        setError("");
        try {
          const [picture, own, bed] = await Promise.all([
            videoOf(take.id, url),
            read.ownUrl ? soundOf(`${take.id}·own·${read.at}`, read.ownUrl) : null,
            read.bedUrl ? soundOf(`${take.id}·bed·${read.at}`, read.bedUrl) : null,
          ]);
          const voice = (key: string) => ((v) => (v ? soundOf(v.id, v.url) : null))(lines[key]?.voice);
          const file = await videoWith(picture, await mixTake({ lengthMs: read.lengthMs, own, bed, montage, voice, room, bare: show === "bare" }));
          if (gone) return;
          const v = video.current;
          resume.current = { at: v?.currentTime ?? 0, play: pressed.current || (v ? !v.paused : false) };
          pressed.current = false;
          setMade({ url: URL.createObjectURL(file), of: show });
        } catch (e) {
          if (!gone) setError(e instanceof Error ? e.message : "تعذّر.");
        } finally {
          if (!gone) setBuilding(false);
        }
      },
      pressed.current ? 0 : 450,
    );
    return () => {
      gone = true;
      clearTimeout(id);
    };
  }, [show, montage, read, take.id, take.url, lines, room]);
  useEffect(() => (made ? () => URL.revokeObjectURL(made.url) : undefined), [made]);

  const listen = (what: typeof show) => {
    const v = video.current;
    if (what === "own") {
      resume.current = { at: v?.currentTime ?? 0, play: v ? !v.paused : false };
      setShow("own");
      setBuilding(false);
      return;
    }
    if (what === show && made?.of === what) return void v?.play();
    pressed.current = true;
    setShow(what);
  };
  const seek = (ms: number) => {
    if (video.current) video.current.currentTime = Math.max(0, ms) / 1000;
  };

  // ── what the person changes ──
  const without = <T,>(o: Record<string, T> | undefined, key: string) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== key));
  const putAt = (key: string, at: number) => {
    onPlan({ ...plan, hand: { ...plan.hand, [key]: Math.round(at) }, nudge: without(plan.nudge, key) });
    setPlacing(null);
  };
  const move = (key: string, by: number) => onPlan({ ...plan, nudge: { ...plan.nudge, [key]: (plan.nudge?.[key] ?? 0) + by } });
  const tap = (at: number) => {
    if (placing) return putAt(placing, at);
    if (cutting) {
      if (cutting.from === null) return setCutting({ from: at });
      const [a, b] = [Math.min(cutting.from, at), Math.max(cutting.from, at)];
      if (b - a >= 60) onPlan({ ...plan, cuts: joined([...(plan.cuts ?? []), [a, b]]) });
      return setCutting(null);
    }
    seek(at);
  };
  // the voices longer than their mouths: each sped up by the least that brings it in
  const long = montage ? Object.keys(montage.over).filter((k) => montage.over[k] > LONG && (plan.speed?.[k] ?? 1) < FASTER[2]) : [];
  const quicken = () => {
    const at = FASTER.slice(1).map((s) => ({ s, over: workOut(take, lines, heard, { ...plan, speed: { ...plan.speed, ...Object.fromEntries(long.map((k) => [k, s])) } }).over }));
    onPlan({ ...plan, speed: { ...plan.speed, ...Object.fromEntries(long.map((k) => [k, (at.find((x) => (x.over[k] ?? 0) <= LONG) ?? at[1]).s])) } });
  };
  const dropped = (o: { from: number; to: number }) => (plan.drop ?? []).some((t) => t >= o.from - 100 && t <= o.to + 100);

  const src = show !== "own" && made ? made.url : take.url;
  const chip = (on: boolean) => `chip text-xs ${on ? "!bg-black !text-white" : ""}`;
  return (
    <article className="space-y-3 rounded-2xl border border-line bg-white p-3" data-take={take.id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-extrabold">🎬 {take.name}</h4>
        <span className="text-xs font-bold text-muted">{sec(read?.lengthMs ?? take.lengthMs)} ث · {take.lines.length ? `${take.lines.length} ${take.lines.length > 2 && take.lines.length < 11 ? "جمل" : "جملة"}` : "بدون حوار"}</span>
      </div>
      <div className="grid gap-3 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <div className="space-y-2">
          {src && (
            <video
              ref={video}
              src={src}
              controls
              playsInline
              preload="metadata"
              className="max-h-80 w-full rounded-xl bg-black"
              onLoadedMetadata={(e) => {
                const r = resume.current;
                resume.current = null;
                if (!r) return;
                e.currentTarget.currentTime = r.at >= e.currentTarget.duration - 0.05 ? 0 : r.at;
                if (r.play) void e.currentTarget.play().catch(() => {});
              }}
            />
          )}
          {read && (
            <div className="flex flex-wrap gap-1" role="group" aria-label="وش تسمع">
              <button type="button" className={chip(show === "mix")} onClick={() => listen("mix")}>▶️ المونتاج</button>
              <button type="button" className={chip(show === "own")} onClick={() => listen("own")}>الأصلي</button>
              {!read.silent && <button type="button" className={chip(show === "bare")} onClick={() => listen("bare")}>الأجواء بس</button>}
              {building && <span className="text-xs font-bold text-muted">⏳ يجهّزه…</span>}
            </div>
          )}
          {error && <p className="error-box text-xs">{error}</p>}
        </div>

        {!read || !montage ? (
          <div className="flex flex-col items-start justify-center gap-2">
            {work || take.reading ? (
              <p className="text-sm font-bold">⏳ {work ?? "يقرا أمواج المقطع… (دقيقة تقريبًا)"}</p>
            ) : (
              <>
                <p className="text-sm font-bold leading-7">{take.voiced ? "🎙️ انولد على أصواتك، فما يحتاج مونتاج. اقرا أمواجه إذا تبي تغيّر صوت فيه." : take.mute ? "هذا المقطع انولد بدون صوت، فما فيه أمواج تنقرا. الجمل تنحط على وقتها بالبرومبت، وتضبطها على الفم بيدك." : "الجواد يسمع المقطع، يفصل الحوار عن الأجواء، ويعرف وين تبدأ كل جملة ووين تخلص."}</p>
                <button type="button" className={`btn min-h-10 px-4 text-sm ${take.voiced ? "btn-ghost" : "btn-primary"}`} disabled={disabled || !take.url || !canRead} onClick={() => onRead(false)}>{take.mute ? "🎚️ حط أصواته" : <>🌊 اقرا الأمواج {price}</>}</button>
              </>
            )}
          </div>
        ) : (
          <div className="min-w-0 space-y-3">
            <TakeWave lengthMs={read.lengthMs} levels={waves.levels} bed={waves.bed} montage={montage} plays={take.plays} colorOf={colorOf} textOf={textOf} picked={placing ?? picked} onPick={setPicked} onTap={tap} onMove={move} video={video} mark={cutting?.from ?? null} />
            {placing && (
              <Ask onCancel={() => setPlacing(null)} text={read.silent || !waves.levels.length ? `وقّف الفيديو أول ما ينفتح فم ${lines[placing]?.speaker ?? "المتكلم"}، أو المس الشريط عند بدايتها.` : "المس الموجة عند الكلام اللي تنقال فيه هالجملة."}>
                <button type="button" className="btn btn-primary min-h-8 px-3 text-xs" onClick={() => putAt(placing, (video.current?.currentTime ?? 0) * 1000)}>📍 حطها عند وقفة الفيديو</button>
              </Ask>
            )}
            {cutting && <Ask onCancel={() => setCutting(null)} text={cutting.from === null ? "المس الموجة عند بداية الصوت اللي تبي تشيله." : "والحين المسها عند نهايته."} />}
            {read.silent && <p className="text-xs font-bold leading-6 text-muted">هذا المقطع طلع بدون صوت. الجمل تنحط على وقتها بالبرومبت، وتضبطها على الفم بيدك. والأجواء والمؤثرات تضيفها في حيدرة كت.</p>}
            {!read.silent && read.words === null && <p className="text-xs font-bold leading-6 text-muted">ما قدر يسمع الكلمات هالمرة، فاعتمد على شكل الموجة. راجع أماكن الجمل.</p>}

            {long.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-2 text-xs font-bold text-amber-900">
                <span>⏱️ {long.length === 1 ? "صوت واحد أطول" : long.length === 2 ? "صوتين أطول" : `${long.length} ${long.length < 11 ? "أصوات" : "صوت"} أطول`} من فم صاحبه.</span>
                <button type="button" className="chip min-h-8 text-xs" onClick={quicken}>⏩ {long.length === 1 ? "سرّعه شوي" : "سرّعها شوي"}</button>
              </div>
            )}
            <ol className="space-y-1.5">
              {take.lines.map((t) => {
                const l = lines[t.key];
                if (!l) return null;
                const f = montage.found.find((x) => x.key === t.key);
                const own = !!plan.own?.includes(t.key);
                const has = !!l.voice && !!heard[l.voice.id];
                const over = montage.over[t.key] ?? 0;
                const speed = plan.speed?.[t.key] ?? 1;
                const open = picked === t.key;
                const touched = t.key in (plan.hand ?? {}) || t.key in (plan.nudge ?? {}) || speed !== 1;
                return (
                  <li key={t.key} className={`rounded-xl border p-2 ${open ? "border-black" : "border-line"}`}>
                    <button
                      type="button"
                      className="block w-full text-start"
                      onClick={() => {
                        setPicked(open ? null : t.key);
                        if (!open && f) seek(f.from - 300);
                      }}
                    >
                      <span className="flex items-start gap-2 text-sm">
                        <i className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full" style={{ background: l.color }} aria-hidden />
                        <span><b>{l.speaker}:</b> {l.line}</span>
                      </span>
                      <span className="block ps-5 text-xs font-bold text-muted">
                        {whereIs(f, montage.lost.includes(t.key), read.silent)}
                        {!l.voice ? " · بدون صوت جديد" : own ? " · يبقى صوت المقطع" : !has ? " · ⏳ يقرا صوتها" : ""}
                      </span>
                      {has && !own && over > LONG && <span className={`block ps-5 text-xs font-bold ${over > TOO_LONG ? "text-red-700" : "text-amber-700"}`}>صوتها أطول من الفم بـ{sec(over)} ث{open ? "؛ سرّعها شوي، أو اصنعها من جديد بأداء أسرع" : ""}</span>}
                    </button>
                    {open && (
                      <div className="flex flex-wrap gap-1 ps-5 pt-2">
                        <button type="button" className="chip text-xs" onClick={() => { setPlacing(t.key); setCutting(null); }}>📍 غيّر مكانها</button>
                        {has && !own && f && (
                          <>
                            <button type="button" className="chip text-xs" onClick={() => move(t.key, -50)}>قدّمها شوي</button>
                            <button type="button" className="chip text-xs" onClick={() => move(t.key, 50)}>أخّرها شوي</button>
                            <button type="button" className={chip(speed !== 1)} onClick={() => onPlan({ ...plan, speed: { ...without(plan.speed, t.key), ...((n) => (n === 1 ? {} : { [t.key]: n }))(FASTER[(FASTER.indexOf(speed) + 1) % FASTER.length]) } })}>أسرع شوي{speed !== 1 ? ` ×${speed}` : ""}</button>
                          </>
                        )}
                        {has && <button type="button" className={chip(own)} onClick={() => onPlan({ ...plan, own: own ? (plan.own ?? []).filter((k) => k !== t.key) : [...(plan.own ?? []), t.key] })}>{own ? "🎙️ رجّع الصوت الجديد" : "خل صوت المقطع"}</button>}
                        {touched && <button type="button" className="chip text-xs" onClick={() => onPlan({ ...plan, hand: without(plan.hand, t.key), nudge: without(plan.nudge, t.key), speed: without(plan.speed, t.key) })}>↩️ مثل ما كانت</button>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>

            {montage.others.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-extrabold">أصوات ثانية بالمقطع (ضحكة، صيحة، كلام زايد):</p>
                <div className="flex flex-wrap gap-1">
                  {montage.others.map((o) => (
                    <span key={o.from} className="chip gap-2 text-xs">
                      <button type="button" className={dropped(o) ? "line-through opacity-60" : ""} onClick={() => seek(o.from - 200)}>{sec(o.from)} ث{o.said ? ` «${o.said.slice(0, 24)}»` : ""}</button>
                      <button type="button" className="font-extrabold underline" onClick={() => onPlan({ ...plan, drop: dropped(o) ? (plan.drop ?? []).filter((t) => t < o.from - 100 || t > o.to + 100) : [...(plan.drop ?? []), Math.round((o.from + o.to) / 2)] })}>{dropped(o) ? "رجّعه" : "شيله"}</button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1">
              <span className="text-xs font-extrabold">صدى المكان:</span>
              {(Object.keys(ROOMS) as Room[]).map((r) => <button key={r} type="button" className={chip(room === r)} onClick={() => onPlan({ ...plan, room: r })}>{ROOMS[r].label}</button>)}
            </div>
            {!read.silent && (
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" className={chip(!!cutting)} onClick={() => { setCutting(cutting ? null : { from: null }); setPlacing(null); }}>✂️ شيل صوت من الأجواء</button>
                {(plan.cuts ?? []).map((c, i) => <button key={c[0]} type="button" className="chip text-xs" onClick={() => onPlan({ ...plan, cuts: (plan.cuts ?? []).filter((_, k) => k !== i) })}>{sec(c[0])} – {sec(c[1])} ث ✕</button>)}
                {!read.high && canRead && <button type="button" className="chip text-xs" disabled={disabled || !!work} onClick={() => onRead(true)}>🔁 باقي كلام بالأجواء؟ افصلها بدقة أعلى {price}</button>}
              </div>
            )}
            {work && <p className="text-xs font-bold">⏳ {work}</p>}
          </div>
        )}
      </div>
    </article>
  );
}

const Ask = ({ text, onCancel, children }: { text: string; onCancel: () => void; children?: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-2 text-xs font-bold text-amber-900">
    <span>{text}</span>
    {children}
    <button type="button" className="underline" onClick={onCancel}>إلغاء</button>
  </div>
);
