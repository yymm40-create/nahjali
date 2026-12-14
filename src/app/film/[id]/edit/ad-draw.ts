"use client";

// «✨ لمسات الإعلان»: drawing the layers on a frame — the same function for the page's preview and the render, so what is
// seen is what is exported. Texts in IBM Plex Sans Arabic (the catalogue's font, loaded like «حيدرة كت»'s texts).

import { familyOf, loadFont } from "@/components/jawad/editor/fontload";
import { fetchBlob } from "../videos/splice";
import { BNPL_MARKS, endCardAmount, glintAt, layerPose, priceWords, type AdFinish, type Layer, type MediaRef } from "@/lib/film/ad-finish";

export const FONT_ID = "ibm-plex-sans-arabic";
const FAMILY = `"${familyOf(FONT_ID)}", "IBM Plex Sans Arabic", system-ui, sans-serif`;
export const loadFinishFonts = () => Promise.all([loadFont(FONT_ID, 400), loadFont(FONT_ID, 700)]);

export const mediaKey = (m: MediaRef) => (m.src === "film" ? `film:${m.path}` : m.src === "upload" ? `upload:${m.id}` : `static:${m.url}`);

/** The pictures the layers use, decoded once (by media key; the BNPL marks by their file). */
export type Pictures = Map<string, ImageBitmap | HTMLImageElement>;

/** The box a layer takes on a frame of `W`×`H` (centre and size in pixels), for drawing and for dragging. */
export function layerBox(l: Layer, W: number, H: number, pics: Pictures): { cx: number; cy: number; w: number; h: number } {
  const w = l.w * W;
  const pic = l.media ? pics.get(mediaKey(l.media)) : null;
  const ratio = pic ? pic.height / Math.max(1, pic.width) : ({ price: 0.42, bnpl: 0.2, contact: 0.14, cta: 0.16, text: 0.18, logo: 1, image: 1 } as const)[l.kind];
  return { cx: l.x * W, cy: l.y * H, w, h: w * ratio };
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2));
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxH: number, weight = 700) {
  let size = Math.max(8, maxH);
  ctx.font = `${weight} ${size}px ${FAMILY}`;
  while (size > 8 && ctx.measureText(text).width > maxW) {
    size *= 0.92;
    ctx.font = `${weight} ${size}px ${FAMILY}`;
  }
  return size;
}

function glass(ctx: CanvasRenderingContext2D, w: number, h: number, dark = false) {
  rounded(ctx, -w / 2, -h / 2, w, h, h * 0.5);
  ctx.fillStyle = dark ? "rgba(12,16,28,0.72)" : "rgba(255,255,255,0.88)";
  ctx.shadowColor = "rgba(0,0,0,0.28)";
  ctx.shadowBlur = h * 0.25;
  ctx.shadowOffsetY = h * 0.06;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(1, h * 0.03);
  ctx.strokeStyle = dark ? "rgba(255,255,255,0.25)" : "rgba(120,170,255,0.7)";
  ctx.stroke();
}

function drawPic(ctx: CanvasRenderingContext2D, pic: ImageBitmap | HTMLImageElement, x: number, y: number, h: number) {
  const w = (pic.width / Math.max(1, pic.height)) * h;
  ctx.drawImage(pic, x, y - h / 2, w, h);
  return w;
}

