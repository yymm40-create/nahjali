"use client";

import { useRef, useState } from "react";
import { FILM_LIMITS } from "@config/film";
import { STYLE_REF_ROLES, styleRefRole, type StyleRefRole } from "@config/film-style-refs";
import { api, postJson } from "@/lib/fetch";
import { putSigned } from "@/lib/r2-relay";

export interface StyleRef { id: string; role: StyleRefRole; name: string; url: string }

/**
 * «🎨 مراجع الستايل» of a work, on the film's director page and in the anime studio: the pictures the generator takes the
 * look from (config/film-style-refs.ts). They go first with every generation of the work, by themselves.
 */
export default function StyleRefs({ projectId, refs, busy = false, onDone }: { projectId: string; refs: StyleRef[]; busy?: boolean; onDone: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const role = useRef<StyleRefRole>("frame");
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const base = `/api/film/projects/${projectId}`;

  const run = async (label: string, work: () => Promise<void>) => {
    setError("");
    setWorking(label);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
      onDone();
    }
  };
  const upload = (files: File[]) =>
    run("نرفع…", async () => {
      for (const f of files) {
        if (!FILM_LIMITS.uploadMimes.includes(f.type) || f.size > FILM_LIMITS.maxUploadBytes) throw new Error(`«${f.name}»: لازم صورة JPG أو PNG أو WEBP أقل من ٢٠ ميجا.`);
        const { path, token } = await postJson<{ path: string; token: string }>(`${base}/uploads`, { mime: f.type, bytes: f.size, style: role.current });
        const put = await putSigned(token, f, f.type);
        if (!put?.ok) throw new Error("تعذّر رفع الصورة. جرّب مرة ثانية.");
        await postJson(`${base}/uploads/confirm`, { path, fileName: f.name, style: role.current });
      }
    });

  const off = busy || Boolean(working);
  return (
    <details className="rounded-2xl border border-line bg-surface p-3" open={refs.length > 0}>
      <summary className="cursor-pointer text-sm font-extrabold">🎨 مراجع الستايل {refs.length ? `(${refs.length.toLocaleString("ar-u-nu-arab")})` : "(اختياري)"}</summary>
      <div className="mt-2 space-y-2">
        <p className="text-xs font-bold leading-6 text-muted">المولّد ياخذ الستايل من هالصور بس، وتروح أول الصور مع كل توليد في هذا العمل. أقوى شي فريمات حقيقية من شغلك السابق.</p>
        {refs.length > 0 && (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {refs.map((r) => (
              <li key={r.id} className="relative overflow-hidden rounded-xl border border-line">
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                <img src={r.url} alt={r.name} className="aspect-square w-full object-cover" />
                <span className="absolute inset-x-1 bottom-1 truncate rounded-full bg-page/90 px-1 text-center text-[11px] font-black">{styleRefRole(r.role)?.icon} {styleRefRole(r.role)?.ar}</span>
                <button type="button" disabled={off} aria-label={`شيل ${r.name}`} className="absolute end-1 top-1 grid size-7 place-items-center rounded-full bg-page/90 text-xs" onClick={() => void run("نشيلها…", async () => void (await api(`${base}/assets/${r.id}`, { method: "DELETE" })))}>✕</button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-2 sm:grid-cols-3">
          {STYLE_REF_ROLES.map((r) => {
            const full = refs.filter((x) => x.role === r.id).length >= r.max;
            return (
              <button key={r.id} type="button" disabled={off || full} className="btn btn-ghost h-auto min-h-10 flex-col px-2 py-2 text-xs" onClick={() => { role.current = r.id; if (file.current) { file.current.multiple = r.max > 1; file.current.click(); } }}>
                <span>{full ? "✓" : "＋"} {r.icon} {r.ar}</span>
                <span className="whitespace-normal text-[11px] font-bold text-muted">{r.hint}</span>
              </button>
            );
          })}
        </div>
        <input ref={file} type="file" accept={FILM_LIMITS.uploadMimes.join(",")} className="sr-only" tabIndex={-1} aria-label="صورة مرجع الستايل" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void upload(f); }} />
        {working && <p className="text-xs font-bold" role="status">{working}</p>}
        {error && <p className="error-box">{error}</p>}
      </div>
    </details>
  );
}
