"use client";

// «الطالب الذكي» for someone who has not signed in: the conversation itself, open at once (config/jawad/student-guest.ts).
// The server answers, counts and keeps it (lib/jawad/student/guest.ts); signing in is asked inside the chat, under the
// message that needs it, and comes back to this same conversation.

import { useEffect, useRef, useState } from "react";
import LoginButton from "@/app/login/LoginButton";
import RobotFace from "@/components/RobotFace";
import { putWithProgress } from "@/components/jawad/studio/upload";
import { outsideLink, useInApp } from "@/lib/in-app";
import { GUEST, leftLine, loginLine, mayGoOn, pagesWord, type GuestLogin, type GuestView } from "@config/jawad/student-guest";
import type { TalkMsg } from "@config/jawad/student-talk";
import { useBranch } from "./branch";
import { newKey, post, useIdea } from "./client";
import { phonePhoto } from "./photo";
import TalkComposer from "./TalkComposer";
import { CheckCard, DrawingView, rich, TalkOptions, Verdict } from "./TalkParts";
import { ErrorLine } from "./ui";

type Answer = GuestView & { upload?: { fileId: string; signedUrl: string }; go?: string };

const isMedia = (f: File) => /^(video|audio)\//.test(f.type) || /\.(mp4|mov|webm|mkv|mp3|m4a|wav|ogg|aac|flac)$/i.test(f.name);
const LOGIN = `/jawad-ai/login?next=${encodeURIComponent(GUEST.resume)}`;

