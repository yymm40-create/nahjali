"use client";

import { SteadyLinks } from "@/lib/film/steady-links";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, postJson } from "@/lib/fetch";
import StoryPdfUpload from "@/app/film/StoryPdfUpload";
import type { PlanJob } from "@/lib/film/video-plan";
import VideoPlanCard, { type PlanAsset } from "@/app/film/[id]/director/VideoPlanCard";
import StyleRefs, { type StyleRef } from "@/app/film/StyleRefs";
import type { VoiceTrackView } from "./OwnVoice";
import SceneVoices, { type VoicesView } from "./SceneVoices";
import PersonVideo, { PersonLines, PickVideo, type ClipView } from "./PersonVideo";
import { takesPersonVideo } from "@/lib/film/person-video";
import { linesOf, voicesFor } from "@/lib/film/voices-first";
import Coined from "@/components/Coined";
import Spinner from "@/components/Spinner";
import { probeFile, putWithProgress } from "@/components/jawad/studio/upload";
import { ANIME_GIFT, type GiftView } from "@config/anime-gift";
import type { CoursePriceView } from "@config/course-price";
import type { CourseTrialView } from "@config/course-trial";
import CourseTrial, { TrialPrice } from "../CourseTrial";
import { PriceLine, PriceOn } from "./CoursePrice";
import { againGens, drawnIn, episodeGens, giftOf, planSecondsOf, quoteFinal, quoteVideos } from "@/lib/film/course-quote";
import { DEFAULT_VIDEO_RESOLUTION, onlyResolution, VIDEO_MODELS, VIDEO_OPEN_RESOLUTIONS, type VideoModel, type VideoResolution } from "@config/film";
import {
  ANIME_MODELS,
  asOne,
  atOf,
  ELEMENT_LABEL,
  MAX_PHOTOS,
  RESEARCH_TOPIC_MAX,
  type PhotoUse,
  elementKey,
  FPS_OPTIONS,
  GENRES,
  GROUP_SIZES,
  peopleOf,
  MAX_TAKES,
  modesFor,
  normalizeScene,
  onModel,
  promptFate,
  toMake,
  PACES,
  PALETTES,
  parseKey,
  planBlock,
  PROMPT_LIMIT,
  refsFor,
  SCENE_MODES,
  type AnimeElement,
  type AnimeElementKind,
  type AnimeScene,
  type PastPrompt,
  type AnimeState,
  episodeGroups,
  groupScene,
  oneModel,
  OPENING_PACE,
} from "@config/film-anime-studio";

type Pic = { id: string; url: string | null; status: string; chosen: boolean; error: string | null };
type Vid = { id: string; url: string | null; status: string; chosen: boolean; error: string | null; model: string; resolution: string; seconds: number; draftOpen: boolean; finalOf: string | null; createdAt: string; scenes?: string[]; /** made with the person's voices */ voiced?: boolean; /** made with a real person's video */ person?: boolean };
type Photo = { id: string; url: string | null; use: PhotoUse };
type View = { state: AnimeState; real?: boolean; pictures: Record<string, Pic[]>; photos?: Record<string, Photo[]>; clips?: Record<string, ClipView>; faces?: Record<string, Pic[]>; videos: Record<string, Vid[]>; plans?: Record<string, PlanAsset>; runs?: Record<string, { id: string; scenes: string[]; voices?: false }[]>; again?: Record<string, { id: string; scenes: string[] }[]>; styleRefs?: StyleRef[]; tracks?: VoiceTrackView[]; voices?: VoicesView; running: number; /** the plans being written now, or why the last failed */ planning?: Record<string, PlanJob>; gift?: GiftView | null; /** «تجربة الدورة» when it does not run */ trial?: CourseTrialView | null; /** «سعر الدورة» */ price?: CoursePriceView | null };
type Style = { id: string; name: string; school: string; picture: string | null; /** filmed, not drawn («البلوكبستر») */ real?: boolean };

const TABS = [
  { id: "brief", label: "📝 الملخص" },
  { id: "script", label: "📜 السكربت" },
  { id: "assets", label: "🎨 العناصر" },
  // (before the scenes: the voices go with their videos — the owner, 29 December 2026)
  { id: "voices", label: "🎙️ الأصوات" },
  { id: "builder", label: "🎬 المشاهد" },
  { id: "director", label: "🎥 المخرج الذكي" },
  { id: "sound", label: "🎚️ مونتاج الصوت" },
  { id: "all", label: "🗂️ كل التوليدات" },
] as const;
type Tab = (typeof TABS)[number]["id"];

// (the sound's tools come with their tab, not with the page)
const SoundTab = dynamic(() => import("./SoundTab"), { ssr: false, loading: () => <Spinner /> });

const KINDS: AnimeElementKind[] = ["character", "location", "prop"];
/** «تجربة الدورة»: of «تخطيط الفيديو», the ready templates only, and the director writes on them (nothing goes as a video). */
const readyOnly = (view: View) => view.gift?.kind === "trial" && !view.gift.pay;
const groupLabel = (n: number) => `${n.toLocaleString("ar-u-nu-arab")} ${n > 10 ? "شخص مختلف" : "أشخاص مختلفين"}`;
const input = "w-full rounded-xl border border-black/10 bg-white/70 p-2 text-sm font-bold";

export default function AnimeWorkspace({ projectId, title, initial, styles, autoRead = false }: { projectId: string; title: string; initial: View; styles: Style[]; autoRead?: boolean }) {
  // (a file keeps its link while the page reads itself again: a video whose link changes starts over)
  const [links] = useState(() => new SteadyLinks());
  const [view, setRead] = useState<View>(() => links.hold(initial));
  const setView = useCallback((v: View) => setRead(links.hold(v)), [links]);
  // the episode «🎙️ الأصوات» opens on
  const [voicesEp, setVoicesEp] = useState<string>();
  const [tab, setTab] = useState<Tab>(initial.state.extracted ? "assets" : initial.state.script.text || initial.state.script.pdf ? "script" : "brief");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  // a step outside the free film: said, with a button that does it from the wallet
  const [payFor, setPayFor] = useState<{ body: Record<string, unknown>; label: string } | null>(null);
  const url = `/api/film/projects/${projectId}/anime`;

  // the scene's code plan has its own calls (writing, recording, uploading): the page reads itself again after each
  const reload = useCallback(() => {
    api<{ view: View }>(url).then((r) => setView(r.view)).catch(() => {});
  }, [url, setView]);
  // «تجربة الدورة» runs on this page: the server says so if it ended meanwhile, before anything is paid
  const trial = view.gift?.kind === "trial" && view.gift.open;
  const act = useCallback(
    async (body: Record<string, unknown>, label = "⏳ لحظة…") => {
      setBusy(label);
      setError("");
      setNote("");
      setPayFor(null);
      try {
        const r = await postJson<{ view: View; warning?: string; editorId?: string }>(url, trial ? { trial, ...body } : body);
        setView(r.view);
        if (r.warning) setNote(r.warning);
        return r;
      } catch (e) {
        setError(e instanceof Error ? e.message : "تعذّر.");
        const why = (e as { gift?: string }).gift;
        if (why && why !== "busy") setPayFor({ body, label });
        // («سعر الدورة»: refused on a price the page showed; it shows the one that stands now)
        if (typeof body.shown === "number") reload();
        return null;
      } finally {
        setBusy("");
      }
    },
    [url, trial, reload, setView],
  );

  // a work started from the studio's chat: its idea is read at once into scenes and characters, then the characters' tab
  const readOnce = useRef(false);
  useEffect(() => {
    if (!autoRead || readOnce.current || initial.state.extracted) return;
    readOnce.current = true;
    void act({ action: "extract" }, "🔎 المخرج يكتب القصة ويطلع المشاهد والشخصيات والأماكن… (دقيقة أو دقيقتين)").then((r) => {
      if (r) setTab("assets");
    });
  }, [autoRead, act, initial.state.extracted]);

  // pictures and videos being made, or scenes waiting their turn: the page follows them
  const drawing = Object.values(view.planning ?? {}).filter((j) => j.status === "running").length;
  const waiting = view.running > 0 || drawing > 0 || view.state.scenes.some((s) => s.queued);
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(async () => {
      const r = await api<{ view: View; warning?: string }>(url).catch(() => null);
      if (r) {
        setView(r.view);
        if (r.warning) setNote(r.warning);
      }
    }, 7000);
    return () => clearInterval(t);
  }, [waiting, url, setView]);

  const s = view.state;
  const goVoices = (episode: string) => {
    setVoicesEp(episode);
    setTab("voices");
  };
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 pb-24 pt-6" onErrorCapture={(e) => { const t = e.target; if ((t instanceof HTMLMediaElement || t instanceof HTMLImageElement) && links.ranOut(t.src)) reload(); }}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/jawad-ai/anime" className="text-xs font-bold text-muted">← ستوديو الأنمي</Link>
          <h1 className="display text-2xl">🌸 {title}</h1>
        </div>
        {waiting && <span className="fs-glass rounded-full px-3 py-1 text-xs font-bold">⏳ {[view.running > 0 && `${view.running} يتولد الحين`, drawing > 0 && `${drawing} تخطيط ينرسم`].filter(Boolean).join(" · ") || "ننتظر"}{s.scenes.some((x) => x.queued) ? " · مشاهد تنتظر دورها" : ""}</span>}
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="تبويبات المشروع">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`btn px-4 ${tab === t.id ? "btn-primary" : ""}`} aria-current={tab === t.id ? "page" : undefined}>
            {t.label}
          </button>
        ))}
      </nav>

      <CourseTrial gift={view.gift ?? null} trial={view.trial ?? null} price={view.price ?? null} onDone={reload} onPay={(on) => void act({ action: "gift_pay", on })} disabled={!!busy} />
      {view.gift?.kind === "film" && <GiftBanner gift={view.gift} drawn={s.elements.length > 0 && s.elements.every((e) => (view.pictures[e.id] ?? []).some((p) => p.url))} ready={s.extracted} go={setTab} act={act} disabled={!!busy} />}
      {s.ready && <ReadyBanner view={view} hero={s.ready.hero} go={setTab} act={act} disabled={!!busy} />}
      {busy && <p className="fs-glass rounded-xl p-3 text-sm font-bold">{busy}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700"><Coined text={error} /></p>}
      {payFor && (
        <button
          type="button"
          className="btn"
          disabled={!!busy}
          onClick={async () => {
            const { body, label } = payFor;
            if (await act({ action: "gift_pay", on: true })) await act({ ...body, trial: false }, label);
          }}
        >
          كمّل من رصيدي
        </button>
      )}
      {note && <p className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800"><Coined text={note} /></p>}

      {tab === "brief" && <Brief title={title} state={s} styles={styles} act={act} disabled={!!busy} />}
      {tab === "script" && <Script state={s} act={act} disabled={!!busy} goAssets={() => setTab("assets")} />}
      {tab === "assets" && <Assets view={view} act={act} disabled={!!busy} />}
      {tab === "builder" && <Builder projectId={projectId} view={view} styles={styles} act={act} reload={reload} goVoices={goVoices} disabled={!!busy} />}
      {tab === "director" && <Director projectId={projectId} view={view} act={act} reload={reload} goVoices={goVoices} disabled={!!busy} />}
      {(tab === "voices" || tab === "sound") && <SoundTab key={tab} part={tab === "voices" ? "voices" : "montage"} projectId={projectId} episodes={s.episodes} opens={voicesEp} go={setTab} payOn={async () => !!(await act({ action: "gift_pay", on: true }))} onChange={reload} disabled={!!busy} />}
      {tab === "all" && <All view={view} />}
    </div>
  );
}