function drawBody(ctx: CanvasRenderingContext2D, l: Layer, w: number, h: number, pics: Pictures) {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "rtl";
  const pic = l.media ? pics.get(mediaKey(l.media)) : null;
  switch (l.kind) {
    case "logo":
    case "image":
      if (pic) ctx.drawImage(pic, -w / 2, -h / 2, w, h);
      return;
    case "price": {
      glass(ctx, w, h);
      const { now, was } = priceWords(l);
      ctx.fillStyle = l.color ?? "#0b2a6b";
      fitText(ctx, now || "—", w * 0.8, h * (was ? 0.5 : 0.62));
      ctx.fillText(now || "—", 0, was ? h * 0.1 : 0);
      if (was) {
        const s = fitText(ctx, was, w * 0.5, h * 0.24, 400);
        const y = -h * 0.27;
        ctx.fillStyle = "rgba(90,90,90,0.95)";
        ctx.fillText(was, 0, y);
        const tw = ctx.measureText(was).width;
        ctx.strokeStyle = "#e0245e";
        ctx.lineWidth = Math.max(1.5, s * 0.1);
        ctx.beginPath();
        ctx.moveTo(-tw / 2 - 4, y);
        ctx.lineTo(tw / 2 + 4, y);
        ctx.stroke();
      }
      return;
    }
    case "bnpl": {
      glass(ctx, w, h);
      // right to left: «قسّطها مع», then Tabby (when its official file is there), then Tamara's icon and wordmark
      const pad = h * 0.18;
      const ih = h * 0.56;
      let x = w / 2 - pad;
      const words = l.text?.trim() || "قسّطها مع";
      fitText(ctx, words, w * 0.36, h * 0.46);
      const tw = ctx.measureText(words).width;
      ctx.fillStyle = l.color ?? "#0b2a6b";
      ctx.textAlign = "right";
      ctx.fillText(words, x, 0);
      x -= tw + pad;
      const marks: (ImageBitmap | HTMLImageElement)[][] = [];
      if (l.tabby !== false && pics.get(`static:${BNPL_MARKS.tabby}`)) marks.push([pics.get(`static:${BNPL_MARKS.tabby}`)!]);
      if (l.tamara !== false && pics.get(`static:${BNPL_MARKS.tamaraIcon}`)) marks.push([pics.get(`static:${BNPL_MARKS.tamaraIcon}`)!, ...(pics.get(`static:${BNPL_MARKS.tamaraWord}`) ? [pics.get(`static:${BNPL_MARKS.tamaraWord}`)!] : [])]);
      for (const group of marks) {
        const widths = group.map((p, i) => (p.width / Math.max(1, p.height)) * (i ? ih * 0.42 : ih));
        const gw = widths.reduce((a, b) => a + b, 0) + (group.length - 1) * ih * 0.15 + ih * 0.3;
        // a white tile behind each mark
        rounded(ctx, x - gw, -ih * 0.62, gw, ih * 1.24, ih * 0.25);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        let gx = x - gw + ih * 0.15;
        group.forEach((p, i) => {
          gx += drawPic(ctx, p, gx, 0, i ? ih * 0.42 : ih) + ih * 0.15;
        });
        x -= gw + pad * 0.6;
      }
      return;
    }
    case "contact": {
      glass(ctx, w, h, true);
      const t = [l.branch?.trim() ? `فرع ${l.branch.trim()}` : "", l.phone?.trim() ?? ""].filter(Boolean).join(" · ") || l.text || "";
      ctx.fillStyle = "#ffffff";
      fitText(ctx, t, w * 0.86, h * 0.5);
      ctx.fillText(t, 0, 0);
      return;
    }
    case "cta": {
      rounded(ctx, -w / 2, -h / 2, w, h, h * 0.5);
      ctx.fillStyle = l.color ?? "#12b3a8";
      ctx.shadowColor = "rgba(0,0,0,0.3)";
      ctx.shadowBlur = h * 0.3;
      ctx.fill();
      ctx.shadowColor = "transparent";
      const t = l.text?.trim() || "اطلب الحين";
      ctx.fillStyle = "#ffffff";
      fitText(ctx, t, w * 0.84, h * 0.52);
      ctx.fillText(t, 0, 0);
      return;
    }
    case "text": {
      const t = l.text?.trim() || "";
      fitText(ctx, t, w, h * 0.8);
      ctx.lineJoin = "round";
      ctx.lineWidth = h * 0.08;
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.strokeText(t, 0, 0);
      ctx.fillStyle = l.color ?? "#ffffff";
      ctx.fillText(t, 0, 0);
      return;
    }
  }
}

