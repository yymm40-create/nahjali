"use client";

// The day's clock: 24 hours round it, noon at the top. A tap on an hour opens it; holding one and sliding takes several hours
// together (the page still scrolls: only a held finger selects). The thin ring outside is the sky of that day.

import { useEffect, useMemo, useRef, useState } from "react";
import { hourLevel, hourText, isSleep, lengthOf, LEVELS, clockText, inHour, type Block, type DayDoc, type Level, type Routine } from "@/lib/mahdi/day-plan";
import { C, at, dayDeg, polar, sector, sky } from "./geometry";

const HOLD_MS = 260;
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const SKY_STEP = 15;

interface Props {
  blocks: Block[];
  doc: DayDoc;
  routine: Routine;
  /** the minute of the clock now (null: not today) */
  now: number | null;
  /** hours already gone, dimmed */
  gone: (hour: number) => boolean;
  pray: { fajr: number | null; maghrib: number | null; dhuhr: number | null };
  draft: { from: number; to: number; level: Level } | null;
  onHour: (hour: number) => void;
  onSpan: (from: number, to: number) => void;
  children: React.ReactNode;
}

export default function DayDial({ blocks, doc, routine, now, gone, pray, draft, onHour, onSpan, children }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const hold = useRef<{ start: number; last: number; turn: number; timer: ReturnType<typeof setTimeout> | null; on: boolean; x: number; y: number } | null>(null);
  const justSelected = useRef(false);
  const [sel, setSel] = useState<[number, number] | null>(null);

  const skyRing = useMemo(() => {
    const fajr = pray.fajr ?? 290;
    const maghrib = pray.maghrib ?? 1080;
    return Array.from({ length: 1440 / SKY_STEP }, (_, k) => {
      const [x0, y0] = at(186, dayDeg(k * SKY_STEP) - 0.2);
      const [x1, y1] = at(186, dayDeg((k + 1) * SKY_STEP) + 0.2);
      return <path key={k} d={`M${x0} ${y0}A186 186 0 0 1 ${x1} ${y1}`} stroke={sky(k * SKY_STEP, fajr, maghrib)} />;
    });
  }, [pray.fajr, pray.maghrib]);

  // while hours are being taken together the page must not scroll under the finger
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const stop = (e: TouchEvent) => {
      if (hold.current?.on) e.preventDefault();
    };
    el.addEventListener("touchmove", stop, { passive: false });
    return () => el.removeEventListener("touchmove", stop);
  }, []);

  const hourOf = (e: React.PointerEvent) => {
    const b = svg.current!.getBoundingClientRect();
    const { r, deg } = polar(((e.clientX - b.left) / b.width) * 400, ((e.clientY - b.top) / b.height) * 400);
    return { r, hour: Math.floor(((deg + 180) % 360) / 15) };
  };
  const span = (h: { start: number; turn: number }): [number, number] => (h.turn >= 0 ? [h.start, h.turn + 1] : [(h.start + h.turn + 24) % 24, 1 - h.turn]);

  const down = (e: React.PointerEvent) => {
    const { r, hour } = hourOf(e);
    if (r < 112 || r > 196 || e.button > 0) return;
    const start = () => {
      if (!hold.current) return;
      hold.current.on = true;
      setSel(span(hold.current));
      try {
        svg.current?.setPointerCapture(e.pointerId);
        navigator.vibrate?.(12);
      } catch {}
    };
    hold.current = { start: hour, last: hour, turn: 0, on: false, x: e.clientX, y: e.clientY, timer: setTimeout(start, HOLD_MS) };
  };
  const move = (e: React.PointerEvent) => {
    const h = hold.current;
    if (!h) return;
    if (!h.on) {
      const far = Math.hypot(e.clientX - h.x, e.clientY - h.y) > 9;
      if (far && e.pointerType === "mouse") {
        // a mouse has no page to scroll by dragging: it selects at once
        h.on = true;
      } else {
        if (far) stop();
        return;
      }
    }
    const { hour } = hourOf(e);
    let step = hour - h.last;
    if (step > 12) step -= 24;
    if (step < -12) step += 24;
    h.last = hour;
    h.turn = Math.max(-23, Math.min(23, h.turn + step));
    setSel(span(h));
  };
  const stop = () => {
    if (hold.current?.timer) clearTimeout(hold.current.timer);
    hold.current = null;
    setSel(null);
  };
  const up = () => {
    const h = hold.current;
    if (h?.on) {
      const [from, n] = span(h);
      justSelected.current = true;
      setTimeout(() => (justSelected.current = false), 60);
      onSpan(from * 60, ((from + n) % 24) * 60);
    }
    stop();
  };

  const name = (h: number) => {
    const lv = hourLevel(routine, doc, h);
    const inside = blocks.filter((b) => inHour(b, h));
    return [`الساعة ${hourText(h)}`, lv ? LEVELS[lv - 1].name : "", inside.length ? inside.map((b) => `${b.title} من ${clockText(b.from)} لين ${clockText(b.to)}`).join("، ") : "فاضية"].filter(Boolean).join("، ");
  };
  const nowDeg = now === null ? 0 : dayDeg(now);

  return (
    <div className="dp-dial">
      <svg ref={svg} viewBox="0 0 400 400" role="group" aria-label="ساعة اليوم: 24 ساعة" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}>
        <g fill="none" strokeWidth="7" aria-hidden="true">
          {skyRing}
        </g>
        <g className="dp-sky" aria-hidden="true">
          <circle cx={C} cy={C - 186} r="7" className="dp-sun" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <line key={a} x1={C} x2={C} y1={C - 186 - 9.5} y2={C - 186 - 12.5} transform={`rotate(${a} ${C} ${C - 186})`} />
          ))}
          <circle cx={C} cy={C + 186} r="11" className="dp-night" />
          <circle cx={C - 0.5} cy={C + 186} r="6.4" className="dp-moon" />
          <circle cx={C + 2.8} cy={C + 183.8} r="5.6" className="dp-night" />
        </g>
        {HOURS.map((h) => {
          const lv = hourLevel(routine, doc, h);
          const a = dayDeg(h * 60);
          const [x, y] = at(162, a + 7.5);
          const here = now !== null && Math.floor(now / 60) === h;
          return (
            <g
              key={h}
              role="button"
              tabIndex={0}
              aria-label={name(h)}
              className="dp-hour"
              data-level={lv ?? undefined}
              data-gone={gone(h) || undefined}
              data-here={here || undefined}
              onClick={() => !justSelected.current && onHour(h)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onHour(h);
                }
              }}
            >
              <path className="dp-seg" d={sector(116, 178, a + 0.7, a + 14.3, 7)} />
              <text x={x} y={y} className="m-num" textAnchor="middle" dominantBaseline="central">
                {h % 12 || 12}
              </text>
            </g>
          );
        })}
        <g pointerEvents="none" aria-hidden="true">
          {blocks.map((b) => (
            <BlockArc key={b.id} b={b} mark={doc.marks[b.id]} />
          ))}
          {draft && <path className="dp-draft" data-level={draft.level} d={sector(121, 145, dayDeg(draft.from), dayDeg(draft.from) + lengthOf(draft) / 4, 6)} />}
          {sel && <path className="dp-sel" d={sector(113, 181, dayDeg(sel[0] * 60) + 0.2, dayDeg(sel[0] * 60) + sel[1] * 15 - 0.2, 9)} />}
          {now !== null && (
            <g transform={`rotate(${nowDeg} ${C} ${C})`} className="dp-now">
              <line x1={C} x2={C} y1={C - 111} y2={C - 150} />
              <circle cx={C} cy={C - 186} r="9" />
            </g>
          )}
        </g>
      </svg>
      <div className="dp-centre">{children}</div>
    </div>
  );
}

function BlockArc({ b, mark }: { b: Block; mark?: 1 | -1 }) {
  const a = dayDeg(b.from);
  const wide = lengthOf(b) / 4;
  const [x, y] = at(133, a + wide / 2);
  return (
    <g className="dp-arc" data-level={isSleep(b) ? "sleep" : b.level} data-mark={mark}>
      <path d={sector(121, 145, a + 0.35, a + Math.max(1.2, wide - 0.35), 6)} />
      {mark === 1 && wide >= 6 && <path className="dp-tick" d={`M${x - 5} ${y}l3.6 3.8l6.6 -7.4`} />}
    </g>
  );
}
