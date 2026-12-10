"use client";

// «المهدي تيوب»: one player for both sources, with one interface (play / pause / seek, the second it is at, the end of
// the part). A part is a stretch of its source, so the player holds playback inside [start, end]: it starts there, a
// drag before the start comes back to it, and reaching the end is «the part ended» (the next part of the same source
// then simply goes on playing — nothing is reloaded).
//
// YouTube: the site sends no script policy and frames YouTube already, so YouTube's own script would load; we still do
// not load it. The frame is driven by YouTube's documented message protocol instead (`enablejsapi=1`; we say
// «listening», the frame answers with `infoDelivery` messages carrying currentTime / duration / playerState, and takes
// `command` messages: playVideo, pauseVideo, seekTo) — nothing of YouTube runs in our page, only inside its frame.

import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import Icon from "../Icon";
import { YT_FRAME_ORIGIN, embedUrl, watchUrl } from "@/lib/mahdi/tube/youtube";

export interface TubePlayerHandle {
  play: () => void;
  pause: () => void;
  /** jumps to a second of the source (kept inside the part) */
  seek: (sec: number) => void;
  /** the second of the source it is at */
  time: () => number;
}

export type TubePlayerSource = { kind: "youtube"; id: string } | { kind: "file"; url: string; poster?: string | null };

export interface TubePlayerProps {
  source: TubePlayerSource;
  title: string;
  /** the part: seconds of the source */
  start: number;
  end: number;
  /** where to begin inside the part (where I stopped); read when the player opens and when the part changes */
  startAt?: number;
  autoPlay?: boolean;
  /** another part of the same source follows this one (so the frame is not told to stop at `end` by itself) */
  hasNext?: boolean;
  /** the second it is at, a few times a second while playing */
  onTime?: (sec: number) => void;
  onPlaying?: (playing: boolean) => void;
  /** the part's end was reached. Answer true when the next part follows right away: the player then keeps playing. */
  onEnded?: () => boolean | void;
  /** what the source says about itself (the owner's «مقطع جديد» reads the length from here) */
  onMeta?: (meta: { duration: number; title: string }) => void;
  /** the file's link stopped working (it lasts a few hours): the screen asks for a fresh one */
  onStale?: () => void;
  ref?: React.Ref<TubePlayerHandle>;
  className?: string;
}

const clamp = (sec: number, start: number, end: number) => Math.min(Math.max(sec, start), Math.max(start, end - 1));

/** The newest callbacks and bounds, for handlers that live longer than one render. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * What both players share: where the part's edges are, whether its end was already announced, and what to do with each
 * new second. `seekTo` / `stop` are the source's own way to jump and to pause.
 */
function useHold(p: TubePlayerProps, seekTo: (sec: number) => void, stop: () => void, resume: () => void) {
  const latest = useLatest(p);
  const cur = useRef(clamp(p.startAt ?? p.start, p.start, p.end));
  const playing = useRef(false);
  const ended = useRef(false);

  const finish = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    if (latest.current.onEnded?.() !== true) stop();
  }, [latest, stop]);

  const onSecond = useCallback(
    (sec: number) => {
      const { start, end, onTime } = latest.current;
      cur.current = sec;
      // dragged to before the part: back to its start
      if (sec < start - 1.5) return seekTo(start);
      onTime?.(Math.min(sec, end));
      if (sec >= end - 0.3) finish();
    },
    [finish, latest, seekTo],
  );

  const onState = useCallback(
    (now: boolean) => {
      if (now === playing.current) return;
      playing.current = now;
      // «play» again after the part ended: the part from its start
      if (now && ended.current && cur.current >= latest.current.end - 0.5) {
        ended.current = false;
        seekTo(latest.current.start);
      }
      latest.current.onPlaying?.(now);
    },
    [latest, seekTo],
  );

  // the part changed (same source): go on when playback is already there, else jump to it
  const first = useRef(true);
  const { start, end, startAt, autoPlay } = p;
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    ended.current = false;
    const near = playing.current && Math.abs(cur.current - start) <= 1.5;
    if (!near) {
      const to = clamp(startAt ?? start, start, end);
      cur.current = to;
      seekTo(to);
      if (autoPlay) resume();
    }
    // `startAt` is read with the part, not followed (it changes with every saved second)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end]);

  useImperativeHandle(
    p.ref,
    () => ({
      play: resume,
      pause: stop,
      seek: (sec: number) => {
        const to = clamp(sec, latest.current.start, latest.current.end);
        ended.current = false;
        cur.current = to;
        seekTo(to);
      },
      time: () => cur.current,
    }),
    [latest, resume, seekTo, stop],
  );

  return { onSecond, onState, finish };
}

