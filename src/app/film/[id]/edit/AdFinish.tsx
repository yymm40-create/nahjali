"use client";

// «✨ لمسات الإعلان»: the ad path's last step, OPTIONAL and part by part (nothing is preselected): a voice-over, music,
// sound touches, layers placed by dragging on the video (the brand's logo, price, Tabby/Tamara, contact, a call to
// action, free text, the person's own pictures, a picture from «أعمالي», one made here), an end card; then the render
// (in the browser) is kept as the ad's final video. «تخطّ» leaves the ad as it is.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, postJson } from "@/lib/fetch";
import { putSigned } from "@/lib/r2-relay";
import Coined from "@/components/Coined";
import { credits } from "@/lib/film/credits";
import { ELEVEN_PRICE } from "@config/jawad/generators";
import RefAdder, { type WorkSource } from "@/components/jawad/studio/RefAdder";
import { AD_FINISH, EMPTY_FINISH, ENTERS, LAYER_KINDS, BNPL_MARKS, endCardLayout, type AdFinish as Finish, type Enter, type Layer, type LayerKind, type MediaRef, type VoLine } from "@/lib/film/ad-finish";
import { drawFrame, drawLayers, layerBox, loadFinishFonts, loadPictures, mediaKey, type Pictures } from "./ad-draw";
import { mixSound, placedLines, renderAd, startsOf } from "./ad-render";

