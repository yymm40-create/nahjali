"use client";

// «الطالب الذكي» · the conversation with صادق (config/jawad/student-talk.ts, lib/jawad/student/talk.ts). The first
// questions are the site's (free); every button can be typed instead; paid steps show their price with «ابدأ»; the
// result is written in the chat and turned into a PDF, Word, slides, a recording, a map, a quiz, a leaflet or a
// code-drawn explainer video only when asked.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/jawad/Icon";
import Riyal from "@/components/Riyal";
import RobotFace from "@/components/RobotFace";
import { putWithProgress } from "@/components/jawad/studio/upload";
import type { TalkMsg, TalkState } from "@config/jawad/student-talk";
import { useBranch } from "./branch";
import { fileUrl, newKey, post, useProject, type OutputView, type ProjectState } from "./client";
import { buildTimeline, exportMp4, H, play, W, drawFrame, type Explainer, type Timeline } from "./explainer";
import type { Block, Doc } from "@/lib/jawad/student/model";
import OutputPanel from "./OutputPanel";
import type { ProjectHook } from "./StudentProject";
import { ErrorLine } from "./ui";
import TalkComposer from "./TalkComposer";

const isMedia = (f: File) => /^(video|audio)\//.test(f.type) || /\.(mp4|mov|webm|mkv|mp3|m4a|wav|ogg|aac|flac)$/i.test(f.name);

function lengthOf(f: File) {
  return new Promise<number>((ok) => {
    const el = document.createElement(f.type.startsWith("audio") ? "audio" : "video");
    const url = URL.createObjectURL(f);
    const done = (v: number) => {
      URL.revokeObjectURL(url);
      ok(Number.isFinite(v) && v > 0 ? v : 0);
    };
    el.preload = "metadata";
    el.onloadedmetadata = () => done(el.duration);
    el.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    el.src = url;
  });
}

/** What was pressed, said or attached on the opening page before the material existed: done first, here. */
export type TalkStart = { body?: Record<string, unknown>; files?: File[] };

