"use client";

import { useEffect, useRef, useState } from "react";
import { formatTime } from "@/lib/editor/model";
import { api, postJson } from "@/lib/fetch";
import Icon from "../Icon";
import { ASSET_DRAG } from "./Timeline";
import type { EditorAsset, ImportItem } from "./types";
import type { UploadItem } from "./useUploads";
import SfxLibrary from "./SfxLibrary";
import { desktop, desktopLinks, useDesktop } from "./desktop";
import { shortName } from "./media";
import { askShorts } from "./shorts-ask";

const KIND_ICON = { video: "video", audio: "music", image: "image" } as const;

/** The project's media: upload from the device, bring in the person's works, tap one to put it on the timeline. */
export default function Library({
  projectId,
  assets,
  thumbs,
  uploads,
  onPick,
  onLink,
  onDismiss,
  onAdd,
  onImported,
  onDelete,
  onRelinked,
  readOnly,
  onTemplates,
}: {
  projectId: string;
  assets: EditorAsset[];
  thumbs: Record<string, string | null>;
  uploads: UploadItem[];
  onPick: (files: FileList) => void;
  /** «⬇️ من رابط»: a video downloaded by the desktop program from a YouTube / TikTok… link */
  onLink?: (link: string) => void;
  onDismiss: (key: string) => void;
  onAdd: (a: EditorAsset) => void;
  onImported: (a: EditorAsset[]) => void;
  onDelete: (a: EditorAsset) => void;
  /** a file of the computer found again at its new place (same project file, new link) */
  onRelinked?: (a: EditorAsset) => void;
  readOnly: boolean;
  /** «🎬 قوالب الموشن» (Remotion): opens the templates window */
  onTemplates?: () => void;
}) {
  const [tab, setTab] = useState<"files" | "works" | "sfx">("files");
  const onDesktop = useDesktop();
  const input = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState("");
  // «ابحث في مقاطعك»: words said in the files (opens «ابحث في الكلام» with the results)
  const [said, setSaid] = useState("");
  const missing = useMissingLocal(assets);
  const folder = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [relink, setRelink] = useState<{ busy: boolean; note: string | null }>({ busy: false, note: null });

  // «اربط الملفات من جديد»: the files that moved, found by name (and size) in the folder or files picked, kept again
  const relinkFrom = async (list: FileList | null) => {
    const d = desktop();
    if (!list?.length || !d) return;
    const lost = assets.filter((a) => missing.has(a.id));
    const picked = Array.from(list);
    setRelink({ busy: true, note: null });
    let back = 0;
    let failed = "";
    for (const a of lost) {
      const same = picked.filter((f) => shortName(f.name) === a.name);
      const f = same.find((x) => a.bytes > 0 && x.size === a.bytes) ?? (same.length === 1 ? same[0] : null);
      if (!f) continue;
      try {
        const kept = await d.keepLocal(f);
        if (!kept) continue;
        const r = await postJson<{ asset: EditorAsset }>(`/api/jawad/editor/projects/${projectId}`, { action: "relink_local", id: a.id, localId: kept.id });
        onRelinked?.(r.asset);
        back++;
      } catch (e) {
        failed = e instanceof Error ? e.message : "تعذّر.";
      }
    }
    const left = lost.length - back;
    setRelink({
      busy: false,
      note: failed || (back ? `رجّعت ${back} ${back === 1 ? "ملف" : "ملفات"}${left ? `، وباقي ${left} ما لقيتها في اللي اخترته` : " ✅"}.` : "ما لقيت ولا ملف بنفس الاسم في اللي اخترته. اختر المجلد اللي نقلت له المقاطع."),
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-jw-line p-2">
        <div className="jw-seg flex-1" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "files"} onClick={() => setTab("files")}>
            ملفات المشروع
          </button>
          <button type="button" role="tab" aria-selected={tab === "works"} onClick={() => setTab("works")}>
            من أعمالي
          </button>
          <button type="button" role="tab" aria-selected={tab === "sfx"} onClick={() => setTab("sfx")}>
            🔊 مؤثرات
          </button>
          {onTemplates && !readOnly && (
            <button type="button" onClick={onTemplates} title="موشن جرافكس يتعدّل: هوك، بطاقات عروض، كابشن ذهبي، عدّاد…">
              🎬 قوالب الموشن
            </button>
          )}
        </div>
      </div>

      {tab === "files" ? (
        <div className="jw-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-2">
          {assets.some((a) => a.kind !== "image") && (
            <form
              className="flex gap-1.5"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                if (said.trim()) askShorts({ tab: "search", query: said.trim() });
              }}
            >
              <input className="jw-input min-w-0 flex-1 text-xs" dir="auto" value={said} onChange={(e) => setSaid(e.target.value)} placeholder="ابحث في كلام مقاطعك…" aria-label="ابحث في كلام مقاطعك" />
              <button type="submit" className="jw-btn shrink-0 text-xs" disabled={!said.trim()} title="كل مكان انقالت فيه هالكلمات في ملفاتك المكتوب كلامها (مجاني)">
                <Icon name="search" size={14} /> ابحث
              </button>
            </form>
          )}
          {!readOnly && (
            <>
              <input
                ref={input}
                type="file"
                multiple
                accept="video/mp4,video/quicktime,video/webm,audio/*,audio/wav,audio/x-wav,image/png,image/jpeg,image/webp,.mov,.m4a,.flac,.ogg,.aac,.wav,.mp3"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) onPick(e.target.files);
                  e.target.value = "";
                }}
              />
              <button type="button" className="jw-btn jw-btn-primary w-full" onClick={() => input.current?.click()}>
                <Icon name={onDesktop ? "plus" : "upload"} size={16} /> {onDesktop ? "أضف من جهازك" : "ارفع من جهازك"}
              </button>
              <p className="text-center text-[11px] text-jw-faint">
                {onDesktop ? "فيديو أو صوت أو صور، أو اسحبها من الفايندر. تبقى في جهازك بدون رفع، وتنزل في التايملاين على طول." : "فيديو أو صوت أو صور، أكثر من ملف مرة وحدة. كل ملف ينزل في التايملاين بعد رفعه."}
              </p>
              {onDesktop && onLink && (
                desktopLinks() ? (
                  <form
                    className="flex gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const l = link.trim();
                      if (!/^https?:\/\/\S+$/i.test(l)) return;
                      onLink(l);
                      setLink("");
                    }}
                  >
                    <input className="jw-input min-w-0 flex-1 text-xs" dir="ltr" value={link} onChange={(e) => setLink(e.target.value)} placeholder="رابط يوتيوب أو تيك توك…" aria-label="رابط الفيديو" />
                    <button type="submit" className="jw-btn shrink-0 text-xs" disabled={!/^https?:\/\/\S+$/i.test(link.trim())} title="ينزل الفيديو في جهازك (مجلد التنزيلات ← الجواد AI) ويدخل المكتبة">
                      ⬇️ نزّل
                    </button>
                  </form>
                ) : (
                  <p className="text-center text-[11px] text-jw-faint">⬇️ التنزيل من رابط يوتيوب يحتاج آخر نسخة من برنامج «الجواد AI».</p>
                )
              )}
            </>
          )}

          {onDesktop && !readOnly && missing.size > 0 && (
            <div className="space-y-2 rounded-lg border border-jw-danger/50 bg-jw-danger/10 p-2.5 text-xs">
              <p className="font-semibold">
                ما لقيت {missing.size === 1 ? "ملف واحد" : `${missing.size} ملفات`} في مكانها على جهازك (انتقل مجلدها أو تغيّر اسمه).
              </p>
              <p className="text-jw-muted">اختر المجلد اللي صارت فيه، وأرجعها كلها لمكانها في التايملاين.</p>
              <input
                ref={folder}
                type="file"
                className="hidden"
                {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
                onChange={(e) => {
                  void relinkFrom(e.target.files);
                  e.target.value = "";
                }}
              />
              <input
                ref={files}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  void relinkFrom(e.target.files);
                  e.target.value = "";
                }}
              />
              <button type="button" className="jw-btn jw-btn-primary w-full" disabled={relink.busy} onClick={() => folder.current?.click()}>
                {relink.busy ? <span className="jw-spinner" /> : "📁"} اربط الملفات من جديد
              </button>
              <button type="button" className="jw-btn w-full" disabled={relink.busy} onClick={() => files.current?.click()}>
                أو اختر الملفات نفسها
              </button>
            </div>
          )}
          {relink.note && <p className="rounded-lg border border-jw-line bg-jw-surface-2 p-2 text-xs">{relink.note}</p>}

          {uploads.map((u) => (
            <div key={u.key} className={`rounded-lg border p-2 text-xs ${u.error ? "border-jw-danger/50 bg-jw-danger/10" : "border-jw-line bg-jw-surface-2"}`}>
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate" dir="auto">{u.name}</span>
                {(u.error || u.note) && (
                  <button type="button" className="text-jw-muted hover:text-jw-ink" onClick={() => onDismiss(u.key)} aria-label="إخفاء">
                    <Icon name="x" size={14} />
                  </button>
                )}
              </div>
              {u.error ? (
                <p className="mt-1 text-jw-danger">{u.error}</p>
              ) : u.note ? (
                <p className="mt-1 text-jw-warn">{u.note}</p>
              ) : (
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-jw-surface-3">
                  <div className="h-full bg-jw-accent transition-[width]" style={{ width: `${Math.max(4, u.progress * 100)}%` }} />
                </div>
              )}
            </div>
          ))}

          {assets.length ? (
            <ul className="grid grid-cols-3 gap-2 lg:grid-cols-2">
              {assets.map((a) => (
                <li key={a.id} className="group relative">
                  <button
                    type="button"
                    disabled={readOnly || a.status !== "ready"}
                    className="block w-full overflow-hidden rounded-lg border border-jw-line bg-jw-surface-2 text-start transition hover:border-jw-accent disabled:opacity-50"
                    onClick={() => onAdd(a)}
                    draggable={!readOnly && a.status === "ready"}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(ASSET_DRAG, a.id);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    title="أضفه للتايملاين عند مؤشر الوقت، أو اسحبه للمكان اللي تبيه"
                  >
                    <span className="relative block aspect-video bg-black/40">
                      {thumbs[a.id] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={thumbs[a.id]!} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="grid h-full place-items-center text-jw-faint">
                          <Icon name={KIND_ICON[a.kind]} size={22} />
                        </span>
                      )}
                      {a.durationMs != null && <span className="absolute bottom-0.5 left-0.5 rounded bg-black/70 px-1 text-[10px] text-white" dir="ltr">{formatTime(a.durationMs, false)}</span>}
                      {missing.has(a.id) ? <span className="absolute inset-0 grid place-items-center bg-black/60 px-1 text-center text-[10px] text-jw-danger">انتقل مكانه</span> : a.status === "pending" ? <span className="absolute inset-0 grid place-items-center bg-black/60 text-[10px] text-white">⏳ يتجهّز…</span> : a.status !== "ready" && <span className="absolute inset-0 grid place-items-center bg-black/60 text-[10px] text-jw-danger">انحذف</span>}
                      {!readOnly && a.status === "ready" && (
                        <span className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-jw-accent text-jw-on-accent opacity-90">
                          <Icon name="plus" size={12} strokeWidth={2.5} />
                        </span>
                      )}
                    </span>
                    <span className="block truncate px-1.5 py-1 text-[11px]" dir="auto">{a.name || "ملف"}</span>
                  </button>
                  {!readOnly && (
                    <button
                      type="button"
                      className="absolute left-1 top-1 hidden h-5 w-5 place-items-center rounded-full bg-black/70 text-white group-hover:grid"
                      onClick={() => onDelete(a)}
                      aria-label="احذف من المكتبة"
                      title="احذف من المكتبة"
                    >
                      <Icon name="trash" size={11} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            !uploads.length && <p className="py-6 text-center text-xs text-jw-faint">ما فيه ملفات بعد.</p>
          )}
        </div>
      ) : (
        tab === "works" ? <Works projectId={projectId} onImported={onImported} readOnly={readOnly} /> : <SfxLibrary projectId={projectId} onImported={onImported} readOnly={readOnly} />
      )}
    </div>
  );
}

