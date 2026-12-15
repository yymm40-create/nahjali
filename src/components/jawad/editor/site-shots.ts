"use client";

// «خطوات موقعنا»: pictures of JAWAD AI's own pages taken HERE, in the person's own account (their app or browser, signed
// in): each page opens in a hidden frame of this same site, settles, and is drawn to a JPEG. No server, no other account.

import { domToJpeg } from "modern-screenshot";

const SETTLE_MS = 4500;
const LOAD_MAX_MS = 20000;

/** One page of this site as a picture (portrait phone-wide 430×932 by default, drawn at 2×). Null when it can't be taken. */
export async function shootPage(path: string, o: { w?: number; h?: number; signal?: AbortSignal } = {}): Promise<Blob | null> {
  if (!path.startsWith("/")) return null;
  const w = o.w ?? 430, h = o.h ?? 932;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:-${w + 50}px;top:0;width:${w}px;height:${h}px;border:0;opacity:0;pointer-events:none;`;
  frame.src = path;
  document.body.appendChild(frame);
  try {
    await new Promise<void>((ok, bad) => {
      const t = setTimeout(() => bad(new Error("timeout")), LOAD_MAX_MS);
      frame.onload = () => (clearTimeout(t), ok());
      o.signal?.addEventListener("abort", () => (clearTimeout(t), bad(new DOMException("cancelled", "AbortError"))));
    });
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    const doc = frame.contentDocument;
    if (!doc?.body || !doc.location.pathname.startsWith(path.split("?")[0])) return null; // sent to sign-in or elsewhere
    // the page as it is to use: no announcement windows, banners of offers or toasts over it
    for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"], [role="alertdialog"], [role="status"], [aria-live]'))) el.style.display = "none";
    const url = await domToJpeg(doc.documentElement, { width: w, height: h, scale: 2, quality: 0.88, backgroundColor: getComputedStyle(doc.body).backgroundColor || "#05070f" });
    const blob = await (await fetch(url)).blob();
    return blob.size > 8000 ? blob : null;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    return null;
  } finally {
    frame.remove();
  }
}
