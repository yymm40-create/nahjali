"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/fetch";
import { outsideLink, useInApp } from "@/lib/in-app";
import { SOURCE_KEYS } from "@/lib/track";
import { ANIME_GIFT, GIFT_WHY, type GiftDoor } from "@config/anime-gift";
import { FPS_OPTIONS, GENRES, PACES, PALETTES, type Choice } from "@config/film-anime-studio";

// what a visitor wrote and chose, kept through the sign-in so the generation starts by itself when they come back
const KEEP = "jawad:anime-pending";

type Style = { id: string; name: string; picture: string | null };
type Draft = { idea: string; style: string; genre: string; palette: string; pace: string; fps: number; ratio: string; seconds: number };
/** `gift`: it was written while the free film was offered to them */
type Kept = Draft & { gift?: boolean };
type Tab = "style" | "genre" | "palette" | "pace" | "fps";

const RATIOS = ["16:9", "9:16", "1:1"];
// 0 = تلقائي: the length comes from how much the idea says
const SECONDS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45];
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "style", label: "الستايل", icon: "🖌️" },
  { id: "genre", label: "النوع", icon: "📖" },
  { id: "palette", label: "الألوان", icon: "🎨" },
  { id: "pace", label: "الإيقاع", icon: "⚡" },
  { id: "fps", label: "الرسمات بالثانية", icon: "🎞️" },
];
const EMPTY: Draft = { idea: "", style: "", genre: "auto", palette: "auto", pace: "auto", fps: 0, ratio: "16:9", seconds: 0 };
/** What was kept, field by field: anything of another kind is left as it opens. */
const readKept = (v: unknown): Draft | null => {
  if (!v || typeof v !== "object" || typeof (v as Draft).idea !== "string" || !(v as Draft).idea.trim()) return null;
  const d = v as Record<string, unknown>;
  return Object.fromEntries(Object.entries(EMPTY).map(([k, d0]) => [k, typeof d[k] === typeof d0 ? d[k] : d0])) as Draft;
};
const fpsLabel = (f: number) => (f ? `${f} بالثانية` : "تلقائي");
const choiceLabel = (list: Choice[], id: string) => list.find((c) => c.id === id)?.label ?? "تلقائي";

/** «ستوديو الأنمي»: one box, like Higgsfield's Anime Studio (the owner, 21 December 2026: «رح ستوديو انمي وشف المحادثة
 *  كيف»): the look above it (الستايل · النوع · الألوان ‹ الإيقاع · الرسمات) opens in a window on the same page, the shot
 *  under it (النسبة · المدة), and «ولّد» makes the work: the director reads the idea into its scenes and characters, and
 *  the video is generated only by the person, from the scenes, once the characters are made. Signed out, everything works;
 *  «ولّد» keeps it all, asks for the sign-in once, then goes on. */
