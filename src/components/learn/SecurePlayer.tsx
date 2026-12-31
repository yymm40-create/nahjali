"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { thumbOf } from "@/lib/storage/public";
import { fmtDuration, reachedEnd, resumeAt, type WatchMark } from "@config/learn";
import { canPlayCourse, LearnStream, type PlayInfo } from "./stream";
import { fraction, readPrefs, savePrefs } from "./player-tools";
import { keepMark } from "./watch-store";
import { Watermark } from "./watermark";
import "./learn.css";

type Phase = "idle" | "loading" | "playing" | "error";
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const SKIP = 10;
/** the controls leave this long after the last move */
const HIDE_MS = 2600;
/** the next episode starts by itself after this many seconds */
const NEXT_IN = 6;

const ICON = {
  play: "M8 5v14l11-7z",
  pause: "M6 5h4v14H6zM14 5h4v14h-4z",
  again: "M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z",
  next: "M6 5l9 7-9 7zM16 5h2.5v14H16z",
  loud: "M3 9v6h4l5 5V4L7 9zM15 8.5a4.5 4.5 0 0 1 0 7M17.5 5.5a8.5 8.5 0 0 1 0 13",
  mute: "M3 9v6h4l5 5V4L7 9zM16 9.5l5 5M21 9.5l-5 5",
  pip: "M3 5h18v14H3zM12 12h7v5h-7z",
  full: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  small: "M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5",
} as const;
const LINES = new Set<keyof typeof ICON>(["loud", "mute", "pip", "full", "small"]);
const Icon = ({ i }: { i: keyof typeof ICON }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={LINES.has(i) ? "line" : undefined}><path d={ICON[i]} /></svg>
);

interface PipHost {
  requestWindow: (o: { width: number; height: number }) => Promise<Window>;
}
const pipHost = () => (typeof window === "undefined" ? undefined : (window as unknown as { documentPictureInPicture?: PipHost }).documentPictureInPicture);

export interface PlayerProps {
  lessonId: string;
  title: string;
  poster?: string | null;
  who: string;
  /** where this person stopped in it */
  mark?: WatchMark;
  next?: { id: string; title: string; thumb?: string | null } | null;
  onNext?: () => void;
}

/**
 * The course video, with the controls people know from YouTube. No download button, no file address, and a name tag over the picture:
 * everything the browser would offer for saving a video (its menu, its own picture-in-picture, a link to the file) is off, and the
 * pieces come locked through LearnStream (the limits: config/learn.ts). The floating small window moves this whole box, so the name tag
 * goes with it; where the browser can't do that there is no button. The iPhone gives full screen only to a bare video (which would lose
 * the tag), so there the box itself fills the screen, turned on its side.
 *
 * Every control is heard by the box itself, not through React: in the small window the box lives in another document, where React's
 * events don't reach. A control says what it does in `data-act`.
 */
