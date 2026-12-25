"use client";

import { useEffect } from "react";
import type { ShareEvent } from "@config/jawad/share-loop";
import Icon from "../Icon";

const send = (event: ShareEvent, slug: string) =>
  void fetch("/api/jawad/share-loop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event, slug }), keepalive: true }).catch(() => {});

/** «اصنع مثلها» under a shared work, for a visitor who has not signed in; it also counts the visit (once a tab) and the press. */
export default function Recreate({ slug, href, label }: { slug: string; href: string; label: string }) {
  useEffect(() => {
    const seen = `jw-share-seen:${slug}`;
    try {
      if (sessionStorage.getItem(seen)) return;
      sessionStorage.setItem(seen, "1");
    } catch {
      // storage blocked: counted each time it opens
    }
    send("view", slug);
  }, [slug]);
  // a plain link, not the router's: nothing is loaded ahead of the press
  return (
    <a href={href} className="jw-btn jw-btn-primary w-full !min-h-12 text-base" onClick={() => send("press", slug)}>
      <Icon name="sparkles" size={18} /> {label}
    </a>
  );
}
