"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cleanIdea, GUEST_IDEAS, GUEST_TRY, TRY_WORDS, type GuestTryView } from "@config/jawad/guest-try";
import type { TryStart } from "@config/jawad/share-loop";
import { JAWAD } from "@config/jawad/brand";

// «وش تبي تصنع؟» on the visitor's front page: one idea, one picture, before signing in («تجربة قبل التسجيل»). The page
// itself is the same for every visitor (the CDN keeps it), so this visitor's own picture is asked for here, and only in a
// browser that tried before. The server counts and decides (src/lib/jawad/server/guest-try.ts).

const MARK = "jw-guest-try";
const login = (next: string) => `${JAWAD.base}/login?next=${encodeURIComponent(next)}`;
const EVERY_MS = 3000;

/**
 * `start`: opened from a shared work — its words are in the box already, or only its kind is hinted at.
 * `ideas` and `text`: a «وش تقدر تصنع» page's own ready ideas, and the one already written in its box.
 */
export default function GuestTry({ freeImageOn, start = null, ideas = GUEST_IDEAS, text = "" }: { freeImageOn: boolean; start?: TryStart | null; ideas?: { label: string; text: string }[]; text?: string }) {
  const [idea, setIdea] = useState(start?.idea || text);
  const [view, setView] = useState<GuestTryView>({ state: "none" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);

  const ask = useCallback(async () => {
    const r = await fetch(GUEST_TRY.api, { cache: "no-store" }).catch(() => null);
    return r?.ok ? ((await r.json().catch(() => null)) as GuestTryView | null) : null;
  }, []);

  // tried before in this browser: what came of it
  useEffect(() => {
    let tried = false;
    try {
      tried = localStorage.getItem(MARK) === "1";
    } catch {
      // storage blocked: the box opens fresh, and the server still knows the visitor
    }
    if (!tried) return;
    let on = true;
    void ask().then((v) => {
      if (!on || !v) return;
      setView(v);
      if (v.state === "again") setIdea((now) => now || v.prompt);
    });
    return () => {
      on = false;
    };
  }, [ask]);

  // being made: asked again until it is there (an answer that did not arrive is asked for again too)
  const making = view.state === "making";
  useEffect(() => {
    if (!making) return;
    const began = Date.now();
    let on = true;
    let timer: ReturnType<typeof setTimeout>;
    const next = async () => {
      const v = await ask();
      if (!on) return;
      if (v && v.state !== "making") return setView(v.state === "none" ? { state: "again", prompt: "", message: TRY_WORDS.failed } : v);
      if (Date.now() - began > GUEST_TRY.staleMs + 60_000) return setView({ state: "again", prompt: "", message: TRY_WORDS.failed });
      timer = setTimeout(next, EVERY_MS);
    };
    timer = setTimeout(next, EVERY_MS);
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [making, ask]);

  async function send() {
    if (sending) return;
    if (!cleanIdea(idea)) {
      setError(TRY_WORDS.empty);
      field.current?.focus();
      return;
    }
    setSending(true);
    setError("");
    try {
      const r = await fetch(GUEST_TRY.api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idea }) });
      const b = (await r.json()) as (GuestTryView & { go?: string; error?: string }) | { go?: string; error?: string; state?: undefined };
      if (b.go) return void window.location.assign(b.go);
      if (!r.ok || !b.state) return setError(b.error ?? TRY_WORDS.failed);
      try {
        localStorage.setItem(MARK, "1");
      } catch {
        // storage blocked: only the return to a picture after closing the page is lost
      }
      setView(b);
    } catch {
      setError("انقطع الاتصال. تأكد من الإنترنت وجرّب مرة ثانية.");
    } finally {
      setSending(false);
    }
  }

  if (view.state === "making")
    return (
      <div className="ld-try" role="status">
        <div className="ld-try-wait"><span className="jw-spinner jw-spinner-lg" aria-hidden /></div>
        <p className="ld-try-t">نصنع صورتك الحين…</p>
        <p className="ld-note">تاخذ عادة من ٢٠ إلى ٦٠ ثانية. خلّك في الصفحة وتطلع لك هنا.</p>
      </div>
    );

  if (view.state === "ready")
    return (
      <div className="ld-try" role="status">
        <p className="ld-try-t">هذي صورتك</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived private link to the visitor's own picture */}
        <img className="ld-try-img" src={view.url} alt={view.prompt} width={1024} height={1536} />
        <a className="ld-cta" href={login(view.keep)} onClick={() => void fetch(GUEST_TRY.api, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"action":"save"}', keepalive: true }).catch(() => {})}>
          احفظها وكمّل ←
        </a>
        <p className="ld-note">سجّل دخولك في ثواني وتلقاها في «أعمالي»، بدون بطاقة.{freeImageOn ? " وتنحسب هي صورتك المجانية الأولى." : ""}</p>
      </div>
    );

  if (view.state === "over")
    return (
      <div className="ld-try" role="status">
        <p className="ld-try-t">{view.why === "used" ? TRY_WORDS.used : TRY_WORDS.day}</p>
        {freeImageOn && view.why === "day" && <p className="ld-note">الحساب الجديد له أول صورة مجانًا، وبدون بطاقة.</p>}
        <a className="ld-cta" href={login(JAWAD.base)}>سجّل وكمّل ←</a>
      </div>
    );

  const note = error || (view.state === "again" ? view.message : "");
  return (
    <form
      className="ld-try"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <label className="ld-try-t" htmlFor="ld-try-idea">وش تبي تصنع؟</label>
      {start?.idea && <p className="ld-note">هذا وصف العمل اللي شفته. عدّل عليه مثل ما تبي، أو اصنعها على طول.</p>}
      {!start?.idea && text && <p className="ld-note">كتبنا لك فكرة تبدأ منها. عدّل عليها، أو امسحها واكتب فكرتك.</p>}
      <textarea
        id="ld-try-idea"
        ref={field}
        className="jw-textarea"
        rows={3}
        maxLength={GUEST_TRY.chars}
        value={idea}
        onChange={(e) => setIdea(e.target.value)}
        placeholder={start?.like === "video" ? "اكتب المشهد اللي تبيه مثل الفيديو اللي شفته، ونطلّعه لك صورة…" : start?.like ? "اكتب فكرة صورة مثل اللي شفتها، ونطلّعها لك…" : "اكتب فكرتك بلهجتك، ونطلّعها لك صورة…"}
        dir={idea ? "auto" : "rtl"}
        aria-describedby="ld-try-note"
      />
      <div className="ld-try-ideas">
        {ideas.map((x) => (
          <button
            key={x.label}
            type="button"
            onClick={() => {
              setIdea(x.text);
              setError("");
            }}
          >
            {x.label}
          </button>
        ))}
      </div>
      {note && <p className="ld-try-err" role="alert">{note}</p>}
      <button type="submit" className="ld-cta" disabled={sending}>{sending ? "لحظة…" : "اصنعها لي مجانًا"}</button>
      <p id="ld-try-note" className="ld-note">صورة وحدة تجربة، بدون تسجيل ولا بطاقة.{start?.like === "video" ? " والفيديو بعد ما تسجّل." : ""}</p>
    </form>
  );
}