export default function SecurePlayer({ lessonId, title, poster, who, mark, next, onNext }: PlayerProps) {
  const slot = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const vol = useRef<HTMLInputElement>(null);
  const stream = useRef<LearnStream | null>(null);
  const tag = useRef<Watermark | null>(null);
  const run = useRef(0);
  const locked = useRef(false);
  /** the picture really moved in this viewing: before that the video's «second 0» says nothing about the person */
  const moved = useRef(false);
  const done = useRef(false);
  const kept = useRef(0);
  const pip = useRef<Window | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touch = useRef(false);
  const tap = useRef({ at: 0, x: 0 });
  const down = useRef<{ el: Element | null; x: number; y: number }>({ el: null, x: 0, y: 0 });

  const [phase, setPhase] = useState<Phase>("idle");
  const [msg, setMsg] = useState("");
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const [paused, setPaused] = useState(true);
  const [ended, setEnded] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [rate, setRate] = useState(1);
  const [menu, setMenu] = useState(false);
  const [muted, setMuted] = useState(false);
  const [canVolume, setCanVolume] = useState(true);
  const [wait, setWait] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [full, setFull] = useState<"" | "real" | "page">("");
  const [tall, setTall] = useState(false);
  const [small, setSmall] = useState(false);
  const [canPip, setCanPip] = useState(false);
  const [awake, setAwake] = useState(true);
  const [tip, setTip] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [jump, setJump] = useState<{ side: "back" | "fwd"; sec: number; key: number } | null>(null);
  const [label, setLabel] = useState("");
  // another episode in the same box (so full screen stays): it begins clean
  const [seen, setSeen] = useState(lessonId);
  if (seen !== lessonId) {
    setSeen(lessonId);
    setPhase("loading");
    setMsg("");
    setT(0);
    setDur(0);
    setLoaded(0);
    setEnded(false);
    setLeft(null);
    setPaused(true);
    setMenu(false);
    setBuffering(false);
    setWait(false);
  }

  const stop = useCallback(() => {
    run.current++;
    tag.current?.stop();
    tag.current = null;
    stream.current?.destroy();
    stream.current = null;
    // the emptied video says «second 0» from now on: that is not where he stopped
    moved.current = false;
  }, []);

  const where = useCallback(() => {
    const v = vid.current;
    if (!v || !moved.current) return null;
    return { t: Math.round(v.currentTime * 10) / 10, done: done.current };
  }, []);
  const remember = useCallback((force = false) => {
    const w = where();
    const now = Date.now();
    if (!w || (!force && now - kept.current < 3000)) return;
    kept.current = now;
    keepMark(who, lessonId, { ...w, at: now });
  }, [lessonId, where, who]);

  const fail = useCallback((m: string) => {
    remember(true);
    stop();
    setMsg(m);
    setPhase("error");
    setPaused(true);
  }, [remember, stop]);

  const begin = useEffectEvent(async () => {
    if (!canPlayCourse()) return fail("هذا المتصفح ما يقدر يشغّل الدورات. جرّب Chrome أو Safari حديث.");
    stop();
    const mine = run.current;
    const alive = () => run.current === mine;
    setPhase("loading");
    setMsg("");
    setEnded(false);
    setLeft(null);
    moved.current = false;
    done.current = !!mark?.done;
    const v = vid.current!;
    // called in the press itself: Safari then lets the video start with its sound after the wait below
    v.load();
    try {
      const res = await fetch("/api/learn/play", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lessonId }) });
      const j = (await res.json().catch(() => ({}))) as Partial<PlayInfo> & { error?: string };
      if (!alive()) {
        // he already went to another episode: this viewing never began
        if (j.session) void fetch("/api/learn/beat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session: j.session, end: true }) }).catch(() => null);
        return;
      }
      if (!res.ok || !j.session) return fail(j.error ?? "تعذّر بدء المشاهدة.");
      const info = j as PlayInfo;
      const total = info.manifest.duration;
      const from = resumeAt(mark, total);
      setLabel(info.label);
      setDur(total);
      setT(from);
      // nothing that lets the page's own video be captured as a stream (once: the property can't be written again)
      if (!locked.current) {
        locked.current = true;
        for (const k of ["captureStream", "mozCaptureStream"]) Object.defineProperty(v, k, { value: () => { throw new Error("blocked"); }, configurable: false });
      }
      const s = new LearnStream(v, lessonId, info, { onFatal: (_w, m) => alive() && fail(m), onWait: (w) => alive() && setWait(w), where });
      stream.current = s;
      const wm = new Watermark(box.current!, info.label, (why) => {
        // the name tag was touched: stop, and tell the site (it closes this viewing and notes it)
        void s.send({ bad: why });
        fail("تم إيقاف المشاهدة لأن علامة الحساب على الفيديو تم العبث بها. أعد تحميل الصفحة للمتابعة.");
      });
      tag.current = wm;
      wm.start();
      await s.start(from);
      if (!alive()) return;
      const p = readPrefs();
      v.defaultPlaybackRate = p.rate; // (a new source goes back to the default one)
      v.playbackRate = p.rate;
      v.muted = p.muted;
      v.volume = p.volume;
      if (vol.current) vol.current.value = String(p.muted ? 0 : p.volume);
      setRate(p.rate);
      setMuted(p.muted);
      setPhase((x) => (x === "loading" ? "playing" : x));
      setAwake(true);
      // refused without a press (a page opened straight from its address): it waits on ▶
      await v.play().catch(() => null);
    } catch {
      if (alive()) fail("تعذّر بدء المشاهدة. جرّب مرة ثانية.");
    }
  });

  // an episode opened by a press on the site starts by itself, like the next one after it
  const first = useRef(true);
  useEffect(() => {
    const pressed = !first.current || !!navigator.userActivation?.hasBeenActive;
    const timer = setTimeout(() => {
      first.current = false;
      if (pressed) void begin();
    }, 0);
    return () => {
      clearTimeout(timer);
      remember(true);
      stop();
    };
  }, [lessonId, remember, stop]);

  // —— what the controls do ——
  const wake = useCallback(() => {
    setAwake(true);
    if (hide.current) clearTimeout(hide.current);
    hide.current = setTimeout(() => setAwake(false), HIDE_MS);
  }, []);
  const seek = (s: number) => {
    const v = vid.current;
    if (!v) return;
    const to = Math.max(0, Math.min(dur || v.duration || 0, s));
    v.currentTime = to;
    setT(to);
    setEnded(false);
    setLeft(null);
    wake();
  };
  const skip = (by: number) => {
    const v = vid.current;
    if (!v) return;
    seek(v.currentTime + by);
    const side = by < 0 ? "back" : "fwd";
    setJump((j) => ({ side, sec: j?.side === side ? j.sec + Math.abs(by) : Math.abs(by), key: (j?.key ?? 0) + 1 }));
  };
  const setLoud = (value: number, quiet: boolean) => {
    const v = vid.current;
    if (!v) return;
    v.volume = value;
    v.muted = quiet;
    // (the iPhone's volume belongs to its buttons)
    if (Math.abs(v.volume - value) > 0.02) setCanVolume(false);
    if (vol.current) vol.current.value = String(quiet ? 0 : value);
    setMuted(quiet);
    savePrefs({ volume: value, muted: quiet });
  };
  const speed = (r: number) => {
    const v = vid.current;
    if (v) {
      v.defaultPlaybackRate = r;
      v.playbackRate = r;
    }
    setRate(r);
    setMenu(false);
    savePrefs({ rate: r });
  };
  const goFull = async () => {
    const el = box.current;
    if (!el || small) return;
    const wide = (vid.current?.videoWidth ?? 16) >= (vid.current?.videoHeight ?? 9);
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (full) return setFull("");
    setTall(!wide);
    try {
      if (!el.requestFullscreen) throw new Error("none");
      await el.requestFullscreen();
      if (wide && touch.current) await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.("landscape").catch(() => null);
    } catch {
      if (!document.fullscreenElement) setFull("page");
    }
  };
  const goSmall = async () => {
    if (pip.current) return pip.current.close();
    const host = pipHost();
    const el = box.current;
    if (!host || !el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      setFull("");
      const w = await host.requestWindow({ width: 480, height: 270 });
      pip.current = w;
      for (const n of document.querySelectorAll('link[rel="stylesheet"], style')) w.document.head.append(n.cloneNode(true));
      w.document.body.style.cssText = "margin:0;background:#000;overflow:hidden";
      const playing = !vid.current?.paused;
      w.document.body.append(el);
      setSmall(true);
      // moving the box pauses the video
      if (playing) void vid.current?.play().catch(() => null);
      w.addEventListener("pagehide", () => {
        const on = !vid.current?.paused;
        pip.current = null;
        slot.current?.append(el);
        setSmall(false);
        if (on) void vid.current?.play().catch(() => null);
      }, { once: true });
    } catch {}
  };
  useEffect(() => () => pip.current?.close(), []);

  const act = useEffectEvent((what: string, value?: string) => {
    const v = vid.current;
    if (!v) return;
    wake();
    if (what !== "menu" && what !== "rate") setMenu(false);
    if (what === "begin") void begin();
    else if (what === "play") {
      if (ended) seek(0);
      if (v.paused) void v.play().catch(() => null);
      else v.pause();
    } else if (what === "back") skip(-SKIP);
    else if (what === "fwd") skip(SKIP);
    else if (what === "next") onNext?.();
    else if (what === "stay") setLeft(null);
    else if (what === "mute") setLoud(v.volume || 0.5, !v.muted);
    else if (what === "menu") setMenu((m) => !m);
    else if (what === "rate") speed(Number(value) || 1);
    else if (what === "pip") void goSmall();
    else if (what === "full") void goFull();
  });

  const live = phase === "playing";
  const turned = () => full === "page" && !!box.current && getComputedStyle(box.current).rotate !== "none";
  const at = (e: PointerEvent) => {
    const rail = box.current?.querySelector("[data-track]")?.getBoundingClientRect();
    return rail ? fraction(e, rail, turned()) * dur : 0;
  };

  const inPicture = (e: Event) => live && !(e.target as Element).closest(".lp-bar, .lp-after, [data-act]");
  const onClick = useEffectEvent((e: MouseEvent) => {
    const el = (e.target as Element).closest<HTMLElement>("[data-act]");
    if (el) {
      // the tap that brought the controls up must not press the one that appeared under it
      if (e.detail && touch.current && down.current.el !== el) return;
      return act(el.dataset.act!, el.dataset.value);
    }
    if (touch.current || !inPicture(e)) return;
    if (menu) return setMenu(false);
    act("play");
  });
  /** a finger on the picture: twice on a side skips (and each more tap skips again), once shows or hides the controls (heard when it is lifted: a phone may drop the «click» of a fast second tap) */
  const onTap = (e: PointerEvent) => {
    if (menu) return setMenu(false);
    const x = fraction(e, box.current!.getBoundingClientRect(), turned());
    const again = e.timeStamp - tap.current.at < 350 && Math.abs(x - tap.current.x) < 0.25;
    tap.current = { at: e.timeStamp, x };
    if (again && (x < 0.4 || x > 0.6)) skip(x < 0.5 ? -SKIP : SKIP);
    else if (awake) setAwake(false);
    else wake();
  };
  const onDouble = useEffectEvent((e: MouseEvent) => {
    if (!touch.current && inPicture(e)) void goFull();
  });
  const onDown = useEffectEvent((e: PointerEvent) => {
    touch.current = e.pointerType !== "mouse";
    down.current = { el: (e.target as Element).closest("[data-act]"), x: e.clientX, y: e.clientY };
    const track = (e.target as Element).closest<HTMLElement>("[data-track]");
    if (!track || !live || e.button) return;
    e.preventDefault();
    track.setPointerCapture(e.pointerId);
    setDrag(at(e));
  });
  const onMove = useEffectEvent((e: PointerEvent) => {
    if (e.pointerType === "mouse" || drag !== null) wake();
    if (drag !== null) return setDrag(at(e));
    setTip(e.pointerType === "mouse" && (e.target as Element).closest("[data-track]") ? at(e) : null);
  });
  const onUp = useEffectEvent((e: PointerEvent) => {
    if (drag === null) {
      if (e.type === "pointerup" && touch.current && !down.current.el && inPicture(e) && Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) < 14) onTap(e);
      return;
    }
    if (e.type === "pointerup") seek(at(e));
    setDrag(null);
  });
  const onVolume = useEffectEvent((e: Event) => {
    const el = e.target as HTMLInputElement;
    if (el === vol.current) setLoud(Number(el.value), Number(el.value) === 0);
  });
  // (keys by their place on the keyboard: on an Arabic one the K key writes «ن»)
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if (box.current?.contains(el) && ["KeyS", "KeyU", "KeyP"].includes(e.code)) e.preventDefault();
      return;
    }
    const typing = el.closest?.("input:not([type=range]), textarea, select, [contenteditable=true]");
    if (!live || typing) return;
    if ((e.code === "Space" || e.code === "Enter") && el.closest?.("button, a")) return;
    const v = vid.current!;
    const keys: Record<string, () => void> = {
      Space: () => act("play"),
      KeyK: () => act("play"),
      ArrowLeft: () => act("back"),
      ArrowRight: () => act("fwd"),
      KeyJ: () => act("back"),
      KeyL: () => act("fwd"),
      ArrowUp: () => { wake(); setLoud(Math.min(1, v.volume + 0.1), false); },
      ArrowDown: () => { wake(); setLoud(Math.max(0, v.volume - 0.1), v.volume <= 0.1); },
      KeyM: () => act("mute"),
      KeyF: () => act("full"),
      KeyI: () => act("pip"),
      Escape: () => { setMenu(false); if (full === "page") setFull(""); },
    };
    if (e.shiftKey) {
      keys.KeyN = () => act("next");
      keys.Period = () => speed(RATES[Math.min(RATES.length - 1, RATES.indexOf(rate) + 1)]);
      keys.Comma = () => speed(RATES[Math.max(0, RATES.indexOf(rate) - 1)]);
    }
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (digit && !e.shiftKey) keys[e.code] = () => seek((dur * Number(digit[1])) / 10);
    // up and down belong to the page unless he is on the player
    if ((e.code === "ArrowUp" || e.code === "ArrowDown") && !box.current?.contains(el) && !full) return;
    const f = keys[e.code];
    if (!f) return;
    if (e.code !== "Escape") e.preventDefault();
    f();
  });
  useEffect(() => {
    const el = box.current!;
    const click = (e: MouseEvent) => onClick(e);
    const dbl = (e: MouseEvent) => onDouble(e);
    const down = (e: PointerEvent) => onDown(e);
    const move = (e: PointerEvent) => onMove(e);
    const up = (e: PointerEvent) => onUp(e);
    const input = (e: Event) => onVolume(e);
    const out = () => setTip(null);
    const key = (e: KeyboardEvent) => onKey(e);
    const no = (e: Event) => e.preventDefault();
    el.addEventListener("click", click);
    el.addEventListener("dblclick", dbl);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", out);
    el.addEventListener("input", input);
    el.addEventListener("contextmenu", no);
    el.addEventListener("dragstart", no);
    document.addEventListener("keydown", key);
    const f = () => setFull(document.fullscreenElement === el ? "real" : "");
    document.addEventListener("fullscreenchange", f);
    return () => {
      el.removeEventListener("click", click);
      el.removeEventListener("dblclick", dbl);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", out);
      el.removeEventListener("input", input);
      el.removeEventListener("contextmenu", no);
      el.removeEventListener("dragstart", no);
      document.removeEventListener("keydown", key);
      document.removeEventListener("fullscreenchange", f);
      if (hide.current) clearTimeout(hide.current);
    };
  }, []);
  // the small window has a keyboard of its own
  useEffect(() => {
    const doc = small ? pip.current?.document : null;
    if (!doc) return;
    const key = (e: KeyboardEvent) => onKey(e);
    doc.addEventListener("keydown", key);
    return () => doc.removeEventListener("keydown", key);
  }, [small]);
  // (known only in the browser: the page made by the site shows no button that may not work)
  useEffect(() => {
    const timer = setTimeout(() => setCanPip(!!pipHost()), 0);
    return () => clearTimeout(timer);
  }, []);
  // the page behind a full screen of our own does not scroll
  useEffect(() => {
    if (full !== "page") return;
    const old = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = old; };
  }, [full]);
  // the end: the next episode after a few seconds, unless he stays
  const goNext = useEffectEvent(() => onNext?.());
  useEffect(() => {
    if (left === null) return;
    const timer = setTimeout(() => (left <= 1 ? goNext() : setLeft(left - 1)), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  useEffect(() => {
    if (!jump) return;
    const timer = setTimeout(() => setJump(null), 650);
    return () => clearTimeout(timer);
  }, [jump]);

  const onTime = () => {
    const v = vid.current!;
    if (!stream.current) return;
    if (!v.paused && !v.seeking) moved.current = true;
    if (dur && reachedEnd(v.currentTime, dur)) done.current = true;
    setT(v.currentTime);
    const b = v.buffered;
    for (let i = 0; i < b.length; i++) if (b.start(i) - 0.5 <= v.currentTime && b.end(i) >= v.currentTime) setLoaded(b.end(i));
    remember();
  };
  const shown = drag ?? t;
  const pc = (s: number) => `${dur ? Math.min(100, Math.max(0, (s / dur) * 100)) : 0}%`;
  const bubble = drag ?? tip;
  const bar = live && (awake || paused || drag !== null || menu) && !ended;
  const cover = thumbOf(poster, 960);

  return (
    <div className="lp-slot" ref={slot}>
      {/* (always there: React must never have to place something beside the box while the box is in the small window) */}
      <p className="lp-away" hidden={!small}>الحلقة شغالة في النافذة الصغيرة</p>
      <div ref={box} className={`lp ${full === "real" ? "lp-full" : full === "page" ? "lp-page" : ""} ${tall ? "lp-tall" : ""} ${small ? "lp-small" : ""} ${live && !bar && !ended ? "lp-quiet" : ""}`} tabIndex={0} dir="ltr" role="region" aria-label={`مشغّل الفيديو: ${title}`}>
        <video
          ref={vid}
          className="lp-video"
          playsInline
          disablePictureInPicture
          controlsList="nodownload noremoteplayback noplaybackrate"
          draggable={false}
          preload="none"
          onTimeUpdate={onTime}
          onProgress={onTime}
          onPlay={() => { setPaused(false); setEnded(false); setLeft(null); wake(); }}
          onPause={() => { setPaused(true); if (stream.current) { remember(true); if (moved.current) void stream.current.send({}); } }}
          onWaiting={() => setBuffering(true)}
          onPlaying={() => setBuffering(false)}
          onCanPlay={() => setBuffering(false)}
          onSeeked={() => { onTime(); remember(true); }}
          onEnded={() => { done.current = true; setT(dur); setEnded(true); setMenu(false); remember(true); if (next) setLeft(NEXT_IN); }}
        />
        {!live && (
          <div className="lp-cover">
            {/* eslint-disable-next-line @next/next/no-img-element -- already made small by /files/thumb */}
            {cover && phase !== "error" && <img src={cover} alt="" />}
            {phase === "error" && <p className="lp-msg" dir="rtl">{msg}</p>}
            {phase === "loading" ? <span className="lp-ring" role="status" aria-label="نجهّز المشاهدة" /> : <button type="button" className="lp-big" data-act="begin" aria-label="تشغيل"><Icon i={phase === "error" ? "again" : "play"} /></button>}
          </div>
        )}
        {live && (buffering || wait) && !paused && <div className="lp-spin"><span className="lp-ring" role="status" aria-label="يحمّل" /></div>}
        {jump && <div key={jump.key} className={`lp-jump ${jump.side}`} aria-hidden><b>{jump.side === "back" ? "«" : "»"}</b><span dir="rtl">{jump.sec} ثواني</span></div>}
        {live && !ended && (
          <div className={`lp-mid ${bar ? "on" : ""}`}>
            <button type="button" data-act="back" aria-label="ارجع ١٠ ثواني" className="lp-touch">10−</button>
            <button type="button" data-act="play" aria-label={paused ? "تشغيل" : "إيقاف"} className={paused ? "lp-big" : "lp-big lp-touch"}><Icon i={paused ? "play" : "pause"} /></button>
            <button type="button" data-act="fwd" aria-label="قدّم ١٠ ثواني" className="lp-touch">10+</button>
          </div>
        )}
        {live && ended && (
          <div className="lp-after" dir="rtl">
            {next ? (
              <>
                <p>{left === null ? "الحلقة التالية" : `الحلقة التالية بعد ${left}`}</p>
                <b>{next.title}</b>
                <div>
                  <button type="button" data-act="next" className="lp-white">شغّلها الحين</button>
                  {left !== null ? <button type="button" data-act="stay">إلغاء</button> : <button type="button" data-act="play">أعد الحلقة</button>}
                </div>
              </>
            ) : (
              <>
                <b>خلّصت آخر حلقة 👏</b>
                <div><button type="button" data-act="play" className="lp-white">أعد الحلقة</button></div>
              </>
            )}
          </div>
        )}
        {live && (
          <div className={`lp-bar ${bar ? "on" : ""}`}>
            <div className={`lp-track ${drag !== null ? "drag" : ""}`} data-track role="slider" aria-label="التقدّم" aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(shown)} aria-valuetext={`${fmtDuration(shown)} من ${fmtDuration(dur)}`}>
              <div className="lp-rail">
                <i className="buf" style={{ width: pc(Math.max(loaded, t)) }} />
                {tip !== null && drag === null && <i className="hov" style={{ width: pc(tip) }} />}
                <i className="now" style={{ width: pc(shown) }} />
              </div>
              <i className="lp-knob" style={{ left: pc(shown) }} />
              {bubble !== null && <span className="lp-tip" style={{ left: `clamp(26px, ${pc(bubble)}, calc(100% - 26px))` }}>{fmtDuration(bubble)}</span>}
            </div>
            <div className="lp-row">
              <button type="button" data-act="play" aria-label={paused ? "تشغيل" : "إيقاف"} title={paused ? "تشغيل (K)" : "إيقاف (K)"}><Icon i={paused ? "play" : "pause"} /></button>
              {next && <button type="button" data-act="next" aria-label="الحلقة التالية" title={`التالية: ${next.title}`}><Icon i="next" /></button>}
              <span className="lp-vol">
                <button type="button" data-act="mute" aria-label={muted ? "شغّل الصوت" : "اكتم الصوت"} title="الصوت (M)"><Icon i={muted ? "mute" : "loud"} /></button>
                {canVolume && <input ref={vol} type="range" min={0} max={1} step={0.05} defaultValue={1} aria-label="مستوى الصوت" />}
              </span>
              <span className="lp-time">{fmtDuration(shown)} / {fmtDuration(dur)}</span>
              <span className="lp-gap" />
              <button type="button" data-act="menu" aria-label="السرعة" aria-expanded={menu} title="السرعة" className="lp-rate">{rate}×</button>
              {canPip && <button type="button" data-act="pip" aria-label="نافذة صغيرة" title="نافذة صغيرة (I)"><Icon i="pip" /></button>}
              {!small && <button type="button" data-act="full" aria-label={full ? "اطلع من ملء الشاشة" : "ملء الشاشة"} title="ملء الشاشة (F)"><Icon i={full ? "small" : "full"} /></button>}
            </div>
            {menu && (
              <div className="lp-menu" role="group" aria-label="سرعة التشغيل">
                {RATES.map((r) => <button key={r} type="button" data-act="rate" data-value={r} aria-pressed={r === rate}>{r === 1 ? "عادي" : `${r}×`}</button>)}
              </div>
            )}
          </div>
        )}
        {live && <span className="lp-sr">{label}</span>}
      </div>
    </div>
  );
}