type Act = (body: Record<string, unknown>, label?: string) => Promise<{ view: View; warning?: string; editorId?: string } | null>;

// ───────────── «هدية ستوديو الأنمي» ─────────────

/** This work is the person's free film: what it holds, until when, and the step that comes next. */
function GiftBanner({ gift, drawn, ready, go, act, disabled }: { gift: GiftView; drawn: boolean; ready: boolean; go: (t: Tab) => void; act: Act; disabled: boolean }) {
  return (
    <div className="an-gift" role="note" data-jw-gift={gift.open ? "" : undefined}>
      <b>{gift.videoUsed ? "🎁 هذا فيلمك المجاني" : gift.open ? "🎁 هذا الفيلم مجاني" : "انتهى عرض الفيلم المجاني"}</b>
      {gift.open && !gift.videoUsed && (
        <>
          <p>لين {ANIME_GIFT.characters.toLocaleString("ar-SA")} شخصيات و{ANIME_GIFT.seconds.toLocaleString("ar-SA")} ثانية، توليد واحد على HappyWan بجودة 480p. باقي لك {gift.picturesLeft.toLocaleString("ar-SA")} صور.</p>
          <p>ولّد فيلمك قبل {gift.until} بتوقيت السعودية.</p>
        </>
      )}
      {gift.pay ? (
        <p>أي شيء زيادة عن المجاني ينخصم من رصيدك.</p>
      ) : (
        (gift.videoUsed || !gift.open) && <p>أي شيء زيادة ما ينخصم من رصيدك إلا إذا وافقت.</p>
      )}
      <div className="an-row">
        {gift.open && !gift.videoUsed && ready && <button type="button" className="an-chip on" onClick={() => go(drawn ? "director" : "assets")}>{drawn ? "🎬 الخطوة الجاية: ولّد من «المخرج الذكي»" : "🎨 الخطوة الجاية: ارسم العناصر"}</button>}
        <button type="button" className="an-chip" disabled={disabled} onClick={() => void act({ action: "gift_pay", on: !gift.pay })}>{gift.pay ? "رجّعني للمجاني بس" : "أبي أزيد من رصيدي"}</button>
      </div>
    </div>
  );
}

// ───────────── «افتح المشروع جاهز» ─────────────

/** A shot of «ملف التعليم», opened whole (config/film-anime-ready.ts): generated as it is, or with the person's picture in its hero's place. */
function ReadyBanner({ view, hero, go, act, disabled }: { view: View; hero: string; go: (t: Tab) => void; act: Act; disabled: boolean }) {
  const e = view.state.elements.find((x) => x.id === hero);
  if (!e) return null;
  const pics = view.pictures[hero] ?? [];
  const drawing = [...pics, ...(view.faces?.[hero] ?? [])].some((p) => p.status === "generating");
  const photo = (view.photos?.[hero] ?? []).some((p) => p.use === "keep");
  // (the shot came with one picture of him)
  const own = pics.filter((p) => p.url).length > 1;
  const made = Object.values(view.videos).some((v) => v.length > 0);
  if (made && own) return null;
  const says = drawing
    ? `⏳ نرسمك مكان «${e.name}»… (دقيقة أو دقيقتين)`
    : own
      ? "صورتك صارت البطل. ولّد اللقطة."
      : photo
        ? `صورتك وصلت. نرسمك بستايل اللقطة وبلبس «${e.name}»: وجهك أول وبعده الشيت (صورتين${view.gift ? "" : " من رصيدك"}).`
        : made
          ? `تبي نفس اللقطة عليك؟ حط صورتك مكان «${e.name}».`
          : `كل شي فيه: الصور والإعدادات والبرومبت. ولّده مثل ما هو، أو حط صورتك مكان «${e.name}».`;
  return (
    <div className="an-gift" role="note">
      <b>🎬 المشروع جاهز</b>
      <p>{says}</p>
      <div className="an-row">
        {photo && !own && !drawing && (
          <button type="button" className="an-chip on" disabled={disabled} onClick={async () => { if (await act({ action: "element_draw", key: hero }, "🎨 نرسمك مكان البطل…")) go("assets"); }}>🎨 ارسمني مكانه</button>
        )}
        {!made && !drawing && <button type="button" className={`an-chip ${photo && !own ? "" : "on"}`} onClick={() => go("builder")}>{own ? "🎬 ولّد اللقطة" : "🎬 ولّده مثل ما هو"}</button>}
        {!photo && !own && !drawing && <UploadPicture className="an-chip" label="📷 حط صورتك مكانه" title="صورة واضحة لوجهك: نرسمك بستايل اللقطة" onUpload={(fileId) => act({ action: "element_photo", id: hero, fileId, use: "keep" }, "🖼️ أحفظ صورتك…")} disabled={disabled} />}
      </div>
    </div>
  );
}

// ───────────── الملخص ─────────────

