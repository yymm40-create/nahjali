"use client";

// «الطالب الذكي» opens AS the conversation (the owner, 20 December 2026: «خلها من اول ماتدخله بطريقة المحادثة»), like
// «صانع المحتوى»: صادق's first question is on the page at once (written here, so it costs nothing), and the first
// press, message, voice note or file makes the material and carries on in the same place.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import RobotFace from "@/components/RobotFace";
import { newTalk } from "@config/jawad/student-talk";
import { useBranch } from "./branch";
import { post, type ProjectState } from "./client";
import StudentTalk, { type TalkStart } from "./StudentTalk";
import TalkComposer from "./TalkComposer";
import { ErrorLine } from "./ui";

type Mine = { id: string; title: string; level: string; stage: string; last_activity_at: string; expiresAt: string };

export default function StudentTalkStart({ projects, loginHref }: { projects: Mine[] | null; loginHref: string | null }) {
  const { assistant: A, base, face, branch } = useBranch();
  const opening = useMemo(() => newTalk().messages[0], []);
  const [state, setState] = useState<ProjectState | null>(null);
  const [start, setStart] = useState<TalkStart | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState(false);

  // arrived from JAWAD's home with what they typed: it waits in the box
  useEffect(() => {
    const idea = new URLSearchParams(window.location.search).get("idea")?.trim();
    if (!idea) return;
    window.history.replaceState(null, "", window.location.pathname);
    const t = setTimeout(() => setText((cur) => cur || idea.slice(0, 2000)), 0);
    return () => clearTimeout(t);
  }, []);

  const begin = async (first: TalkStart) => {
    if (busy) return;
    if (loginHref) {
      window.location.assign(loginHref);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ id: string }>("/api/jawad/student/projects", { title: "محادثة جديدة", level: "", audience: "", branch, talk: true });
      const res = await fetch(`/api/jawad/student/projects/${r.id}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "تعذّر فتح المحادثة.");
      window.history.replaceState(null, "", `${base}/${r.id}`);
      setStart(first);
      setState(json as ProjectState);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  if (state && start) return <StudentTalk initial={state} start={start} />;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-3xl flex-col px-3 py-4 sm:px-4">
      <header className="mb-3 flex items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-lg font-bold">
          <RobotFace id={face} size={34} /> {A}
        </h1>
        {!loginHref && projects && projects.length > 0 && (
          <button type="button" className="jw-btn !min-h-9 !px-3 !text-sm" aria-expanded={list} onClick={() => setList((v) => !v)}>
            🗂️ محادثاتي ({projects.length})
          </button>
        )}
      </header>

      {list && projects && (
        <ul className="jw-panel mb-4 max-h-72 divide-y divide-jw-line overflow-y-auto p-1">
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={`${base}/${p.id}`} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-jw-surface-3">
                <b className="truncate text-sm">{p.title || "مادة"}</b>
                <span className="shrink-0 text-xs text-jw-faint">{new Date(p.last_activity_at).toLocaleDateString("ar")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <ol className="flex-1 space-y-3" aria-live="polite">
        <li className="flex items-start justify-end gap-2">
          <div className="w-full max-w-[92%] space-y-2">
            <div className="rounded-2xl rounded-tl-md border border-jw-line bg-jw-surface px-4 py-2.5 whitespace-pre-wrap">{opening.text}</div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="اختر أو اكتب">
              {opening.options?.map((o) => (
                <button key={o.id} type="button" className="jw-btn !min-h-9 !rounded-full !px-4 !text-sm" disabled={busy} onClick={() => begin({ body: { pick: o.id } })}>
                  {o.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-jw-faint">تقدر تكتب، أو تسجّل بصوتك 🎤، أو ترفع ملفك وصورك 📎 من الحين. هالأسئلة كلها ببلاش.</p>
          </div>
          <span className="mt-1 shrink-0">
            <RobotFace id={face} size={30} />
          </span>
        </li>
        {busy && (
          <li className="flex items-center gap-2 text-sm text-jw-muted" role="status">
            <span className="jw-spinner" aria-hidden /> لحظة…
          </li>
        )}
      </ol>

      {loginHref && <p className="mt-3 text-center text-xs text-jw-muted">لتبدأ المحادثة سجّل دخولك أولًا، وترجع هنا مباشرة.</p>}
      <ErrorLine error={error} />
      <TalkComposer
        value={text}
        onChange={setText}
        onSend={() => text.trim() && begin({ body: { text: text.trim() } })}
        onFiles={(files) => begin({ files })}
        onError={setError}
        sending={busy}
        placeholder="اكتب وش تبي، أو سجّل بصوتك…"
        label={`رسالتك إلى ${A}`}
      />
    </div>
  );
}
