"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from "react";
import { HOP_MS, type FoundLine, type Montage } from "@/lib/film/sound-montage";

type Span = [number, number];

/** A second of the take is never narrower than this on the screen (px): a longer one scrolls. */
const SECOND = 56;
const TALK = 62;
const PLACE = 24;
const LANE = 24;
const TALL = TALK + PLACE + 14;
/** −62 dB is flat, −8 dB fills the lane. */
const height = (db: number) => Math.min(1, Math.max(0, (db + 62) / 54));

/**
 * A take's waves: its dialogue over its ambience, each line in its speaker's colour, and under them the new voices where
 * they go. Touching the wave says a moment; a voice is dragged to where it should start.
 */
export default function TakeWave({ lengthMs, levels, bed, montage, plays, colorOf, textOf, picked, onPick, onTap, onMove, video, mark }: {
  lengthMs: number;
  levels: number[];
  bed: number[];
  montage: Montage;
  plays: Span[];
  colorOf: (key: string) => string;
  textOf: (key: string) => string;
  picked: string | null;
  onPick: (key: string) => void;
  onTap: (ms: number) => void;
  onMove: (key: string, by: number) => void;
  video: RefObject<HTMLVideoElement | null>;
  /** where the stretch being taken out begins */
  mark: number | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(0);
  const [drag, setDrag] = useState<{ key: string; by: number } | null>(null);
  const from = useRef(0);
  const width = Math.max(wide, Math.round((lengthMs / 1000) * SECOND));
  const px = width / Math.max(1, lengthMs);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const see = new ResizeObserver(() => setWide(el.clientWidth));
    see.observe(el);
    return () => see.disconnect();
  }, []);

  // two voices at one moment stand on two rows
  const rows = useMemo(() => {
    const ends: number[] = [];
    return montage.voices.map((v) => {
      const row = Math.max(0, ends.findIndex((e) => e <= v.at));
      const free = ends.some((e) => e <= v.at) ? row : ends.length;
      ends[free] = v.at + (v.to - v.from) / v.speed;
      return Math.min(1, free);
    });
  }, [montage.voices]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !width) return;
    const scale = Math.min(window.devicePixelRatio || 1, 8000 / width);
    c.width = Math.round(width * scale);
    c.height = Math.round(TALL * scale);
    const g = c.getContext("2d")!;
    g.scale(scale, scale);
    g.clearRect(0, 0, width, TALL);
    const at = (ms: number) => ms * px;
    const loudest = (list: number[], a: number, b: number) => {
      let top = -99;
      for (let i = Math.floor(a / HOP_MS); i < Math.max(b / HOP_MS, a / HOP_MS + 1) && i < list.length; i++) if (list[i] > top) top = list[i];
      return top;
    };
    const lineAt = (ms: number): FoundLine | undefined => montage.found.find((f) => f.how !== "guess" && f.phrases.some(([a, b]) => ms >= a - 20 && ms <= b + 20));
    const gone = (ms: number) => montage.quiet.some(([a, b]) => ms >= a && ms <= b);
    const cut = (ms: number) => montage.cuts.some(([a, b]) => ms >= a && ms <= b);
    for (let x = 0; x < width; x += 3) {
      const [a, b] = [x / px, (x + 3) / px];
      const mid = (a + b) / 2;
      const line = lineAt(mid);
      const talk = levels.length ? height(loudest(levels, a, b)) : 0;
      if (talk > 0.02) {
        g.globalAlpha = gone(mid) || cut(mid) ? 0.35 : 1;
        g.fillStyle = line ? colorOf(line.key) : "#a29e96";
        const h = Math.max(1, talk * (TALK - 6));
        g.fillRect(x, (TALK - h) / 2, 2, h);
      }
      g.globalAlpha = cut(mid) ? 0.25 : 1;
      const place = bed.length ? height(loudest(bed, a, b)) : 0;
      g.fillStyle = "#cfc9be";
      if (place > 0.02) g.fillRect(x, TALK + PLACE - place * PLACE, 2, Math.max(1, place * PLACE));
      g.globalAlpha = 1;
    }
    // the seconds
    g.fillStyle = "#8b867d";
    g.font = "10px ui-monospace, Menlo, monospace";
    const step = px * 1000 >= 40 ? 1 : 5;
    for (let s = 0; s * 1000 <= lengthMs; s += step) {
      g.fillRect(at(s * 1000), TALL - 12, 1, 4);
      if (s * 1000 + 300 < lengthMs) g.fillText(String(s), at(s * 1000) + 3, TALL - 3);
    }
  }, [levels, bed, montage, width, px, lengthMs, colorOf]);

  // the line that runs with the picture; the wave follows it when it moves out of sight (playing, or a line chosen)
  useEffect(() => {
    let live = 0;
    let last = 0;
    const run = () => {
      const v = video.current;
      if (v && head.current) {
        const x = v.currentTime * 1000 * px;
        head.current.style.transform = `translateX(${x}px)`;
        const b = box.current;
        if (b && x !== last && (x < b.scrollLeft + 20 || x > b.scrollLeft + b.clientWidth - 40)) b.scrollLeft = x - 60;
        last = x;
      }
      live = requestAnimationFrame(run);
    };
    live = requestAnimationFrame(run);
    return () => cancelAnimationFrame(live);
  }, [px, video]);

  const start = (e: PointerEvent<HTMLButtonElement>, key: string) => {
    onPick(key);
    from.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ key, by: 0 });
  };
  const outside = useMemo(() => {
    const out: Span[] = [];
    let at = 0;
    for (const [a, b] of [...plays].sort((x, y) => x[0] - y[0])) {
      if (a - at > 80) out.push([at, a]);
      at = Math.max(at, b);
    }
    if (lengthMs - at > 80) out.push([at, lengthMs]);
    return out;
  }, [plays, lengthMs]);

  return (
    <div ref={box} dir="ltr" className="overflow-x-auto rounded-xl border border-line bg-white">
      <div className="relative select-none" style={{ width, height: TALL + LANE * 2 + 6 }}>
        <canvas
          ref={canvas}
          className="absolute left-0 top-0 cursor-crosshair"
          style={{ width, height: TALL }}
          onClick={(e) => onTap(Math.round(Math.min(lengthMs, Math.max(0, (e.clientX - e.currentTarget.getBoundingClientRect().left) / px))))}
        />
        {outside.map(([a, b]) => <div key={a} title="هذا الجزء مو بالحلقة" className="pointer-events-none absolute top-0 bg-white/70" style={{ left: a * px, width: (b - a) * px, height: TALL - 14 }} />)}
        {montage.cuts.map(([a, b]) => <div key={a} className="pointer-events-none absolute top-0 border-x border-red-400 bg-red-400/10" style={{ left: a * px, width: (b - a) * px, height: TALL - 14 }} />)}
        {mark !== null && <div className="pointer-events-none absolute top-0 w-0.5 bg-red-500" style={{ left: mark * px, height: TALL - 14 }} />}
        {montage.voices.map((v, i) => {
          const by = drag?.key === v.key ? drag.by : 0;
          const long = (v.to - v.from) / v.speed;
          const first = montage.voices.findIndex((x) => x.key === v.key) === i;
          return (
            <button
              key={`${v.key}-${v.from}`}
              type="button"
              title={textOf(v.key)}
              aria-label={`صوت «${textOf(v.key)}»: اسحبه لمكانه`}
              className={`absolute touch-none truncate rounded-md px-1 text-[10px] font-bold leading-[20px] text-white ${picked === v.key ? "ring-2 ring-black" : ""} cursor-grab active:cursor-grabbing`}
              style={{ left: (v.at + by) * px, width: Math.max(6, long * px), top: TALL + 2 + rows[i] * LANE, height: LANE - 3, background: colorOf(v.key) }}
              dir="rtl"
              onPointerDown={(e) => start(e, v.key)}
              onPointerMove={(e) => drag && setDrag({ key: v.key, by: (e.clientX - from.current) / px })}
              onPointerUp={(e) => {
                const moved = e.clientX - from.current;
                if (drag && Math.abs(moved) > 3) onMove(v.key, Math.round(moved / px / 10) * 10);
                setDrag(null);
              }}
              onPointerCancel={() => setDrag(null)}
            >
              {first ? textOf(v.key) : ""}
            </button>
          );
        })}
        <div ref={head} className="pointer-events-none absolute left-0 top-0 w-px bg-black" style={{ height: TALL + LANE * 2 }} />
      </div>
    </div>
  );
}