function Brief({ title, state, styles, act, disabled }: { title: string; state: AnimeState; styles: Style[]; act: Act; disabled: boolean }) {
  const [name, setName] = useState(title);
  const [idea, setIdea] = useState(state.brief.idea);
  const [genre, setGenre] = useState(state.brief.genre);
  const [ratio, setRatio] = useState(state.brief.ratio);
  const [style, setStyle] = useState(state.builder.style);
  return (
    <section className="fs-glass space-y-3 rounded-2xl p-4">
      <label className="block space-y-1 text-sm font-bold">اسم العمل<input className={input} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block space-y-1 text-sm font-bold">الفكرة<textarea className={input} rows={5} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="وش القصة؟ مين أبطالها؟ وين تصير؟" /></label>
      <div className="flex flex-wrap gap-3">
        <label className="space-y-1 text-sm font-bold">النوع
          <select className={input} value={genre} onChange={(e) => setGenre(e.target.value)}>{GENRES.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select>
        </label>
        <label className="space-y-1 text-sm font-bold">الشكل
          <select className={input} value={ratio} onChange={(e) => setRatio(e.target.value)}>
            <option value="16:9">عرضي 16:9</option>
            <option value="9:16">طولي 9:16</option>
            <option value="1:1">مربع 1:1</option>
          </select>
        </label>
      </div>
      <p className="text-sm font-bold">ستايل العمل (كل العناصر تنرسم فيه)</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {styles.map((st) => (
          <button key={st.id} type="button" onClick={() => setStyle(st.id)} className={`overflow-hidden rounded-xl border-2 text-right ${style === st.id ? "border-pink-500" : "border-transparent"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the style's stored picture */}
            {st.picture ? <img src={st.picture} alt={st.name} className="aspect-video w-full object-cover" loading="lazy" /> : <div className="aspect-video w-full bg-black/10" />}
            <b className="block p-1 text-xs">{st.name}{st.real && <span className="font-normal text-muted"> · واقعي</span>}</b>
          </button>
        ))}
      </div>
      <button type="button" className="btn btn-primary" disabled={disabled} onClick={() => act({ action: "brief", title: name, idea, genre, ratio, style }, "💾 أحفظ…")}>💾 احفظ الملخص</button>
    </section>
  );
}

// ───────────── السكربت ─────────────

function Script({ state, act, disabled, goAssets }: { state: AnimeState; act: Act; disabled: boolean; goAssets: () => void }) {
  const [text, setText] = useState(state.script.text);
  const [pdf, setPdf] = useState(state.script.pdf ?? null);
  const file = useRef<HTMLInputElement>(null);
  const extract = async () => {
    const saved = await act({ action: "script", text, pdf }, "💾 أحفظ السكربت…");
    if (!saved) return;
    if (state.extracted && !confirm("الاستخراج من جديد يبدّل قائمة الحلقات والمشاهد (العناصر بنفس الاسم تبقى بصورها). أكمل؟")) return;
    const r = await act({ action: "extract" }, "🔎 أقرأ السكربت وأستخرج الحلقات والمشاهد والشخصيات والأماكن والأغراض… (دقيقة أو دقيقتين)");
    if (r) goAssets();
  };
  return (
    <section className="fs-glass space-y-3 rounded-2xl p-4">
      <p className="text-sm font-bold text-muted">اكتب السكربت أو الصقه، أو ارفع ملف TXT أو Fountain أو PDF. عندك قصة أو فكرة بس؟ اكتبها واضغط «✍️ حوّلها لسكربت» والسيناريست يكتبها سكربت على طول، وتعدّل عليه اللي تبي. بعدها «استخرج العناصر» يطلع لك الحلقات والمشاهد وكل الشخصيات والأماكن والأغراض.</p>
      <textarea className={input} rows={14} value={text} onChange={(e) => setText(e.target.value)} placeholder="المشهد ١ — …" />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" onClick={() => file.current?.click()}>📄 ارفع TXT أو Fountain</button>
        <input
          ref={file}
          type="file"
          accept=".txt,.fountain,.md,text/plain"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) setText((await f.text()).slice(0, 60000));
            e.target.value = "";
          }}
        />
        <span className="text-xs font-bold text-muted">{text.length.toLocaleString("ar")} حرف</span>
      </div>
      <StoryPdfUpload pdf={pdf} onPdf={setPdf} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" disabled={disabled} onClick={() => act({ action: "script", text, pdf }, "💾 أحفظ…")}>💾 احفظ</button>
        <button
          type="button"
          className="btn"
          disabled={disabled || (!text.trim() && !state.brief.idea.trim())}
          onClick={async () => {
            // our screenwriter turns the story or idea into a screenplay at once (no questions); it lands here to edit freely
            const r = await act({ action: "script_write", text }, "✍️ السيناريست يحوّل قصتك لسكربت… (دقيقة تقريبًا)");
            if (r) setText(r.view.state.script.text);
          }}
        >
          ✍️ حوّلها لسكربت
        </button>
        <button type="button" className="btn btn-primary" disabled={disabled || (!text.trim() && !pdf && !state.brief.idea.trim())} onClick={extract}>🔎 استخرج العناصر</button>
      </div>
      {state.extracted && (
        <div className="space-y-2">
          {state.episodes.map((ep) => (
            <div key={ep.id} className="rounded-xl bg-white/60 p-3">
              <b>{ep.title}</b>
              <ol className="mt-1 list-inside list-decimal text-sm">
                {state.scenes.filter((x) => x.episode === ep.id).map((x) => <li key={x.id}>{x.title} <small className="text-muted">({x.seconds} ث)</small></li>)}
              </ol>
            </div>
          ))}
          <p className="text-xs font-bold text-muted">{state.elements.filter((e) => e.kind === "character").length} شخصية · {state.elements.filter((e) => e.kind === "location").length} مكان · {state.elements.filter((e) => e.kind === "prop").length} غرض</p>
        </div>
      )}
    </section>
  );
}

// ───────────── العناصر ─────────────

/** Picks pictures from the device, uploads and checks each, and hands its upload id on. */
function UploadPicture({ label, title, onUpload, disabled, many = 1, className = "btn text-xs" }: { label: string; title: string; onUpload: (fileId: string) => Promise<unknown>; disabled: boolean; /** how many at once */ many?: number; className?: string }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function one(file: File) {
    const probe = await probeFile(file);
    if (probe.kind !== "image") throw new Error("هذي مو صورة. اختر PNG أو JPG أو WebP.");
    setBusy("⬆️ 0٪");
    const post = async <T,>(url: string, data: unknown) => {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), cache: "no-store" });
      const body = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "تعذّر رفع الصورة.");
      return body;
    };
    const signed = await post<{ id: string; signedUrl: string }>("/api/jawad/uploads", { kind: "image", mime: probe.mime, bytes: file.size, fileName: file.name });
    await putWithProgress(signed.signedUrl, file, probe.mime, (p) => setBusy(`⬆️ ${Math.round(p * 100)}٪`));
    setBusy("🔎");
    const conf = await post<{ upload: { id: string; status: string; error: string | null } }>("/api/jawad/uploads/confirm", { id: signed.id });
    if (conf.upload?.status !== "ready") throw new Error(conf.upload?.error ?? "تعذّر فحص الصورة.");
    return onUpload(conf.upload.id);
  }
  async function choose(files: File[]) {
    setError("");
    try {
      // one after the other: a refused one stops the rest, with its reason
      for (const f of files.slice(0, Math.max(1, many))) if ((await one(f)) === null) break;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  return (
    <span className="inline-flex flex-col gap-1">
      <label className={`${className} cursor-pointer ${disabled || busy ? "pointer-events-none opacity-60" : ""}`} title={title}>
        <input type="file" accept="image/png,image/jpeg,image/webp" multiple={many > 1} className="sr-only" disabled={disabled || !!busy} onChange={(x) => { const files = [...(x.target.files ?? [])]; x.target.value = ""; if (files.length) void choose(files); }} />
        {busy || label}
      </label>
      {error && <small className="text-xs font-bold text-red-700" role="alert">{error}</small>}
    </span>
  );
}

const OWN_PHOTOS: Record<AnimeElementKind, { label: string; keeps: string }> = {
  character: { label: "📷 صوره (نفس ملامحه)", keeps: "بنفس الملامح" },
  location: { label: "📷 صور المكان (نفس شكله)", keeps: "بنفس الشكل" },
  prop: { label: "📷 صور الغرض (نفس شكله)", keeps: "بنفس الشكل" },
};
const GROUP_PHOTOS = { label: "📷 صور ناس تبيهم بينهم", keeps: "بنفس ملامحهم" };
const siteOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u.slice(0, 40);
  }
};

/** What an element is drawn from besides its words: the person's own pictures of it (its features kept), pictures for inspiration, and a web search. */
function Sources({ e, view, act, disabled, video }: { e: AnimeElement; view: View; act: Act; disabled: boolean; /** «🎥 أضفه من فيديو»: the video a new character came with */ video?: File }) {
  const [file, setFile] = useState<File | null>(video ?? null);
  const person = takesPersonVideo(e);
  const photos = view.photos?.[e.id] ?? [];
  const keep = photos.filter((p) => p.use === "keep");
  const ideas = photos.filter((p) => p.use === "idea");
  const faces = keep.length && !view.real && e.photoLook !== "same" && !e.faceLight && !e.people ? (view.faces?.[e.id] ?? []) : [];
  const own = e.people ? GROUP_PHOTOS : OWN_PHOTOS[e.kind];
  const [asking, setAsking] = useState(false);
  const [topic, setTopic] = useState("");
  const add = (use: PhotoUse) => (fileId: string) => act({ action: "element_photo", id: e.id, fileId, use }, "🖼️ أحفظ صورتك…");
  const search = async () => {
    if (!topic.trim()) return;
    if (await act({ action: "element_research", id: e.id, topic }, `🔎 أبحث عن «${topic.trim().slice(0, 60)}» وأكتب وصف ${e.name}… (دقيقة تقريبًا)`)) {
      setTopic("");
      setAsking(false);
    }
  };
  const row = (list: Photo[], label: string) =>
    list.length > 0 && (
      <div className="space-y-1">
        <p className="text-xs font-bold text-muted">{label}</p>
        <div className="flex flex-wrap gap-1">
          {list.map((p) => (
            <span key={p.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link */}
              {p.url ? <img src={p.url} alt="" className="h-16 w-16 rounded-lg object-cover" /> : <span className="block h-16 w-16 rounded-lg bg-black/10" />}
              <button type="button" className="absolute left-0 top-0 grid h-6 w-6 place-items-center rounded-lg bg-white text-xs font-bold text-red-700 shadow" disabled={disabled} onClick={() => act({ action: "element_photo_remove", photoId: p.id }, "🗑️ أشيلها…")} aria-label="شيل الصورة">✕</button>
            </span>
          ))}
        </div>
      </div>
    );
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs font-bold ${on ? "border-pink-500 bg-pink-100" : "border-black/10"}`;
  return (
    <div className="space-y-2 rounded-xl bg-white/50 p-2">
      <p className="text-xs font-bold">{person ? "ارسمه من صورك أو من فيديو أو من بحث" : "ارسمه من صورك أو من بحث"} <span className="text-muted">(اختياري)</span></p>
      <div className="flex flex-wrap gap-1">
        {keep.length < MAX_PHOTOS && <UploadPicture className="btn text-xs" label={own.label} title="صورة شخص أو مكان أو غرض حقيقي أو مرسوم: نصنع منها الشيت" many={MAX_PHOTOS - keep.length} onUpload={add("keep")} disabled={disabled} />}
        {person && !file && !view.clips?.[e.id] && <PickVideo label="🎥 من فيديوه (نفس الشخص)" onFile={setFile} disabled={disabled} />}
        {ideas.length < MAX_PHOTOS && <UploadPicture className="btn text-xs" label="💡 صور إلهام" title="نأخذ منها الفكرة والجو بس، وما ننسخها" many={MAX_PHOTOS - ideas.length} onUpload={add("idea")} disabled={disabled} />}
        <button type="button" className="btn text-xs" disabled={disabled} aria-expanded={asking} onClick={() => setAsking((x) => !x)}>🔎 ابحث لي</button>
      </div>
      {asking && (
        <div className="space-y-1">
          <div className="flex gap-2">
            <input className={input} value={topic} maxLength={RESEARCH_TOPIC_MAX} onChange={(x) => setTopic(x.target.value)} onKeyDown={(x) => { if (x.key === "Enter" && !disabled) void search(); }} placeholder={e.people ? "وش أبحث عنه؟ مثل: لبس زوار كربلاء من كل بلد" : e.kind === "character" ? "وش أبحث عنه؟ مثل: لبس تجار الأحساء قبل ١٠٠ سنة" : e.kind === "location" ? "وش أبحث عنه؟ مثل: سوق القيصرية القديم من داخل" : "وش أبحث عنه؟ مثل: شكل الدلّة الحساوية القديمة"} aria-label="موضوع البحث" />
            <button type="button" className="btn btn-primary shrink-0" disabled={disabled || !topic.trim()} onClick={() => void search()}>🔎 ابحث</button>
          </div>
          <p className="text-xs text-muted">المخرج يبحث في النت ويكتب وصف الشيت من اللي لقاه، وبعدها تضغط «ارسمه».</p>
        </div>
      )}
      {person && <PersonVideo e={e} clip={view.clips?.[e.id]} photos={keep.length} file={file} setFile={setFile} act={act} disabled={disabled} />}
      {row(keep, own.label.replace(/ \(.*/, ""))}
      {keep.length > 0 && (
        <div className="flex flex-wrap gap-1">
          <button type="button" className={chip(e.photoLook !== "same")} disabled={disabled} onClick={() => e.photoLook === "same" && act({ action: "element_photo_look", id: e.id, same: false }, "💾 أحفظ…")}>🎨 {e.people ? "حوّلهم" : "حوّله"} لستايل العمل {own.keeps}</button>
          <button type="button" className={chip(e.photoLook === "same")} disabled={disabled} onClick={() => e.photoLook !== "same" && act({ action: "element_photo_look", id: e.id, same: true }, "💾 أحفظ…")}>📄 خله مثل الصورة بالضبط</button>
        </div>
      )}
      {keep.length > 0 && e.kind === "character" && e.photoLook !== "same" && !e.faceLight && !e.people && <p className="text-xs text-muted">{view.real ? "الستايل واقعي: الشيت يطلع من صورته على طول (صورة وحدة)." : "نرسم وجهه أول، وبعده الشيت من نفس الوجه (صورتين)."} لبسه من الصورة، إلا إذا كتبت «الملابس» من «✏️ عدّل».</p>}
      {faces.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-bold text-muted">وجهه بستايل العمل. اختر الأقرب له{(view.pictures[e.id] ?? []).length > 0 ? "، وبعدها «🔁 ارسم من جديد» عشان ينرسم الشيت منه" : ""}</p>
          <div className="flex flex-wrap items-end gap-1">
            {faces.map((p) =>
              p.url ? (
                <button key={p.id} type="button" disabled={disabled || p.chosen} onClick={() => act({ action: "picture_pick", assetId: p.id }, "✅ أختاره…")} className={`overflow-hidden rounded-lg border-2 ${p.chosen ? "border-pink-500" : "border-transparent"}`} aria-pressed={p.chosen} title="اختر هذا الوجه">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link */}
                  <img src={p.url} alt="" className="h-28 w-20 object-cover" />
                </button>
              ) : (
                <span key={p.id} className="grid h-28 w-20 place-items-center rounded-lg bg-black/10 p-1 text-center text-xs font-bold">{p.status === "failed" ? `❌ ${p.error ?? "تعذّر"}` : "⏳ ينرسم…"}</span>
              ),
            )}
            <button type="button" className="btn text-xs" disabled={disabled || faces.some((p) => p.status === "generating")} onClick={() => act({ action: "element_face", id: e.id }, "🎨 أبدأ وجه ثاني…")}>🔁 وجه ثاني</button>
          </div>
        </div>
      )}
      {row(ideas, "💡 إلهام")}
      {e.research && (
        <details className="rounded-lg bg-white/70 p-2 text-xs" open>
          <summary className="cursor-pointer font-bold">🔎 نتيجة البحث: {e.research.topic}</summary>
          <p className="mt-1 whitespace-pre-line leading-6">{e.research.facts}</p>
          {e.research.sources.length > 0 && <p className="mt-1 text-muted">المصادر: {e.research.sources.map((u, i) => <span key={u}>{i ? "، " : ""}<a className="underline" href={u} target="_blank" rel="noreferrer nofollow">{siteOf(u)}</a></span>)}</p>}
          {e.research.was && <button type="button" className="mt-1 font-bold underline" disabled={disabled} onClick={() => act({ action: "element_research_undo", id: e.id }, "↩️ أرجّع الوصف…")}>↩️ رجّع الوصف اللي قبل</button>}
        </details>
      )}
    </div>
  );
}

function PicStrip({ pics, act, disabled }: { pics: Pic[]; act: Act; disabled: boolean }) {
  const shown = pics.find((p) => p.chosen) ?? pics[0];
  return (
    <div className="space-y-1">
      {shown?.url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link
        <a href={shown.url} target="_blank" rel="noreferrer"><img src={shown.url} alt="" className="aspect-video w-full rounded-xl object-cover" /></a>
      ) : (
        <div className="grid aspect-video w-full place-items-center rounded-xl bg-black/10 text-xs font-bold text-muted">{shown?.status === "generating" ? "⏳ ترسم…" : shown?.status === "failed" ? `❌ ${shown.error ?? "تعذّر"}` : "ما انرسم بعد"}</div>
      )}
      {pics.length > 1 && (
        <div className="flex gap-1 overflow-x-auto">
          {pics.map((p) =>
            p.url ? (
              <button key={p.id} type="button" disabled={disabled || p.chosen} onClick={() => act({ action: "picture_pick", assetId: p.id }, "✅ أختارها…")} className={`shrink-0 overflow-hidden rounded-md border-2 ${p.chosen ? "border-pink-500" : "border-transparent"}`} title="اختر هذي">
                {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link */}
                <img src={p.url} alt="" className="h-10 w-16 object-cover" />
              </button>
            ) : (
              <span key={p.id} className="grid h-10 w-16 shrink-0 place-items-center rounded-md bg-black/10 text-[10px]">{p.status === "generating" ? "⏳" : "❌"}</span>
            ),
          )}
        </div>
      )}
    </div>
  );
}

function ElementCard({ e, view, act, disabled, video }: { e: AnimeElement; view: View; act: Act; disabled: boolean; video?: File }) {
  const people = peopleOf(e);
  // a new group opens on «مين هم؟»: that line is what they are drawn from
  const [open, setOpen] = useState(!!people && !e.look && !e.about && !e.seen);
  const [name, setName] = useState(e.name);
  const [about, setAbout] = useState(e.about);
  const [look, setLook] = useState(e.seen?.look || e.look);
  const [controls, setControls] = useState<Record<string, string>>({ body: e.controls?.body ?? "", face: e.controls?.face ?? "", hair: e.controls?.hair ?? "", outfit: e.controls?.outfit ?? "" });
  const [change, setChange] = useState("");
  const save = () => act({ action: "element_save", id: e.id, name, about, look, ...(e.kind === "character" ? { controls } : {}) }, "💾 أحفظ…");
  return (
    <div className="fs-glass min-w-0 space-y-2 rounded-2xl p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <b>{e.name}</b> <small className="text-muted">{e.id} · {atOf(e)}</small>
          <p className="text-xs text-muted">{e.about}</p>
          {e.kind === "character" && (
            <label className="mt-1 flex items-center gap-2 text-xs font-bold">
              <input type="checkbox" checked={!!e.faceLight} disabled={disabled} onChange={(x) => act({ action: "element_save", id: e.id, faceLight: x.target.checked }, "💾 أحفظ…")} />
              ✨ {people ? "وجوههم نور بدون ملامح" : "الوجه نور بدون ملامح (بدون العيون المقرّبة)"}
            </label>
          )}
          {e.kind === "character" && (
            <label className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold">
              👥 كم شخص بالصورة؟
              <select className="rounded-lg border border-black/10 bg-white/70 px-2 py-1 text-xs font-bold" value={people || 1} disabled={disabled} onChange={(x) => act({ action: "element_save", id: e.id, people: Number(x.target.value) }, "💾 أحفظ…")}>
                <option value={1}>شخص واحد (وجه وظهر وعيون)</option>
                {[...new Set([...GROUP_SIZES, ...(people ? [people] : [])])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{groupLabel(n)}</option>)}
              </select>
            </label>
          )}
          {people > 0 && <p className="mt-1 text-xs text-muted">كلهم بصورة وحدة، وكل واحد بشكل ولبس غير. المخرج يوزعهم في المكان كناس حول شخصياتك.</p>}
        </div>
        <button type="button" className="text-xs font-bold text-muted" onClick={() => setOpen((o) => !o)}>{open ? "إخفاء" : "✏️ عدّل"}</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {e.versions.map((v) => {
          const key = elementKey(e.id, v.v);
          const pics = view.pictures[key] ?? [];
          return (
            <div key={key} className="space-y-1">
              <p className="text-xs font-bold">{v.v === 1 ? "الشكل الأساسي" : `نسخة ${v.v}: ${v.note}`}</p>
              <PicStrip pics={pics} act={act} disabled={disabled} />
              <div className="flex gap-1">
                <button type="button" className="btn flex-1 text-xs" disabled={disabled} onClick={() => act({ action: "element_draw", key }, "🎨 أبدأ الرسم…")}>{pics.length ? "🔁 ارسم من جديد" : "🎨 ارسمه"}</button>
                <UploadPicture label="⬆️ حط شيت جاهز" title="عندك شيته جاهز؟ ارفعه ويصير صورته على طول، بدون رسم" onUpload={(fileId) => act({ action: "element_upload", key, fileId }, "🖼️ أحط صورتك…")} disabled={disabled} />
              </div>
            </div>
          );
        })}
      </div>
      <Sources e={e} view={view} act={act} disabled={disabled} video={video} />
      {open && (
        <div className="space-y-2 border-t border-black/10 pt-2">
          <input className={input} value={name} onChange={(x) => setName(x.target.value)} placeholder="الاسم" />
          <input className={input} value={about} onChange={(x) => setAbout(x.target.value)} placeholder={people ? "مين هم؟ مثل: زوار رجال وأطفال من بلدان مختلفة، بدون نساء" : "سطر عنه"} />
          <textarea className={input} rows={4} dir="ltr" value={look} onChange={(x) => setLook(x.target.value)} placeholder="Look (English)" />
          {e.kind === "character" && !people && (
            <div className="grid gap-2 sm:grid-cols-2">
              {([["body", "الجسم"], ["face", "الوجه"], ["hair", "الشعر"], ["outfit", "الملابس"]] as const).map(([k, l]) => (
                <label key={k} className="text-xs font-bold">{l}<input className={input} value={controls[k]} onChange={(x) => setControls({ ...controls, [k]: x.target.value })} /></label>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" disabled={disabled} onClick={save}>💾 احفظ</button>
            <button type="button" className="btn text-red-700" disabled={disabled} onClick={() => confirm(`أشيل «${e.name}» من المشروع؟`) && act({ action: "element_remove", id: e.id }, "🗑️ أشيله…")}>🗑️ شيله</button>
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <input className={input} value={change} onChange={(x) => setChange(x.target.value)} placeholder="🧬 نسخة جديدة: وش تغيّر؟ (المعطف انشق، المكان تدمّر…)" />
        <button type="button" className="btn shrink-0" disabled={disabled || !change.trim()} onClick={async () => (await act({ action: "element_version", id: e.id, note: change }, "🧬 أسوي النسخة وأرسمها…")) && setChange("")}>🧬 سوّها</button>
      </div>
    </div>
  );
}

/** A card opens again on the words that stand now when its pictures were read or a search wrote them. */
const cardKey = (e: AnimeElement) => [e.id, e.people ? "group" : "", e.seen?.sig ?? "", e.research ? `${e.research.topic}:${e.research.facts.length}` : ""].join("|");

function Assets({ view, act, disabled }: { view: View; act: Act; disabled: boolean }) {
  const [pick, setPick] = useState<AnimeElementKind | "group">("character");
  const kind: AnimeElementKind = pick === "group" ? "character" : pick;
  const [size, setSize] = useState(10);
  const [name, setName] = useState("");
  // «🎥 أضفه من فيديو»: the new character's card opens on its video
  const [video, setVideo] = useState<{ id: string; file: File } | null>(null);
  const s = view.state;
  const undrawn = s.elements.filter((e) => !(view.pictures[e.id] ?? []).length && !(view.faces?.[e.id] ?? []).some((p) => p.status === "generating"));
  // a new element, and what comes with it at once: a picture of it, or a search
  const addNew = async () => {
    const r = await act({ action: "element_add", kind, name, ...(pick === "group" ? { people: size } : {}) }, "➕ أضيفه…");
    const id = r?.view.state.elements.filter((e) => e.kind === kind).at(-1)?.id;
    if (id) setName("");
    return id;
  };
  return (
    <section className="space-y-4">
      {undrawn.length > 0 && (
        <button
          type="button"
          className="btn btn-primary"
          disabled={disabled}
          onClick={async () => {
            for (const e of undrawn) if (!(await act({ action: "element_draw", key: e.id }, `🎨 أبدأ رسم ${e.name}…`))) break;
          }}
        >
          🎨 ارسم الشكل الأساسي لكل العناصر ({undrawn.length})
        </button>
      )}
      {KINDS.map((k) => {
        const list = s.elements.filter((e) => e.kind === k);
        return (
          <div key={k} className="space-y-2">
            <h2 className="fs-group">{k === "character" ? "👤 الشخصيات" : k === "location" ? "🏞️ الأماكن" : "🗝️ الأغراض"} <small>({list.length})</small></h2>
            <div className="grid gap-3 md:grid-cols-2">{list.map((e) => <ElementCard key={cardKey(e)} e={e} view={view} act={act} disabled={disabled} video={video?.id === e.id ? video.file : undefined} />)}</div>
          </div>
        );
      })}
      <div className="fs-glass flex flex-wrap gap-2 rounded-2xl p-3">
        <select className={input + " w-auto"} value={pick} onChange={(e) => setPick(e.target.value as AnimeElementKind | "group")} aria-label="نوع العنصر">
          <option value="character">{ELEMENT_LABEL.character}</option>
          <option value="group">👥 مجموعة أشخاص</option>
          <option value="location">{ELEMENT_LABEL.location}</option>
          <option value="prop">{ELEMENT_LABEL.prop}</option>
        </select>
        {pick === "group" && <select className={input + " w-auto"} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="كم شخص">{GROUP_SIZES.map((n) => <option key={n} value={n}>{groupLabel(n)}</option>)}</select>}
        <input className={input + " flex-1"} value={name} onChange={(e) => setName(e.target.value)} placeholder={pick === "group" ? "اسم المجموعة (زوار، ضيوف، جمهور…)" : "اسم العنصر الجديد"} />
        <button type="button" className="btn" disabled={disabled || !name.trim()} onClick={() => void addNew()}>➕ أضف</button>
        <UploadPicture
          className="btn"
          label="📷 أضفه من صورته"
          title="اكتب اسمه، واختر صورة الشخص أو المكان أو الغرض"
          disabled={disabled || !name.trim()}
          onUpload={async (fileId) => {
            const id = await addNew();
            return id ? act({ action: "element_photo", id, fileId, use: "keep" }, "🖼️ أحفظ صورتك…") : null;
          }}
        />
        {pick === "character" && (
          <PickVideo
            className="btn"
            label="🎥 أضفه من فيديو"
            disabled={disabled || !name.trim()}
            onFile={async (file) => {
              const id = await addNew();
              if (id) setVideo({ id, file });
            }}
          />
        )}
        <button
          type="button"
          className="btn"
          disabled={disabled || !name.trim()}
          onClick={async () => {
            const topic = name.trim();
            const id = await addNew();
            if (id) await act({ action: "element_research", id, topic }, `🔎 أبحث عن «${topic}» وأكتب وصفه… (دقيقة تقريبًا)`);
          }}
        >
          🔎 أضفه وابحث عنه
        </button>
      </div>
    </section>
  );
}

// ───────────── المشاهد (أداة الأنمي) ─────────────

function allKeys(s: AnimeState) {
  return s.elements.flatMap((e) => e.versions.map((v) => ({ key: elementKey(e.id, v.v), label: `${atOf(e, v.v)}${v.v > 1 ? ` (${v.note.slice(0, 20)})` : ""}`, kind: e.kind })));
}

function VideoList({ vids, view, act, disabled }: { vids: Vid[]; view: View; act: Act; disabled: boolean }) {
  if (!vids.length) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {vids.map((v) => (
        <div key={v.id} className={`space-y-1 rounded-xl border-2 p-1 ${v.chosen ? "border-pink-500" : "border-transparent"}`}>
          {v.url ? <video src={v.url} controls playsInline className="w-full rounded-lg" /> : <div className="grid aspect-video place-items-center rounded-lg bg-black/10 text-xs font-bold">{v.status === "generating" ? "⏳ يتولد…" : `❌ ${v.error ?? "تعذّر"}`}</div>}
          <p className="text-[11px] font-bold text-muted">{VIDEO_MODELS[v.model as VideoModel]?.label ?? v.model} · {v.resolution} · {v.seconds} ث{v.finalOf ? " · النسخة النهائية" : ""}{v.voiced ? " · 🎙️ على أصواتك" : ""}{v.person ? " · 🎥 بفيديو الشخص" : ""}</p>
          <div className="flex flex-wrap gap-1">
            {v.url && !v.chosen && <button type="button" className="btn text-xs" disabled={disabled} onClick={() => act({ action: "video_pick", assetId: v.id }, "✅ أختاره…")}>✅ اختره للحلقة</button>}
            {v.draftOpen && <FinalButton v={v} view={view} act={act} disabled={disabled} className="btn btn-primary text-xs" label="✨ أبدأ النسخة بـ1080p…" />}
          </div>
        </div>
      ))}
    </div>
  );
}

/** «اعتمد بـ1080p» of a Kling 4.5 draft, with its price at «سعر الدورة». */
function FinalButton({ v, view, act, disabled, className, label }: { v: Vid; view: View; act: Act; disabled: boolean; className: string; label: string }) {
  const quote = quoteFinal(view, v.seconds);
  return (
    <button type="button" className={className} disabled={disabled} onClick={() => act({ action: "video_final", assetId: v.id, ...(quote ? { shown: quote.total } : {}) }, label)}>
      ✨ اعتمد بـ1080p<PriceOn quote={quote} />
    </button>
  );
}

/** One generation's voices and its plan, before it is made: a scene's, or a one-generation group's (`run`: its scenes). */
function PlanAndVoice({ projectId, view, s, run = [s], act, goVoices, disabled, reload }: { projectId: string; view: View; s: AnimeScene; run?: AnimeScene[]; act: Act; goVoices: (episode: string) => void; disabled: boolean; reload: () => void }) {
  const endpoint = `/api/film/projects/${projectId}/anime`;
  const plan = view.plans?.[s.id];
  const seconds = Math.round(Number(plan?.meta.seconds ?? (plan?.meta.plan as { duration?: number } | undefined)?.duration ?? s.seconds));
  const cast = view.state.elements.filter((e) => e.kind === "character" && !peopleOf(e) && s.elements.some((k) => parseKey(k)?.id === e.id)).map((e) => ({ id: e.id, name: e.name }));
  const label = VIDEO_MODELS[s.model].label;
  return (
    <div className="space-y-2">
      <SceneVoices endpoint={endpoint} s={s} scenes={run} elements={view.state.elements} voices={view.voices ?? {}} track={view.tracks?.find((t) => t.genId === s.id)} act={act} onVoices={() => goVoices(run[0].episode)} disabled={disabled} onDone={reload} />
      <VideoPlanCard key={plan?.id ?? `${s.id}:none`} job={view.planning?.[s.id]} cast={cast} projectId={projectId} genId={s.id} ratio={view.state.brief.ratio} model={s.model} fastPace={s.builder.pace === OPENING_PACE} plan={plan} busy={disabled} onDone={reload} endpoint={endpoint} readyOnly={readyOnly(view)} auto={!(view.gift && !view.gift.pay)} blocked={planBlock(s, seconds) ? `${label} ما ياخذ التخطيط كفيديو هنا، فالمخرج يكتب البرومبت على التخطيط نفسه: اللقطات وحركة الكاميرا ووين يوقف كل واحد.` : null} />
    </div>
  );
}

/** «البرومبتات السابقة»: the scene's earlier prompts beside the box, to copy or put back. */
function PastPrompts({ list, now, disabled, onUse }: { list: PastPrompt[]; now?: string; disabled: boolean; onUse: (p: PastPrompt) => void }) {
  const [copied, setCopied] = useState("");
  const copy = async (text: string) => {
    const ok = await navigator.clipboard.writeText(text).then(() => true, () => false);
    setCopied(ok ? text : "");
  };
  return (
    <div className="max-h-60 space-y-2 overflow-y-auto rounded-xl border border-black/10 p-2">
      <p className="text-xs font-bold">🕘 البرومبتات السابقة</p>
      {list.map((p) => (
        <div key={p.text} className="space-y-1 border-t border-black/10 pt-1">
          {p.model && <p className="text-[11px] font-bold text-muted">{VIDEO_MODELS[p.model].label}</p>}
          <p dir="ltr" className="line-clamp-3 select-text text-[11px]" title={p.text.slice(0, 600)}>{p.text}</p>
          <div className="flex flex-wrap gap-1">
            <button type="button" className="btn text-xs" onClick={() => copy(p.text)}>{copied === p.text ? "✅ انتسخ" : "📋 نسخ"}</button>
            <button type="button" className="btn text-xs" disabled={disabled || now?.trim() === p.text} onClick={() => onUse(p)}>↩️ رجّعه</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function SceneEditor({ projectId, scene, view, styles, act, reload, goVoices, disabled }: { projectId: string; scene: AnimeScene; view: View; styles: Style[]; act: Act; reload: () => void; goVoices: (episode: string) => void; disabled: boolean }) {
  const [d, setD] = useState<AnimeScene>(scene);
  const [takes, setTakes] = useState(1);
  const [resolution, setResolution] = useState("480p");
  const keys = useMemo(() => allKeys(view.state), [view.state]);
  const modes = modesFor(d.model);
  const maxRefs = refsFor(d.model);
  const set = (patch: Partial<AnimeScene>) => setD((x) => ({ ...x, ...patch }));
  const save = () => act({ action: "scene_save", scene: d }, "💾 أحفظ المشهد…");
  const dirty = JSON.stringify(d) !== JSON.stringify(scene);
  const toggle = (list: string[], key: string, max = 40) => (list.includes(key) ? list.filter((k) => k !== key) : list.length < max ? [...list, key] : list);
  const limit = PROMPT_LIMIT[d.model];
  // beside what the free film does not hold
  const paid = (outside: boolean) => (view.gift && outside ? " · من رصيدك" : "");
  const plan = view.plans?.[d.id];
  // «📐 تخطيط الفيديو»: the director plans by himself before every generation, here as in «المخرج الذكي»; the free film goes without one
  const giftHeld = !!view.gift && !view.gift.pay;
  const planSeconds = Math.round(Number(plan?.meta.seconds ?? (plan?.meta.plan as { duration?: number } | undefined)?.duration ?? d.seconds));
  const sends = (onlyResolution(d.model) ?? (d.model === "kling-4.5" ? DEFAULT_VIDEO_RESOLUTION : resolution)) as VideoResolution;
  // «سعر الدورة»: what «ولّد» takes for the scene as it will be saved
  const quote = quoteVideos(view, [dirty ? (normalizeScene({ ...scene, ...d, id: scene.id, episode: scene.episode }, view.state.builder) ?? d) : scene], sends, takes);
  return (
    <div className="fs-glass space-y-3 rounded-2xl p-4">
      <div className="flex flex-wrap items-center gap-2">
        <b>{d.id}</b>
        <input className={input + " flex-1"} value={d.title} onChange={(e) => set({ title: e.target.value })} />
      </div>
      <label className="block text-xs font-bold">وش يصير<textarea className={input} rows={3} value={d.summary} onChange={(e) => set({ summary: e.target.value })} /></label>
      <label className="block text-xs font-bold">الحوار (فصحى، «الاسم: الجملة»)<textarea className={input} rows={2} value={d.dialogue} onChange={(e) => set({ dialogue: e.target.value })} /></label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs font-bold">الحالة في البداية<input className={input} value={d.state_in} onChange={(e) => set({ state_in: e.target.value })} /></label>
        <label className="text-xs font-bold">الحالة في النهاية<input className={input} value={d.state_out} onChange={(e) => set({ state_out: e.target.value })} /></label>
      </div>

      <div className="space-y-1">
        <p className="text-xs font-bold">العناصر في المشهد (@)</p>
        <div className="flex flex-wrap gap-1">
          {keys.map((k) => (
            <button key={k.key} type="button" onClick={() => set({ elements: toggle(d.elements, k.key), ...(d.mode === "refs" && (d.refs.includes(k.key) || !d.elements.includes(k.key)) ? { refs: toggle(d.refs, k.key, maxRefs) } : {}) })} className={`rounded-full border px-2 py-0.5 text-xs font-bold ${d.elements.includes(k.key) ? "border-pink-500 bg-pink-100" : "border-black/10"}`}>{k.label}</button>
          ))}
        </div>
      </div>

      <div className="rounded-xl bg-white/50 p-3 space-y-2">
        <p className="text-sm font-bold">🛠️ أداة الأنمي</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs font-bold">المولّد
            <select className={input} value={d.model} onChange={(e) => set(onModel(d, e.target.value as VideoModel))}>{ANIME_MODELS.map((m) => <option key={m} value={m}>{VIDEO_MODELS[m].label}{paid(m !== ANIME_GIFT.model)}</option>)}</select>
          </label>
          <label className="text-xs font-bold">المدة (ثانية)<input type="number" min={3} max={VIDEO_MODELS[d.model].maxSeconds} className={input} value={d.seconds} onChange={(e) => set({ seconds: Number(e.target.value) || 3 })} /></label>
          <label className="text-xs font-bold">الستايل
            <select className={input} value={d.builder.style} onChange={(e) => set({ builder: { ...d.builder, style: e.target.value } })}>{styles.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}</select>
          </label>
          <label className="text-xs font-bold">الباليت
            <select className={input} value={d.builder.palette} onChange={(e) => set({ builder: { ...d.builder, palette: e.target.value } })}>{PALETTES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
          </label>
          <label className="text-xs font-bold">النوع
            <select className={input} value={d.builder.genre} onChange={(e) => set({ builder: { ...d.builder, genre: e.target.value } })}>{GENRES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
          </label>
          <label className="text-xs font-bold">إيقاع القطع
            <select className={input} value={d.builder.pace} onChange={(e) => set({ builder: { ...d.builder, pace: e.target.value } })}>{PACES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
          </label>
          {/* (a real style is filmed: it has no drawings to count) */}
          {!styles.find((st) => st.id === d.builder.style)?.real && (
            <label className="text-xs font-bold">الرسمات في الثانية
              <select className={input} value={d.builder.fps} onChange={(e) => set({ builder: { ...d.builder, fps: Number(e.target.value) } })}>{FPS_OPTIONS.map((f) => <option key={f} value={f}>{f ? f : "تلقائي"}</option>)}</select>
            </label>
          )}
          {d.model !== "kling-4.5" && (
            <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={d.sound} onChange={(e) => set({ sound: e.target.checked })} /> صوت مدمج (حوار ومؤثرات)</label>
          )}
        </div>

        <div className="flex flex-wrap gap-1">
          {SCENE_MODES.filter((m) => modes.includes(m.id)).map((m) => (
            <button key={m.id} type="button" onClick={() => set({ mode: m.id })} className={`rounded-full border px-3 py-1 text-xs font-bold ${d.mode === m.id ? "border-pink-500 bg-pink-100" : "border-black/10"}`} title={m.hint}>{m.label}</button>
          ))}
        </div>
        {d.mode === "refs" && (
          <div className="space-y-1">
            <p className="text-xs font-bold text-muted">الصور المرجعية بالترتيب (لين {maxRefs}){d.model === "kling-4.5" ? " — تنجمع في لوحة مرقّمة تنرسل صورة بداية" : ""}</p>
            <div className="flex flex-wrap gap-1">
              {keys.map((k) => {
                const n = d.refs.indexOf(k.key);
                return <button key={k.key} type="button" onClick={() => set({ refs: toggle(d.refs, k.key, maxRefs) })} className={`rounded-full border px-2 py-0.5 text-xs font-bold ${n >= 0 ? "border-pink-500 bg-pink-100" : "border-black/10"}`}>{n >= 0 ? `${n + 1}. ` : ""}{k.label}</button>;
              })}
            </div>
          </div>
        )}
        {d.mode === "frames" && (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs font-bold">صورة البداية<select className={input} value={d.start ?? ""} onChange={(e) => set({ start: e.target.value || undefined })}><option value="">—</option>{keys.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
            <label className="text-xs font-bold">صورة النهاية (اختياري)<select className={input} value={d.end ?? ""} onChange={(e) => set({ end: e.target.value || undefined })}><option value="">—</option>{keys.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
          </div>
        )}
      </div>

      {/* before it is generated: its lines' voices, and its camera and blocking plan drawn in code (or a ready grey video), which goes as the generator's reference video */}
      <div className="space-y-1">
        <PlanAndVoice projectId={projectId} view={view} s={dirty ? { ...d, elements: scene.elements } : scene} act={act} goVoices={goVoices} disabled={disabled || dirty} reload={reload} />
        {dirty && <p className="text-xs font-bold text-muted">احفظ المشهد أول عشان تمشي الأصوات والتخطيط على آخر تعديل.</p>}
      </div>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold">✍️ برومبت المخرج الذكي</p>
          <span className="text-xs font-bold text-muted">{(d.prompt ?? "").length.toLocaleString("ar")} / {limit.toLocaleString("ar")} حرف</span>
        </div>
        <div className={d.pastPrompts?.length ? "grid gap-2 md:grid-cols-[minmax(0,1fr)_15rem]" : ""}>
          <textarea className={input} dir="ltr" rows={8} value={d.prompt ?? ""} onChange={(e) => set({ prompt: e.target.value.slice(0, Math.max(limit, (d.prompt ?? "").length)), promptVoices: undefined })} placeholder="المخرج الذكي يكتبه بالإنجليزي على حد المولّد." />
          {!!d.pastPrompts?.length && <PastPrompts list={d.pastPrompts} now={d.prompt} disabled={disabled} onUse={(p) => set({ prompt: p.text, promptModel: p.model, promptVoices: undefined })} />}
        </div>
        {d.prompt?.trim() && d.promptModel && d.promptModel !== d.model && (
          <p className="text-xs font-bold text-muted">
            هذا البرومبت انكتب لـ {VIDEO_MODELS[d.promptModel].label}. {promptFate(d, scene) === "write" ? `ما يناسب ${VIDEO_MODELS[d.model].label}، فالمخرج يكتب واحد جديد مع التوليد، وهذا يبقى محفوظ جنبه.` : `ينرسل لـ ${VIDEO_MODELS[d.model].label} مثل ما هو. تبي واحد جديد له؟ اضغط «خل المخرج يكتب البرومبت»، وهذا يبقى محفوظ جنبه.`}
          </p>
        )}
      </div>

      <PersonLines state={view.state} clips={view.clips} gens={[{ s: d, plan: planSecondsOf(view, d) }]} drawn={drawnIn(view)} resolution={sends} takes={takes} gift={giftOf(view)} price={view.price} />
      <div className="flex flex-wrap items-center gap-2">
        {dirty && <button type="button" className="btn" disabled={disabled} onClick={save}>💾 احفظ</button>}
        <button type="button" className="btn" disabled={disabled} onClick={async () => { if (dirty && !(await save())) return; await act({ action: "scene_write", id: d.id }, "✍️ المخرج الذكي يكتب البرومبت…"); }}>✍️ خل المخرج يكتب البرومبت</button>
        {d.model !== "kling-4.5" && !onlyResolution(d.model) && (
          <select className={input + " w-auto"} value={resolution} onChange={(e) => setResolution(e.target.value)}>
            <option value="480p">480p</option><option value="720p">720p{paid(true)}</option><option value="1080p">1080p{paid(true)}</option>
          </select>
        )}
        <select className={input + " w-auto"} value={takes} onChange={(e) => setTakes(Number(e.target.value))} aria-label="عدد المحاولات">
          {Array.from({ length: MAX_TAKES }, (_, i) => <option key={i} value={i + 1}>{i + 1} {i ? "محاولات" : "محاولة"}{paid(i > 0)}</option>)}
        </select>
        <button type="button" className="btn btn-primary" disabled={disabled} onClick={async () => { if (dirty && !(await save())) return; await act({ action: "scene_generate", id: d.id, resolution: sends, takes, ...(quote ? { shown: quote.total } : {}) }, "🎬 المخرج يجهّز ويبدأ التوليد…"); }}>
          🎬 {d.model === "kling-4.5" ? "ولّد مسودة 480p" : "ولّد"}{quote?.total ? <PriceOn quote={quote} /> : <TrialPrice gift={view.gift} gens={[{ model: d.model, seconds: d.seconds, plan: planSecondsOf(view, d) }]} resolution={sends} takes={takes} />}
        </button>
        <button type="button" className="btn text-red-700" disabled={disabled} onClick={() => confirm(`أشيل ${d.id}؟`) && act({ action: "scene_remove", id: d.id }, "🗑️ أشيله…")}>🗑️</button>
      </div>
      <PriceLine quote={quote} writes={!view.gift?.open} free={view.price?.free} />
      {readyOnly(view) && plan?.status !== "approved" && <p className="text-xs font-bold text-muted">{plan ? "📐 المخرج يكتب البرومبت على التخطيط اللي فوق." : "📐 تبي حركة كاميرا جاهزة؟ اخترها من فوق مجانًا، والمخرج يكتب البرومبت عليها."}</p>}
      {!giftHeld && (
        <p className="text-xs font-bold text-muted">
          {plan?.status === "approved" ? "📐 يتولد على التخطيط اللي اعتمدته." : plan ? `📐 المخرج يكتب البرومبت على التخطيط اللي فوق.${planBlock(d, planSeconds) ? "" : " اعتمده إذا تبيه ينرسل فيديو مرجعي مع التوليد."}` : d.prompt?.trim() && !d.promptPlan ? "📐 هذا المشهد له برومبت مكتوب، ويتولد عليه مثل ما هو. تبي المخرج يخططه؟ امسح البرومبت أو سوّ التخطيط من فوق." : "📐 اضغط «ولّد» والمخرج يخطط الكاميرا والحركة بروحه قبل التوليد. تبي تشوف التخطيط وتعدّله أول؟ سوّه من فوق."}
        </p>
      )}
      {d.model === "kling-4.5" && <p className="text-xs font-bold text-muted">Kling 4.5: المسودة 480p أرخص؛ إذا عجبتك اضغط «اعتمد بـ1080p» وتطلع نفس اللقطة بجودة كاملة.</p>}
      {d.model === "magi-2.5" && <p className="text-xs font-bold text-muted">MAGI-2.5: يتولد دايم بدقة 1080p، من ٤ لين ٣٠ ثانية.</p>}
      <VideoList vids={view.videos[d.id] ?? []} view={view} act={act} disabled={disabled} />
    </div>
  );
}

function Builder({ projectId, view, styles, act, reload, goVoices, disabled }: { projectId: string; view: View; styles: Style[]; act: Act; reload: () => void; goVoices: (episode: string) => void; disabled: boolean }) {
  const s = view.state;
  const [ep, setEp] = useState(s.episodes[0]?.id ?? "EP1");
  const scenes = s.scenes.filter((x) => x.episode === ep);
  const [open, setOpen] = useState(scenes[0]?.id ?? "");
  const scene = s.scenes.find((x) => x.id === open);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {s.episodes.map((e) => <button key={e.id} type="button" className={`btn ${ep === e.id ? "btn-primary" : ""}`} onClick={() => setEp(e.id)}>{e.title}</button>)}
        <button type="button" className="btn" disabled={disabled} onClick={() => act({ action: "scene_add", episode: ep }, "➕ أضيف مشهد…")}>➕ مشهد</button>
      </div>
      <StyleRefs projectId={projectId} refs={view.styleRefs ?? []} busy={disabled} onDone={reload} />
      {!scenes.length && <p className="fs-glass rounded-xl p-3 text-sm font-bold text-muted">ما فيه مشاهد. استخرجها من «السكربت» أو أضف مشهد.</p>}
      <div className="flex flex-wrap gap-1">
        {scenes.map((x) => {
          const vids = view.videos[x.id] ?? [];
          const mark = vids.some((v) => v.url) ? "✅" : vids.some((v) => v.status === "generating") ? "⏳" : x.queued ? "🕒" : "⬜";
          return <button key={x.id} type="button" className={`rounded-full border px-3 py-1 text-xs font-bold ${open === x.id ? "border-pink-500 bg-pink-100" : "border-black/10"}`} onClick={() => setOpen(x.id)}>{mark}{view.planning?.[x.id]?.status === "running" ? "📐" : ""} {x.id.split("-").pop()} {x.title.slice(0, 24)}</button>;
        })}
      </div>
      {/* a fresh editor whenever the saved scene changes (a save, the director's prompt) */}
      {scene && <SceneEditor key={JSON.stringify(scene)} projectId={projectId} scene={scene} view={view} styles={styles} act={act} reload={reload} goVoices={goVoices} disabled={disabled} />}
    </section>
  );
}

// ───────────── المخرج الذكي ─────────────

function Director({ projectId, view, act, reload, goVoices, disabled }: { projectId: string; view: View; act: Act; reload: () => void; goVoices: (episode: string) => void; disabled: boolean }) {
  const s = view.state;
  const [ep, setEp] = useState(s.episodes[0]?.id ?? "EP1");
  const episode = s.episodes.find((e) => e.id === ep);
  const split = episode?.by === "scenes";
  const own = s.scenes.filter((x) => x.episode === ep);
  // the one generation has its own generator, whatever each scene is set to alone
  const model = oneModel(episode, own);
  const scenes = split ? own : asOne(episode, own);
  // a one-generation video counts for every scene it holds
  const all = Object.entries(view.videos).flatMap(([k, v]) => v.map((x) => ({ key: k, ...x })));
  const holds = (x: { key: string; scenes?: string[] }) => x.scenes ?? [x.key];
  const done = new Set(all.filter((x) => x.url).flatMap(holds));
  const busy = new Set(all.filter((x) => x.status === "generating").flatMap(holds));
  // the one-generation way's quality; Kling 4.5 makes a 480p draft, finished later at 1080p
  const [quality, setQuality] = useState<VideoResolution>(DEFAULT_VIDEO_RESOLUTION);
  const picks = !split && model !== "kling-4.5" && !onlyResolution(model);
  // what «ولّد الحلقة» makes now: what is left, or all of it again when nothing is
  const gens = episodeGens(view, ep);
  const left = split ? gens : toMake(scenes, new Set([...done, ...busy]));
  const again = scenes.length > 0 && (split ? gens.every((x) => (view.videos[x.id] ?? []).some((v) => v.url || v.status === "generating")) : scenes.every((x) => done.has(x.id) || busy.has(x.id)));
  const plan = episodeGroups(left);
  const groupVids = all.filter((x) => x.scenes && x.key.startsWith(`${ep}-G`) && (x.url || x.status === "generating"));
  const deliverable = s.deliverables.find((d) => d.episode === ep);
  // «الأصوات قبل التوليد»: the lines still to be generated, and whether a scene goes with its own voices
  const said = linesOf(s.elements, left, view.voices ?? {});
  const spoken = said.filter((l) => l.ms).length;
  const voiced = (x: AnimeScene) => !!voicesFor(x, [x], linesOf(s.elements, [x], view.voices ?? {})).pack;
  const sends = picks ? quality : (!split && onlyResolution(model)) || DEFAULT_VIDEO_RESOLUTION;
  // «سعر الدورة»: what «ولّد الحلقة» takes (scene by scene, one that only a shared generation holds is made alone too)
  const quote = quoteVideos(view, gens, sends);
  const againOf = (key: string) => {
    const redo = againGens(view, ep, key);
    const ids = (view.again?.[key] ?? []).flatMap((r) => r.scenes);
    if (!redo.length) return null;
    const cost = quoteVideos(view, redo, sends);
    return (
      <button type="button" className="btn text-xs" disabled={disabled} onClick={() => act({ action: "director_run", episode: ep, scenes: ids, ...(picks ? { resolution: quality } : {}), ...(cost ? { shown: cost.total } : {}) }, "🔁 أولّده مرة ثانية…")}>
        🔁 ولّده مرة ثانية{redo.length > 1 ? ` (${redo.length} توليدات)` : ""}<PriceOn quote={cost} />
      </button>
    );
  };
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap gap-2">{s.episodes.map((e) => <button key={e.id} type="button" className={`btn ${ep === e.id ? "btn-primary" : ""}`} onClick={() => setEp(e.id)}>{e.title}</button>)}</div>
      <div className="fs-glass space-y-2 rounded-2xl p-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`rounded-full border px-3 py-1 text-xs font-bold ${!split ? "border-pink-500 bg-pink-100" : "border-black/10"}`} disabled={disabled} onClick={() => split && act({ action: "episode_by", episode: ep, by: "one" })}>🎬 توليد واحد (الأولوية)</button>
          <button type="button" className={`rounded-full border px-3 py-1 text-xs font-bold ${split ? "border-pink-500 bg-pink-100" : "border-black/10"}`} disabled={disabled} onClick={() => !split && act({ action: "episode_by", episode: ep, by: "scenes" })}>✂️ توليدات مقطّعة: مشهد لكل توليد</button>
        </div>
        {!split && scenes.length > 0 && (
          <label className="flex flex-wrap items-center gap-2 text-sm font-bold">
            مولّد التوليد الواحد
            <select className={input + " w-auto"} value={model} disabled={disabled} onChange={(e) => act({ action: "episode_model", episode: ep, model: e.target.value }, "🎬 أغيّر المولّد…")}>
              {ANIME_MODELS.map((m) => <option key={m} value={m}>{VIDEO_MODELS[m].label}{view.gift && m !== ANIME_GIFT.model ? " · من رصيدك" : ""}</option>)}
            </select>
            <span className="text-xs text-muted">لهذا التوليد بس، ومولّد كل مشهد يبقى مثل ما هو.</span>
          </label>
        )}
        {split ? (
          <p className="text-sm font-bold">المخرج الذكي يكتب برومبت كل مشهد ما له برومبت، ويولّد المشاهد المستقلة كلها مع بعض. المشهد اللي يعتمد على نتيجة مشهد قبله ينتظره، ويبدأ بروحه أول ما يخلص.</p>
        ) : (
          <p className="text-sm font-bold">
            المخرج الذكي يجمع مشاهد الحلقة في توليد واحد ببرومبت واحد (لقطاتها بأوقاتها وقطع بين المشاهد)، ما دام طولها ومراجعها داخل حد المولّد؛ وإذا زادت يقسمها لأقل عدد توليدات.
            {plan.length ? ` ${again ? "إذا ولّدتها مرة ثانية" : "الحين"}: ${plan.length === 1 ? "توليد واحد" : `${plan.length} توليدات`} — ${plan.map((g) => `${g.map((x) => x.id.replace(`${ep}-`, "")).join("+")} (${g.reduce((n, x) => n + x.seconds, 0)} ث)`).join(" · ")}` : ""}
          </p>
        )}
        {!(view.gift && !view.gift.pay) && <p className="text-xs font-bold text-muted">📐 قبل كل توليد المخرج يخطط الكاميرا والحركة بروحه (تخطيط الفيديو)، ويكتب البرومبت عليه. تبي تشوف التخطيط وتعدّله أول؟ {split ? "خططه واعتمده من «المشاهد»، والمخرج يمشي عليه هنا." : "خططه واعتمده من تحت، وينرسل فيديو مرجعي مع التوليد كله."}</p>}
        {!split && readyOnly(view) && <p className="text-xs font-bold text-muted">📐 تبي حركة كاميرا جاهزة؟ اخترها من تحت مجانًا، والمخرج يكتب البرومبت عليها.</p>}
        {said.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 text-xs font-bold leading-6">🎙️ {spoken === said.length ? "أصوات الحوار كلها جاهزة." : `أصوات الحوار: ${spoken} من ${said.length} جاهزة. الأفضل تجهّزها قبل التوليد عشان يتكلم كل واحد بصوته، ومب إجباري.`}</p>
            {spoken < said.length && <button type="button" className="btn btn-ghost min-h-8 px-3 text-xs" disabled={disabled} onClick={() => goVoices(ep)}>🎙️ {spoken ? "كمّل الباقي" : "جهّز الأصوات"}</button>}
          </div>
        )}
        <StyleRefs projectId={projectId} refs={view.styleRefs ?? []} busy={disabled} onDone={reload} />
        {!split && (!(view.gift && !view.gift.pay) || readyOnly(view)) && (view.runs?.[ep] ?? []).map((r) => {
          const run = r.scenes.flatMap((id) => scenes.find((x) => x.id === id) ?? []);
          if (!run.length) return null;
          // (the prompt that will be sent is the group's own, not the scene's)
          const whole = run.length > 1 ? { ...groupScene(r.id, run), ...(r.voices === false ? { voices: false as const } : {}) } : { ...run[0], prompt: undefined };
          return (
            <details key={r.id} className="rounded-xl bg-white/60 p-2" open={!!view.plans?.[r.id]}>
              <summary className="cursor-pointer text-sm font-bold">🎙️ أصوات وتخطيط {run.map((x) => x.id.replace(`${ep}-`, "")).join(" + ")} ({whole.seconds} ث)</summary>
              <div className="mt-2"><PlanAndVoice projectId={projectId} view={view} s={whole} run={run} act={act} goVoices={goVoices} disabled={disabled} reload={reload} /></div>
            </details>
          );
        })}
        <ol className="space-y-1">
          {scenes.map((x) => {
            const st = done.has(x.id) ? "✅ متولّد" : busy.has(x.id) ? "⏳ يتولد" : x.queued ? (x.after.some((a) => !done.has(a)) ? `🕒 ينتظر ${x.after.filter((a) => !done.has(a)).join("، ")}` : "🕒 بالدور") : "⬜ ما بدأ";
            return (
              <li key={x.id} className="rounded-xl bg-white/60 p-2 text-sm">
                <div className="flex flex-wrap justify-between gap-2"><b>{x.id} · {x.title}</b><span className="text-xs font-bold">{st}</span></div>
                <p className="text-xs text-muted">▶️ {x.state_in || "—"} ← ⏹️ {x.state_out || "—"}{x.after.length ? ` · بعد ${x.after.join("، ")}` : ""} · {VIDEO_MODELS[x.model].label} · {x.seconds} ث{split && left.some((y) => y.id === x.id) && voiced(x) ? " · 🎙️ بأصواتك" : ""}</p>
              </li>
            );
          })}
        </ol>
        {groupVids.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {groupVids.map((v, i) => (
              <div key={v.id} className={`rounded-xl border-2 bg-white/60 p-2 ${v.chosen && groupVids.some((x) => x.key === v.key && x.id !== v.id) ? "border-pink-500" : "border-transparent"}`}>
                {v.url ? <video src={v.url} controls playsInline className="w-full rounded-lg" /> : <p className="text-xs font-bold">⏳ يتولد…</p>}
                <p className="text-xs font-bold">{v.key} · {(v.scenes ?? []).join(" + ")} · {VIDEO_MODELS[v.model as VideoModel]?.label ?? v.model} · {v.resolution} · {v.seconds} ث{v.voiced ? " · 🎙️ على أصواتك" : ""}{v.person ? " · 🎥 بفيديو الشخص" : ""}</p>
                {v.draftOpen && <FinalButton v={v} view={view} act={act} disabled={disabled} className="btn mt-1" label="✨ أعتمد بـ1080p…" />}
                <div className="mt-1 flex flex-wrap gap-1">
                  {v.url && !v.chosen && <button type="button" className="btn text-xs" disabled={disabled} onClick={() => act({ action: "video_pick", assetId: v.id }, "✅ أختاره…")}>✅ اختره للحلقة</button>}
                  {/* (once for each generation, on its newest video) */}
                  {!split && groupVids.findIndex((x) => x.key === v.key) === i && againOf(v.key)}
                </div>
              </div>
            ))}
          </div>
        )}
        <PersonLines state={s} clips={view.clips} gens={gens.map((x) => ({ s: x, plan: planSecondsOf(view, x) }))} drawn={drawnIn(view)} resolution={sends} gift={giftOf(view)} price={view.price} />
        <div className="flex flex-wrap gap-2">
          {picks && (
            <select className={input + " w-auto"} value={quality} disabled={disabled} onChange={(e) => setQuality(e.target.value as VideoResolution)} aria-label="جودة التوليد الواحد">
              {VIDEO_OPEN_RESOLUTIONS.map((r) => <option key={r} value={r}>{r}{view.gift && r !== DEFAULT_VIDEO_RESOLUTION ? " · من رصيدك" : ""}</option>)}
            </select>
          )}
          <button type="button" className="btn btn-primary" disabled={disabled || !scenes.length} onClick={() => act({ action: "director_run", episode: ep, ...(picks ? { resolution: quality } : {}), ...(quote ? { shown: quote.total } : {}) }, "🎥 المخرج يكتب البرومبتات ويبدأ التوليد…")}>{again ? (split ? "🔁 ولّد الحلقة كلها مرة ثانية" : "🔁 ولّد الحلقة مرة ثانية بتوليد واحد") : split ? "🎬 ولّد الحلقة كلها" : "🎬 ولّد الحلقة بتوليد واحد"}{quote?.total ? <PriceOn quote={quote} /> : <TrialPrice gift={view.gift} gens={gens.map((x) => ({ model: x.model, seconds: x.seconds, plan: planSecondsOf(view, x) }))} resolution={sends} />}</button>
          {scenes.some((x) => x.queued) && <button type="button" className="btn" disabled={disabled} onClick={() => act({ action: "director_stop", episode: ep }, "⏹️ أوقف الانتظار…")}>⏹️ وقّف اللي ينتظر</button>}
          <button
            type="button"
            className="btn"
            disabled={disabled || !scenes.some((x) => done.has(x.id))}
            onClick={async () => {
              const r = await act({ action: "assemble", episode: ep }, "🎞️ أركّب الحلقة في حيدرة كت…");
              if (r?.editorId) window.open(`/jawad-ai/editor/${r.editorId}`, "_blank");
            }}
          >
            🎞️ ركّب الحلقة
          </button>
        </div>
        <PriceLine quote={quote} writes={!view.gift?.open} free={view.price?.free} />
      </div>
      <div className="fs-glass space-y-2 rounded-2xl p-4">
        <p className="text-sm font-bold">📦 التسليمات</p>
        {s.deliverables.length ? (
          <ul className="space-y-1">
            {s.deliverables.map((d) => (
              <li key={d.editorId} className="text-sm"><Link className="font-bold underline" href={`/jawad-ai/editor/${d.editorId}`}>{s.episodes.find((e) => e.id === d.episode)?.title ?? d.episode}</Link> <small className="text-muted">— ركّبتها {new Date(d.at).toLocaleString("ar-SA")}، صدّرها من حيدرة كت</small></li>
            ))}
          </ul>
        ) : (
          <p className="text-xs font-bold text-muted">لما تركّب حلقة تطلع هنا، وتفتحها في حيدرة كت وتصدّرها.</p>
        )}
        {deliverable && <p className="text-xs text-muted">ركّبها من جديد إذا غيّرت المشاهد؛ تنصنع نسخة جديدة.</p>}
      </div>
    </section>
  );
}

// ───────────── كل التوليدات ─────────────

function All({ view }: { view: View }) {
  const s = view.state;
  const pics = Object.entries(view.pictures).flatMap(([key, list]) => list.filter((p) => p.url).map((p) => ({ key, ...p })));
  const vids = Object.entries(view.videos).flatMap(([key, list]) => list.filter((v) => v.url).map((v) => ({ key, ...v })));
  const nameOf = (key: string) => {
    const e = s.elements.find((x) => key === x.id || key.startsWith(`${x.id}-V`));
    return e ? `${e.name}${key.includes("-V") ? ` (${key.split("-").pop()})` : ""}` : key;
  };
  return (
    <section className="space-y-4">
      <h2 className="fs-group">🎬 الفيديوهات ({vids.length})</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {vids.map((v) => (
          <div key={v.id} className="fs-glass space-y-1 rounded-xl p-2">
            <video src={v.url!} controls playsInline className="w-full rounded-lg" />
            <p className="text-xs font-bold">{v.key} · {v.scenes ? v.scenes.join(" + ") : s.scenes.find((x) => x.id === v.key)?.title ?? ""}</p>
            <p className="text-[11px] text-muted">{VIDEO_MODELS[v.model as VideoModel]?.label ?? v.model} · {v.resolution} · <a href={v.url!} download className="underline">تنزيل</a></p>
          </div>
        ))}
      </div>
      <h2 className="fs-group">🎨 الصور ({pics.length})</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {pics.map((p) => (
          <a key={p.id} href={p.url!} target="_blank" rel="noreferrer" className="fs-glass overflow-hidden rounded-xl">
            {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link */}
            <img src={p.url!} alt={nameOf(p.key)} className="aspect-video w-full object-cover" loading="lazy" />
            <p className="p-1 text-xs font-bold">{nameOf(p.key)}</p>
          </a>
        ))}
      </div>
    </section>
  );
}