interface State {
  finish: Finish;
  sources: { url: string; label: string }[];
  final: { url: string; createdAt: string } | null;
  brand: { role: string; name: string; media: MediaRef }[];
  links: Record<string, string>;
  sfx: Record<"whoosh" | "pop" | "glint", string>;
  voicesOn: boolean;
  voices: { value: string; name: string; group: string }[];
  draft: string[];
  language: string;
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const key = () => `k${uid()}`.slice(0, 40);
const fmt = (s: number) => s.toFixed(1);
const IMAGE_USD = 0.07;

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 font-extrabold">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

export default function AdFinish({ filmId }: { filmId: string }) {
  const url = `/api/film/projects/${filmId}/ad/finish`;
  const [open, setOpen] = useState(false);
  const [st, setSt] = useState<State | null>(null);
  const [f, setF] = useState<Finish>(EMPTY_FINISH);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    if (!open || st) return;
    api<State>(url)
      .then((s) => {
        setSt(s);
        setF(s.finish);
        setLinks(s.links);
      })
      .catch((e: Error) => setError(e.message));
  }, [open, st, url]);

  const change = (next: Finish | ((x: Finish) => Finish)) => {
    setF(next);
    setSaved(false);
  };
  const post = useCallback(<T,>(body: Record<string, unknown>) => postJson<T>(url, body), [url]);

  // ── the player: the sources one after the other, the layers drawn over them ──
  const [durations, setDurations] = useState<number[]>([]);
  const total = durations.length && st && durations.length === st.sources.length ? durations.reduce((a, b) => a + b, 0) : 0;
  const starts = useMemo(() => startsOf(durations.map((d) => ({ duration: d }))), [durations]);
  useEffect(() => {
    if (!st?.sources.length) return;
    let stop = false;
    Promise.all(
      st.sources.map(
        (s) =>
          new Promise<number>((res) => {
            const v = document.createElement("video");
            v.preload = "metadata";
            v.onloadedmetadata = () => res(v.duration || 0);
            v.onerror = () => res(0);
            v.src = s.url;
          }),
      ),
    ).then((d) => !stop && setDurations(d));
    return () => {
      stop = true;
    };
  }, [st]);

  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [clip, setClip] = useState(0);
  const [time, setTime] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const pics = useRef<Pictures>(new Map());
  const [picsTick, setPicsTick] = useState(0);
  // Tabby's official file is in the repo (public/brand/bnpl): until then its badge stays off
  const [tabbyReady, setTabbyReady] = useState(false);
  useEffect(() => {
    void loadFinishFonts();
  }, []);
  useEffect(() => {
    if (!st) return;
    loadPictures(f, links, pics.current).then((p) => {
      pics.current = p;
      setTabbyReady(p.has(`static:${BNPL_MARKS.tabby}`));
      setPicsTick((n) => n + 1);
    });
  }, [f, links, st]);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const c = canvas.current;
      const v = video.current;
      if (c && v && v.videoWidth) {
        if (c.width !== v.videoWidth) {
          c.width = v.videoWidth;
          c.height = v.videoHeight;
        }
        const ctx = c.getContext("2d")!;
        const t = (starts[clip] ?? 0) + v.currentTime;
        ctx.clearRect(0, 0, c.width, c.height);
        drawFrame(ctx, v, c.width, c.height, f, t, total || v.duration);
        drawLayers(ctx, f, t, c.width, c.height, pics.current, sel);
        setTime((old) => (Math.abs(old - t) > 0.04 ? t : old));
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [f, clip, starts, total, sel, picsTick]);

  const seek = (t: number) => {
    let i = starts.findLastIndex((s) => s <= t + 1e-6);
    if (i < 0) i = 0;
    setClip(i);
    requestAnimationFrame(() => {
      if (video.current) video.current.currentTime = Math.max(0, t - (starts[i] ?? 0));
    });
  };

  // dragging a layer on the frame
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const toFrame = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const onDown = (e: React.PointerEvent) => {
    const c = canvas.current;
    if (!c) return;
    const p = toFrame(e);
    const hit = [...f.layers].reverse().find((l) => {
      const b = layerBox(l, c.width, c.height, pics.current);
      return Math.abs(p.x * c.width - b.cx) <= b.w / 2 && Math.abs(p.y * c.height - b.cy) <= Math.max(b.h, 20) / 2;
    });
    if (!hit) return setSel(null);
    setSel(hit.id);
    drag.current = { id: hit.id, dx: p.x - hit.x, dy: p.y - hit.y };
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const p = toFrame(e);
    const d = drag.current;
    change((x) => ({ ...x, layers: x.layers.map((l) => (l.id === d.id ? { ...l, x: Math.min(1, Math.max(0, p.x - d.dx)), y: Math.min(1, Math.max(0, p.y - d.dy)) } : l)) }));
  };

  // ── layers ──
  const setLayer = (id: string, patch: Partial<Layer>) => change((x) => ({ ...x, layers: x.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  const addLayer = (kind: LayerKind, extra: Partial<Layer> = {}) => {
    if (f.layers.length >= AD_FINISH.layersMax) return setError(`أكثر شي ${AD_FINISH.layersMax} عنصر.`);
    const from = Math.min(Math.max(0, time), Math.max(0, total - 1));
    const l: Layer = { id: uid(), kind, x: 0.5, y: 0.5, w: kind === "logo" ? 0.3 : kind === "text" ? 0.6 : 0.5, from, to: Math.min(total || from + 3, from + 3), enter: "pop", float: false, glint: false, ...extra };
    change((x) => ({ ...x, layers: [...x.layers, l] }));
    setSel(l.id);
  };
  const move = (id: string, dir: 1 | -1) =>
    change((x) => {
      const i = x.layers.findIndex((l) => l.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= x.layers.length) return x;
      const layers = [...x.layers];
      [layers[i], layers[j]] = [layers[j], layers[i]];
      return { ...x, layers };
    });
  const selected = f.layers.find((l) => l.id === sel) ?? null;
  const logos = (st?.brand ?? []).filter((b) => b.role === "logo");

  function addEndCard() {
    if (!total) return;
    const aspect = canvas.current?.width ? canvas.current.width / canvas.current.height : 9 / 16;
    const kinds: ("logo" | "price" | "bnpl" | "contact")[] = [...(logos.length ? (["logo"] as const) : []), "price", "bnpl", "contact"];
    const pos = endCardLayout(aspect, kinds);
    const from = Math.max(0, total - f.endCard.seconds);
    const made: Layer[] = kinds.map((k) => ({
      id: uid(), kind: k, ...pos[k], from: Math.min(total - 0.3, from + 0.3 + pos[k].delay), to: total, enter: k === "logo" ? "drop" : "pop", float: k === "logo", glint: k !== "contact", endCard: true,
      ...(k === "logo" ? { media: logos[0].media } : k === "bnpl" ? { tabby: true, tamara: true } : {}),
    }));
    change((x) => ({ ...x, endCard: { ...x.endCard, on: true }, layers: [...x.layers.filter((l) => !l.endCard), ...made] }));
  }

  // ── files: the person's own (upload), from «أعمالي», or made here ──
  const [adder, setAdder] = useState<null | "image" | "audio-vo" | "audio-music">(null);
  async function uploadOwn(file: File): Promise<MediaRef> {
    const mime = file.type || (file.name.toLowerCase().endsWith(".wav") ? "audio/wav" : "audio/mpeg");
    const up = await post<{ path: string; token: string }>({ action: "upload_url", mime });
    if (!(await putSigned(up.token, file, mime))?.ok) throw new Error("تعذّر رفع الملف؛ تأكد من الإنترنت.");
    const media: MediaRef = { src: "film", path: up.path };
    const r = await post<{ links: Record<string, string> }>({ action: "links", refs: [media] });
    setLinks((l) => ({ ...l, ...r.links }));
    return media;
  }
  const audioSeconds = (file: File) =>
    new Promise<number>((res) => {
      const a = new Audio(URL.createObjectURL(file));
      a.onloadedmetadata = () => res(a.duration || 0);
      a.onerror = () => res(0);
    });
  async function onFiles(files: File[]) {
    const kind = adder;
    setAdder(null);
    setError("");
    try {
      for (const file of files.slice(0, 6)) {
        setBusy("نرفع…");
        const media = await uploadOwn(file);
        if (kind === "image") addLayer("image", { media, w: 0.4 });
        else if (kind === "audio-vo") change((x) => ({ ...x, vo: { ...x.vo, on: true, own: { ...media, durationSec: 0 } } }));
        else if (kind === "audio-music") change((x) => ({ ...x, music: { ...x.music, on: true, audio: media } }));
        if (kind === "audio-vo") {
          const d = await audioSeconds(file);
          change((x) => ({ ...x, vo: { ...x.vo, own: x.vo.own ? { ...x.vo.own, durationSec: d } : x.vo.own } }));
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function onPickWork(source: WorkSource): Promise<string | null> {
    const kind = adder;
    try {
      const r = await postJson<{ upload: { id: string; url: string | null; status: string; error: string | null; kind: string; durationMs: number | null } }>("/api/jawad/uploads/from-output", source);
      if (r.upload.status !== "ready") return r.upload.error ?? "ما انقبل الملف.";
      const media: MediaRef = { src: "upload", id: r.upload.id };
      if (r.upload.url) setLinks((l) => ({ ...l, [mediaKey(media)]: r.upload.url! }));
      setAdder(null);
      if (kind === "image") addLayer("image", { media, w: 0.4 });
      else if (kind === "audio-vo") change((x) => ({ ...x, vo: { ...x.vo, on: true, own: { ...media, durationSec: (r.upload.durationMs ?? 0) / 1000 } } }));
      else if (kind === "audio-music") change((x) => ({ ...x, music: { ...x.music, on: true, audio: media } }));
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }
  const [imgPrompt, setImgPrompt] = useState("");
  const [imgCut, setImgCut] = useState(true);
  const [imgBrand, setImgBrand] = useState(false);
  async function makeImage() {
    setError("");
    setBusy("نصنع الصورة… (دقيقة تقريبًا)");
    try {
      const r = await post<{ media: MediaRef; url: string }>({ action: "image", prompt: imgPrompt, cutout: imgCut, withBrand: imgBrand, key: key() });
      setLinks((l) => ({ ...l, [mediaKey(r.media)]: r.url }));
      addLayer("image", { media: r.media, w: 0.4 });
      setImgPrompt("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  // ── voice-over ──
  const setLine = (id: string, patch: Partial<VoLine>) => change((x) => ({ ...x, vo: { ...x.vo, lines: x.vo.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) } }));
  async function speak(l: VoLine) {
    if (!f.vo.voice) return setError("اختر الصوت أول.");
    setError("");
    setBusy("نولّد الصوت…");
    try {
      const r = await post<{ audio: MediaRef; durationSec: number; url: string }>({ action: "voice", say: l.say.trim() || l.text, voice: f.vo.voice, key: key() });
      setLinks((x) => ({ ...x, [mediaKey(r.audio)]: r.url }));
      setLine(l.id, { audio: r.audio, durationSec: r.durationSec });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  const placed = useMemo(() => (total ? placedLines(f, starts, total) : []), [f, starts, total]);

  // ── music ──
  async function makeMusic() {
    setError("");
    setBusy("نصنع الموسيقى…");
    try {
      const r = await post<{ audio: MediaRef; url: string }>({ action: "music", prompt: f.music.prompt, seconds: Math.ceil(total || 30), key: key() });
      setLinks((x) => ({ ...x, [mediaKey(r.audio)]: r.url }));
      change((x) => ({ ...x, music: { ...x.music, audio: r.audio } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  // ── listen, save, render ──
  const srcs = () => ({ videos: (st?.sources ?? []).map((s, i) => ({ url: s.url, duration: durations[i] ?? 0 })), links, sfx: st!.sfx });
  const listening = useRef<AudioBufferSourceNode | null>(null);
  async function listen() {
    if (listening.current) {
      listening.current.stop();
      listening.current = null;
      video.current?.pause();
      return;
    }
    setBusy("نجهّز الصوت…");
    try {
      const buf = await mixSound(f, srcs(), null, total);
      const ac = new AudioContext();
      const node = ac.createBufferSource();
      node.buffer = buf;
      node.connect(ac.destination);
      seek(0);
      if (video.current) video.current.muted = true;
      await video.current?.play().catch(() => {});
      node.start();
      node.onended = () => {
        listening.current = null;
        if (video.current) video.current.muted = false;
      };
      listening.current = node;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function save() {
    setError("");
    setBusy("نحفظ…");
    try {
      await post({ action: "save", finish: f });
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  const [progress, setProgress] = useState(0);
  const [finalUrl, setFinalUrl] = useState<string | null>(null);
  async function render() {
    setError("");
    setBusy("نصدّر…");
    try {
      await post({ action: "save", finish: f });
      setSaved(true);
      const { blob, duration } = await renderAd(f, srcs(), setProgress);
      const up = await post<{ path: string; token: string }>({ action: "final_url" });
      if (!(await putSigned(up.token, blob, "video/mp4"))?.ok) throw new Error("تعذّر رفع الفيديو؛ تأكد من الإنترنت.");
      await post({ action: "final_done", path: up.path, durationSec: duration });
      setFinalUrl(URL.createObjectURL(blob));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
      setProgress(0);
    }
  }

  const voPrice = f.vo.lines.filter((l) => !l.audio).reduce((n, l) => n + ((l.say.trim() || l.text).length / 1000) * ELEVEN_PRICE.v4PerKChars, 0);
  const musicPrice = (Math.ceil(total || 30) / 60) * ELEVEN_PRICE.musicPerMin;

  if (!open) {
    return (
      <section className="card space-y-2 p-4">
        <h2 className="font-extrabold">✨ لمسات الإعلان (اختيارية)</h2>
        <p className="text-sm font-bold text-muted">تعليق صوتي، موسيقى، مؤثرات، والشعار والسعر وتابي وتمارا ورقمك فوق الفيديو، كلها بالكود وبالمكان اللي تبيه. اختر اللي تبي بس؛ وإذا إعلانك جاهز كذا تخطّاها.</p>
        <button type="button" className="btn btn-secondary w-full" onClick={() => setOpen(true)}>✨ افتح اللمسات</button>
      </section>
    );
  }
  if (!st) return <section className="card p-4 text-sm font-bold">{error ? <span className="error-box">{error}</span> : "لحظة…"}</section>;
  if (!st.sources.length) return <section className="card p-4 text-sm font-bold text-muted">ما فيه فيديو للإعلان بعد. ولّد اللقطات أو احفظ «المشهد الناجح» أول.</section>;

  return (
    <section className="card space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-extrabold">✨ لمسات الإعلان</h2>
        <button type="button" className="btn btn-ghost min-h-9 px-3 text-sm" onClick={() => setOpen(false)}>تخطّ ✕</button>
      </div>
      <p className="text-xs font-bold text-muted">كل جزء اختياري: فعّل اللي تبيه بس. اسحب أي عنصر على الفيديو لمكانه.</p>

      {/* the player */}
      <div className="relative overflow-hidden rounded-xl bg-black">
        <video
          ref={video}
          src={st.sources[clip]?.url}
          playsInline
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
          onEnded={() => {
            if (clip + 1 < st.sources.length) {
              setClip(clip + 1);
              requestAnimationFrame(() => video.current?.play().catch(() => {}));
            }
          }}
        />
        <canvas ref={canvas} className="block w-full touch-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => (drag.current = null)} aria-label="معاينة الإعلان" />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
        <button type="button" className="btn btn-secondary min-h-9 px-3 text-sm" onClick={() => (video.current?.paused ? video.current.play().catch(() => {}) : video.current?.pause())}>⏯</button>
        <button type="button" className="btn btn-secondary min-h-9 px-3 text-sm" disabled={!!busy || !total} onClick={listen}>🔊 اسمع مع الصوت</button>
        <input type="range" min={0} max={total || 1} step={0.05} value={Math.min(time, total || 1)} onChange={(e) => seek(Number(e.target.value))} className="flex-1" aria-label="الوقت" />
        <span dir="ltr" className="chip">{fmt(time)} / {fmt(total)}s</span>
      </div>

      {/* layers */}
      <div className="space-y-2 rounded-2xl border border-line p-3">
        <p className="font-extrabold">🧩 العناصر</p>
        <div className="flex flex-wrap gap-2">
          {LAYER_KINDS.filter((k) => k.id !== "image").map((k) => (
            <button key={k.id} type="button" className="btn btn-secondary min-h-9 px-3 text-sm" disabled={k.id === "logo" && !logos.length} title={k.id === "logo" && !logos.length ? "ارفع شعارك في «صور براندك» أول" : ""}
              onClick={() => addLayer(k.id, k.id === "logo" ? { media: logos[0].media } : k.id === "bnpl" ? { tamara: true, tabby: true } : k.id === "cta" ? { text: "اطلب الحين" } : {})}>
              {k.icon} {k.ar}
            </button>
          ))}
          <button type="button" className="btn btn-secondary min-h-9 px-3 text-sm" onClick={() => setAdder("image")}>🖼️ صورة من جهازك أو أعمالك</button>
          {st.brand.filter((b) => b.role !== "logo").map((b, i) => (
            <button key={i} type="button" className="btn btn-ghost min-h-9 px-3 text-sm" onClick={() => addLayer("image", { media: b.media, w: 0.4 })}>📦 {b.name || "صورة البراند"}</button>
          ))}
        </div>
        <details className="rounded-xl border border-line p-2 text-sm">
          <summary className="font-extrabold">🎨 اصنع صورة لعنصر (GPT Image)</summary>
          <textarea className="field mt-2 min-h-14 text-sm" maxLength={1500} value={imgPrompt} onChange={(e) => setImgPrompt(e.target.value)} placeholder="مثلًا: قطرة ماء لامعة ثلاثية الأبعاد" />
          <label className="flex items-center gap-2"><input type="checkbox" checked={imgCut} onChange={(e) => setImgCut(e.target.checked)} /> مفرّغة (بدون خلفية)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={imgBrand} onChange={(e) => setImgBrand(e.target.checked)} /> مع صور منتجي وشعاري مرجع</label>
          <button type="button" className="btn btn-secondary mt-2 w-full" disabled={!imgPrompt.trim() || !!busy} onClick={makeImage}>اصنعها · ≈ <Coined text={credits(IMAGE_USD, "image")} /></button>
        </details>
        {f.layers.length > 0 && (
          <ol className="space-y-1 text-sm">
            {[...f.layers].reverse().map((l) => (
              <li key={l.id}>
                <button type="button" className={`w-full rounded-lg border px-2 py-1 text-start ${sel === l.id ? "border-gold bg-gold/10" : "border-line"}`} onClick={() => { setSel(l.id); seek(l.from + 0.6); }}>
                  {LAYER_KINDS.find((k) => k.id === l.kind)?.icon} {LAYER_KINDS.find((k) => k.id === l.kind)?.ar}{l.endCard ? " · بطاقة النهاية" : ""} · <span dir="ltr">{fmt(l.from)}–{fmt(l.to)}s</span>
                </button>
              </li>
            ))}
          </ol>
        )}
        {selected && (
          <div className="space-y-2 rounded-xl border-2 border-gold p-2 text-sm">
            {(selected.kind === "text" || selected.kind === "cta" || selected.kind === "bnpl") && (
              <input className="field" maxLength={AD_FINISH.textMax} value={selected.text ?? ""} placeholder={selected.kind === "bnpl" ? "قسّطها مع" : selected.kind === "cta" ? "اطلب الحين" : "النص"} onChange={(e) => setLayer(selected.id, { text: e.target.value })} />
            )}
            {selected.kind === "price" && (
              <div className="grid grid-cols-3 gap-2">
                <input className="field" value={selected.price ?? ""} placeholder="السعر" onChange={(e) => setLayer(selected.id, { price: e.target.value })} />
                <input className="field" value={selected.oldPrice ?? ""} placeholder="قبل (يتشطّب)" onChange={(e) => setLayer(selected.id, { oldPrice: e.target.value })} />
                <input className="field" value={selected.currency ?? ""} placeholder="العملة" onChange={(e) => setLayer(selected.id, { currency: e.target.value })} />
              </div>
            )}
            {selected.kind === "contact" && (
              <div className="grid grid-cols-2 gap-2">
                <input className="field" value={selected.branch ?? ""} placeholder="الفرع" onChange={(e) => setLayer(selected.id, { branch: e.target.value })} />
                <input className="field" dir="ltr" value={selected.phone ?? ""} placeholder="05…" onChange={(e) => setLayer(selected.id, { phone: e.target.value })} />
              </div>
            )}
            {selected.kind === "bnpl" && (
              <div className="flex flex-wrap gap-3">
                <label className="flex items-center gap-1"><input type="checkbox" checked={selected.tamara !== false} onChange={(e) => setLayer(selected.id, { tamara: e.target.checked })} /> tamara</label>
                <label className="flex items-center gap-1"><input type="checkbox" checked={selected.tabby !== false} disabled={!tabbyReady} onChange={(e) => setLayer(selected.id, { tabby: e.target.checked })} /> tabby{!tabbyReady ? " (شعارها الرسمي ما انضاف بعد)" : ""}</label>
              </div>
            )}
            {selected.kind === "logo" && logos.length > 1 && (
              <select className="field" value={selected.media ? mediaKey(selected.media) : ""} onChange={(e) => setLayer(selected.id, { media: logos.find((b) => mediaKey(b.media) === e.target.value)?.media })}>
                {logos.map((b, i) => <option key={i} value={mediaKey(b.media)}>{b.name || `شعار ${i + 1}`}</option>)}
              </select>
            )}
            {["price", "cta", "text", "bnpl"].includes(selected.kind) && (
              <label className="flex items-center gap-2">اللون <input type="color" value={selected.color ?? (selected.kind === "cta" ? "#12b3a8" : selected.kind === "text" ? "#ffffff" : "#0b2a6b")} onChange={(e) => setLayer(selected.id, { color: e.target.value })} /></label>
            )}
            <label className="flex items-center gap-2">الحجم <input type="range" min={0.05} max={1} step={0.01} value={selected.w} onChange={(e) => setLayer(selected.id, { w: Number(e.target.value) })} className="flex-1" /></label>
            <div className="flex flex-wrap items-center gap-2">
              <span>من</span><input className="field w-20" type="number" step={0.1} min={0} max={total} value={fmt(selected.from)} onChange={(e) => setLayer(selected.id, { from: Math.max(0, Number(e.target.value)) })} />
              <span>إلى</span><input className="field w-20" type="number" step={0.1} min={0} max={total} value={fmt(selected.to)} onChange={(e) => setLayer(selected.id, { to: Math.min(total, Number(e.target.value)) })} />
              <button type="button" className="btn btn-ghost min-h-8 px-2 text-xs" onClick={() => setLayer(selected.id, { from: Math.round(time * 10) / 10 })}>📍 يبدأ هنا</button>
              <button type="button" className="btn btn-ghost min-h-8 px-2 text-xs" onClick={() => setLayer(selected.id, { to: Math.round(time * 10) / 10 })}>📍 ينتهي هنا</button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select className="field w-auto" value={selected.enter} onChange={(e) => setLayer(selected.id, { enter: e.target.value as Enter })} aria-label="الدخول">
                {ENTERS.map((x) => <option key={x.id} value={x.id}>{x.ar}</option>)}
              </select>
              <label className="flex items-center gap-1"><input type="checkbox" checked={selected.float} onChange={(e) => setLayer(selected.id, { float: e.target.checked })} /> طفو</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={selected.glint} onChange={(e) => setLayer(selected.id, { glint: e.target.checked })} /> لمعة</label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-ghost min-h-8 px-2 text-xs" onClick={() => move(selected.id, 1)}>⬆️ قدّام</button>
              <button type="button" className="btn btn-ghost min-h-8 px-2 text-xs" onClick={() => move(selected.id, -1)}>⬇️ ورا</button>
              <button type="button" className="btn btn-ghost min-h-8 px-2 text-xs" onClick={() => { const c = { ...selected, id: uid(), x: Math.min(1, selected.x + 0.04), y: Math.min(1, selected.y + 0.04) }; change((x) => ({ ...x, layers: [...x.layers, c] })); setSel(c.id); }}>⧉ كرّر</button>
              <button type="button" className="btn btn-ghost min-h-8 px-2 text-xs" onClick={() => { change((x) => ({ ...x, layers: x.layers.filter((l) => l.id !== selected.id) })); setSel(null); }}>🗑️ احذف</button>
            </div>
          </div>
        )}
      </div>

      {/* end card */}
      <div className="space-y-2 rounded-2xl border border-line p-3 text-sm">
        <Toggle on={f.endCard.on} label="🏁 بطاقة النهاية (تغبيش آخر لقطة)" onChange={(on) => change((x) => ({ ...x, endCard: { ...x.endCard, on }, layers: on ? x.layers : x.layers.filter((l) => !l.endCard) }))} />
        {f.endCard.on && (
          <>
            <label className="flex items-center gap-2">آخر <input className="field w-20" type="number" min={AD_FINISH.endCardSec.min} max={AD_FINISH.endCardSec.max} step={0.5} value={f.endCard.seconds} onChange={(e) => change((x) => ({ ...x, endCard: { ...x.endCard, seconds: Number(e.target.value) || AD_FINISH.endCardSec.default } }))} /> ثواني</label>
            <button type="button" className="btn btn-secondary w-full" onClick={addEndCard}>➕ رتّب عناصرها (شعار، سعر، تابي وتمارا، الفرع والرقم)</button>
          </>
        )}
      </div>

      {/* voice-over */}
      <div className="space-y-2 rounded-2xl border border-line p-3 text-sm">
        <Toggle on={f.vo.on} label="🎙️ تعليق صوتي" onChange={(on) => change((x) => ({ ...x, vo: { ...x.vo, on } }))} />
        {f.vo.on && (
          <>
            {f.vo.own ? (
              <p className="flex items-center justify-between gap-2">🎧 تسجيلك ({fmt(f.vo.own.durationSec)} ث) من البداية <button type="button" className="btn btn-ghost min-h-8 px-2 text-xs" onClick={() => change((x) => ({ ...x, vo: { ...x.vo, own: null } }))}>شيله</button></p>
            ) : (
              <>
                {st.voicesOn ? (
                  <select className="field" value={f.vo.voice} onChange={(e) => change((x) => ({ ...x, vo: { ...x.vo, voice: e.target.value } }))}>
                    <option value="">اختر الصوت…</option>
                    {st.voices.map((v) => <option key={v.value} value={v.value}>{v.group === "mine" ? "⭐ " : ""}{v.name}</option>)}
                  </select>
                ) : (
                  <p className="text-muted">أصوات ElevenLabs مو متاحة الحين؛ تقدر ترفع تسجيلك.</p>
                )}
                {f.vo.lines.map((l, i) => (
                  <div key={l.id} className="space-y-1 rounded-xl border border-line p-2">
                    <textarea className="field min-h-12" maxLength={AD_FINISH.lineMax} value={l.text} placeholder={`الجملة ${i + 1}`} onChange={(e) => setLine(l.id, { text: e.target.value, audio: undefined, durationSec: undefined })} />
                    <input className="field" maxLength={AD_FINISH.lineMax * 2} value={l.say} placeholder="النطق (اختياري): اكتبها مشكّلة، مثل «البُو خِضِرْ»" onChange={(e) => setLine(l.id, { say: e.target.value, audio: undefined, durationSec: undefined })} />
                    <div className="flex flex-wrap items-center gap-2">
                      <span>يبدأ</span>
                      <input className="field w-20" type="number" step={0.1} min={0} value={l.at ?? ""} placeholder="تلقائي" onChange={(e) => setLine(l.id, { at: e.target.value === "" ? null : Number(e.target.value) })} />
                      {l.at === null && placed.find((p) => p.id === l.id) && <span className="text-muted" dir="ltr">≈ {fmt(placed.find((p) => p.id === l.id)!.at)}s</span>}
                      {l.audio ? (
                        <audio src={links[mediaKey(l.audio)]} controls className="h-8 max-w-full" />
                      ) : (
                        <button type="button" className="btn btn-secondary min-h-8 px-2 text-xs" disabled={!!busy || !l.text.trim() || !f.vo.voice} onClick={() => speak(l)}>🎙️ ولّد · ≈ <Coined text={credits((((l.say.trim() || l.text).length) / 1000) * ELEVEN_PRICE.v4PerKChars)} /></button>
                      )}
                      <button type="button" className="btn btn-ghost min-h-8 px-2 text-xs" onClick={() => change((x) => ({ ...x, vo: { ...x.vo, lines: x.vo.lines.filter((y) => y.id !== l.id) } }))}>🗑️</button>
                    </div>
                  </div>
                ))}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-secondary min-h-9 px-3 text-sm" disabled={f.vo.lines.length >= AD_FINISH.linesMax} onClick={() => change((x) => ({ ...x, vo: { ...x.vo, lines: [...x.vo.lines, { id: uid(), text: "", say: "", at: null }] } }))}>➕ جملة</button>
                  {st.draft.length > 0 && !f.vo.lines.length && (
                    <button type="button" className="btn btn-ghost min-h-9 px-3 text-sm" onClick={() => change((x) => ({ ...x, vo: { ...x.vo, lines: st.draft.map((t) => ({ id: uid(), text: t, say: "", at: null })) } }))}>📝 عبّها من خطة الإعلان</button>
                  )}
                  {voPrice > 0 && <span className="self-center text-xs text-muted">الباقي ≈ <Coined text={credits(voPrice)} /></span>}
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-ghost min-h-9 px-3 text-sm" onClick={() => setAdder("audio-vo")}>🎧 تسجيلي أنا (ملف صوت)</button>
              <label className="flex items-center gap-2">الصوت <input type="range" min={0} max={2} step={0.05} value={f.vo.volume} onChange={(e) => change((x) => ({ ...x, vo: { ...x.vo, volume: Number(e.target.value) } }))} /></label>
            </div>
          </>
        )}
      </div>

      {/* music */}
      <div className="space-y-2 rounded-2xl border border-line p-3 text-sm">
        <Toggle on={f.music.on} label="🎵 موسيقى" onChange={(on) => change((x) => ({ ...x, music: { ...x.music, on } }))} />
        {f.music.on && (
          <>
            <textarea className="field min-h-12" maxLength={400} value={f.music.prompt} placeholder="مثلًا: موسيقى إلكترونية نظيفة ومتفائلة، إيقاع متوسط" onChange={(e) => change((x) => ({ ...x, music: { ...x.music, prompt: e.target.value } }))} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-secondary min-h-9 px-3 text-sm" disabled={!!busy || !f.music.prompt.trim() || !st.voicesOn} onClick={makeMusic}>🎼 اصنعها ({Math.ceil(total)} ث) · ≈ <Coined text={credits(musicPrice)} /></button>
              <button type="button" className="btn btn-ghost min-h-9 px-3 text-sm" onClick={() => setAdder("audio-music")}>🎧 موسيقاي (ملف)</button>
            </div>
            {f.music.audio && <audio src={links[mediaKey(f.music.audio)]} controls className="h-8 w-full" />}
            <label className="flex items-center gap-2">مستواها <input type="range" min={0} max={1.5} step={0.05} value={f.music.volume} onChange={(e) => change((x) => ({ ...x, music: { ...x.music, volume: Number(e.target.value) } }))} /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.music.duck} onChange={(e) => change((x) => ({ ...x, music: { ...x.music, duck: e.target.checked } }))} /> تنزل تحت التعليق الصوتي تلقائيًا</label>
          </>
        )}
      </div>

      {/* sound touches */}
      <div className="space-y-2 rounded-2xl border border-line p-3 text-sm">
        <Toggle on={f.sfx.on} label="🔊 لمسات صوتية (مجانية)" onChange={(on) => change((x) => ({ ...x, sfx: { ...x.sfx, on } }))} />
        {f.sfx.on && (
          <div className="flex flex-wrap gap-3">
            <label className="flex items-center gap-1"><input type="checkbox" checked={f.sfx.whoosh} onChange={(e) => change((x) => ({ ...x, sfx: { ...x.sfx, whoosh: e.target.checked } }))} /> ووش على القطعات</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={f.sfx.pop} onChange={(e) => change((x) => ({ ...x, sfx: { ...x.sfx, pop: e.target.checked } }))} /> بوب لما يطلع عنصر</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={f.sfx.glint} onChange={(e) => change((x) => ({ ...x, sfx: { ...x.sfx, glint: e.target.checked } }))} /> لمعة</label>
            <label className="flex items-center gap-2">المستوى <input type="range" min={0} max={1.5} step={0.05} value={f.sfx.volume} onChange={(e) => change((x) => ({ ...x, sfx: { ...x.sfx, volume: Number(e.target.value) } }))} /></label>
          </div>
        )}
      </div>

      <label className="flex items-center gap-2 text-sm font-bold">🔈 صوت الفيديو الأصلي <input type="range" min={0} max={1.5} step={0.05} value={f.original} onChange={(e) => change((x) => ({ ...x, original: Number(e.target.value) }))} className="flex-1" /></label>

      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" className="btn btn-secondary" disabled={!!busy || saved} onClick={save}>{saved ? "محفوظ ✓" : "💾 احفظ"}</button>
        <button type="button" className="btn btn-primary" disabled={!!busy || !total} onClick={render}>{busy && progress ? `نصدّر… ${Math.round(progress * 100)}٪` : "🎬 صدّر الإعلان النهائي (مجاني)"}</button>
      </div>
      {busy && !progress && <p className="text-sm font-bold text-muted">{busy}</p>}
      <p className="text-xs text-muted">التصدير يصير في متصفحك (خلّ الصفحة مفتوحة)، والصوت يتظبط على -14 LUFS. النسخة الأصلية تبقى، والنهائية تنحفظ مع الإعلان.</p>
      {(finalUrl || st.final?.url) && (
        <div className="space-y-2">
          <p className="font-extrabold">🏁 الإعلان النهائي</p>
          <video src={finalUrl ?? st.final!.url} controls playsInline className="w-full rounded-xl bg-black" />
          <a className="btn btn-secondary w-full" href={finalUrl ?? st.final!.url} download="ad.mp4">⬇️ حمّله</a>
        </div>
      )}
      {error && <p className="error-box text-sm">{error}</p>}

      <RefAdder
        open={adder !== null}
        onClose={() => setAdder(null)}
        title={adder === "image" ? "صورة للعنصر" : "ملف صوت"}
        kinds={[adder === "image" ? "image" : "audio"]}
        only={adder === "image" ? "image" : "audio"}
        refKinds={{ image: { allowed: adder === "image" }, video: { allowed: false, reason: "مو هنا." }, audio: { allowed: adder !== "image" } }}
        owner={false}
        multiple={adder === "image"}
        onFiles={onFiles}
        onPickWork={onPickWork}
      />
    </section>
  );
}
