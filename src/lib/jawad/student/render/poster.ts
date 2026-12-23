// «الطالب الذكي» — a chat result (صادق) printed as the owner picked it on 20 Dec 2026: «ج · بوستر قلم تظليل» on A4
// landscape. White page, navy text, numbered parts with a big orange number, a yellow highlighter behind the important
// words, the comparison in a yellow box, «انتبه» in an orange frame, two columns under a full-width title.
// Colours 60-30-10: white · navy #0f2747 · yellow #ffe600 + orange #ff4d2e. No shadows, no negative margins (they print badly).

import { drawingHtml } from "../drawing";
import type { Block, Doc } from "../model";

export const POSTER = { navy: "#0f2747", yellow: "#ffe600", orange: "#ff4d2e", muted: "#5a6c85", font: "plex" } as const;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** **bold** and ==highlight== from the writer both come out highlighted; everything else escaped. */
const rich = (s: string) =>
  esc(s)
    .replace(/==(.+?)==/g, "<b>$1</b>")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\n/g, "<br>");

const CSS = (fontFaces: string) => `${fontFaces}
@page{size:A4 landscape;margin:12mm 13mm 14mm}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{margin:0;padding:0}
body{font-family:"IBM Plex Sans Arabic",sans-serif;direction:rtl;color:${POSTER.navy};background:#fff;font-size:11pt;line-height:1.85;counter-reset:part;column-count:2;column-gap:12mm;column-fill:auto}
b{font-weight:700;background:linear-gradient(transparent 55%,${POSTER.yellow} 55%,${POSTER.yellow} 92%,transparent 92%)}
.head{column-span:all;border-inline-start:8px solid ${POSTER.orange};padding:1mm 6mm 3mm;margin:0 0 8mm}
.head .tag{color:${POSTER.orange};font-weight:700;font-size:9.5pt}
.head h1{font-size:25pt;line-height:1.3;margin:0}
.head p{color:${POSTER.muted};margin:1mm 0 0}
.part{counter-increment:part;position:relative;padding-inline-start:14mm;margin:0 0 6mm}
.part>h2{font-size:14pt;line-height:1.4;margin:0 0 2mm;break-after:avoid}
.part>h2::before{content:counter(part,arabic-indic);position:absolute;right:0;top:-2mm;font-size:24pt;font-weight:700;color:${POSTER.orange};line-height:1.2}
.blk{margin:0 0 3.5mm;break-inside:avoid}
p.blk{margin:0 0 3mm;text-align:start;orphans:3;widows:3;break-inside:auto}
h3.blk{font-size:12pt;margin:4mm 0 1.5mm;break-after:avoid}
h4{font-size:11pt;margin:0 0 1.5mm}
ul,ol{margin:0;padding-inline-start:5mm}
ol{list-style:arabic-indic}
li{margin:0 0 1mm}
.note{border:2px solid ${POSTER.orange};border-radius:4px;padding:3mm 4mm}
.note::before{content:"⚠️ انتبه: ";font-weight:700;color:${POSTER.orange}}
.term{border-inline-start:4px solid ${POSTER.yellow};padding:1mm 3mm}
.quote{border-inline-start:4px solid ${POSTER.orange};padding:1mm 4mm;color:${POSTER.navy};font-style:normal;margin-inline:0}
.quote small{display:block;color:${POSTER.muted};font-size:9pt}
.box{background:${POSTER.yellow};border-radius:4px;padding:4mm}
.box h4{font-size:9.5pt}
.box b,.sum b,.note b{background:none}
table{width:100%;border-collapse:separate;border-spacing:2mm;margin:-2mm}
th,td{background:#fff;border-radius:3px;padding:2mm 3mm;text-align:start;vertical-align:top}
th{font-weight:700;color:${POSTER.orange}}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:3mm}
.card{border:2px solid ${POSTER.navy};border-radius:4px;padding:3mm 4mm;break-inside:avoid}
.card>b:first-child{display:block;background:none;margin:0 0 1mm}
.steps{counter-reset:step;display:flex;flex-direction:column;gap:2mm}
.step{counter-increment:step;display:flex;gap:3mm;align-items:flex-start;break-inside:avoid}
.step::before{content:counter(step,arabic-indic);flex:0 0 8mm;height:8mm;border-radius:3px;background:${POSTER.navy};color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center}
.step:last-child::before{background:${POSTER.orange}}
.step b{background:none}
.q{border:2px solid ${POSTER.navy};border-radius:4px;padding:3mm 4mm}
.q::before{content:"جاوب بعدين شيك";display:block;font-size:9pt;font-weight:700;color:${POSTER.orange};border-bottom:2px dashed ${POSTER.yellow};margin:0 0 1.5mm;padding-bottom:1mm}
.scene{border:2px solid ${POSTER.navy};border-radius:4px;padding:3mm 4mm}
.scene>b:first-child{display:block;background:none}
.focus{border:2px solid ${POSTER.orange};border-radius:4px;padding:3mm 4mm;margin:0 0 6mm;break-inside:avoid}
.focus h2{font-size:13pt;margin:0 0 1mm;color:${POSTER.orange}}
.focus p{font-size:9pt;color:${POSTER.muted};margin:0 0 2mm}
.focus li{list-style:none;margin:0 0 2mm}
.focus ul{padding:0}
.focus .tag{display:inline-block;background:${POSTER.orange};color:#fff;font-weight:700;font-size:8pt;border-radius:3px;padding:0 2mm;margin-inline-end:2mm}
.focus small{display:block;color:${POSTER.muted};font-size:9pt}
.drawing{margin:0 0 6mm;break-inside:avoid}
.sum{background:${POSTER.navy};color:#fff;border-radius:4px;padding:3mm 4mm}
figure{margin:0}figure img{max-width:100%;border-radius:4px}figcaption{color:${POSTER.muted};font-size:9pt}
sup{color:${POSTER.orange}}
.sources{column-span:all;font-size:9pt;color:${POSTER.muted};margin-top:4mm}
.sources h3{font-size:10pt;color:${POSTER.navy};margin:0 0 1mm}`;

