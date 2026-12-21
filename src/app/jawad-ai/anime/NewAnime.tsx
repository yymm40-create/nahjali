"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/fetch";
import { FPS_OPTIONS, GENRES, PACES, PALETTES, type Choice } from "@config/film-anime-studio";

// what a visitor wrote and chose, kept through the sign-in so the generation starts by itself when they come back
const KEEP = "jawad:anime-pending";

type Style = { id: string; name: string; picture: string | null };
type Draft = { idea: string; style: string; genre: string; palette: string; pace: string; fps: number; ratio: string; seconds: number; takes: number };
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
const fpsLabel = (f: number) => (f ? `${f} بالثانية` : "تلقائي");
const choiceLabel = (list: Choice[], id: string) => list.find((c) => c.id === id)?.label ?? "تلقائي";

/** «ستوديو الأنمي»: one box, like Higgsfield's Anime Studio (the owner, 21 December 2026: «رح ستوديو انمي وشف المحادثة
 *  كيف»): the look above it (الستايل · النوع · الألوان ‹ الإيقاع · الرسمات) opens in a window on the same page, the shot
 *  under it (النسبة · المدة · المحاولات), and «ولّد» makes the project and starts the video at once — no page asks again.
 *  Signed out, everything works; «ولّد» keeps it all, asks for the sign-in once, then generates. */
/** `free`: the lengths a running «لامحدود» pass makes free (♾️ beside them); the rest is paid as usual. */
export default function NewAnime({ login = null, styles, free = [] }: { login?: string | null; styles: Style[]; free?: number[] }) {
  const router = useRouter();
  const [d, setD] = useState<Draft>({ idea: "", style: "", genre: "auto", palette: "auto", pace: "auto", fps: 0, ratio: "16:9", seconds: 0, takes: 1 });
  const [open, setOpen] = useState<Tab | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const resumed = useRef(false);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  async function start(x: Draft) {
    setBusy(true);
    setError("");
    try {
      const builder = { ...(x.style ? { style: x.style } : {}), genre: x.genre, palette: x.palette, pace: x.pace, fps: x.fps };
      const r = await postJson<{ id: string; warning?: string }>("/api/film/anime", { idea: x.idea, ratio: x.ratio, quick: { builder, seconds: x.seconds, takes: x.takes } });
      try { localStorage.removeItem(KEEP); } catch {}
      router.push(`/jawad-ai/anime/${r.id}${r.warning ? `?w=${encodeURIComponent(r.warning)}` : ""}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر.");
      setBusy(false);
    }
  }

  // back from the sign-in: what they wrote and chose comes back and goes straight to the generation
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    let kept: Draft | null = null;
    try { kept = JSON.parse(localStorage.getItem(KEEP) || "null"); } catch {}
    if (!kept?.idea) return;
    setD(kept);
    if (!login) void start(kept);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  function send() {
    if (!d.idea.trim() || busy) return;
    if (login) {
      try { localStorage.setItem(KEEP, JSON.stringify(d)); } catch {}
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
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          placeholder="اكتب الفيديو اللي تبيه… فكرتك أو المشهد كامل"
          aria-label="اكتب الفيديو اللي تبيه"
        />
        <div className="an-bar">
          <div className="an-row">
            <button type="button" className="an-chip" onClick={() => set({ ratio: RATIOS[(RATIOS.indexOf(d.ratio) + 1) % RATIOS.length] })} aria-label="النسبة">▭ {d.ratio}</button>
            <Drop label="المدة" icon="⏱" value={d.seconds} options={SECONDS.map((n) => ({ v: n, t: (n ? `${n} ثانية` : "تلقائي") + (free.includes(n) ? " ♾️" : ""), short: (n ? `${n} ث` : "تلقائي") + (free.includes(n) ? " ♾️" : "") }))} onPick={(v) => set({ seconds: v })} />
            <span className="an-count">
              <button type="button" onClick={() => set({ takes: Math.max(1, d.takes - 1) })} aria-label="أقل">−</button>
              <b>{d.takes}/4</b>
              <button type="button" onClick={() => set({ takes: Math.min(4, d.takes + 1) })} aria-label="أكثر">+</button>
            </span>
          </div>
          <button type="button" className="an-gen" onClick={send} disabled={busy || !d.idea.trim()}>{busy ? "⏳" : "ولّد ✦"}</button>
        </div>
      </div>
      {error && <p className="an-err">{error}</p>}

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