/** `free`: the lengths a running «لامحدود» pass makes free (♾️ beside them); the rest is paid as usual. */
/** `gift`: the free film as this person can have it now; `draft`: what they wrote in an app's own browser before opening this one. */
export default function NewAnime({ login = null, styles, free = [], gift, draft = null }: { login?: string | null; styles: Style[]; free?: number[]; gift: GiftDoor; draft?: Record<string, unknown> | null }) {
  const router = useRouter();
  const [d, setD] = useState<Draft>(() => readKept(draft) ?? EMPTY);
  const [open, setOpen] = useState<Tab | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // a step outside the free film: the page says why and offers to go on from the wallet
  const [payFor, setPayFor] = useState<Draft | null>(null);
  // the link that opens this same idea in the phone's own browser (Instagram's refuses Google's sign-in)
  const [outside, setOutside] = useState<string | null>(null);
  const inApp = useInApp();
  const offered = !!gift.until && !gift.why;
  const resumed = useRef(false);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  async function start(x: Draft, asGift = offered) {
    setBusy(true);
    setError("");
    setPayFor(null);
    try {
      const builder = { ...(x.style ? { style: x.style } : {}), genre: x.genre, palette: x.palette, pace: x.pace, fps: x.fps };
      const r = await postJson<{ id: string }>("/api/film/anime", { idea: x.idea, ratio: x.ratio, quick: { builder, seconds: x.seconds }, ...(asGift ? { gift: true } : {}) });
      try { localStorage.removeItem(KEEP); } catch {}
      // the work opens and reads the idea into its scenes and characters; the video waits for the person
      router.push(`/jawad-ai/anime/${r.id}?go=1`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر.");
      if (asGift && (e as { gift?: string }).gift) setPayFor(x);
      setBusy(false);
    }
  }

  // back from the sign-in: what they wrote and chose comes back and the work starts by itself
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    let kept: Draft | null = null;
    let promised = false;
    try {
      const raw = JSON.parse(localStorage.getItem(KEEP) || "null") as Kept | null;
      kept = readKept(raw);
      promised = raw?.gift === true;
    } catch {}
    if (!kept) return;
    setD(kept);
    if (login) return;
    // it was to be their free film and it can't be any more: said, and never started from the wallet by itself
    if (promised && !offered) {
      setError(GIFT_WHY[gift.why ?? "over"]);
      setPayFor(kept);
      return;
    }
    void start(kept);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  async function send() {
    if (!d.idea.trim() || busy) return;
    if (login) {
      try { localStorage.setItem(KEEP, JSON.stringify({ ...d, gift: offered } satisfies Kept)); } catch {}
      if (inApp) {
        setBusy(true);
        setError("");
        try {
          const { token } = await postJson<{ token: string }>("/api/film/anime/draft", { draft: d });
          const q = new URLSearchParams({ d: token });
          const here = new URLSearchParams(window.location.search);
          for (const k of SOURCE_KEYS) if (here.get(k)) q.set(k, here.get(k)!);
          setOutside(new URL(`/jawad-ai/anime/resume?${q}`, window.location.origin).href);
          setBusy(false);
        } catch {
          // not kept for the other browser: the sign-in page itself, where the e-mail works from here
          window.location.assign(login);
        }
        return;
      }
      window.location.assign(login);
      return;
    }
    void start(d);
  }

  const styleName = styles.find((s) => s.id === d.style)?.name ?? "تلقائي";
  const look = [styleName, choiceLabel(GENRES, d.genre), choiceLabel(PALETTES, d.palette)].every((v) => v === "تلقائي") ? "تلقائي" : [styleName, choiceLabel(GENRES, d.genre), choiceLabel(PALETTES, d.palette)].filter((v) => v !== "تلقائي").join(" · ");
  const tempo = [choiceLabel(PACES, d.pace), fpsLabel(d.fps)].every((v) => v === "تلقائي") ? "تلقائي" : [choiceLabel(PACES, d.pace), fpsLabel(d.fps)].filter((v) => v !== "تلقائي").join(" · ");
  const list = (items: Choice[], key: "genre" | "palette" | "pace") => (
    <div className="an-opts">
      {items.map((c) => (
        <button key={c.id} type="button" className={`an-opt${d[key] === c.id ? " on" : ""}`} onClick={() => set({ [key]: c.id } as Partial<Draft>)}>{c.label}</button>
      ))}
    </div>
  );

  return (
    <div className="an-chat">
      <div className="an-top-set">
        <button type="button" className="an-set" onClick={() => setOpen("style")}>
          <span className="ic" aria-hidden>🖌️</span>
          <span><small>الستايل · النوع · الألوان</small><b>{look}</b></span>
        </button>
        <button type="button" className="an-set" onClick={() => setOpen("pace")}>
          <span className="ic" aria-hidden>⏱️</span>
          <span><small>الإيقاع · الرسمات</small><b>{tempo}</b></span>
        </button>
      </div>

      <div className="an-box">
        <textarea
          rows={3}
          value={d.idea}
          onChange={(e) => set({ idea: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
          placeholder="اكتب الفيديو اللي تبيه… فكرتك أو المشهد كامل"
          aria-label="اكتب الفيديو اللي تبيه"
        />
        <div className="an-bar">
          <div className="an-row">
            <button type="button" className="an-chip" onClick={() => set({ ratio: RATIOS[(RATIOS.indexOf(d.ratio) + 1) % RATIOS.length] })} aria-label="النسبة">▭ {d.ratio}</button>
            <Drop label="المدة" icon="⏱" value={d.seconds} options={SECONDS.map((n) => ({ v: n, t: (n ? `${n} ثانية` : "تلقائي") + (free.includes(n) ? " ♾️" : offered ? (n > ANIME_GIFT.seconds ? " · من رصيدك" : " 🎁") : ""), short: (n ? `${n} ث` : "تلقائي") + (free.includes(n) ? " ♾️" : "") }))} onPick={(v) => set({ seconds: v })} />
          </div>
          <button type="button" className="an-gen" onClick={() => void send()} disabled={busy || !d.idea.trim()}>{busy ? "⏳" : "ولّد ✦"}</button>
        </div>
      </div>
      {gift.until && gift.why && !error && <p className="an-note">{GIFT_WHY[gift.why]} الفيلم الجديد ينخصم من رصيدك.</p>}
      {error && <p className="an-err" role="alert">{error}</p>}
      {payFor && (
        <button type="button" className="an-chip an-pay" disabled={busy} onClick={() => void start(payFor, false)}>كمّل من رصيدي</button>
      )}
      {outside && login && <OpenOutside link={outside} login={login} onClose={() => setOutside(null)} />}

      {open && (
        <div className="an-modal" role="dialog" aria-modal="true" aria-label="أداة الأنمي" onClick={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
          <div className="an-sheet">
            <header>
              <b>أداة الأنمي</b>
              <span>
                <button type="button" className="an-chip" onClick={() => set({ style: "", genre: "auto", palette: "auto", pace: "auto", fps: 0 })}>رجّع الكل تلقائي</button>
                <button type="button" className="an-x" onClick={() => setOpen(null)} aria-label="سكّر">✕</button>
              </span>
            </header>
            <div className="an-sheet-body">
              <nav>
                {TABS.map((t) => (
                  <button key={t.id} type="button" className={open === t.id ? "on" : ""} onClick={() => setOpen(t.id)}>{t.icon} {t.label}</button>
                ))}
              </nav>
              <div className="an-pane">
                {open === "style" && (
                  <div className="an-styles">
                    <button type="button" className={`an-style${!d.style ? " on" : ""}`} onClick={() => set({ style: "" })}><span className="auto">✦</span><small>تلقائي</small></button>
                    {styles.map((s) => (
                      <button key={s.id} type="button" className={`an-style${d.style === s.id ? " on" : ""}`} onClick={() => set({ style: s.id })}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                        {s.picture ? <img src={s.picture} alt="" loading="lazy" /> : <span />}
                        <small>{s.name}</small>
                      </button>
                    ))}
                  </div>
                )}
                {open === "genre" && list(GENRES, "genre")}
                {open === "palette" && list(PALETTES, "palette")}
                {open === "pace" && list(PACES, "pace")}
                {open === "fps" && (
                  <div className="an-opts">
                    {FPS_OPTIONS.map((f) => (
                      <button key={f} type="button" className={`an-opt${d.fps === f ? " on" : ""}`} onClick={() => set({ fps: f })}>{fpsLabel(f)}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <footer><button type="button" className="an-gen" onClick={() => setOpen(null)}>تم</button></footer>
          </div>
        </div>
      )}
    </div>
  );
}

/** Signing in from Instagram's, TikTok's… own browser: Google refuses there, so the same idea opens in the phone's browser. */
function OpenOutside({ link, login, onClose }: { link: string; login: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  // the page's address is that link too, so the app's own «افتح في المتصفح» does the same (past the ad pixels, which listen
  // on the page's own history: this link opens the person's idea, so it is nobody's page view)
  useEffect(() => {
    const before = window.location.pathname + window.location.search;
    const address = (to: string) => History.prototype.replaceState.call(window.history, window.history.state, "", to);
    const u = new URL(link);
    address(u.pathname + u.search);
    return () => address(before);
  }, [link]);
  return (
    <div className="an-modal" role="dialog" aria-modal="true" aria-label="سجّل دخولك" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="an-sheet an-out">
        <b>فكرتك محفوظة. باقي تسجّل دخولك</b>
        <p>جوجل ما يسمح بالدخول من داخل التطبيق. افتح الصفحة في متصفح جوالك، وتلقى فكرتك نفسها هناك.</p>
        <button type="button" className="an-gen" onClick={() => window.location.assign(outsideLink(link, navigator.userAgent))}>🌐 افتح في المتصفح</button>
        <p>لو ما انفتح: اضغط ⋯ فوق واختر «فتح في المتصفح».</p>
        <div className="an-row">
          <button type="button" className="an-chip" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true), () => {})}>{copied ? "✓ نُسخ الرابط" : "🔗 انسخ الرابط"}</button>
          <a className="an-chip" href={login}>ادخل بالإيميل من هنا</a>
          <button type="button" className="an-chip" onClick={onClose}>رجوع</button>
        </div>
      </div>
    </div>
  );
}

/** A chip that opens a small list under it (the length, the quality). */
function Drop<T extends string | number>({ label, icon, value, options, onPick }: { label: string; icon: string; value: T; options: { v: T; t: string; short: string }[]; onPick: (v: T) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [open]);
  const now = options.find((o) => o.v === value);
  return (
    <span className="an-drop" ref={box}>
      <button type="button" className={"an-chip" + (open ? " on" : "")} onClick={() => setOpen((o) => !o)} aria-label={label} aria-expanded={open}>{icon} {now?.short ?? String(value)} ▾</button>
      {open && (
        <ul className="an-list" role="listbox" aria-label={label}>
          {options.map((o) => (
            <li key={String(o.v)}><button type="button" role="option" aria-selected={o.v === value} className={o.v === value ? "on" : ""} onClick={() => { onPick(o.v); setOpen(false); }}>{o.t}</button></li>
          ))}
        </ul>
      )}
    </span>
  );
}