export default function GuestTalk({ initial }: { initial: GuestView }) {
  const { assistant: A, face } = useBranch();
  const [view, setView] = useState(initial);
  const [text, setText] = useState("");
  /** the message on its way, shown at once */
  const [mine, setMine] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<{ name: string; progress: number; error?: string }[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const askRef = useRef<HTMLLIElement>(null);
  useIdea(setText);

  const act = async (body: Record<string, unknown>) => {
    const r = await post<Answer>(GUEST.api, body);
    // signed in meanwhile in another tab: the conversation is on its way to the account
    if (r.go) {
      window.location.assign(r.go);
      return null;
    }
    setView(r);
    return r;
  };

  // a message whose answer never arrived (the connection dropped) is sent again with its own key, so it counts once
  const tried = useRef<{ what: string; key: string } | null>(null);
  const say = async (body: { text?: string; pick?: string }) => {
    if (busy) return;
    const what = JSON.stringify(body);
    if (tried.current?.what !== what) tried.current = { what, key: newKey() };
    setError(null);
    setBusy(true);
    if (body.text) {
      setMine(body.text);
      setText("");
    }
    try {
      await act({ action: "say", key: tried.current.key, ...body });
      tried.current = null;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      if (body.text) setText((cur) => cur || body.text!);
    } finally {
      setMine(null);
      setBusy(false);
    }
  };

  const upload = async (list: File[]) => {
    if (!list.length || busy) return;
    setBusy(true);
    setError(null);
    setUploads(list.map((f) => ({ name: f.name, progress: 0 })));
    const set = (i: number, x: { progress?: number; error?: string }) => setUploads((u) => u.map((y, k) => (k === i ? { ...y, ...x } : y)));
    // one after another: each one that arrives is part of the same question («وصلتني صفحتين»)
    for (const [i, original] of list.entries()) {
      try {
        if (isMedia(original)) {
          await act({ action: "media" });
          set(i, { progress: 1 });
          continue;
        }
        const f = await phonePhoto(original);
        const mime = f.type || (f.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "");
        const r = await act({ action: "file", name: f.name, mime, bytes: f.size });
        if (!r?.upload) return;
        await putWithProgress(r.upload.signedUrl, f, mime, (p) => set(i, { progress: p }));
        await act({ action: "file_ok", fileId: r.upload.fileId });
        set(i, { progress: 1 });
      } catch (e) {
        set(i, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    setBusy(false);
    setUploads((u) => u.filter((x) => x.error));
  };

  const { messages, login } = view;
  const last = messages[messages.length - 1];
  const asked = [...messages].reverse().find((m) => m.role === "user")?.id;
  const opened = useRef(true);
  useEffect(() => {
    // the page opens on its first message; a conversation come back to opens on its end
    const first = opened.current;
    opened.current = false;
    if (first && messages.length === 1 && !login) return;
    // an answer, or why signing in is asked, is read from its beginning, with their message above it
    const ask = !mine && (!first || login) ? askRef.current : null;
    (ask ?? endRef.current)?.scrollIntoView({ behavior: first ? "instant" : "smooth", block: ask ? "start" : "end" });
  }, [messages, mine, login]);

  const bubble = (t: string) => (t.length > 700 ? `${t.slice(0, 500)}…` : t);

  return (
    <div className="mx-auto flex max-w-3xl flex-col px-3 py-4 sm:px-4">
      <header className="mb-3 flex items-center gap-2 text-lg font-bold">
        <RobotFace id={face} size={34} /> {A}
      </header>

      <ol className="space-y-3" aria-live="polite">
        {messages.map((m) =>
          m.role === "user" ? (
            <Mine key={m.id} text={bubble(m.text)} at={m.id === asked && !login ? askRef : undefined} />
          ) : (
            <Sadiq key={m.id} face={face}>
              <Said m={m} />
              {m.options && m.options.length > 0 && m === last && !login && !mine && <TalkOptions options={m.options} disabled={busy} onPick={(id) => void say({ pick: id })} />}
              {messages.length === 1 && !login && <p className="text-xs text-jw-faint">اكتب، أو سجّل بصوتك 🎤، أو صوّر صفحتك وارفعها 📎.</p>}
            </Sadiq>
          ),
        )}
        {login?.text && <Mine text={bubble(login.text)} at={askRef} />}
        {mine && <Mine text={bubble(mine)} />}
        {busy && !uploads.length ? (
          <Sadiq face={face}>
            <div className="flex w-fit items-center gap-2 rounded-2xl rounded-tl-md border border-jw-line bg-jw-surface px-4 py-2.5 text-sm text-jw-muted" role="status">
              <span className="jw-spinner" aria-hidden /> {A} يكتب…
            </div>
          </Sadiq>
        ) : (
          login && (
            <Sadiq face={face} at={login.text ? undefined : askRef}>
              <LoginCard login={login} handoff={view.handoff} onGoOn={() => void act({ action: "on" }).catch((e) => setError(String(e?.message ?? e)))} />
            </Sadiq>
          )
        )}
      </ol>

      {view.files.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs" aria-label="الملفات اللي وصلت">
          <span className="text-jw-muted">وصلني:</span>
          {view.files.map((x) => (
            <span key={x.id} className="jw-chip !px-2.5 !py-0.5">
              {x.kind === "pdf" ? "📄" : "🖼️"} <bdi>{x.name}</bdi>
              {x.kind === "pdf" ? ` · ${pagesWord(x.pages)}` : ""}
              {x.ready ? " ✓" : " · بعد تسجيل الدخول"}
            </span>
          ))}
        </div>
      )}
      {uploads.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {uploads.map((u, i) => (
            <li key={i} className={u.error ? "text-red-600" : "text-jw-muted"}>
              {u.error ? `✗ ${u.name}: ${u.error}` : `⬆️ ${u.name} ${Math.round(u.progress * 100)}٪`}
            </li>
          ))}
        </ul>
      )}
      <ErrorLine error={error} />
      {/* (the message box stays over the bottom of the screen) */}
      <div ref={endRef} className="scroll-mb-36" />

      <TalkComposer
        value={text}
        onChange={setText}
        onSend={() => text.trim() && void say({ text: text.trim() })}
        onFiles={(f) => void upload(f)}
        onError={setError}
        sending={busy}
        voiceApi={`${GUEST.api}/voice`}
        placeholder={messages.length === 1 ? "اكتب وش تبي…" : `اسأل ${A}…`}
        label={`رسالتك إلى ${A}`}
        hint={login && !mayGoOn(login) ? "رسالتك محفوظة. سجّل دخولك وأرد عليك." : leftLine(view.left)}
      />
    </div>
  );
}

const Mine = ({ text, at }: { text: string; at?: React.Ref<HTMLLIElement> }) => (
  <li ref={at} className="flex scroll-mt-36 justify-start">
    <div className="max-w-[85%] rounded-2xl rounded-tr-md bg-violet-600 px-4 py-2.5 break-words whitespace-pre-wrap text-white" dir="auto">
      {text}
    </div>
  </li>
);

const Sadiq = ({ face, at, children }: { face: string; at?: React.Ref<HTMLLIElement>; children: React.ReactNode }) => (
  <li ref={at} className="flex scroll-mt-36 items-start justify-end gap-2">
    <div className="w-full max-w-[92%] min-w-0 space-y-2">{children}</div>
    <span className="mt-1 shrink-0">
      <RobotFace id={face} size={30} />
    </span>
  </li>
);

const BUBBLE = "rounded-2xl rounded-tl-md border border-jw-line bg-jw-surface px-4 py-2.5 break-words whitespace-pre-wrap";

function Said({ m }: { m: TalkMsg }) {
  return (
    <>
      <div className={BUBBLE}>
        {m.verdict && (
          <span className="block">
            <Verdict v={m.verdict} />
          </span>
        )}
        <span className="block" dir="auto">
          {rich(m.text)}
        </span>
      </div>
      {m.drawing && <DrawingView d={m.drawing} />}
      {m.check && <CheckCard c={m.check} />}
    </>
  );
}

/**
 * Signing in, asked inside the conversation. In an app's own browser (Instagram, TikTok…) Google refuses: the first button
 * opens this same conversation in the phone's browser, and the page's address is that link too, so the app's own «افتح في
 * المتصفح» does the same.
 */
function LoginCard({ login, handoff, onGoOn }: { login: GuestLogin; handoff: string | null; onGoOn: () => void }) {
  const inApp = useInApp();
  const path = inApp && handoff ? `${GUEST.resume}?c=${handoff}` : null;
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!path) return;
    const before = window.location.pathname + window.location.search;
    // the address only, past Next and the ad pixels (both listen on the page's own `history.replaceState`): this link opens
    // the visitor's conversation, so it is nobody's page view
    const address = (to: string) => History.prototype.replaceState.call(window.history, window.history.state, "", to);
    address(path);
    return () => address(before);
  }, [path]);

  return (
    <>
      <div className={BUBBLE} dir="auto">
        {loginLine(login)}
      </div>
      <div className="jw-panel space-y-3 p-3 sm:p-4">
        {path ? (
          <>
            <button type="button" className="jw-btn jw-btn-primary w-full !text-base" onClick={() => window.location.assign(outsideLink(new URL(path, window.location.origin).href, navigator.userAgent))}>
              🌐 افتح في المتصفح وسجّل دخولك
            </button>
            <p className="text-xs leading-5 text-jw-muted">جوجل ما يسمح بالدخول من داخل التطبيق. لو ما انفتح: اضغط ⋯ فوق واختر «فتح في المتصفح»، وتلقى محادثتك نفسها هناك.</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="jw-btn !min-h-10 !px-2 !text-sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(new URL(path, window.location.origin).href).then(
                    () => setCopied(true),
                    () => {},
                  );
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                {copied ? "✓ نُسخ الرابط" : "🔗 انسخ الرابط"}
              </button>
              <a href={LOGIN} className="jw-btn !min-h-10 !px-2 !text-sm">
                طرق دخول ثانية
              </a>
            </div>
          </>
        ) : (
          <>
            <LoginButton next={GUEST.resume} />
            <a href={LOGIN} className="block text-center text-sm font-semibold text-violet-700 underline underline-offset-4">
              طرق دخول ثانية (الإيميل…)
            </a>
          </>
        )}
        {mayGoOn(login) && (
          <button type="button" className="jw-btn w-full !min-h-10 !text-sm" onClick={onGoOn}>
            مو الحين، أكمّل بدونها
          </button>
        )}
      </div>
    </>
  );
}
