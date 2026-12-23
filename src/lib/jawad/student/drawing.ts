// «الطالب الذكي» · «ارسمها لي»: the main idea DRAWN IN CODE from a few labels صادق wrote (steps, a cycle, branches, two
// sides), so a drawing costs nothing beyond the words. One HTML string with its own styles, used by the chat and by the
// printed PDF alike; every word is escaped. No server imports.

import type { TalkDrawing } from "@config/jawad/student-talk";

export const DRAWING_KINDS = ["steps", "cycle", "tree", "compare"] as const;
/** Deep navy, violet, sky, coral and amber (the owner's taste: no beige, green or black). */
const COLORS = ["#6d28d9", "#0284c7", "#e11d48", "#ea580c", "#4338ca", "#c026d3", "#0369a1", "#b45309"];
const NAVY = "#0f2747";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
/** The side the words start from, by their first letter. */
export const dirOf = (s: string): "rtl" | "ltr" => {
  const m = s.match(/[\p{L}]/u);
  return m && !/[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(m[0]) ? "ltr" : "rtl";
};

/** What صادق wrote, made safe to draw; null when there is nothing worth drawing. */
export function cleanDrawing(v: unknown): TalkDrawing | undefined {
  const d = v as Partial<TalkDrawing> | null | undefined;
  if (!d || !(DRAWING_KINDS as readonly string[]).includes(String(d.kind))) return undefined;
  const nodes = (Array.isArray(d.nodes) ? d.nodes : [])
    .map((n) => ({ label: String(n?.label ?? "").trim().slice(0, 60), note: String(n?.note ?? "").trim().slice(0, 140), icon: String(n?.icon ?? "").trim().slice(0, 8) }))
    .filter((n) => n.label)
    .slice(0, d.kind === "cycle" ? 6 : 8);
  if (nodes.length < 2) return undefined;
  return { kind: d.kind as TalkDrawing["kind"], title: String(d.title ?? "").trim().slice(0, 90), nodes };
}

export const DRAWING_SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["none", ...DRAWING_KINDS] },
    title: { type: "string" },
    nodes: {
      type: "array",
      items: { type: "object", properties: { label: { type: "string" }, note: { type: "string" }, icon: { type: "string" } }, required: ["label", "note", "icon"], additionalProperties: false },
    },
  },
  required: ["kind", "title", "nodes"],
  additionalProperties: false,
} as const;

export const DRAWING_GUIDE = `"drawing": a simple drawing of the main idea that the page draws from your labels. "kind": steps (what happens in order, 3–6 nodes) · cycle (it returns to its start, 3–6) · tree (the first node is the whole, the others its parts, 3–7) · compare (two sides or more next to each other, 2–4) · none (nothing worth drawing: empty title and nodes). Each node: "label" at most 5 words, "note" at most 12 words, "icon" one emoji that pictures it.`;

const icon = (n: { icon: string }, on: boolean) => (on && n.icon && !/[\p{L}\p{N}<>&]/u.test(n.icon) ? `<div style="font-size:26px;line-height:1.2">${esc(n.icon)}</div>` : "");
const box = (n: TalkDrawing["nodes"][number], c: string, o: { icons: boolean; num?: number; fill?: boolean; style?: string }) =>
  `<div style="border:2px solid ${c};border-radius:14px;padding:10px 12px;text-align:center;background:${o.fill ? c : "#fff"};color:${o.fill ? "#fff" : NAVY};box-sizing:border-box;break-inside:avoid;${o.style ?? ""}">${o.num ? `<div style="width:26px;height:26px;line-height:26px;border-radius:50%;background:${c};color:#fff;font-weight:700;font-size:13px;margin:0 auto 4px">${o.num}</div>` : ""}${icon(n, o.icons)}<div style="font-weight:700;font-size:15px;line-height:1.5" dir="auto">${esc(n.label)}</div>${n.note ? `<div style="font-size:13px;line-height:1.6;margin-top:2px;${o.fill ? "" : "color:#475569"}" dir="auto">${esc(n.note)}</div>` : ""}</div>`;

