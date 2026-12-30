"use client";

// One hour's clock: 60 minutes round it. Sliding over the ring takes the minutes (in fives; the editor's − and + go minute by
// minute), and the two handles stretch what was taken. It never runs over what is already there.

import { useEffect, useRef } from "react";
import { inHour, isSleep, type Block, type Level } from "@/lib/mahdi/day-plan";
import { at, hourDeg, polar, sector } from "./geometry";

const SNAP = 5;
const R0 = 108;
const R1 = 172;
const MID = (R0 + R1) / 2;
const TICKS = Array.from({ length: 60 }, (_, m) => m);

interface Props {
  hour: number;
  blocks: Block[];
  marks: Record<string, 1 | -1>;
  /** what is being placed, as minutes of this hour (null: nothing, or it is outside this hour) */
  draft: { a: number; z: number; level: Level; id: string | null } | null;
  /** the minute of this hour now */
  now: number | null;
  onDraft: (a: number, z: number) => void;
  onBlock: (b: Block) => void;
  children: React.ReactNode;
}

type Drag = { kind: "new"; from: number; last: number; moved: boolean; block: Block | null } | { kind: "a" | "z"; last: number };

export default function HourDial({ hour, blocks, marks, draft, now, onDraft, onBlock, children }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const others = blocks.filter((b) => b.id !== draft?.id).flatMap((b) => {
    const p = inHour(b, hour);
    return p ? [{ b, a: p[0], z: p[1] }] : [];
  });

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const stop = (e: TouchEvent) => {
      if (drag.current) e.preventDefault();
    };
    el.addEventListener("touchmove", stop, { passive: false });
    return () => el.removeEventListener("touchmove", stop);
  }, []);

  const read = (e: React.PointerEvent) => {
    const b = svg.current!.getBoundingClientRect();
    const { r, deg } = polar(((e.clientX - b.left) / b.width) * 400, ((e.clientY - b.top) / b.height) * 400);
    return { r, m: deg / 6 };
  };
  /** The same minute as a value near the last one, so passing the top runs to 60 (or 0) and stops there. */
  const near = (m: number, last: number) => {
    const n = m - last > 30 ? m - 60 : last - m > 30 ? m + 60 : m;
    return Math.max(0, Math.min(60, n));
  };
  const snap = (m: number) => Math.round(m / SNAP) * SNAP;
  /** The free stretch round a minute. */
  const room = (m: number): [number, number] => {
    let lo = 0;
    let hi = 60;
    for (const o of others) {
      if (o.z <= m + 0.01) lo = Math.max(lo, o.z);
      else if (o.a >= m - 0.01) hi = Math.min(hi, o.a);
    }
    return [lo, hi];
  };

  const down = (e: React.PointerEvent) => {
    if (e.button > 0) return;
    const { r, m } = read(e);
    if (draft) {
      const hit = (v: number) => {
        const [hx, hy] = at(MID, hourDeg(v));
        const b = svg.current!.getBoundingClientRect();
        return Math.hypot(((e.clientX - b.left) / b.width) * 400 - hx, ((e.clientY - b.top) / b.height) * 400 - hy);
      };
      const [da, dz] = [hit(draft.a), hit(draft.z)];
      if (Math.min(da, dz) < 26) {
        const kind = dz <= da ? "z" : "a";
        drag.current = { kind, last: kind === "z" ? draft.z : draft.a };
        svg.current?.setPointerCapture(e.pointerId);
        return;
      }
    }
    if (r < R0 - 6 || r > R1 + 22) return;
    const block = others.find((o) => m >= o.a && m < o.z)?.b ?? null;
    drag.current = { kind: "new", from: m, last: m, moved: false, block };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const m = near(read(e).m, d.last);
    d.last = m;
    if (d.kind === "new") {
      if (d.block) return;
      if (Math.abs(m - d.from) > 1.5) d.moved = true;
      if (!d.moved) return;
      const [lo, hi] = room(d.from);
      const a = Math.max(lo, Math.min(snap(d.from), snap(m)));
      const z = Math.min(hi, Math.max(snap(d.from), snap(m)));
      if (z > a) onDraft(a, z);
    } else if (draft) {
      const [lo, hi] = room((draft.a + draft.z) / 2);
      if (d.kind === "a") onDraft(Math.max(lo, Math.min(snap(m), draft.z - 1)), draft.z);
      else onDraft(draft.a, Math.min(hi, Math.max(snap(m), draft.a + 1)));
    }
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind !== "new" || d.moved) return;
    if (d.block) return onBlock(d.block);
    // a tap on a free place: a quarter of an hour from there
    const [lo, hi] = room(d.from);
    const a = Math.max(lo, Math.min(Math.floor(d.from / SNAP) * SNAP, hi - SNAP));
    onDraft(a, Math.min(hi, a + 15));
  };

  return (
    <div className="dp-dial dp-dial-hour">
      <svg
        ref={svg}
        viewBox="0 0 400 400"
        role="group"
        aria-label="ستين دقيقة"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (drag.current = null)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <path className="dp-ring" d={sector(R0, R1, 0, 360)} fillRule="evenodd" />
        <g aria-hidden="true">
          {TICKS.map((m) => {
            const five = m % 5 === 0;
            const [x0, y0] = at(R1 + 4, hourDeg(m));
            const [x1, y1] = at(R1 + (five ? 11 : 8), hourDeg(m));
            const [tx, ty] = at(R1 + 21, hourDeg(m));
            const [gx, gy] = at(R0 + 1, hourDeg(m));
            const [hx, hy] = at(R1 - 1, hourDeg(m));
            return (
              <g key={m}>
                {five && <line className="dp-grid" x1={gx} y1={gy} x2={hx} y2={hy} />}
                <line className="dp-mark" data-five={five || undefined} x1={x0} y1={y0} x2={x1} y2={y1} />
                {five && (
                  <text className="dp-min m-num" x={tx} y={ty} textAnchor="middle" dominantBaseline="central">
                    {m}
                  </text>
                )}
              </g>
            );
          })}
        </g>
        {others.map(({ b, a, z }) => (
          <Piece key={b.id} title={b.title} a={a} z={z} level={isSleep(b) ? "sleep" : b.level} mark={marks[b.id]} />
        ))}
        {draft && draft.z > draft.a && (
          <g className="dp-drafted" data-level={draft.level}>
            <path d={sector(R0 + 3, R1 - 3, hourDeg(draft.a) + 0.4, hourDeg(draft.z) - 0.4, 9)} fillRule="evenodd" />
            {([draft.a, draft.z] as const).map((v, k) => {
              const [x, y] = at(MID, hourDeg(v));
              return <circle key={k} cx={x} cy={y} r="12" />;
            })}
          </g>
        )}
        {now !== null && (
          <g className="dp-now" transform={`rotate(${hourDeg(now)} 200 200)`} pointerEvents="none" aria-hidden="true">
            <line x1="200" x2="200" y1={200 - R0 + 5} y2={200 - R1 - 2} />
            <circle cx="200" cy={200 - R0 + 5} r="6" />
          </g>
        )}
      </svg>
      <div className="dp-centre">{children}</div>
    </div>
  );
}

function Piece({ title, a, z, level, mark }: { title: string; a: number; z: number; level: Level | "sleep"; mark?: 1 | -1 }) {
  const [x, y] = at(MID, hourDeg((a + z) / 2));
  return (
    <g className="dp-arc" data-level={level} data-mark={mark}>
      <path d={sector(R0 + 3, R1 - 3, hourDeg(a) + 0.6, Math.max(hourDeg(a) + 3, hourDeg(z) - 0.6), 9)} fillRule="evenodd" />
      {z - a >= 8 && (
        <foreignObject x={x - 30} y={y - 20} width="60" height="40" pointerEvents="none">
          <div className="dp-piece-name">{title}</div>
        </foreignObject>
      )}
    </g>
  );
}