export default function StudentTalk({ initial, start }: { initial: ProjectState; start?: TalkStart }) {
  const { assistant: A, base, face } = useBranch();
  const p = useProject(initial);
  const talk = p.state.talk as TalkState;
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [uploads, setUploads] = useState<{ name: string; progress: number; error?: string }[]>([]);
  const [mediaAsk, setMediaAsk] = useState<{ path: string; name: string; seconds: number; coins: number } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const send = useCallback(
    async (body: Record<string, unknown>) => {
      setError(null);
      setSending(true);
      try {
        await p.act({ action: "talk", key: newKey(), ...body });
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return false;
      } finally {
        setSending(false);
      }
    },
    [p],
  );

  // a transcript or a research finished while the talk waits for the material: it moves on by itself
  const readyCount = p.state.sources.filter((s) => s.status === "ready").length;
  const seen = useRef(readyCount);
  useEffect(() => {
    if (readyCount > seen.current && (talk.step === "material" || talk.step === "source" || talk.step === "want" || talk.step === "go")) {
      seen.current = readyCount;
      void send({ event: "material" });
    } else seen.current = Math.max(seen.current, readyCount);
  }, [readyCount, talk.step, send]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [talk.messages.length]);

  const submit = async () => {
    const t = text.trim();
    if (!t || sending) return;
    if (await send({ text: t })) setText("");
  };

  const upload = async (list: File[]) => {
    if (!list.length) return;
    setUploads(list.map((f) => ({ name: f.name, progress: 0 })));
    let added = 0;
    for (const [i, f] of list.entries()) {
      const prog = (x: number) => setUploads((u) => u.map((y, k) => (k === i ? { ...y, progress: x } : y)));
      try {
        if (isMedia(f)) {
          const mime = f.type || "video/mp4";
          const seconds = await lengthOf(f);
          const r = (await p.act({ action: "media_file", name: f.name, mime, bytes: f.size })) as { path: string; signedUrl: string };
          await putWithProgress(r.signedUrl, f, mime, prog);
          prog(1);
          const name = f.name.replace(/\.[^.]+$/, "");
          const q = (await p.act({ action: "media_transcribe", path: r.path, seconds, name })) as { quote?: number };
          if (q.quote) setMediaAsk({ path: r.path, name, seconds, coins: q.quote });
          continue;
        }
        const mime = f.type || (f.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "");
        const r = (await p.act({ action: "source_file", name: f.name, mime, bytes: f.size })) as { sourceId: string; signedUrl: string };
        await putWithProgress(r.signedUrl, f, mime, prog);
        await p.act({ action: "source_confirm", sourceId: r.sourceId });
        prog(1);
        added++;
      } catch (e) {
        setUploads((u) => u.map((y, k) => (k === i ? { ...y, error: e instanceof Error ? e.message : String(e) } : y)));
      }
    }
    // (each file that arrived moves the talk on by itself: see the «material» effect above)
    void added;
    setTimeout(() => setUploads((u) => u.filter((x) => x.error)), 1500);
  };

  // the opening page's first press / message / files
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !start) return;
    started.current = true;
    void (async () => {
      if (start.body) await send(start.body);
      if (start.files?.length) await upload(start.files);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const last = talk.messages[talk.messages.length - 1];
  const working = talk.step === "working" || p.state.jobs.some((j) => (j.status === "queued" || j.status === "running") && j.kind.startsWith("talk"));
  const placeholder = talk.step === "pages" ? "مثال: من ١٢ إلى ٣٠" : talk.step === "done" ? `اسأل ${A} أو اطلب تعديل…` : "اكتب هنا…";

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-3xl flex-col px-3 py-4 sm:px-4">
      <header className="mb-3 flex items-center justify-between gap-2">
        <Link href={base} className="jw-btn !min-h-9 !px-3 !text-sm">
          <Icon name="chevronRight" size={16} /> محادثة جديدة
        </Link>
        <b className="truncate text-sm">{p.state.project.title}</b>
        {p.state.balance !== null ? (
          <span className="jw-chip !px-3 !py-1 !text-sm" aria-label="رصيدك">
            <Riyal halalas={p.state.balance} size={15} />
          </span>
        ) : (
          <span />
        )}
      </header>

      <ol className="flex-1 space-y-3" aria-live="polite">
        {talk.messages.map((m) => (
          <li key={m.id} className={m.role === "user" ? "flex justify-start" : "flex items-start justify-end gap-2"}>
            {m.role === "user" ? (
              <div className="max-w-[85%] rounded-2xl rounded-tr-md bg-violet-600 px-4 py-2.5 whitespace-pre-wrap text-white">{m.text}</div>
            ) : (
              <SadiqMsg m={m} p={p} isLast={m === last} busy={sending || working} onPick={(id) => send({ pick: id })} face={face} />
            )}
          </li>
        ))}
        {sending && !working && (
          <li className="flex items-start justify-end gap-2" role="status">
            <div className="flex items-center gap-2 rounded-2xl rounded-tl-md border border-jw-line bg-jw-surface px-4 py-2.5 text-sm text-jw-muted">
              <span className="jw-spinner" aria-hidden /> {A} يكتب…
            </div>
            <span className="mt-1 shrink-0">
              <RobotFace id={face} size={30} />
            </span>
          </li>
        )}
      </ol>
      <div ref={endRef} />
      {/* what reached صادق (the test of 20 Dec 2026: a file sent first showed nothing) */}
      {p.state.sources.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs" aria-label="الملفات اللي وصلت">
          <span className="text-jw-muted">وصلني:</span>
          {p.state.sources.map((x) => (
            <span key={x.id} className="jw-chip !px-2.5 !py-0.5">
              {x.kind === "pdf" ? "📄" : x.kind === "image" ? "🖼️" : "📝"} {x.name}
              {x.kind === "pdf" && x.pages ? ` · ${x.pages} صفحة` : ""}
              {x.status === "pending" ? " · يجهز…" : x.status === "rejected" ? " · ✗" : " ✓"}
            </span>
          ))}
        </div>
      )}

      {mediaAsk && (
        <div className="jw-panel mt-3 flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
          <span>
            أكتب كلام «{mediaAsk.name}» أول، بسعر <Riyal halalas={mediaAsk.coins} size={13} />
          </span>
          <span className="flex gap-2">
            <button
              type="button"
              className="jw-btn jw-btn-primary !min-h-9"
              onClick={async () => {
                const a = mediaAsk;
                setMediaAsk(null);
                try {
                  await p.act({ action: "media_transcribe", path: a.path, seconds: a.seconds, name: a.name, confirm: true, key: newKey() });
                } catch (e) {
                  setError(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              ابدأ
            </button>
            <button type="button" className="jw-btn !min-h-9" onClick={() => setMediaAsk(null)}>
              لا
            </button>
          </span>
        </div>
      )}
      {p.state.jobs
        .filter((j) => j.kind === "media" && (j.status === "queued" || j.status === "running"))
        .map((j) => (
          <p key={j.id} className="mt-2 flex items-center gap-2 text-sm text-jw-muted" role="status">
            <span className="jw-spinner" aria-hidden /> {j.stage || "أكتب كلام الفيديو…"}
          </p>
        ))}
      {uploads.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {uploads.map((u) => (
            <li key={u.name} className={u.error ? "text-red-600" : "text-jw-muted"}>
              {u.error ? `✗ ${u.name}: ${u.error}` : `⬆️ ${u.name} ${Math.round(u.progress * 100)}٪`}
            </li>
          ))}
        </ul>
      )}
      <ErrorLine error={error ?? p.error} />

      <TalkComposer
        value={text}
        onChange={setText}
        onSend={submit}
        onFiles={(f) => void upload(f)}
        onError={setError}
        disabled={working}
        sending={sending}
        placeholder={working ? `${A} يشتغل…` : placeholder}
        label={`رسالتك إلى ${A}`}
      />
    </div>
  );
}

// ───────────────────────────── one message of صادق ─────────────────────────────

function SadiqMsg({ m, p, isLast, busy, onPick, face }: { m: TalkMsg; p: ProjectHook; isLast: boolean; busy: boolean; onPick: (id: string) => void; face: string }) {
  const job = m.jobId ? p.state.jobs.find((j) => j.id === m.jobId) : undefined;
  const running = job && (job.status === "queued" || job.status === "running");
  const result = m.result ? p.state.outputs.find((o) => o.id === m.result!.outputId) : undefined;
  const made = m.made;
  const madeOutput = made?.outputId ? p.state.outputs.find((o) => o.id === made.outputId) : undefined;
  return (
    <>
      <div className="w-full max-w-[92%] space-y-2">
        <div className="rounded-2xl rounded-tl-md border border-jw-line bg-jw-surface px-4 py-2.5 whitespace-pre-wrap">
          {m.text}
          {running && (
            <span className="mt-2 flex items-center gap-2 text-sm text-jw-muted" role="status">
              <span className="jw-spinner" aria-hidden /> {job!.stage}
            </span>
          )}
        </div>
        {m.quote && isLast && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="jw-chip !px-3 !py-1">
              {m.quote.what}: {m.quote.coins ? <Riyal halalas={m.quote.coins} size={13} /> : "مجانًا"}
            </span>
            <span className="text-xs text-jw-faint">ينخصم السعر الفعلي، والزيادة ترجع لك.</span>
          </div>
        )}
        {result && <ResultCard o={result} />}
        {made && (made.make === "pdf" || made.make === "docx") && madeOutput && <FileLinks o={madeOutput} kind={made.make} />}
        {made && made.make !== "pdf" && made.make !== "docx" && made.make !== "video" && madeOutput && <OutputDriver p={p} o={madeOutput} />}
        {made?.make === "video" && made.jobId && <VideoCard projectId={p.state.project.id} jobId={made.jobId} />}
        {m.options && m.options.length > 0 && (isLast || m.result) && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="اختر أو اكتب">
            {m.options.map((o) => (
              <button key={o.id} type="button" className={`jw-btn !min-h-9 !rounded-full !px-4 !text-sm ${o.id === "go" ? "jw-btn-primary" : ""}`} disabled={busy} onClick={() => onPick(o.id)}>
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <span className="mt-1 shrink-0">
        <RobotFace id={face} size={30} />
      </span>
    </>
  );
}

// ───────────────────────────── the written result ─────────────────────────────

function ResultCard({ o }: { o: OutputView }) {
  const doc = o.content as Doc | null;
  const [copied, setCopied] = useState(false);
  if (!doc?.chapters) return null;
  return (
    <article className="jw-panel space-y-4 p-4 sm:p-5">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold">{doc.title}</h2>
          {doc.subtitle && <p className="text-sm text-jw-muted">{doc.subtitle}</p>}
        </div>
        <button
          type="button"
          className="jw-btn !min-h-8 !px-3 !text-xs"
          onClick={async () => {
            await navigator.clipboard.writeText(docPlain(doc)).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "✓ نُسخ" : "نسخ"}
        </button>
      </header>
      {doc.chapters.map((c, i) => (
        <section key={i} className="space-y-2">
          {(doc.chapters.length > 1 || c.title !== doc.title) && <h3 className="font-bold text-violet-700">{c.title}</h3>}
          {c.blocks.map((b, k) => (
            <BlockView key={k} b={b} />
          ))}
        </section>
      ))}
    </article>
  );
}

const rich = (s: string) =>
  s.split(/(\*\*[^*]+\*\*|==[^=]+==)/g).map((part, i) =>
    part.startsWith("**") ? <b key={i}>{part.slice(2, -2)}</b> : part.startsWith("==") ? <mark key={i} className="rounded bg-amber-200/70 px-0.5">{part.slice(2, -2)}</mark> : part,
  );

function BlockView({ b }: { b: Block }) {
  switch (b.t) {
    case "h":
      return <h4 className="pt-1 font-bold">{b.text || b.title}</h4>;
    case "list":
      return (
        <ul className="list-disc space-y-1 ps-5">
          {b.items.map((it, i) => (
            <li key={i}>
              {it.title && <b>{it.title}: </b>}
              {rich(it.text)}
            </li>
          ))}
        </ul>
      );
    case "steps":
      return (
        <ol className="list-decimal space-y-1 ps-5">
          {b.items.map((it, i) => (
            <li key={i}>
              {it.title && <b>{it.title}: </b>}
              {rich(it.text)}
            </li>
          ))}
        </ol>
      );
    case "cards":
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {b.items.map((it, i) => (
            <div key={i} className="rounded-xl border border-jw-line bg-white/60 p-3">
              <b className="block">{it.title}</b>
              <span className="text-sm">{rich(it.text)}</span>
            </div>
          ))}
        </div>
      );
    case "compare":
      return (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i} className={i === 0 ? "bg-violet-50 font-bold" : ""}>
                  {r.map((c, k) => (
                    <td key={k} className="border border-jw-line px-2 py-1">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "term":
      return (
        <p className="rounded-xl bg-violet-50 px-3 py-2">
          <b className="text-violet-700">{b.title}: </b>
          {rich(b.text)}
        </p>
      );
    case "note":
      return <p className="rounded-xl border-s-4 border-amber-400 bg-amber-50 px-3 py-2 text-sm">💡 {rich(b.text)}</p>;
    case "quote":
      return (
        <blockquote className="border-s-4 border-violet-300 ps-3 italic">
          {b.text}
          {b.title && <span className="block text-xs text-jw-muted not-italic">— {b.title}</span>}
        </blockquote>
      );
    case "question":
      return <p className="font-semibold">❓ {rich(b.text || b.title)}</p>;
    case "scene":
      return (
        <p className="rounded-xl bg-sky-50 px-3 py-2">
          {b.title && <b className="block">{b.title}</b>}
          {rich(b.text)}
        </p>
      );
    case "research":
      return <p className="text-sm">🔎 {rich(b.text)}</p>;
    default:
      return <p className="leading-8">{rich(b.text || b.title)}</p>;
  }
}

function docPlain(d: Doc) {
  const out = [d.title, d.subtitle].filter(Boolean);
  for (const c of d.chapters) {
    out.push("", c.title);
    for (const b of c.blocks) {
      if (b.title) out.push(b.title);
      if (b.text) out.push(b.text.replace(/\*\*|==/g, ""));
      for (const it of b.items) out.push(`- ${it.title ? `${it.title}: ` : ""}${it.text.replace(/\*\*|==/g, "")}`);
      for (const r of b.rows) out.push(r.join(" | "));
    }
  }
  return out.join("\n");
}

function FileLinks({ o, kind }: { o: OutputView; kind: "pdf" | "docx" }) {
  if (!o.files.includes(kind)) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <a href={fileUrl(o.id, kind)} className="jw-btn jw-btn-primary !min-h-10">
        ⬇️ نزّل {kind === "pdf" ? "PDF" : "Word"}
      </a>
      {kind === "pdf" && (
        <a href={fileUrl(o.id, "pdf", true)} target="_blank" rel="noreferrer" className="jw-btn !min-h-10">
          افتحه
        </a>
      )}
    </div>
  );
}

// ───────────────────────────── slides, a recording, a map, a quiz, a leaflet ─────────────────────────────

type Step = { label: string; body: Record<string, unknown>; paid: boolean } | null;

/** The output's next step: the free ones run by themselves, a paid one shows its price first. */
function nextStep(o: OutputView): Step {
  const configured = Object.keys(o.settings).some((k) => !k.startsWith("_") && k !== "fromTalk");
  switch (o.status) {
    case "settings":
      return configured ? { label: "إعداد الخطة", body: { action: "plan" }, paid: true } : null;
    case "plan_review":
      return { label: "اعتماد الخطة", body: { action: "plan_approve" }, paid: false };
    case "trial_offer":
      return { label: "تخطي التجربة", body: { action: "skip_trial" }, paid: false };
    case "ready":
    case "trial_review":
      return { label: "التصنيع", body: { action: "final" }, paid: true };
    case "review":
      return { label: "الاعتماد", body: { action: "approve" }, paid: false };
    case "failed":
      return o.plan && o.planApproved ? { label: "إعادة التصنيع", body: { action: "final" }, paid: true } : { label: "إعادة إعداد الخطة", body: { action: "plan" }, paid: true };
    default:
      return null;
  }
}

function OutputDriver({ p, o }: { p: ProjectHook; o: OutputView }) {
  const [ask, setAsk] = useState<{ label: string; body: Record<string, unknown>; coins: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const acting = useRef(false);
  const tried = useRef<string>("");
  const running = p.state.jobs.some((j) => j.outputId === o.id && (j.status === "queued" || j.status === "running"));
  const step = nextStep(o);

  useEffect(() => {
    if (!step || running || acting.current || ask || error) return;
    const sig = `${o.status}:${step.label}:${o.updatedAt}`;
    if (tried.current === sig) return;
    tried.current = sig;
    acting.current = true;
    (async () => {
      try {
        const r = (await p.actOutput(o.id, step.body)) as { quote?: number };
        if (step.paid && r?.quote) setAsk({ label: step.label, body: step.body, coins: r.quote });
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        acting.current = false;
      }
    })();
  }, [step, running, ask, error, o.id, o.status, o.updatedAt, p]);

  const job = p.state.jobs.find((j) => j.outputId === o.id && (j.status === "queued" || j.status === "running"));
  return (
    <div className="jw-panel space-y-3 p-3">
      <div className="flex items-center justify-between gap-2">
        <b>{o.title}</b>
        <span className="text-xs text-jw-muted">{o.status === "done" ? "✓ جاهز" : job ? job.stage : ""}</span>
      </div>
      {job && (
        <p className="flex items-center gap-2 text-sm text-jw-muted" role="status">
          <span className="jw-spinner" aria-hidden /> {job.stage}
        </p>
      )}
      {ask && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">
            {ask.label}: <Riyal halalas={ask.coins} size={13} />
          </span>
          <button
            type="button"
            className="jw-btn jw-btn-primary !min-h-9"
            onClick={async () => {
              const a = ask;
              setAsk(null);
              try {
                await p.actOutput(o.id, { ...a.body, confirm: true, key: newKey() });
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              }
            }}
          >
            ابدأ
          </button>
        </div>
      )}
      <ErrorLine error={error} />
      {error && (
        <button type="button" className="jw-btn !min-h-8 !text-xs" onClick={() => { setError(null); tried.current = ""; }}>
          أعد المحاولة
        </button>
      )}
      {(o.status === "done" || o.status === "review" || open || (!step && !job && o.status !== "done")) ? (
        <OutputPanel p={p} o={o} />
      ) : (
        <button type="button" className="text-xs text-jw-muted underline" onClick={() => setOpen(true)}>
          الإعدادات والتفاصيل
        </button>
      )}
    </div>
  );
}

// ───────────────────────────── «شرح بالكود» ─────────────────────────────

function VideoCard({ projectId, jobId }: { projectId: string; jobId: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tl, setTl] = useState<Timeline | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const v = await post<Explainer>(`/api/jawad/student/projects/${projectId}`, { action: "talk_video", jobId });
        const t = await buildTimeline(v);
        if (!live) return;
        setTl(t);
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      live = false;
      stop.current?.();
    };
  }, [projectId, jobId]);

  useEffect(() => {
    if (tl && canvas.current) drawFrame(canvas.current.getContext("2d")!, tl, 0.9);
  }, [tl]);

  if (error) return <ErrorLine error={error} />;
  if (!tl)
    return (
      <p className="flex items-center gap-2 text-sm text-jw-muted">
        <span className="jw-spinner" aria-hidden /> أجهز الفيديو…
      </p>
    );
  const seconds = Math.round(tl.total);
  return (
    <div className="jw-panel space-y-2 p-2">
      <canvas ref={canvas} width={W} height={H} className="aspect-video w-full rounded-xl bg-indigo-900" />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="jw-btn !min-h-9"
          onClick={() => {
            if (playing) {
              stop.current?.();
              setPlaying(false);
              return;
            }
            setPlaying(true);
            stop.current = play(canvas.current!, tl, () => setPlaying(false));
          }}
        >
          {playing ? "⏹ وقف" : "▶ شغّل"}
        </button>
        {url ? (
          <a href={url} download={`${tl.title || "شرح"}.mp4`} className="jw-btn jw-btn-primary !min-h-9">
            ⬇️ نزّل MP4
          </a>
        ) : (
          <button
            type="button"
            className="jw-btn jw-btn-primary !min-h-9"
            disabled={progress !== null}
            onClick={async () => {
              setProgress(0);
              try {
                const blob = await exportMp4(tl, setProgress);
                setUrl(URL.createObjectURL(blob));
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              } finally {
                setProgress(null);
              }
            }}
          >
            {progress !== null ? `أصنع الفيديو… ${Math.round(progress * 100)}٪` : "🎬 اصنع ملف MP4"}
          </button>
        )}
        <span className="text-xs text-jw-faint">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} · {tl.scenes.length} مشاهد</span>
      </div>
    </div>
  );
}
