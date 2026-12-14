"use client";

// «لامحدود · UNLIMITED» (config/jawad/unlimited.ts): a slim electric-cobalt bar over every page of JAWAD AI with one tap to the
// passes. Always on sale since 14 December 2026, so it has no count-down any more (the first offer's 72 hours had one).

import Riyal from "@/components/Riyal";
import Link from "next/link";

export default function UnlimitedBar({ href, from }: { href: string; from: number }) {
  return (
    <Link href={href} className="ul-bar" role="region" aria-label="لامحدود">
      <span className="ul-bar-glow" aria-hidden />
      <span className="ul-bar-tag" dir="ltr">⚡ UNLIMITED</span>
      <span className="ul-bar-txt">
        <b>لامحدود</b> فيديو وصور · ١٢ ساعة، يوم، ٣ أيام أو أسبوع · من <Riyal halalas={from * 100} size={14} className="ul-bar-p" />
      </span>
      <span className="ul-bar-go">اشترك ←</span>
    </Link>
  );
}