function block(b: Block, o: { images?: Record<string, string> }) {
  const title = b.title ? `<h4>${rich(b.title)}</h4>` : "";
  switch (b.t) {
    case "h":
      return `<h3 class="blk">${rich(b.text || b.title)}</h3>`;
    case "p":
      return `<p class="blk">${rich(b.text)}</p>`;
    case "list":
      return `<div class="blk">${title}<ul>${b.items.map((i) => `<li>${i.title ? `<b>${rich(i.title)}:</b> ` : ""}${rich(i.text)}</li>`).join("")}</ul>${b.text ? `<p>${rich(b.text)}</p>` : ""}</div>`;
    case "note":
      return `<div class="blk note">${rich(b.text)}</div>`;
    case "term":
      return `<div class="blk term"><b>${rich(b.title)}</b>: ${rich(b.text)}</div>`;
    case "quote":
      return `<blockquote class="blk quote">${rich(b.text)}${b.title ? `<small>${rich(b.title)}</small>` : ""}</blockquote>`;
    case "research":
      return `<p class="blk">${rich(b.text)} ${b.sources.map((n) => `<sup>[${n + 1}]</sup>`).join("")}</p>`;
    case "compare": {
      const [head, ...rows] = b.rows.length ? b.rows : [[]];
      return `<div class="blk box">${title}<table><thead><tr>${head.map((h) => `<th>${rich(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${rich(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>${b.text ? `<p>${rich(b.text)}</p>` : ""}</div>`;
    }
    case "cards":
      return `<div class="blk">${title}<div class="cards">${b.items.map((i) => `<div class="card"><b>${rich(i.title)}</b>${rich(i.text)}</div>`).join("")}</div>${b.text ? `<p>${rich(b.text)}</p>` : ""}</div>`;
    case "steps":
      return `<div class="blk">${title}<div class="steps">${b.items.map((i) => `<div class="step"><div>${i.title ? `<b>${rich(i.title)}</b> ` : ""}${rich(i.text)}</div></div>`).join("")}</div>${b.text ? `<p>${rich(b.text)}</p>` : ""}</div>`;
    case "question":
      return `<div class="blk q">${rich(b.text)}</div>`;
    case "scene":
      return `<div class="blk scene"><b>${rich(b.title)}</b>${rich(b.text)}</div>`;
    case "image": {
      const url = o.images?.[b.title];
      return url ? `<figure class="blk"><img src="${url}" alt=""><figcaption>${rich(b.text)}</figcaption></figure>` : "";
    }
    default:
      return b.text ? `<p class="blk">${rich(b.text)}</p>` : "";
  }
}

/** A part titled «الخلاصة» / «خلاصة…» prints as the navy summary bar. */
const isSummary = (title: string) => /^\s*(ال)?خلاص/.test(title);

export function posterHtml(doc: Doc, o: { fontFaces: string; tag?: string; images?: Record<string, string>; sources?: { url: string; title: string }[] }) {
  const parts = doc.chapters
    .map((c) => {
      if (c.focus) {
        const tag = /^[A-Za-z]/.test(c.title) ? "often asked" : "يتكرر غالبًا";
        return `<section class="focus"><h2>${rich(c.title)}</h2>${c.blocks.map((b) => (b.items.length ? `<ul>${b.items.map((i) => `<li><span class="tag">${tag}</span><b>${rich(i.title)}</b>${i.text ? `<small>${rich(i.text)}</small>` : ""}</li>`).join("")}</ul>` : `<p>${rich(b.text)}</p>`)).join("")}</section>`;
      }
      const body = c.blocks.map((b) => block(b, o)).join("\n");
      if (isSummary(c.title) && c.blocks.every((b) => b.t === "p")) return `<div class="blk sum"><b>${rich(c.title)}</b> ${c.blocks.map((b) => rich(b.text)).join(" ")}</div>`;
      return `<section class="part">${c.title ? `<h2>${rich(c.title)}</h2>` : ""}${body}</section>`;
    })
    .join("\n");
  const sources = o.sources?.length
    ? `<section class="sources"><h3>المصادر</h3><ol>${o.sources.map((s) => `<li>${esc(s.title)} — ${esc(s.url)}</li>`).join("")}</ol></section>`
    : "";
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>${CSS(o.fontFaces)}</style></head><body>
<header class="head">${o.tag ? `<div class="tag">${esc(o.tag)}</div>` : ""}<h1>${rich(doc.title)}</h1>${doc.subtitle ? `<p>${rich(doc.subtitle)}</p>` : ""}</header>
${doc.drawing ? `<div class="drawing">${drawingHtml(doc.drawing, { icons: false })}</div>` : ""}${parts}
${sources}
</body></html>`;
}