function drawGlint(ctx: CanvasRenderingContext2D, w: number, h: number, p: number, kind: Layer["kind"]) {
  ctx.save();
  if (kind === "logo" || kind === "image" || kind === "text") rounded(ctx, -w / 2, -h / 2, w, h, h * 0.1);
  else rounded(ctx, -w / 2, -h / 2, w, h, h * 0.5);
  ctx.clip();
  const x = -w / 2 - w * 0.3 + p * w * 1.6;
  const g = ctx.createLinearGradient(x - w * 0.15, -h / 2, x + w * 0.15, h / 2);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.5, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = g;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.restore();
}

/** The video frame itself, with the end card's blur and brightening when it is on. */
export function drawFrame(ctx: CanvasRenderingContext2D, frame: CanvasImageSource | null, W: number, H: number, f: AdFinish, t: number, total: number) {
  const a = endCardAmount(f, t, total);
  ctx.save();
  if (frame) {
    if (a > 0) {
      ctx.filter = `blur(${(a * W) / 110}px) brightness(${1 + 0.18 * a}) saturate(${1 - 0.15 * a})`;
      const z = 1 + 0.05 * a;
      ctx.drawImage(frame, (-W * (z - 1)) / 2, (-H * (z - 1)) / 2, W * z, H * z);
    } else ctx.drawImage(frame, 0, 0, W, H);
  }
  ctx.restore();
}

/** Every layer at time `t`, back to front. `selected` gets a frame (preview only). */
export function drawLayers(ctx: CanvasRenderingContext2D, f: AdFinish, t: number, W: number, H: number, pics: Pictures, selected?: string | null) {
  for (const l of f.layers) {
    const pose = layerPose(l, t);
    const box = layerBox(l, W, H, pics);
    if (selected === l.id && !pose.visible) {
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.strokeRect(box.cx - box.w / 2, box.cy - box.h / 2, box.w, box.h);
      ctx.restore();
    }
    if (!pose.visible) continue;
    ctx.save();
    ctx.globalAlpha = pose.alpha;
    ctx.translate(box.cx + pose.dx * W, box.cy + pose.dy * H);
    ctx.scale(pose.scale, pose.scale);
    drawBody(ctx, l, box.w, box.h, pics);
    const g = glintAt(l, t);
    if (g !== null) drawGlint(ctx, box.w, box.h, g, l.kind);
    if (selected === l.id) {
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffd400";
      ctx.strokeRect(-box.w / 2, -box.h / 2, box.w, box.h);
    }
    ctx.restore();
  }
}

/** Decodes the pictures the layers point at (and the BNPL marks); a missing one is skipped (its layer draws without it). */
export async function loadPictures(f: AdFinish, links: Record<string, string>, have: Pictures = new Map()): Promise<Pictures> {
  const want = new Set<string>([`static:${BNPL_MARKS.tabby}`, `static:${BNPL_MARKS.tamaraIcon}`, `static:${BNPL_MARKS.tamaraWord}`]);
  for (const l of f.layers) if (l.media) want.add(mediaKey(l.media));
  const out: Pictures = new Map(have);
  await Promise.all(
    [...want].filter((k) => !out.has(k)).map(async (k) => {
      if (k.startsWith("static:")) {
        // the repo's own files (same site): read as they are
        const img = new Image();
        img.src = k.slice(7);
        if (await img.decode().then(() => true).catch(() => false)) out.set(k, img);
        return;
      }
      // the film's files and uploads: fetched (through the site when R2 can't be reached) so the canvas stays readable
      if (!links[k]) return;
      const bmp = await fetchBlob(links[k]).then((b) => createImageBitmap(b)).catch(() => null);
      if (bmp) out.set(k, bmp);
    }),
  );
  return out;
}
