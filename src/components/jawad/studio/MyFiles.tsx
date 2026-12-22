"use client";

import { useCallback, useEffect, useState } from "react";
import type { RefKind } from "@config/jawad/types";
import Icon from "../Icon";
import { Preview } from "./RefAdder";
import type { UploadView } from "./types";

const KIND_AR: Record<RefKind, string> = { image: "صورة", video: "فيديو", audio: "صوت" };

interface Props {
  /** A slot that takes one kind only (a frame: images). */
  only?: RefKind;
  /** Why a kind can't be used here (null = it can). */
  why: (kind: RefKind) => string | null;
  onPick: (file: UploadView) => string | null;
  onDone: () => void;
}

/** «ملفاتي»: everything the person put up before, used again without sending it twice. Kept until they delete it. */
export default function MyFiles({ only, why, onPick, onDone }: Props) {
  const [items, setItems] = useState<UploadView[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [broken, setBroken] = useState<Set<string>>(() => new Set());

  const fetchPage = useCallback(
    async (before: string | null) => {
      try {
        const res = await fetch(`/api/jawad/uploads?mine=1${only ? `&kind=${only}` : ""}${before ? `&before=${encodeURIComponent(before)}` : ""}`, { cache: "no-store" });
        const body = (await res.json().catch(() => ({}))) as { uploads?: UploadView[]; next?: string | null; error?: string };
        if (!res.ok) throw new Error(body.error ?? "تعذّر تحميل ملفاتك.");
        setItems((cur) => (before ? [...cur, ...(body.uploads ?? []).filter((u) => !cur.some((c) => c.id === u.id))] : body.uploads ?? []));
        setNext(body.next ?? null);
      } catch (e) {
        setError(navigator.onLine ? (e as Error).message : "لا يوجد اتصال بالإنترنت.");
      } finally {
        setLoading(false);
      }
    },
    [only],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the answer arrives
    void fetchPage(null);
  }, [fetchPage]);

  async function remove(f: UploadView) {
    if (!confirm(`حذف «${f.fileName || KIND_AR[f.kind]}» من ملفاتك؟ أعمالك اللي طلعت منه تبقى كما هي.`)) return;
    setError("");
    const res = await fetch(`/api/jawad/uploads/${f.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return setError(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "تعذّر الحذف.");
    setItems((cur) => cur.filter((x) => x.id !== f.id));
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-jw-muted">كل ملف ترفعه يبقى هنا، وتستخدمه متى ما تبي بدون رفع جديد.</p>
      {error && <p className="text-xs text-jw-danger" role="alert">{error}</p>}
      {!loading && !error && !items.length ? (
        <p className="py-10 text-center text-sm text-jw-muted">ما رفعت ملفات بعد.</p>
      ) : (
        <ul className="grid max-h-[55dvh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4 lg:grid-cols-6">
          {items.map((f) => {
            const blocked = why(f.kind);
            const label = f.fileName || KIND_AR[f.kind];
            return (
              <li key={f.id} className="relative">
                <button
                  type="button"
                  disabled={Boolean(blocked)}
                  title={blocked ?? label}
                  aria-label={`${KIND_AR[f.kind]}: ${label}${blocked ? ` — ${blocked}` : ""}`}
                  onClick={() => {
                    const err = onPick(f);
                    if (err) setError(err);
                    else onDone();
                  }}
                  className="relative block aspect-square w-full overflow-hidden rounded-lg border border-jw-line bg-jw-bg-2 transition hover:border-jw-accent disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Preview url={broken.has(f.id) ? null : f.url} kind={f.kind} onBroken={() => setBroken((b) => new Set(b).add(f.id))} />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1 py-0.5 text-[11px] text-white" dir="auto">{label}</span>
                </button>
                <button type="button" aria-label={`احذف ${label}`} onClick={() => remove(f)} className="absolute end-1 top-1 grid size-7 place-items-center rounded-lg bg-black/70 text-white hover:bg-jw-danger">
                  <Icon name="trash" size={13} />
                </button>
              </li>
            );
          })}
          {loading && Array.from({ length: 6 }, (_, i) => <li key={`sk-${i}`} className="jw-skeleton aspect-square rounded-lg" />)}
        </ul>
      )}
      {next && !loading && (
        <div className="flex justify-center">
          <button type="button" className="jw-btn" onClick={() => { setLoading(true); setError(""); void fetchPage(next); }}>عرض المزيد</button>
        </div>
      )}
    </div>
  );
}