/** YouTube's frame, spoken to with messages. */
function YouTubeFrame(p: TubePlayerProps & { id: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const heard = useRef(false);
  const [refused, setRefused] = useState(false);
  const meta = useLatest(p.onMeta);
  // the address is made once: later parts are reached with messages, not by loading the frame again
  const [src] = useState(() =>
    embedUrl(p.id, clamp(p.startAt ?? p.start, p.start, p.end), p.hasNext ? 0 : p.end, { origin: typeof window === "undefined" ? undefined : window.location.origin, autoplay: p.autoPlay }),
  );

  const post = useCallback((message: Record<string, unknown>) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify({ ...message, id: "mahdi-tube", channel: "widget" }), YT_FRAME_ORIGIN);
  }, []);
  const command = useCallback((func: string, args: unknown[] = []) => post({ event: "command", func, args }), [post]);
  const seekTo = useCallback((sec: number) => command("seekTo", [sec, true]), [command]);
  const stop = useCallback(() => command("pauseVideo"), [command]);
  const resume = useCallback(() => command("playVideo"), [command]);
  const { onSecond, onState, finish } = useHold(p, seekTo, stop, resume);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YT_FRAME_ORIGIN || e.source !== frame.current?.contentWindow) return;
      let d: { event?: unknown; info?: unknown };
      try {
        d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (!d || typeof d !== "object") return;
      heard.current = true;
      // 101 / 150 / 153: the owner of the video does not let it play inside other sites; 2 / 100: no such video
      if (d.event === "onError") return setRefused(true);
      const state = (s: number) => {
        if (s === 0) finish();
        onState(s === 1);
      };
      if (d.event === "onStateChange" && typeof d.info === "number") return state(d.info);
      if ((d.event === "infoDelivery" || d.event === "initialDelivery") && d.info && typeof d.info === "object") {
        const info = d.info as { playerState?: unknown; currentTime?: unknown; duration?: unknown; videoData?: { title?: unknown } | null };
        if (typeof info.duration === "number" && info.duration > 0) meta.current?.({ duration: info.duration, title: typeof info.videoData?.title === "string" ? info.videoData.title : "" });
        if (typeof info.playerState === "number") state(info.playerState);
        if (typeof info.currentTime === "number") onSecond(info.currentTime);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [finish, meta, onSecond, onState]);

  // «listening» is said until the frame answers (its player may wake after the frame's own load), then we ask for its events
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const hello = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    let tries = 0;
    timer.current = setInterval(() => {
      if (heard.current || ++tries > 60) {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        if (heard.current) for (const name of ["onStateChange", "onError"]) command("addEventListener", [name]);
        return;
      }
      post({ event: "listening" });
    }, 250);
  }, [command, post]);
  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );

  return (
    <div className={`tube-frame ${p.className ?? ""}`}>
      <iframe ref={frame} src={src} title={p.title} onLoad={hello} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      {refused && (
        <div className="tube-frame-note" role="alert">
          <p>صاحب المقطع ما يسمح بتشغيله داخل التطبيق.</p>
          <a className="m-btn m-btn-primary m-btn-sm" href={watchUrl(p.id, p.start)} target="_blank" rel="noopener noreferrer">
            <Icon name="play" size={16} /> افتح في يوتيوب
          </a>
        </div>
      )}
    </div>
  );
}

/** An uploaded file, in the browser's own player. */
function FileVideo(p: TubePlayerProps & { url: string; poster?: string | null }) {
  const video = useRef<HTMLVideoElement>(null);
  const [broken, setBroken] = useState(false);
  const seekTo = useCallback((sec: number) => {
    const v = video.current;
    if (v && v.readyState >= 1) v.currentTime = sec;
  }, []);
  const stop = useCallback(() => video.current?.pause(), []);
  // a browser that refuses to start with sound leaves the video paused, with its own play button
  const resume = useCallback(() => void video.current?.play().catch(() => null), []);
  const { onSecond, onState, finish } = useHold(p, seekTo, stop, resume);
  const { start, end, startAt, autoPlay, onMeta, onStale } = p;

  return (
    <div className={`tube-frame ${p.className ?? ""}`}>
      <video
        ref={video}
        src={p.url}
        poster={p.poster ?? undefined}
        controls
        playsInline
        preload="metadata"
        aria-label={p.title}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          setBroken(false);
          if (Number.isFinite(v.duration)) onMeta?.({ duration: v.duration, title: "" });
          v.currentTime = clamp(startAt ?? start, start, Math.min(end, Number.isFinite(v.duration) ? v.duration : end));
          if (autoPlay) resume();
        }}
        onTimeUpdate={(e) => onSecond(e.currentTarget.currentTime)}
        onPlay={() => onState(true)}
        onPause={() => onState(false)}
        onEnded={() => {
          finish();
          onState(false);
        }}
        onError={() => setBroken(true)}
      />
      {broken && (
        <div className="tube-frame-note" role="alert">
          <p>ما قدرنا نشغّل المقطع.</p>
          {onStale && (
            <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onStale}>
              جرّب مرة ثانية
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** The player of a part: YouTube's frame or the uploaded file, behind the same interface. */
export default function TubePlayer(p: TubePlayerProps) {
  return p.source.kind === "youtube" ? <YouTubeFrame {...p} id={p.source.id} /> : <FileVideo {...p} url={p.source.url} poster={p.source.poster} />;
}
