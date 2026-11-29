"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/mahdi/Icon";
import { VOTE_CLIPS, VOTE_LIMITS, VOTE_LINE, VOTE_TITLE, type VoteClip } from "@config/mahdi-vote";

const DONE_KEY = "mahdi-qasida-vote";
const AR_DIGITS = ["١", "٢", "٣"];
/** «المقطع ١» → «للمقطع ١» */
const toClip = (name: string) => name.replace(/^ال/, "لل");
/** time since the page opened (read when sending, never while drawing) */
const msSince = (from: number) => Date.now() - from;

/** The form of «تصويت محبوبة الباري»: name (required), one of the three clips (required), «أنا رادود», and «ليش؟» (optional). */
export default function VoteForm() {
  const [name, setName] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  const [radood, setRadood] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ name: string; clip: VoteClip } | null>(null);
  const opened = useRef(0);
  const nameRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    opened.current = Date.now();
    // voted before on this phone: the thanks again (with the way to vote under another name, a family shares one phone)
    try {
      const saved = JSON.parse(localStorage.getItem(DONE_KEY) ?? "null") as { name?: string; clip?: string } | null;
      const clip = VOTE_CLIPS.find((c) => c.id === saved?.clip);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the device after the first paint
      if (saved?.name && clip) setDone({ name: saved.name, clip });
    } catch {}
  }, []);

  const chosen = VOTE_CLIPS.find((c) => c.id === pick) ?? null;

  // one clip plays at a time
  function onPlay(e: React.SyntheticEvent<HTMLVideoElement>) {
    gridRef.current?.querySelectorAll("video").forEach((v) => {
      if (v !== e.currentTarget) v.pause();
    });
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError("");
    const clean = name.trim();
    if (!clean) {
      setError("اكتب اسمك أول.");
      nameRef.current?.focus();
      return;
    }
    if (!chosen) {
      setError("اختر المقطع اللي تصوّت له.");
      gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const website = (e.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    setBusy(true);
    try {
      const res = await fetch("/api/mahdi/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: clean, clip: chosen.id, reason: reason.trim(), radood, website, typedMs: msSince(opened.current) }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; already?: boolean };
      if (!res.ok && !data.already) throw new Error(data.error || "ما انحفظ صوتك؛ جرّب مرة ثانية.");
      try {
        localStorage.setItem(DONE_KEY, JSON.stringify({ name: clean, clip: chosen.id }));
      } catch {}
      setDone({ name: clean, clip: chosen });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "ما انحفظ صوتك؛ جرّب مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  function again() {
    try {
      localStorage.removeItem(DONE_KEY);
    } catch {}
    setDone(null);
    setName("");
    setPick(null);
    setRadood(false);
    setReason("");
    opened.current = Date.now();
  }

  return (
    <div className="mahdi-root qv-page" data-mtheme="sun" dir="rtl" lang="ar">
      <main id="m-main" className="qv-main">
        <header className="qv-hero">
          <p className="qv-eyebrow">فريق نهج علي · مسابقة الأداء الفردي</p>
          <h1 className="m-display qv-title">{VOTE_TITLE}</h1>
          <p className="qv-line">{VOTE_LINE}</p>
        </header>

        {done ? (
          <Thanks done={done} onAgain={again} />
        ) : (
          <form className="qv-form" onSubmit={submit} noValidate>
            {/* a field only a script fills */}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="qv-trap" />

            <section className="qv-step">
              <StepHead n={0} title="اكتب اسمك" />
              <label htmlFor="qv-name" className="sr-only">اسمك</label>
              <input
                id="qv-name"
                ref={nameRef}
                className="m-field qv-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={VOTE_LIMITS.name}
                placeholder="الاسم"
                autoComplete="name"
                required
                aria-required="true"
              />
              <button type="button" role="switch" aria-checked={radood} onClick={() => setRadood((v) => !v)} className="qv-radood" data-on={radood || undefined}>
                <span className="qv-radood-text">
                  <span className="qv-radood-title">أنا رادود</span>
                  <span className="qv-radood-hint">صوت الرادود يُحسب بنقطتين</span>
                </span>
                <span className="qv-switch" aria-hidden="true">
                  <span className="qv-knob" />
                </span>
              </button>
            </section>

            <section className="qv-step" ref={gridRef}>
              <StepHead n={1} title="اسمع واختر المقطع" sub="اختيار واحد" />
              <div className="qv-clips" role="radiogroup" aria-label="المقطع اللي تصوّت له">
                {VOTE_CLIPS.map((c, i) => {
                  const on = pick === c.id;
                  return (
                    <div key={c.id} className="qv-clip" data-on={on || undefined} data-dim={(pick && !on) || undefined} style={{ animationDelay: `${i * 60}ms` }}>
                      <video className="qv-video" src={c.video} poster={c.poster} controls playsInline preload="none" onPlay={onPlay} aria-label={c.name} />
                      <button type="button" role="radio" aria-checked={on} onClick={() => setPick(c.id)} className="qv-pick">
                        <span className="qv-pick-dot" aria-hidden="true">
                          <Icon name="check" size={16} strokeWidth={2.8} />
                        </span>
                        <span className="qv-pick-name">{c.name}</span>
                        <span className="qv-pick-hint">{on ? "اخترته" : "اختر هذا"}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="qv-step">
              <StepHead n={2} title="ليش؟" sub="اختياري" />
              <label htmlFor="qv-reason" className="sr-only">ليش اخترته؟</label>
              <textarea
                id="qv-reason"
                className="m-field qv-textarea"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={VOTE_LIMITS.reason}
                rows={3}
                placeholder="وش عجبك في هالمقطع؟"
              />
            </section>

            {/* the send button stays at hand while the list scrolls, and so does what stopped the vote */}
            <div className="qv-bar">
              {error && (
                <p className="m-error qv-bar-error" role="alert">
                  {error}
                </p>
              )}
              <button type="submit" className="m-btn m-btn-primary qv-submit" disabled={busy}>
                {busy ? "يرسل…" : chosen ? `صوّت ${toClip(chosen.name)}` : "صوّت"}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}

function StepHead({ n, title, sub }: { n: number; title: string; sub?: string }) {
  return (
    <div className="qv-step-head">
      <span className="qv-step-n" aria-hidden="true">{AR_DIGITS[n]}</span>
      <h2 className="qv-step-title">{title}</h2>
      {sub && <span className="qv-step-sub">{sub}</span>}
    </div>
  );
}

function Thanks({ done, onAgain }: { done: { name: string; clip: VoteClip }; onAgain: () => void }) {
  return (
    <section className="qv-thanks" aria-live="polite">
      <div className="qv-thanks-photo">
        <Image src={done.clip.poster} alt={done.clip.name} width={540} height={676} sizes="150px" />
        <span className="qv-thanks-tick" aria-hidden="true">
          <Icon name="check" size={22} strokeWidth={2.8} />
        </span>
      </div>
      <h2 className="m-display qv-thanks-title">شكرًا يا {done.name}!</h2>
      <p className="qv-thanks-line">
        وصل صوتك <strong>{toClip(done.clip.name)}</strong>
      </p>
      <p className="qv-thanks-small">الله يجزاك خير على تشجيعك لفريق نهج علي.</p>
      <button type="button" className="m-btn m-btn-ghost qv-again" onClick={onAgain}>
        تصويت باسم ثاني
      </button>
    </section>
  );
}