/**
 * The project's files kept on this computer that the desktop program no longer finds (moved, renamed or deleted):
 * asked once per link (a refused first byte), so they can be pointed at their new place.
 */
function useMissingLocal(assets: EditorAsset[]) {
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const key = assets
    .filter((a) => a.url?.startsWith("haidara-media:"))
    .map((a) => `${a.id}=${a.url}`)
    .join(",");
  useEffect(() => {
    let live = true;
    const list = key ? key.split(",").map((x) => x.split("=") as [string, string]) : [];
    Promise.all(
      list.map(([id, url]) =>
        fetch(url, { headers: { Range: "bytes=0-0" } })
          .then((r) => {
            void r.body?.cancel().catch(() => undefined);
            return r.status === 404 ? id : null;
          })
          .catch(() => null),
      ),
    ).then((ids) => live && setMissing(new Set(ids.filter((x): x is string => !!x))));
    return () => {
      live = false;
    };
  }, [key]);
  return missing;
}

/** The person's works from JAWAD AI and the film maker, to bring in (the files stay where they are). */
function Works({ projectId, onImported, readOnly }: { projectId: string; onImported: (a: EditorAsset[]) => void; readOnly: boolean }) {
  const [items, setItems] = useState<ImportItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api<{ items: ImportItem[] }>("/api/jawad/editor/importables")
      .then((r) => live && setItems(r.items))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, []);

  const bring = async () => {
    if (!items) return;
    setBusy(true);
    setError(null);
    try {
      const chosen = picked.map((k) => items.find((i) => `${i.source}:${i.id}` === k)!).filter(Boolean);
      const r = await postJson<{ assets: EditorAsset[] }>(`/api/jawad/editor/projects/${projectId}`, {
        action: "import",
        items: chosen.map((i) => ({ source: i.source, id: i.id, durationMs: i.durationMs, width: i.width, height: i.height, name: i.name })),
      });
      setPicked([]);
      onImported(r.assets);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر.");
    } finally {
      setBusy(false);
    }
  };

  if (error && !items) return <p className="p-3 text-xs text-jw-danger">{error}</p>;
  if (!items) return <div className="grid flex-1 place-items-center"><span className="jw-spinner" /></div>;
  if (!items.length) return <p className="p-4 text-center text-xs text-jw-faint">ما عندك أعمال بعد في «الجواد الذكي!» أو صانع الفيلم.</p>;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul className="jw-scroll grid min-h-0 flex-1 grid-cols-3 content-start gap-2 overflow-y-auto p-2 lg:grid-cols-2">
        {items.map((i) => {
          const k = `${i.source}:${i.id}`;
          const on = picked.includes(k);
          return (
            <li key={k}>
              <button
                type="button"
                disabled={readOnly}
                aria-pressed={on}
                onClick={() => setPicked((p) => (on ? p.filter((x) => x !== k) : [...p, k]))}
                className={`block w-full overflow-hidden rounded-lg border text-start ${on ? "border-jw-accent ring-2 ring-jw-accent" : "border-jw-line"}`}
              >
                <span className="relative block aspect-video bg-black/40">
                  {i.url && i.kind === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={i.url} alt="" className="h-full w-full object-cover" />
                  ) : i.url && i.kind === "video" ? (
                    <video src={`${i.url}#t=0.5`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                  ) : (
                    <span className="grid h-full place-items-center text-jw-faint">
                      <Icon name={KIND_ICON[i.kind]} size={22} />
                    </span>
                  )}
                  {on && (
                    <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-jw-accent text-jw-on-accent">
                      <Icon name="check" size={12} strokeWidth={2.5} />
                    </span>
                  )}
                </span>
                <span className="block truncate px-1.5 py-1 text-[11px]">{i.source === "film" ? "🎬 " : ""}{i.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-jw-line p-2">
        {error && <p className="mb-1 text-xs text-jw-danger">{error}</p>}
        <button type="button" className="jw-btn jw-btn-primary w-full" disabled={!picked.length || busy || readOnly} onClick={bring}>
          {busy ? <span className="jw-spinner" /> : <Icon name="plus" size={16} />} أضف {picked.length ? `(${picked.length})` : ""} للمكتبة
        </button>
      </div>
    </div>
  );
}
