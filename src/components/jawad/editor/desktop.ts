import { useEffect, useState } from "react";

// «حيدرة كت» on the desktop (desktop/ in the repository): files from the computer are not uploaded. The program
// keeps where each one is on the disk and serves it to the editor itself (haidara-media://), so a 10 GB video is on
// the timeline at once; only the timeline and what is asked of حيدرا ماكس go over the internet.

export interface DesktopBridge {
  platform: string;
  version: string;
  /** A file from the computer kept where it is: its id in the program, or null (not a file on the disk). */
  keepLocal: (file: File) => Promise<{ id: string; url: string } | null>;
  /** «⬇️ من رابط» (1.2.3 and later): a YouTube / TikTok… video downloaded on the computer (yt-dlp) and kept like its files. */
  fromLink?: (link: string, onProgress?: (m: LinkProgress) => void) => Promise<LinkFile | { error: string }>;
  /** (1.2.4 and later) free bytes on the computer's disk (the downloads folder's), or null */
  diskFree?: () => Promise<number | null>;
}

export interface LinkProgress {
  stage: "tools" | "download" | "merge";
  p?: number;
  note?: string;
}
export interface LinkFile {
  id: string;
  url: string;
  name: string;
  bytes: number;
}

/**
 * Can this place write into a file picked with «حفظ باسم»? Every browser that has the window can; the desktop program
 * only from 1.2.5 (before that it refused the permission, and its check read the site's address with a trailing «/»).
 */
export const desktopWritesPicked = () => {
  const d = desktop();
  if (!d) return true;
  const [a = 0, b = 0, c = 0] = (d.version || "0").split(".").map((n) => parseInt(n, 10) || 0);
  return a * 1e6 + b * 1e3 + c >= 1_002_005;
};

/** The program can download a video from a link (an older one cannot: it is told to update). */
export const desktopLinks = () => typeof desktop()?.fromLink === "function";

export const desktop = (): DesktopBridge | null => {
  if (typeof window === "undefined") return null;
  const d = (window as unknown as { haidaraDesktop?: DesktopBridge }).haidaraDesktop;
  return d && typeof d.keepLocal === "function" ? d : null;
};

/** The link the program serves a kept file at. */
export const LOCAL_SCHEME = "haidara-media";

/** True inside the desktop program (known after the first render, so the page and the server agree first). */
export function useDesktop() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setOn(!!desktop()), 0);
    return () => clearTimeout(t);
  }, []);
  return on;
}
