"use client";

// «مسابقة الفيلم السينمائي» in the browser: the person's videos with «أضف إلى المنصة», the owner's judges list, and
// the places picker on the entries page.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/fetch";

export interface Vid {
  id: string;
  projectTitle: string;
  title: string;
  url: string | null;
  entered: boolean;
  link?: string;
  place?: number | null;
}

const PLACE = ["", "🥇 الأول", "🥈 الثاني", "🥉 الثالث"];

export function VideoCard({ v, children }: { v: Vid; children?: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-jw-line bg-jw-surface">
      {v.url ? <video src={v.url} controls preload="metadata" playsInline className="aspect-video w-full bg-black" /> : <div className="aspect-video w-full bg-black/40" />}
      <div className="space-y-2 p-3">
        <p className="m-0 text-sm font-bold">{v.projectTitle || "مشهد"}</p>
        <p className="m-0 text-xs text-jw-muted">{v.title}</p>
        {children}
      </div>
    </div>
  );
}

/** Where the work was posted, beside an entry. */
export function PostLink({ url }: { url?: string }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-sm font-bold underline">
      🔗 رابط النشر: <span dir="ltr">{url.replace(/^https:\/\/(www\.)?/, "")}</span>
    </a>
  );
}

/**
 * The person's own videos, each with «أضف إلى المنصة» (or «✓ مضاف · اسحبه»). `askLink`: the contest asks where the work was posted;
 * `canAdd` false: nothing can enter now (the page says why above).
 */
export function MyVideos({ videos, askLink = false, canAdd = true }: { videos: Vid[]; askLink?: boolean; canAdd?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ id: string; t: string } | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const toggle = async (v: Vid) => {
    setBusy(v.id);
    setErr(null);
    try {
      await postJson("/api/contest", { action: v.entered ? "remove" : "add", assetId: v.id, ...(askLink && !v.entered ? { link: links[v.id] ?? "" } : {}) });
      router.refresh();
    } catch (e) {
      setErr({ id: v.id, t: e instanceof Error ? e.message : "تعذّر الحفظ." });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="space-y-3">
      <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {videos.map((v) => (
          <li key={v.id}>
            <VideoCard v={v}>
              {v.entered && <PostLink url={v.link} />}
              {askLink && !v.entered && canAdd && (
                <label className="block space-y-1 text-xs font-bold">رابط العمل بعد ما نشرته
                  <input className="jw-input w-full" dir="ltr" inputMode="url" placeholder="https://www.instagram.com/reel/…" value={links[v.id] ?? ""} onChange={(e) => setLinks((x) => ({ ...x, [v.id]: e.target.value }))} />
                </label>
              )}
              {err?.id === v.id && <p role="alert" className="m-0 text-sm font-bold text-red-500">{err.t}</p>}
              <button type="button" className={`jw-btn w-full !min-h-11 ${v.entered ? "" : "jw-btn-primary"}`} disabled={busy === v.id || (!v.entered && !canAdd)} onClick={() => void toggle(v)}>
                {busy === v.id ? "…" : v.entered ? "✓ مضاف للمنصة · اسحبه" : "➕ أضف إلى المنصة"}
              </button>
            </VideoCard>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The owner's judges: who else may open the judging pages. */
export function Judges({ emails }: { emails: string[] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [err, setErr] = useState("");
  const send = async (action: "judge_add" | "judge_remove", e: string) => {
    setErr("");
    try {
      await postJson("/api/contest", { action, email: e });
      setEmail("");
      router.refresh();
    } catch (x) {
      setErr(x instanceof Error ? x.message : "تعذّر الحفظ.");
    }
  };
  return (
    <div className="space-y-2 rounded-2xl border border-jw-line p-3">
      <p className="m-0 font-bold">👥 اللجنة (يشوفون صفحات التحكيم ويختارون المراكز)</p>
      <div className="flex gap-2">
        <input className="jw-input flex-1" dir="ltr" placeholder="email@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button type="button" className="jw-btn jw-btn-primary" disabled={!email.trim()} onClick={() => void send("judge_add", email)}>
          أضف
        </button>
      </div>
      {err && <p className="m-0 text-sm text-red-500">{err}</p>}
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {emails.map((e) => (
          <li key={e} className="jw-chip flex items-center gap-2" dir="ltr">
            {e}
            <button type="button" aria-label="شيله" onClick={() => void send("judge_remove", e)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The places picker under an entered video: 1st, 2nd, 3rd (pressing the one it holds clears it). */
export function PlacePicker({ v }: { v: Vid }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const pick = async (place: number) => {
    setBusy(true);
    try {
      await postJson("/api/contest", { action: "place", place, assetId: v.place === place ? "" : v.id });
      router.refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid grid-cols-3 gap-1">
      {[1, 2, 3].map((p) => (
        <button key={p} type="button" disabled={busy} className={`jw-btn !min-h-9 !px-1 text-xs ${v.place === p ? "jw-btn-primary" : ""}`} onClick={() => void pick(p)}>
          {PLACE[p]}
        </button>
      ))}
    </div>
  );
}
