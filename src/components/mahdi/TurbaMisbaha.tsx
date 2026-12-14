"use client";

// «مسبحة تربة»: the counters' tap button (the owner, 13 December 2026: round, a misbaha around it, «لاتحط الا تربة»).
// 33 matte Karbala-clay beads strung round the number; each tap turns the ring one bead with a soft spring, the counted
// bead darkens and pops, the number rolls up, and every 33 a ring pulses. The ring, the separator bead and the tassel
// are drawn in code; the look is the same in every design of the app (turba, not the theme's colours).

import { useState } from "react";
import { fmtNum } from "@/lib/mahdi/i18n";

const N = 33;

export default function TurbaMisbaha({
  count,
  onTap,
  label,
  sub,
  press,
}: {
  count: number;
  onTap: () => void;
  /** what a screen reader says on the button */
  label: string;
  /** the small line under the number («من ١٠٠٠», a hint…) */
  sub?: React.ReactNode;
  /** extra pointer handlers (a long press to add a number) */
  press?: Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, "onPointerDown" | "onPointerUp" | "onPointerLeave">;
}) {
  // a new count: the bead just counted pops, and every 33 the ring pulses (state adjusted while rendering, React's way)
  const [seen, setSeen] = useState(count);
  const [pop, setPop] = useState<number | null>(null);
  const [pulse, setPulse] = useState(0);
  if (count !== seen) {
    if (count > seen) {
      setPop((count - 1) % N);
      if (count % N === 0) setPulse((p) => p + 1);
    }
    setSeen(count);
  }

  const k = count % N;
  const full = count > 0 && k === 0;
  return (
    <button type="button" className="tb-stage" aria-label={label} onClick={onTap} {...press}>
      <span className="tb-ring" style={{ transform: `rotate(${-count * (360 / N)}deg)` }} aria-hidden="true">
        <span className="tb-thread" />
        {Array.from({ length: N }, (_, i) => {
          const a = (i / N) * 2 * Math.PI - Math.PI / 2;
          const t = `translate(calc(${Math.cos(a).toFixed(4)} * var(--tb-r)), calc(${Math.sin(a).toFixed(4)} * var(--tb-r)))`;
          return <i key={i} className={`tb-bead${full || i < k ? " on" : ""}${pop === i ? " pop" : ""}`} style={{ "--t": t, transform: t } as React.CSSProperties} onAnimationEnd={() => setPop(null)} />;
        })}
      </span>
      <span className="tb-mark" aria-hidden="true" />
      <span className="tb-sep" aria-hidden="true" />
      <span className="tb-tassel" aria-hidden="true" />
      <span className="tb-face">
        <span className="tb-num m-num" key={count}>
          {fmtNum(count)}
        </span>
        {sub && <span className="tb-sub">{sub}</span>}
      </span>
      {pulse > 0 && <span className="tb-pulse" key={pulse} aria-hidden="true" />}
    </button>
  );
}
