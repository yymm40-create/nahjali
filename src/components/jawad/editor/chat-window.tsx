"use client";

import { useEffect, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";

// حيدرا ماكس's window on a computer (the owner, 6 December 2026): moved by its title bar ([data-hm-drag]), sized by its
// edges and corners, folded to its title bar («صغّر»). Its place and size are kept on this device; a phone keeps the
// fixed sheet (haidara-pop.css).

type Box = { x: number; y: number; w: number; h: number };
const KEY = "jw-editor-chat-box";
/** its smallest size */
export const CHAT_MIN = { w: 340, h: 260 } as const;
const EDGES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const;

/** Kept whole on the screen (its title bar and edges always reachable). */
export function fitBox(b: Box): Box {
  const vw = typeof window === "undefined" ? 1600 : window.innerWidth;
  const vh = typeof window === "undefined" ? 900 : window.innerHeight;
  const w = Math.round(Math.min(Math.max(CHAT_MIN.w, b.w), vw - 16));
  const h = Math.round(Math.min(Math.max(CHAT_MIN.h, b.h), vh - 16));
  const x = Math.round(Math.min(Math.max(8, b.x), vw - w - 8));
  const y = Math.round(Math.min(Math.max(8, b.y), vh - h - 8));
  return { x, y, w, h };
}

/** `big`: the window over the whole editor (then it is neither moved nor sized). */
export function useChatWindow(big: boolean) {
  const [box, setBox] = useState<Box | null>(null);
  const [min, setMin] = useState(false);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (v && [v.x, v.y, v.w, v.h].every((n) => Number.isFinite(n))) {
        const t = setTimeout(() => setBox(fitBox(v)), 0);
        return () => clearTimeout(t);
      }
    } catch {}
  }, []);
  useEffect(() => {
    if (!box) return;
    const fit = () => setBox((b) => (b ? fitBox(b) : b));
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [box]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (big || e.button !== 0 || window.innerWidth <= 640) return;
    const t = e.target as HTMLElement;
    const dir = t.closest<HTMLElement>("[data-rs]")?.dataset.rs ?? null;
    if (!dir && (!t.closest("[data-hm-drag]") || t.closest("button,a,input,textarea,select,[role=dialog]"))) return;
    if (dir && min) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const x0 = e.clientX;
    const y0 = e.clientY;
    // folded, it is only moved: the height it opens back to stays
    const openH = box?.h ?? r.height;
    let last: Box | null = null;
    // (the window takes the pointer only once it really moves: a plain click or a double click on the title bar stays one)
    let on = false;
    if (dir) e.preventDefault();
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      if (!on) {
        if (Math.abs(dx) + Math.abs(dy) < 4) return;
        on = true;
        setDragging(true);
        window.getSelection()?.removeAllRanges();
      }
      ev.preventDefault();
      let { left, top, right, bottom } = r;
      if (!dir) {
        left += dx;
        right += dx;
        top += dy;
        bottom += dy;
      } else {
        if (dir.includes("e")) right = Math.max(left + CHAT_MIN.w, r.right + dx);
        if (dir.includes("w")) left = Math.min(right - CHAT_MIN.w, r.left + dx);
        if (dir.includes("s")) bottom = Math.max(top + CHAT_MIN.h, r.bottom + dy);
        if (dir.includes("n")) top = Math.min(bottom - CHAT_MIN.h, r.top + dy);
      }
      last = fitBox({ x: left, y: top, w: right - left, h: min ? openH : bottom - top });
      setBox(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setDragging(false);
      if (last)
        try {
          localStorage.setItem(KEY, JSON.stringify(last));
        } catch {}
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const placed = box && !big;
  const style: CSSProperties | undefined = placed ? { left: box.x, top: box.y, right: "auto", bottom: "auto", width: box.w, height: min ? undefined : box.h } : undefined;
  const cls = [min && !big ? "min" : "", placed ? "moved" : "", dragging ? "dragging" : ""].filter(Boolean).join(" ");
  const handles = big || min ? null : EDGES.map((d) => <span key={d} className="hd-rs max-sm:hidden" data-rs={d} aria-hidden />);
  return { min, setMin, style, cls, handles, onPointerDown };
}

/**
 * «⏱ الوقت»: the playhead's time put into the message where the text cursor is (replacing what is selected), with a
 * space on each side when the words around need one. Returns the new text and where the cursor goes (after it).
 */
export function withStamp(text: string, at: { a: number; b: number } | null, stamp: string) {
  const a = Math.min(Math.max(0, at?.a ?? text.length), text.length);
  const b = Math.min(Math.max(a, at?.b ?? text.length), text.length);
  const before = text.slice(0, a);
  const after = text.slice(b);
  const head = `${before}${before && !/\s$/.test(before) ? " " : ""}${stamp}${after && /^\s/.test(after) ? "" : " "}`;
  return { text: head + after, caret: head.length };
}
