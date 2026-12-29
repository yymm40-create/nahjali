"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import EmotionPicker from "@/app/film/EmotionPicker";
import VoiceDesigner from "@/app/film/VoiceDesigner";
import { prepareLines, PREPARE_GROUP } from "@/app/film/prepare-lines";
import Riyal from "@/components/Riyal";
import Spinner from "@/components/Spinner";
import { useClaudeModel } from "@/components/robots/claude-model";
import { api, postJson } from "@/lib/fetch";
import { putSigned } from "@/lib/r2-relay";
import type { SoundLine, SoundTake, SoundView } from "@/lib/film/anime-sound";
import type { MontagePlan } from "@/lib/film/sound-montage";
import BringVoices from "./BringVoices";
import { VOICED_MODELS } from "./SceneVoices";
import TakeCard, { workOut, type Heard } from "./TakeCard";
import { bring, soundOfVideo, toSend, videoOf, voiceOf, wavOf } from "./take-sound";

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const count = (n: number, one: string, two: string, few: string) => (n === 1 ? one : n === 2 ? two : `${n} ${n < 11 ? few : one}`);
const jumal = (n: number) => count(n, "جملة", "جملتين", "جمل");
const ELEVEN = "https://elevenlabs.io/app/speech-synthesis/text-to-speech";
/** The echo of a place rings this long after a voice, over the silence its file ends with (ms). */
const RING_MS = 600;

/**
 * An episode's sound, in its two places on the way. `voices` — «🎙️ الأصوات», before the videos: each line's voice made
 * here, or in ElevenLabs and brought; it goes with its scene's video (src/lib/film/voices-first.ts). `montage` — «🎚️ مونتاج
 * الصوت», after them, for a take made without its voices or a voice changed since: its waves read, its dialogue taken off
 * its ambience, each voice laid on its mouth, heard here and put on «حيدرة كت».
 */
