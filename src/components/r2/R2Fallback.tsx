"use client";

import { useEffect } from "react";
import { isR2Url, relayUrl } from "@/lib/r2-relay";

/**
 * A picture, video or sound of the site's files that cannot be reached on R2's domain (some networks block it) is
 * loaded again through the site's own domain — once; the same signed link, so nothing else changes.
 */
export default function R2Fallback() {
  useEffect(() => {
    const onError = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLImageElement || el instanceof HTMLMediaElement || el instanceof HTMLSourceElement)) return;
      const src = el.getAttribute("src");
      if (!isR2Url(src) || el.dataset.r2Relayed) return;
      el.dataset.r2Relayed = "1";
      el.setAttribute("src", relayUrl(src));
      if (el instanceof HTMLImageElement) el.removeAttribute("srcset");
      if (el instanceof HTMLSourceElement && el.parentElement instanceof HTMLMediaElement) el.parentElement.load();
      else if (el instanceof HTMLMediaElement) el.load();
    };
    window.addEventListener("error", onError, true);
    return () => window.removeEventListener("error", onError, true);
  }, []);
  return null;
}