/** The drawing as HTML. `icons`: emoji (the page has their font; the printer may not). */
export function drawingHtml(d: TalkDrawing, o: { icons?: boolean } = {}): string {
  const icons = o.icons !== false;
  const dir = dirOf(d.title || d.nodes[0]?.label || "");
  const color = (i: number) => COLORS[i % COLORS.length];
  let body = "";
  if (d.kind === "cycle") {
    // a ring of numbered discs (the arrows turn with the reading direction), then each number's box under it: the words
    // stand outside the ring, so nothing overlaps on a phone however long they are
    const n = d.nodes.length;
    const turn = dir === "rtl" ? -1 : 1;
    const at = (i: number) => {
      const a = -Math.PI / 2 + turn * ((i * Math.PI * 2) / n);
      return { x: 50 + Math.cos(a) * 36, y: 50 + Math.sin(a) * 36, a };
    };
    const heads = d.nodes
      .map((_, i) => {
        const p = at(i + 0.5);
        const deg = (p.a * 180) / Math.PI + (turn > 0 ? 90 : -90);
        return `<path d="M-3.4 -3.2 L3 0 L-3.4 3.2 Z" fill="${color(i)}" transform="translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${deg.toFixed(1)})"/>`;
      })
      .join("");
    const discs = d.nodes
      .map((x, i) => {
        const p = at(i);
        const icon = icons && x.icon;
        const num = `<circle cx="${(p.x + (icon ? 9 : 0)).toFixed(2)}" cy="${(p.y - (icon ? 9 : 0)).toFixed(2)}" r="${icon ? 5 : 11}" fill="${color(i)}"/><text x="${(p.x + (icon ? 9 : 0)).toFixed(2)}" y="${(p.y - (icon ? 9 : 0)).toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="${icon ? 6.5 : 12}" font-weight="700" fill="#fff">${i + 1}</text>`;
        return icon ? `<circle cx="${p.x.toFixed(2)}" cy="${p.y.toFixed(2)}" r="12" fill="#fff" stroke="${color(i)}" stroke-width="1.6"/><text x="${p.x.toFixed(2)}" y="${p.y.toFixed(2)}" text-anchor="middle" dominant-baseline="central" font-size="12">${esc(x.icon)}</text>${num}` : num;
      })
      .join("");
    body = `<svg viewBox="0 0 100 100" style="display:block;width:100%;max-width:250px;margin:0 auto 12px;direction:ltr" aria-hidden="true"><circle cx="50" cy="50" r="36" fill="none" stroke="#c4b5fd" stroke-width="1.4" stroke-dasharray="3 2"/>${heads}${discs}</svg><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:stretch;justify-content:center">${d.nodes.map((x, i) => box({ ...x, icon: "" }, color(i), { icons, num: i + 1, style: "flex:1 1 108px;min-width:0;max-width:260px" })).join("")}</div>`;
  } else if (d.kind === "tree") {
    const [root, ...rest] = d.nodes;
    body = `<div style="max-width:320px;margin:0 auto">${box(root, NAVY, { icons, fill: true })}</div><div style="width:2px;height:18px;background:#a78bfa;margin:0 auto"></div><div style="display:flex;flex-wrap:wrap;gap:12px;border-top:2px solid #a78bfa;padding-top:14px">${rest.map((x, i) => box(x, color(i), { icons, style: "flex:1 1 108px;min-width:0" })).join("")}</div>`;
  } else if (d.kind === "compare") {
    body = `<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:stretch">${d.nodes.map((x, i) => box(x, color(i), { icons, style: "flex:1 1 120px;min-width:0;border-top-width:8px" })).join("")}</div>`;
  } else {
    // one under the other on a line that goes down: it reads the same on a phone, a computer and paper
    body = `<div style="max-width:520px;margin:0 auto">${d.nodes
      .map((x, i) => {
        const line = i < d.nodes.length - 1;
        return `<div style="display:flex;gap:12px;break-inside:avoid"><div style="flex:0 0 34px;display:flex;flex-direction:column;align-items:center"><div style="width:34px;height:34px;line-height:34px;text-align:center;border-radius:50%;background:${color(i)};color:#fff;font-weight:700;font-size:15px">${i + 1}</div>${line ? `<div style="flex:1;width:3px;min-height:14px;background:#c4b5fd"></div><div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #a78bfa"></div>` : ""}</div>${box(x, color(i), { icons, style: `flex:1;min-width:0;margin-bottom:${line ? 10 : 0}px` })}</div>`;
      })
      .join("")}</div>`;
  }
  return `<div dir="${dir}" style="break-inside:avoid;background:#f8f7ff;border-radius:16px;padding:14px;color:${NAVY}">${d.title ? `<div style="text-align:center;font-weight:700;font-size:16px;margin-bottom:12px" dir="auto">${esc(d.title)}</div>` : ""}${body}</div>`;
}