export default function SoundTab({ part, projectId, episodes, opens, go, payOn, onChange, disabled }: {
  part: "voices" | "montage";
  projectId: string;
  episodes: { id: string; title: string }[];
  /** the episode it opens on */
  opens?: string;
  go: (tab: "voices" | "builder" | "director" | "sound") => void;
  /** «هدية ستوديو الأنمي»: go on from the wallet */
  payOn: () => Promise<boolean>;
  /** a voice, a line's words or the episode's edit changed: the rest of the page reads itself again */
  onChange: () => void;
  disabled: boolean;
}) {
  const url = `/api/film/projects/${projectId}/sound`;
  const voicesUrl = `/api/film/projects/${projectId}/voices`;
  const [ep, setEp] = useState((episodes.find((e) => e.id === opens) ?? episodes[0])?.id ?? "EP1");
  const [view, setView] = useState<SoundView | null>(null);
  const [plans, setPlans] = useState<Record<string, MontagePlan>>({});
  const [heard, setHeard] = useState<Heard>({});
  const [work, setWork] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  // a step outside the free film: said, with a button that does it from the wallet
  const [payFor, setPayFor] = useState<(() => void) | null>(null);
  const [laid, setLaid] = useState<{ editorId: string; voices: number; left: number } | null>(null);

  const post = useCallback(<T,>(body: Record<string, unknown>) => postJson<T>(url, body), [url]);
  const send = useCallback(
    async (blob: Blob, toHear = false) => {
      const up = await post<{ path: string; token: string }>({ action: "voice_url", mime: blob.type, hear: toHear });
      const put = await putSigned(up.token, blob, blob.type);
      if (!put?.ok) throw new Error("تعذّر رفع الملف؛ تأكد من الإنترنت وجرّب.");
      return up.path;
    },
    [post],
  );
  const failed = useCallback((e: unknown, again: () => void) => {
    setError(e instanceof Error ? e.message : "تعذّر.");
    const why = (e as { gift?: string }).gift;
    setPayFor(why && why !== "busy" ? () => again : null);
  }, []);
  const clear = () => {
    setError("");
    setPayFor(null);
  };
  // the reason is said at the top of the tab: it comes into sight from wherever the person pressed
  const said = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) said.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [error]);

  // ── the episode as it is on the server ──
  const unsaved = useRef(new Set<string>());
  const now = useRef(ep);
  const load = useCallback(async () => {
    const v = await api<SoundView>(`${url}?episode=${encodeURIComponent(now.current)}`);
    if (v.episode !== now.current) return;
    setView(v);
    setPlans((old) => Object.fromEntries(v.takes.flatMap((t) => (t.read ? [[t.id, unsaved.current.has(t.id) ? (old[t.id] ?? t.read.plan) : t.read.plan]] : []))));
  }, [url]);
  useEffect(() => {
    now.current = ep;
    load().catch((e: Error) => setError(e.message));
  }, [ep, load]);
  const waiting = !!view?.takes.some((t) => t.reading && !work[t.id]);
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void load().catch(() => {}), 8000);
    return () => clearInterval(t);
  }, [waiting, load]);

  // each voice's phrases and loudness, read here once for the montage
  const voices = useMemo(() => (part === "montage" ? (view?.lines ?? []).flatMap((l) => (l.voice ? [l.voice] : [])) : []), [part, view]);
  useEffect(() => {
    let gone = false;
    const queue = voices.filter((v) => !heard[v.id]);
    const run = async () => {
      for (let v = queue.shift(); v && !gone; v = queue.shift()) {
        const [id, r] = [v.id, await voiceOf(v.id, v.url).catch(() => null)];
        if (r && !gone) setHeard((h) => ({ ...h, [id]: r }));
      }
    };
    void Promise.all([run(), run(), run()]);
    return () => {
      gone = true;
    };
    // (`heard` is what this fills: reading it again must not start it over)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voices]);

  // what the person sets on a take is kept a moment after
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const setPlan = (take: string, plan: MontagePlan) => {
    setPlans((p) => ({ ...p, [take]: plan }));
    setLaid(null);
    unsaved.current.add(take);
    clearTimeout(timers.current.get(take));
    timers.current.set(
      take,
      setTimeout(() => {
        post({ action: "plan", take, plan }).then(
          () => unsaved.current.delete(take),
          (e: Error) => setError(`ما انحفظ آخر تعديل: ${e.message}`),
        );
      }, 700),
    );
  };

  // ── voices ──
  const [claude] = useClaudeModel();
  const [feel, setFeel] = useState<Record<string, string>>({});
  const [fast, setFast] = useState(true);
  const step = async (label: string, f: () => Promise<unknown>, again: () => void) => {
    setBusy(label);
    clear();
    setLaid(null);
    try {
      await f();
      return true;
    } catch (e) {
      failed(e, again);
      return false;
    } finally {
      setBusy("");
      onChange();
    }
  };
  const cast = async (speaker: string, voice: string) => {
    setView((v) => (v ? { ...v, cast: { ...v.cast, [speaker]: voice } } : v));
    await postJson(voicesUrl, { action: "cast", speaker, voice }).catch((e: Error) => {
      setError(e.message);
      void load().catch(() => {});
    });
  };
  const speak = (keys: string[]) =>
    step(
      keys.length > 1 ? "🎙️ يصنع الأصوات…" : "🎙️ يصنع الصوت…",
      async () => {
        let diction = "precise";
        try {
          diction = localStorage.getItem("film-diction") || diction;
        } catch {}
        for (let g = 0; g < keys.length; g += PREPARE_GROUP) {
          const group = keys.slice(g, g + PREPARE_GROUP);
          const prepared = await prepareLines(voicesUrl, group, { diction, model: claude.id });
          for (const [i, key] of group.entries()) {
            if (keys.length > 1) setBusy(`🎙️ يصنع الأصوات… ${g + i + 1} من ${keys.length}`);
            await postJson(voicesUrl, { action: "speak", key, idempotencyKey: uid(), emotion: feel[key] ?? feelingOf(view?.lines.find((l) => l.key === key)), diction, fast, model: claude.id, ...(prepared[key] ? { prepared: prepared[key] } : {}) });
            await load();
          }
        }
      },
      () => void speak(keys),
    );
  const upload = (key: string, file: File) =>
    step(
      "⬆️ يرفع صوتك…",
      async () => {
        await post({ action: "voice_confirm", key, path: await send(toSend(await bring(file))), name: file.name });
        await load();
      },
      () => void upload(key, file),
    );
  const [editing, setEditing] = useState<{ key: string; text: string } | null>(null);
  const saveLine = (e: { key: string; text: string }) =>
    step(
      "✏️ يحفظ الجملة…",
      async () => {
        await postJson(voicesUrl, { action: "edit_line", key: e.key, text: e.text });
        setEditing(null);
        await load();
      },
      () => void saveLine(e),
    );
  const [copied, setCopied] = useState("");
  const copy = (id: string, text: string) =>
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(id);
        setTimeout(() => setCopied(""), 1500);
      },
      () => setError("المتصفح ما سمح بالنسخ؛ حدد الكلام وانسخه بيدك."),
    );

  // ── the takes ──
  const readOne = async (t: SoundTake, high: boolean) => {
    const say = (s: string | null) => setWork((w) => (s ? { ...w, [t.id]: s } : Object.fromEntries(Object.entries(w).filter(([k]) => k !== t.id))));
    try {
      say("يطلع صوت المقطع…");
      const own = await soundOfVideo(await videoOf(t.id, t.url!));
      if (own) {
        say("يرفع صوت المقطع…");
        const up = await post<{ path: string; token: string }>({ action: "read_url", take: t.id });
        const put = await putSigned(up.token, wavOf(own), "audio/wav");
        if (!put?.ok) throw new Error("تعذّر رفع صوت المقطع؛ تأكد من الإنترنت وجرّب.");
        say(high ? "يفصل الحوار عن الأجواء بدقة أعلى… (دقيقتين أو ثلاث)" : "يفصل الحوار عن الأجواء ويسمع الكلام… (دقيقة تقريبًا)");
        await post({ action: "read", take: t.id, path: up.path, high });
      } else await post({ action: "read", take: t.id, silent: true });
      await load();
      return true;
    } catch (e) {
      failed(e, () => void readAll([t], high));
      await load().catch(() => {});
      return false;
    } finally {
      say(null);
    }
  };
  const readAll = async (list: SoundTake[], high = false) => {
    clear();
    setLaid(null);
    const queue = [...list];
    setWork((w) => ({ ...w, ...Object.fromEntries(list.map((t) => [t.id, "ينتظر دوره…"])) }));
    // two at a time; one that fails stops the ones behind it, so its reason is read before anything else is spent
    let ok = true;
    const run = async () => {
      for (let t = queue.shift(); t && ok; t = queue.shift()) ok = (await readOne(t, high)) && ok;
    };
    await Promise.all([run(), run()]);
    setWork((w) => Object.fromEntries(Object.entries(w).filter(([k]) => !list.some((t) => t.id === k))));
  };

  const lines = useMemo(() => Object.fromEntries((view?.lines ?? []).map((l) => [l.key, l])), [view]);
  const place = (fresh: boolean): Promise<boolean> =>
    step(
      fresh ? "🎞️ يركّب الحلقة ويحط صوتها…" : "🎚️ يحط الصوت في حيدرة كت…",
      async () => {
        const takes = view!.takes.flatMap((t) => {
          if (!t.read) return [];
          const plan = plans[t.id] ?? {};
          const m = workOut(t, lines, heard, plan);
          return [{
            id: t.id, quiet: m.quiet, cuts: m.cuts, ambience: m.ambience, room: plan.room ?? "light",
            voices: m.voices.map((v, i) => {
              const audio = lines[v.key].voice!.id;
              const last = !m.voices.slice(i + 1).some((x) => x.key === v.key);
              return { ...v, audio, ring: last ? Math.max(0, Math.min(RING_MS, heard[audio].lengthMs - v.to)) : 0 };
            }),
          }];
        });
        setLaid(await post<{ editorId: string; voices: number; left: number }>({ action: "place", episode: ep, fresh, takes }));
        await load();
      },
      () => void place(fresh),
    );

  const off = disabled || !!busy;
  const pay = (halalas: number) => (halalas > 0 ? <span className="inline-flex items-center gap-1">· <Riyal halalas={halalas} size={12} /> للدقيقة</span> : null);
  if (!view)
    return (
      <section className="fs-glass space-y-3 rounded-2xl p-4">
        {error ? <p className="error-box">{error}</p> : <Spinner />}
      </section>
    );
  const speakers = [...new Set(view.lines.map((l) => l.speaker))];
  const scenes = [...new Set(view.lines.map((l) => l.scene))];
  const uncast = speakers.filter((s) => !view.cast[s]);
  const without = view.lines.filter((l) => !l.voice);
  // (a take made with its voices has them already: it is read only to change something in it)
  const readable = view.takes.filter((t) => !t.voiced && !t.read && !t.reading && !work[t.id] && t.url);
  const readyTakes = view.takes.filter((t) => t.read);
  const reading = Object.keys(work).length > 0;
  const voicesIn = view.lines.length - without.length;
  return (
    <section className="space-y-4">
      {episodes.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {episodes.map((e) => <button key={e.id} type="button" className={`btn ${ep === e.id ? "btn-primary" : ""}`} disabled={off || reading} onClick={() => { setEp(e.id); setView(null); setLaid(null); setError(""); }}>{e.title}</button>)}
        </div>
      )}
      <p className="text-sm font-bold leading-7">{part === "voices" ? "الأفضل تجهّز أصوات الشخصيات قبل التوليد: تنرسل مع الفيديو، ويتكلم كل واحد بصوته وشفايفه عليه. ومب إجباري: ولّد بدونها إذا تبي، وركّبها بعدين من «🎚️ مونتاج الصوت»." : "للمقاطع اللي انولدت بدون أصواتك، أو إذا تبي تغيّر صوت بعد التوليد. الجواد يقرا أمواج المقطع، ويحط كل جملة على فم صاحبها، وتبقى أجواء المكان مثل ما هي."}</p>
      {busy && <p className="fs-glass rounded-xl p-3 text-sm font-bold" role="status">⏳ {busy}</p>}
      {error && <p ref={said} className="error-box" role="alert">{error}</p>}
      {payFor && <button type="button" className="btn" disabled={off} onClick={async () => { const again = payFor; if (await payOn()) { clear(); again(); } }}>كمّل من رصيدي</button>}

      {part === "voices" && (!view.lines.length ? (
        <p className="fs-glass rounded-2xl p-4 text-sm font-bold leading-7">ما فيه حوار في مشاهد هالحلقة. اكتبه في «🎬 المشاهد» بخانة الحوار، كل جملة بسطر: «محمود: تعال هنا».</p>
      ) : (
        <>
          <div className="fs-glass space-y-3 rounded-2xl p-4">
            <h3 className="text-base font-extrabold">١ · أصوات الشخصيات</h3>
            <ul className="space-y-2">
              {speakers.map((s) => (
                <li key={s} className="flex flex-wrap items-center gap-2">
                  <span className="flex min-w-24 items-center gap-2 text-sm font-extrabold"><i className="h-2.5 w-2.5 rounded-full" style={{ background: view.lines.find((l) => l.speaker === s)!.color }} aria-hidden />{s}</span>
                  <select className="field !min-h-10 !w-60 !max-w-full !px-3 !py-1 !text-sm" aria-label={`صوت ${s}`} value={view.cast[s] ?? ""} disabled={off} onChange={(e) => void cast(s, e.target.value)}>
                    <option value="" disabled>اختر صوتًا…</option>
                    {(["mine", "ready"] as const).map((g) => {
                      const list = view.choices.filter((c) => c.group === g);
                      return list.length > 0 && <optgroup key={g} label={g === "mine" ? "أصواتي" : "أصوات ElevenLabs الجاهزة"}>{list.map((c) => <option key={c.value} value={c.value}>{c.name}</option>)}</optgroup>;
                    })}
                  </select>
                  <VoiceDesigner projectId={projectId} speaker={s} disabled={off} hint="اوصف الصوت (ولد عمره ١٢، صوته صافي ومتحمس، يتكلم فصحى…) أو خلّه فاضي واضغط «اكتبه لي»" onCast={async (v) => { await cast(s, v); await load(); }} />
                </li>
              ))}
            </ul>
            <details className="rounded-xl border border-line bg-white p-3">
              <summary className="cursor-pointer text-sm font-extrabold">تبي تصنعها في ElevenLabs؟</summary>
              <div className="space-y-2 pt-2 text-sm font-bold leading-7">
                <p>انسخ الجمل، اصنعها هناك ونزّلها، وارجع ارفعها هنا كلها مرة وحدة. {view.can.hear ? "الجواد يسمعها ويعرف كل ملف لأي جملة" : "الجواد يرتبها على الجمل وتتأكد منها"}، حتى لو كانت كلها في ملف واحد.</p>
                <p className="text-xs text-muted">خل الأداء سريع مثل كلام الأنمي: اكتب قبل الجملة [quick natural delivery].</p>
                <div className="flex flex-wrap items-start gap-2">
                  <a className="btn btn-ghost min-h-10 px-4 text-sm" href={ELEVEN} target="_blank" rel="noopener noreferrer">افتح ElevenLabs ↗</a>
                  <button type="button" className="btn btn-ghost min-h-10 px-4 text-sm" onClick={() => void copy("all", view.lines.map((l) => `${l.speaker}: ${l.line}`).join("\n"))}>{copied === "all" ? "✅ انسخت" : "📋 انسخ الجمل كلها"}</button>
                  <BringVoices lines={view.lines} post={post} send={send} canHear={view.can.hear} price={view.can.hear && pay(view.price.hear)} disabled={off} onStart={clear} onError={failed} onDone={() => load().then(onChange)} />
                </div>
              </div>
            </details>
          </div>

          <div className="fs-glass space-y-3 rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-extrabold">٢ · الجمل <small className="text-xs font-bold text-muted">{jumal(view.lines.length)} · {voicesIn ? `${voicesIn} لها صوت` : "ولا وحدة لها صوت"}</small></h3>
              {view.can.speak && without.length > 0 && (
                <button type="button" className="btn btn-primary min-h-10 px-4 text-sm" disabled={off || uncast.some((s) => without.some((l) => l.speaker === s))} onClick={() => void speak(without.map((l) => l.key))}>🎙️ اصنع {without.length === view.lines.length ? "أصواتها كلها" : `الباقي (${without.length})`}</button>
              )}
            </div>
            {uncast.length > 0 && <p className="text-xs font-bold text-muted">اختر أول صوت {uncast.join("، ")}، أو ارفع جملهم من جهازك.</p>}
            <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} /> خل الكلام سريع على قد حركة الفم</label>
            {scenes.map((id) => (
              <div key={id} className="space-y-2">
                <h4 className="text-sm font-extrabold">{view.lines.find((l) => l.scene === id)!.sceneTitle || id}</h4>
                <ol className="space-y-2">
                  {view.lines.filter((l) => l.scene === id).map((l) => (
                    <LineRow
                      key={l.key}
                      l={l}
                      off={off}
                      canSpeak={view.can.speak && !!view.cast[l.speaker]}
                      feel={feel[l.key] ?? feelingOf(l)}
                      onFeel={(v) => setFeel({ ...feel, [l.key]: v })}
                      onSpeak={() => void speak([l.key])}
                      onFile={(f) => void upload(l.key, f)}
                      copied={copied === l.key}
                      onCopy={() => void copy(l.key, l.line)}
                      editing={editing?.key === l.key ? editing.text : null}
                      onEdit={(text) => setEditing(text === null ? null : { key: l.key, text })}
                      onSave={() => editing && void saveLine(editing)}
                    />
                  ))}
                </ol>
              </div>
            ))}
          </div>

          <div className="fs-glass space-y-2 rounded-2xl p-4">
            <h3 className="text-base font-extrabold">٣ · ولّد عليها</h3>
            <p className="text-sm font-bold leading-7">كل صوت جاهز ينرسل بروحه مع فيديو مشهده. تسمع اللي بينرسل قبل ما تضغط «ولّد»، وتقدر تطفيه. ياخذ الأصوات {VOICED_MODELS.join(" و")}.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary min-h-10 px-4 text-sm" onClick={() => go("director")}>🎥 المخرج الذكي</button>
              <button type="button" className="btn btn-ghost min-h-10 px-4 text-sm" onClick={() => go("builder")}>🎬 المشاهد</button>
              {view.takes.some((t) => !t.voiced) && <button type="button" className="btn btn-ghost min-h-10 px-4 text-sm" onClick={() => go("sound")}>🎚️ ركّبها على اللي انولد قبلها</button>}
            </div>
          </div>
        </>
      ))}

      {part === "montage" && without.length > 0 && (
        <div className="fs-glass flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3">
          <p className="text-sm font-bold">باقي {jumal(without.length)} بدون صوت.</p>
          <button type="button" className="btn btn-ghost min-h-10 px-4 text-sm" onClick={() => go("voices")}>🎙️ جهّز الأصوات</button>
        </div>
      )}
      {part === "montage" && <div className="fs-glass space-y-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold">١ · المقاطع وأمواجها</h3>
          {readable.length > 1 && <button type="button" className="btn btn-primary min-h-10 px-4 text-sm" disabled={off || reading || !view.can.read} onClick={() => void readAll(readable)}>🌊 اقرا أمواج المقاطع كلها ({readable.length}){pay(view.price.read)}</button>}
        </div>
        {!view.can.read && <p className="text-xs font-bold text-muted">فصل الحوار عن الأجواء غير متاح الحين.</p>}
        {view.takes.length ? (
          <div className="space-y-3">
            {view.takes.map((t) => (
              <TakeCard key={t.id} take={t} lines={lines} heard={heard} plan={plans[t.id] ?? t.read?.plan ?? {}} onPlan={(p) => setPlan(t.id, p)} work={work[t.id] ?? null} onRead={(high) => void readAll([t], high)} price={pay(view.price.read)} disabled={off || reading} canRead={view.can.read} />
            ))}
          </div>
        ) : (
          <p className="text-sm font-bold leading-7">ما فيه مقاطع متولّدة لهالحلقة بعد. ولّدها من «🎥 المخرج الذكي»، وارجع هنا إذا بقى صوت تركّبه.</p>
        )}
      </div>}

      {part === "montage" && readyTakes.length > 0 && (
        <div className="fs-glass space-y-3 rounded-2xl p-4">
          <h3 className="text-base font-extrabold">٢ · حطه في حيدرة كت</h3>
          <p className="text-sm font-bold leading-7">الأصوات تنزل على مسار «حوار ١» (و«حوار ٢» إذا تكلم اثنين مع بعض)، وصوت المكان على مسار «أجواء بدون كلام». لقطاتك تبقى مثل ما هي، والمؤثرات والموسيقى تضيفها هناك آخر شي.</p>
          {readyTakes.length < view.takes.length && <p className="text-xs font-bold text-muted">باقي {count(view.takes.length - readyTakes.length, "مقطع", "مقطعين", "مقاطع")} ما انقرت أمواجها: تنحط بصوتها الأصلي.</p>}
          {view.edit && view.edit.missing.length > 0 && <p className="text-xs font-bold text-red-700">فيه {count(view.edit.missing.length, "مقطع", "مقطعين", "مقاطع")} مو في مونتاجك الحالي (انولدت بعده). ركّب الحلقة من جديد عشان تدخل.</p>}
          <div className="flex flex-wrap gap-2">
            {view.edit && <button type="button" className={`btn min-h-11 px-4 text-sm ${view.edit.missing.length ? "btn-ghost" : "btn-primary"}`} disabled={off || reading} onClick={() => void place(false)}>🎚️ {view.edit.laid ? "حدّث الصوت في مونتاج الحلقة" : "حط الصوت في مونتاج الحلقة"}</button>}
            <button type="button" className={`btn min-h-11 px-4 text-sm ${!view.edit || view.edit.missing.length ? "btn-primary" : "btn-ghost"}`} disabled={off || reading} onClick={() => void place(true)}>🎞️ {view.edit ? "ركّب الحلقة من جديد مع الصوت" : "ركّب الحلقة وحط صوتها"}</button>
          </div>
          {laid && (
            <div className="space-y-2 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-900" role="status">
              <p>✅ انحط الصوت في حيدرة كت.{laid.left > 0 ? ` ${count(laid.left, "صوت", "صوتين", "أصوات")} ما انحط لأن لقطته مقصوصة من المونتاج.` : ""}</p>
              <Link className="btn btn-primary min-h-10 px-4 text-sm" href={`/jawad-ai/editor/${laid.editorId}`} target="_blank">افتح الحلقة في حيدرة كت ↗</Link>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** The script's own note beside the name is the line's feeling until the person picks another. */
const feelingOf = (l?: SoundLine) => l?.feeling ?? "";

function LineRow({ l, off, canSpeak, feel, onFeel, onSpeak, onFile, copied, onCopy, editing, onEdit, onSave }: {
  l: SoundLine;
  off: boolean;
  canSpeak: boolean;
  feel: string;
  onFeel: (v: string) => void;
  onSpeak: () => void;
  onFile: (f: File) => void;
  copied: boolean;
  onCopy: () => void;
  editing: string | null;
  onEdit: (text: string | null) => void;
  onSave: () => void;
}) {
  const [open, setOpen] = useState(false);
  const small = "chip min-h-8 text-xs disabled:opacity-50";
  return (
    <li className="space-y-1.5 rounded-xl border border-line bg-white px-3 py-2" data-line={l.key}>
      {editing !== null ? (
        <div className="space-y-2">
          <textarea className="field !min-h-16 !text-base !leading-8" dir="rtl" value={editing} maxLength={1000} onChange={(e) => onEdit(e.target.value)} aria-label="نص الجملة" />
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary min-h-9 px-4 text-sm" disabled={off || !editing.trim()} onClick={onSave}>احفظ</button>
            <button type="button" className="btn btn-ghost min-h-9 px-4 text-sm" onClick={() => onEdit(null)}>إلغاء</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex min-w-full flex-1 items-start gap-2 text-sm leading-7 lg:min-w-80"><i className="mt-2.5 h-2.5 w-2.5 flex-none rounded-full" style={{ background: l.color }} aria-hidden /><span><b>{l.speaker}:</b> {l.line}{feel ? <small className="text-xs font-bold text-muted"> [{feel}]</small> : null}</span></p>
          {l.voice && <audio controls preload="none" src={l.voice.url} aria-label={`صوت الجملة: ${l.line}`} className="h-9 w-full lg:w-72" />}
        </div>
      )}
      {l.voice?.changed && <p className="text-xs font-bold text-red-700">تغيّرت الجملة بعد ما انصنع صوتها. اصنعه من جديد.</p>}
      <div className="flex flex-wrap gap-1">
        <button type="button" className={small} disabled={off || !canSpeak} title={canSpeak ? undefined : `اختر صوت ${l.speaker} أول`} onClick={onSpeak}>🎙️ {l.voice ? "اصنعه من جديد" : "اصنع صوتها"}</button>
        <label className={`${small} ${off ? "pointer-events-none opacity-50" : "cursor-pointer"}`}>⬆️ ارفع صوتها<input type="file" accept="audio/*,.mp3,.wav,.m4a" className="sr-only" disabled={off} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} /></label>
        <button type="button" className={small} onClick={() => setOpen(!open)} aria-expanded={open}>🎭 المشاعر</button>
        <button type="button" className={small} disabled={off} onClick={() => onEdit(l.line)}>✏️ عدّلها</button>
        <button type="button" className={small} onClick={onCopy}>{copied ? "✅" : "📋"} انسخها</button>
      </div>
      {open && <EmotionPicker value={feel} onChange={onFeel} disabled={off} />}
    </li>
  );
}
