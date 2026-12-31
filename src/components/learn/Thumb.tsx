import { thumbOf } from "@/lib/storage/public";
import { fmtDuration } from "@config/learn";

/** A 16:9 picture with its duration in the corner and the red line of what was watched. */
export default function Thumb({ src, n, duration, badge, percent = 0, big }: { src?: string | null; /** the episode's number, shown when it has no picture */ n?: number; duration?: number; badge?: string; percent?: number; big?: boolean }) {
  const small = thumbOf(src, big ? 960 : 480);
  const text = badge ?? (duration ? fmtDuration(duration) : "");
  return (
    <span className="yt-thumb">
      {/* eslint-disable-next-line @next/next/no-img-element -- already made small by /files/thumb */}
      {small ? <img src={small} alt="" loading="lazy" decoding="async" /> : (
        <span className="yt-blank" aria-hidden>
          <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
          {n ? <b>{n}</b> : null}
        </span>
      )}
      {text && <span className="yt-badge" dir={badge ? "rtl" : "ltr"}>{text}</span>}
      {percent > 0 && <span className="yt-seen" dir="ltr"><i style={{ width: `${Math.max(3, percent)}%` }} /></span>}
    </span>
  );
}
