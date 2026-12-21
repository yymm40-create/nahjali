"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { postJson } from "@/lib/fetch";

// what a visitor wrote and chose, kept through the sign-in so the project starts by itself when they come back
const KEEP = "jawad:anime-pending";

type Style = { id: string; name: string; picture: string | null };
type Draft = { idea: string; terms: string; style: string; ratio: string; length: string; auto: boolean };

const RATIOS = [
  { id: "16:9", label: "عرضي 16:9" },
  { id: "9:16", label: "طولي 9:16" },
  { id: "1:1", label: "مربع 1:1" },
];
const LENGTHS = ["15 ثانية", "30 ثانية", "دقيقة", "حلقة كاملة"];

/** «ستوديو الأنمي»: one chat box to the director, with «الشروط · الستايل · المدة · أوتو» under it (the owner, 21 December 2026).
 *  Everything works signed out; «إرسال» keeps what they wrote, asks for the sign-in once, then starts the project. */
export default function NewAnime({ login = null, styles }: { login?: string | null; styles: Style[] }) {
  const router = useRouter();
  const [d, setD] = useState<Draft>({ idea: "", terms: "", style: styles[2]?.id ?? styles[0]?.id ?? "", ratio: "16:9", length: "30 ثانية", auto: true });
  const [open, setOpen] = useState<"" | "terms" | "style" | "length">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const resumed = useRef(false);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  async function start(x: Draft) {
    setBusy(true);
    setError("");
    const idea = [x.idea.trim(), x.terms.trim() && `الشروط: ${x.terms.trim()}`, !x.auto && `المدة: ${x.length}`].filter(Boolean).join("\n\n");
    try {
      const r = await postJson<{ id: string }>("/api/film/anime", { idea, ratio: x.ratio, ...(x.auto ? {} : { style: x.style }) });
      try { localStorage.removeItem(KEEP); } catch {}
      router.push(`/jawad-ai/anime/${r.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر.");
      setBusy(false);
    }
  }

  // back from the sign-in: what they wrote before comes back and goes to the director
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

  const chosen = styles.find((s) => s.id === d.style);
  const chip = (on: boolean) => `an-chip${on ? " on" : ""}`;

  return (
    <div className="an-chat">
      {open === "terms" && (
        <div className="an-pop">
          <b>📜 الشروط</b>
          <textarea rows={3} value={d.terms} onChange={(e) => set({ terms: e.target.value })} placeholder="وش لازم يلتزم فيه المخرج؟ مثل: بدون موسيقى، الشخصية لابسة أبيض، النهاية في الليل…" />
          <div className="an-row">
            {RATIOS.map((r) => (
              <button key={r.id} type="button" className={chip(d.ratio === r.id)} onClick={() => set({ ratio: r.id })}>{r.label}</button>
            ))}
          </div>
        </div>
      )}
      {open === "style" && (
        <div className="an-pop">
          <b>🎨 الستايل</b>
          <div className="an-styles">
            {styles.map((s) => (
              <button key={s.id} type="button" className={`an-style${d.style === s.id && !d.auto ? " on" : ""}`} onClick={() => { set({ style: s.id, auto: false }); setOpen(""); }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                {s.picture ? <img src={s.picture} alt="" loading="lazy" /> : <span />}
                <small>{s.name}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {open === "length" && (
        <div className="an-pop">
          <b>⏱ المدة</b>
          <div className="an-row">
            {LENGTHS.map((l) => (
              <button key={l} type="button" className={chip(d.length === l && !d.auto)} onClick={() => { set({ length: l, auto: false }); setOpen(""); }}>{l}</button>
            ))}
          </div>
        </div>
      )}

      <div className="an-box">
        <textarea
          rows={3}
          value={d.idea}
          onChange={(e) => set({ idea: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          placeholder="اكتب للمخرج… فكرتك، أو الصق السكربت كامل"
          aria-label="اكتب للمخرج"
        />
        <div className="an-bar">
          <div className="an-row">
            <button type="button" className={chip(open === "terms" || !!d.terms.trim())} onClick={() => setOpen(open === "terms" ? "" : "terms")}>📜 الشروط</button>
            <button type="button" className={chip(open === "style" || !d.auto)} onClick={() => setOpen(open === "style" ? "" : "style")}>🎨 {d.auto || !chosen ? "الستايل" : chosen.name}</button>
            <button type="button" className={chip(open === "length")} onClick={() => setOpen(open === "length" ? "" : "length")}>⏱ {d.auto ? "المدة" : d.length}</button>
            <button type="button" className={`an-auto${d.auto ? " on" : ""}`} role="switch" aria-checked={d.auto} onClick={() => set({ auto: !d.auto })}>
              <span className="sw" aria-hidden />أوتو
            </button>
          </div>
          <button type="button" className="an-send" onClick={send} disabled={busy || !d.idea.trim()} aria-label="أرسل للمخرج">{busy ? "⏳" : "↑"}</button>
        </div>
      </div>
      {error && <p className="an-err">{error}</p>}
    </div>
  );
}
