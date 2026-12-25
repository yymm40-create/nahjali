"use client";

import { K45_FINAL_ID } from "@config/jawad/kling45";
import SectionHint from "@/components/jawad/SectionHint";
import PromptHelpers from "./PromptHelpers";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { coinStr, setPricing } from "@config/coins";
import { CREDITS } from "@config/credits";
import Riyal from "@/components/Riyal";
import { coinsOf, defaultSettings, DIRECTOR_PRICE_KEY, generatorById, VOICE_CLONE_KEY, VOICE_DESIGN_KEY } from "@config/jawad/generators";
import type { OutputKind, RefKind, RefRole, RefStyle, Settings, SettingValue } from "@config/jawad/types";
import type { AssistantDraft, AssistantSet, ThumbnailSide } from "@config/jawad/assistant";
import { needsFrames, sfxFrameTimes, SMART_SPLIT_MODE, VIDEO_SFX } from "@config/jawad/smart-split";
import { evaluate, fileProblem } from "@/lib/jawad/engine";
import { modelPromptFor } from "@/lib/jawad/model-prompt";
import { cleanRefName, defaultRefName, findMentions, renameMentions, sameName } from "@/lib/jawad/mentions";
import type { LibraryItem } from "../library/LibraryPage";
import { isOpenStatus, type JobView, type OutputView, type WorkItem, type WorksFilter } from "@/lib/jawad/labels";
import { announceBalance, BALANCE_EVENT } from "../CoinBalance";
import Dialog from "../Dialog";
import Icon from "../Icon";
import LoginLink from "../LoginLink";
import { grabFrames } from "./frames";
import { GeneratorCard, GeneratorPicker } from "./GeneratorCard";
import OutputSettings from "./OutputSettings";
import DirectorBoost from "./DirectorBoost";
import AssistantChat from "./AssistantChat";
import DirectorChat from "@/components/jawad/director/DirectorChat";
import ThumbnailComposer from "./ThumbnailComposer";
import PromptBox from "./PromptBox";
import { useClaudeModel } from "@/components/robots/claude-model";
import RefsStrip from "./RefsStrip";
import type { WorkSource } from "./RefAdder";
import { probeFile, putWithProgress } from "./upload";
import WorksPanel from "./WorksPanel";
import ImageTools, { type ImageSource } from "./ImageTools";
import { isImageTool } from "@config/jawad/image-tools";
import { passCovers, unlimitedPass, UNLIMITED } from "@config/jawad/unlimited";
import { isVoiceTool, VOICE_CHANGE_ID, VOICE_TOOL_TRACK } from "@config/jawad/voice-tools";
import CompareGenerators from "./CompareGenerators";
import { DEFAULT_VIEW, worksQuery, type WorksView } from "@/lib/jawad/works-organise";
import StylePicker from "./StylePicker";
import TasteBrand, { lookRefItems, lookUploadIds, useLook } from "./TasteBrand";
import MorePrompts from "./MorePrompts";
import ReadyApps from "./ReadyApps";
import GalleryStrip from "../gallery/GalleryStrip";
import { buildTryDraft, type GalleryCard } from "@config/jawad/gallery";
import { composeReady, composerSideOf, fitSettings, type ReadyApp, type ReadyValues } from "@config/jawad/ready-apps";
import { findStyle } from "@config/film-styles";
import { refKindOfTag, takeCreativeUse } from "@/lib/jawad/creative-use";
import { refMeta, type Draft, type RefItem, type StudioProps, type UploadView } from "./types";
import Coined from "@/components/Coined";
import { useAtCost } from "@/components/usePerks";
import ClaudeCodeCard from "@/components/claude-code/ClaudeCodeCard";
import { track } from "@/lib/feature-track";

/** The person is on another tab: the title changes until they come back, and a system notification when allowed. */
function notifyDone(count: number, anyFailed: boolean) {
  const title = document.title;
  const text = anyFailed ? "توقف أحد التوليدات" : count > 1 ? `اكتمل ${count} توليدات ✅` : "اكتمل توليدك ✅";
  document.title = `${text} · ${title.replace(/^.*?✅ · |^توقف أحد التوليدات · /, "")}`;
  const back = () => {
    if (!document.hidden) {
      document.title = title;
      document.removeEventListener("visibilitychange", back);
    }
  };
  document.addEventListener("visibilitychange", back);
  try {
    if ("Notification" in window && Notification.permission === "granted") new Notification("JAWAD AI", { body: text, icon: "/jawad-ai/icon" });
  } catch {
    // notifications blocked
  }
}
/** The order the server sends frames in (src/lib/jawad/server/jobs.ts ROLES). */
const FRAME_ORDER: RefRole[] = ["first_frame", "last_frame", "reference"];
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const STUDIO_KINDS: { id: OutputKind; label: string; hint: string; icon: string }[] = [
  { id: "image", label: "صورة", hint: "صور وتصاميم", icon: "image" },
  { id: "video", label: "فيديو", hint: "مشاهد وحركة", icon: "video" },
  { id: "audio", label: "صوت", hint: "كلام وموسيقى", icon: "audio" },
];
const draftKey = (userId: string | undefined, sectionId: string) => `jawad:draft:v1:${userId ?? "anon"}:${sectionId}`;

async function call<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: T & { error?: string } }> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  return { ok: res.ok, status: res.status, body };
}
const postJson = <T,>(url: string, data: unknown) => call<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

/** What designing or copying a voice costs — the customer's price, shown to the owner too (who is not charged it). */
const JAWAD_VOICE_ID = "jawad-voice";
const voiceCoins = (table: Record<string, number | null>, jawadTable?: Record<string, number | null>) => {
  const c = (t: Record<string, number | null>, k: string) => (t[k] == null ? null : coinsOf(t[k]!));
  return { design: c(table, VOICE_DESIGN_KEY), clone: c(table, VOICE_CLONE_KEY), ...(jawadTable ? { cloneJawad: c(jawadTable, "voice:clone") } : {}) };
};

/** The file side of a reference, from the server's view (its name and role stay the user's). */
const viewFields = (v: UploadView): Omit<RefItem, "localId" | "kind" | "name" | "role"> => ({
  uploadId: v.id,
  fileName: v.fileName,
  status: v.status === "ready" ? "ready" : v.status === "rejected" ? "rejected" : "checking",
  progress: 1,
  error: v.error,
  url: v.url,
  mime: v.mime,
  bytes: v.bytes,
  width: v.width,
  height: v.height,
  durationMs: v.durationMs,
  fps: v.fps,
});
const fromView = (v: UploadView, role: RefRole, name: string, localId = uid()): RefItem => ({ localId, kind: v.kind, name, role, ...viewFields(v) });

function readDraft(key: string): Partial<Draft> | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Partial<Draft>) : null;
  } catch {
    return null;
  }
}
function writeDraft(key: string, d: Draft) {
  try {
    // Only finished references are kept (a file being uploaded cannot survive a reload)
    const refs = d.refs.filter((r) => r.uploadId && (r.status === "ready" || r.status === "rejected" || r.status === "missing")).map((r) => ({ ...r, progress: 1 }));
    localStorage.setItem(key, JSON.stringify({ ...d, refs }));
  } catch {
    // private mode / storage full: the draft simply isn't kept
  }
}

const defaultStyle = (id: string): RefStyle => {
  const def = generatorById(id);
  return (def?.modes.map((m) => m.refStyle).find((s) => s !== "none") ?? "none") as RefStyle;
};

/** Every reference gets a name (a draft kept from before names existed gets the defaults: image1, video1…). */
function withNames(refs: RefItem[]): RefItem[] {
  const taken: string[] = refs.flatMap((r) => (cleanRefName(r.name) ? [r.name] : []));
  return refs.map((r) => {
    if (cleanRefName(r.name)) return r;
    const name = defaultRefName(r.kind, taken);
    taken.push(name);
    return { ...r, name };
  });
}
/** The next reference's name: a name the handed-over prompt is waiting for (same kind, not taken yet), else image1, image2… */
const nextName = (kind: RefKind, refs: RefItem[], want?: { name: string; kind: RefKind }[]) =>
  want?.find((w) => w.kind === kind && !refs.some((r) => sameName(r.name, w.name)))?.name ?? defaultRefName(kind, refs.map((r) => r.name));

/** Roles for a reference style: frames → the first two images become first/last frame; otherwise all references. */
function withRoles(refs: RefItem[], style: RefStyle): RefItem[] {
  let firstSet = false;
  let lastSet = false;
  return refs.map((r) => {
    if (style !== "frames" || r.kind !== "image") return { ...r, role: "reference" as RefRole };
    if (!firstSet) return (firstSet = true), { ...r, role: "first_frame" as RefRole };
    if (!lastSet) return (lastSet = true), { ...r, role: "last_frame" as RefRole };
    return { ...r, role: "reference" as RefRole };
  });
}

export default function Studio({ section, studioSections, generators: allGenerators, directorGenerators, prices: initialPrices, user, owner, allowed, balance: initialBalance, initialWorks, pricing, freeImageAvailable, passes = [] }: StudioProps) {
  // the riyal pricing in force (rate, step, margins), so the prices here match the server's to the halala
  setPricing(pricing);
  const router = useRouter();
  // «🖼️ أدوات الصورة» are generators too (the same job, price and refund) but open only on a picture, never from the list
  const generators = useMemo(() => allGenerators.filter((g) => !isImageTool(g.id)), [allGenerators]);
  const imageTools = useMemo(() => allGenerators.filter((g) => isImageTool(g.id)), [allGenerators]);
  const [imageTool, setImageTool] = useState<ImageSource | null>(null);
  const unified = studioSections.length > 1;
  const key = draftKey(user?.id, unified ? "studio" : section.id);
  const first = generators[0]?.id ?? "";
  const [draft, setDraft] = useState<Draft>({ generatorId: first, prompt: "", instructions: "", settings: {}, refStyle: {}, refs: [] });
  const [hydrated, setHydrated] = useState(false);
  const [prices, setPrices] = useState(initialPrices);
  // the person's Claude model: «المخرج الخارق» and «النطق الدقيق» run on it (never dearer than their fixed price)
  const [claude] = useClaudeModel();
  const [balance, setBalance] = useState(initialBalance);
  const [picker, setPicker] = useState(false);
  const [tab, setTab] = useState<"settings" | "works">("settings");
  const [directorOpen, setDirectorOpen] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") !== "works") return;
    const t = setTimeout(() => setTab("works"), 0);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("director") !== "1") return;
    const t = setTimeout(() => setDirectorOpen(true), 0);
    return () => clearTimeout(t);
  }, []);
  // «استخدام المزايا»: the studio was opened
  useEffect(() => track("studio.open"), []);
  const [notice, setNotice] = useState("");
  const [touched, setTouched] = useState(false);
  const files = useRef(new Map<string, File>());

  // Works
  const [items, setItems] = useState<WorkItem[]>(initialWorks?.items ?? []);
  const [next, setNext] = useState<string | null>(initialWorks?.next ?? null);
  const [filter, setFilter] = useState<WorksFilter>("all");
  const [worksLoading, setWorksLoading] = useState(false);
  const [worksError, setWorksError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  // «ترتيب أعمالي»: search, sort, a folder, the favourites (the server lists by them; the panel also filters what it has)
  const [view, setView] = useState<WorksView>(DEFAULT_VIEW);
  const viewRef = useRef(view);

  // Submitting
  const [submitting, setSubmitting] = useState(false);
  // «الفصل الذكي»: taking the video's frames before sending (what the button says meanwhile)
  const [preparing, setPreparing] = useState("");
  // «المخرج الخارق»: writing the prompt now, and the prompt it replaced (to bring back)
  const [directing, setDirecting] = useState(false);
  const [beforeDirector, setBeforeDirector] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState("");
  const [confirm, setConfirm] = useState<{ coins: number; was: number } | null>(null);
  // «مكتبتي»: the person's characters and places, mentioned by «@name» (null until loaded)
  const [library, setLibrary] = useState<{ items: LibraryItem[]; active: boolean } | null>(null);
  // «🎨 ذوقي» and «هويتي»: the person's tastes and brand kit (null until loaded)
  const { look, setLook } = useLook(Boolean(user && allowed));
  const onTaste = useCallback((tasteId: string) => setDraft((d) => (d.tasteId === tasteId ? d : { ...d, tasteId })), []);
  // «جواد»: the chat assistant, and the thumbnail maker it can open
  const [chatOpen, setChatOpen] = useState(false);
  const [composer, setComposer] = useState<{ person: string; side: ThumbnailSide } | null>(null);
  // «جاهز بضغطة»: a thumbnail card leaves this side empty for the person's photo («ركّب الشخص» after generating)
  const [readySide, setReadySide] = useState<ThumbnailSide | null>(null);
  const pendingKey = useRef<string | null>(null);
  // what the pending key was made for: a changed request gets a new key (else the server returns the old job)
  const pendingSig = useRef("");
  const welcomeStarted = useRef(false);

  const gen = generators.find((g) => g.id === draft.generatorId) ?? generators[0];
  const def = gen ? generatorById(gen.id) : undefined;
  const activeSection = studioSections.find((item) => item.id === gen?.sectionId) ?? section;
  const savedSettings = def ? draft.settings[def.id] : undefined;
  const settings: Settings = useMemo(() => (def ? { ...defaultSettings(def), ...(savedSettings ?? {}) } : {}), [def, savedSettings]);
  const refStyle: RefStyle = def ? draft.refStyle[def.id] ?? defaultStyle(def.id) : "none";

  // ── draft: restore once, then keep it (prompt, settings, references) ──
  function restore() {
    let saved = readDraft(key);
    if (!saved && unified) saved = readDraft(draftKey(user?.id, section.id));
    const idea = new URLSearchParams(window.location.search).get("idea");
    if (idea) saved = { ...(saved ?? {}), prompt: idea.slice(0, 500) };
    // «ابدأ من هنا» on the home: one of the three ready starts brought them here
    if (idea && new URLSearchParams(window.location.search).get("from") === "first") track("studio.first_step");
    // «جرّبه في الاستوديو» from «طرق إبداعية»: the same prompt, generator, settings and style; the person's own references
    const handed = new URLSearchParams(window.location.search).get("use") === "1" ? takeCreativeUse() : null;
    if (handed) {
      const gid = generators.some((g) => g.id === handed.generatorId) ? handed.generatorId : null;
      const gdef = gid ? generatorById(gid) : undefined;
      const base = saved ?? {};
      const settingsOk = gdef ? Object.fromEntries(Object.entries(handed.settings ?? {}).filter(([k]) => gdef.options.some((o) => o.key === k))) : {};
      saved = {
        ...base,
        ...(gid ? { generatorId: gid } : {}),
        prompt: handed.prompt || base.prompt || "",
        settings: gid ? { ...(base.settings ?? {}), [gid]: { ...(base.settings?.[gid] ?? {}), ...settingsOk } as Settings } : base.settings,
        refStyle: gid && handed.refStyle && gdef?.modes.some((m) => m.refStyle === handed.refStyle) ? { ...(base.refStyle ?? {}), [gid]: handed.refStyle } : base.refStyle,
        styleId: handed.styleId ?? "",
        refs: [],
        extra: [],
        mainRefs: null,
        wantNames: handed.refs.flatMap((r) => {
          const kind = refKindOfTag(r.name);
          return kind ? [{ name: r.name, kind }] : [];
        }),
      };
      const list = handed.refs.map((r) => `@${r.name} (${r.what})`).join("، ");
      const gname = gid ? generators.find((g) => g.id === gid)?.name : null;
      // from a generator's own page (/jawad-ai/models): the generator only, no prompt
      if (!handed.prompt) setNotice(gname ? `اخترنا لك ${gname}. اكتب وصفك بالعربي واضغط «توليد»، والسعر يبين لك قبل.` : "هالمولّد غير متاح لحسابك الحين، فاختر مولّد ثاني.");
      else setNotice(
        `جهّزنا برومبت «${handed.label}» من طرق إبداعية` +
          (gname ? ` على ${gname} بنفس الإعدادات.` : `، بس مولّده غير متاح لحسابك الحين فاختر مولّد.`) +
          (list ? ` أضف مراجعك أنت بالترتيب: ${list}، وبتاخذ هالأسماء تلقائيًا.` : " عدّل اللي تبيه واضغط «توليد».")
      );
      try {
        window.history.replaceState(null, "", window.location.pathname);
      } catch {
        // the address keeps ?use=1; the hand-off was already taken, so a reload doesn't apply it again
      }
    }
    // written before signing in (under "anon"): it is this person's draft, so it follows them into their account
    if (user && !saved?.prompt && !saved?.refs?.length) {
      const anon = readDraft(draftKey(undefined, unified ? "studio" : section.id)) ?? (unified ? readDraft(draftKey(undefined, section.id)) : null);
      if (anon?.prompt || anon?.refs?.length) {
        saved = { ...(saved ?? {}), ...anon, refs: anon.refs ?? saved?.refs };
        try {
          localStorage.removeItem(draftKey(undefined, unified ? "studio" : section.id));
          if (unified) localStorage.removeItem(draftKey(undefined, section.id));
        } catch {
          // nothing to clean
        }
      }
    }
    if (saved) {
      setDraft((d) => ({
        generatorId: saved.generatorId && generators.some((g) => g.id === saved.generatorId) ? saved.generatorId : d.generatorId,
        prompt: typeof saved.prompt === "string" ? saved.prompt : "",
        instructions: typeof saved.instructions === "string" ? saved.instructions : "",
        settings: saved.settings ?? {},
        refStyle: saved.refStyle ?? {},
        refs: Array.isArray(saved.refs) ? withNames(saved.refs) : [],
        styleId: typeof saved.styleId === "string" && findStyle(saved.styleId) ? saved.styleId : "",
        extra: Array.isArray(saved.extra) ? saved.extra.slice(0, 2) : [],
        mainRefs: Array.isArray(saved.mainRefs) ? saved.mainRefs : null,
        wantNames: Array.isArray(saved.wantNames) ? saved.wantNames : undefined,
        tasteId: typeof saved.tasteId === "string" ? saved.tasteId : "",
        brand: saved.brand && typeof saved.brand === "object" ? { on: saved.brand.on === true, logo: saved.brand.logo === true } : undefined,
      }));
      // Fresh links (and existence) of the kept references
      const ids = (saved.refs ?? []).flatMap((r) => (r.uploadId ? [r.uploadId] : []));
      if (ids.length && user) {
        call<{ uploads: UploadView[] }>(`/api/jawad/uploads?ids=${ids.join(",")}`).then(({ ok, body }) => {
          if (!ok) return;
          const byId = new Map(body.uploads.map((u) => [u.id, u]));
          setDraft((d) => ({
            ...d,
            refs: d.refs.map((r) => {
              const v = r.uploadId ? byId.get(r.uploadId) : undefined;
              return v ? fromView(v, r.role, r.name, r.localId) : { ...r, status: "missing", url: null, error: "الملف لم يعد موجودًا؛ احذفه." };
            }),
          }));
        });
      }
    }
    setHydrated(true);
  }
  useEffect(() => {
    let live = true;
    // After the first paint (the server rendered the empty draft), so the restored one never mismatches
    queueMicrotask(() => {
      if (live) restore();
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => writeDraft(key, draft), 300);
    return () => clearTimeout(t);
  }, [draft, hydrated, key]);

  useEffect(() => {
    const on = (e: Event) => setBalance((e as CustomEvent<number>).detail);
    window.addEventListener(BALANCE_EVENT, on);
    return () => window.removeEventListener(BALANCE_EVENT, on);
  }, []);

  // «لامحدود»: opening a generator the person has a pass for puts its settings on the pass at once (once per generator and
  // visit; a quality they then pick by hand stays theirs, with the warning under the button)
  const passAuto = useRef(new Set<string>());
  const passAutoKey = !owner && hydrated && draft.generatorId ? draft.generatorId : "";
  useEffect(() => {
    if (!passAutoKey || passAuto.current.has(passAutoKey)) return;
    const d = passes.map((p) => unlimitedPass(p.pass)).find((x) => x?.generatorId === passAutoKey);
    if (!d) return;
    passAuto.current.add(passAutoKey);
    let live = true;
    queueMicrotask(() => {
      if (!live) return;
      setDraft((dr) => {
        const cur = { ...(dr.settings[passAutoKey] ?? {}) } as Settings;
        if (passCovers(d, passAutoKey, { ...cur, duration: cur.duration ?? 5 })) return dr;
        const patch: Settings = Object.fromEntries(Object.entries(d.match).map(([k, vals]) => [k, vals[0]]));
        if (d.kind === "video" && Number(cur.duration ?? 0) > (d.maxSec ?? UNLIMITED.maxVideoSec)) patch.duration = d.maxSec ?? UNLIMITED.maxVideoSec;
        return { ...dr, settings: { ...dr.settings, [passAutoKey]: { ...cur, ...patch } } };
      });
    });
    return () => {
      live = false;
    };
  }, [passAutoKey, passes]);

  // a code's «بسعر الأداة»: the quote is the tool's own cost (the server charges the same)
  const atCost = useAtCost();
  // A performance description only goes to generators that take one (it stays in the draft for when the user switches back)
  const instructions = def?.extraText ? draft.instructions : "";
  // the person's own references alone (what «+» may still add)…
  const evRefs = useMemo(
    () => (def ? evaluate(def, { settings, prompt: draft.prompt, instructions, refStyle, refs: draft.refs.map(refMeta), atCost }, prices[def.id] ?? {}) : null),
    [def, settings, draft.prompt, instructions, refStyle, draft.refs, prices, atCost],
  );
  // …and the generation as it goes: with the taste's pictures and the logo where they go (the same choice as the server)
  const lookExtra = (refs: RefItem[]) => (def ? lookRefItems(def, refStyle, settings, refs, look, draft.tasteId, draft.brand) : []);
  const extra = def ? lookRefItems(def, refStyle, settings, draft.refs, look, draft.tasteId, draft.brand) : [];
  const extraSig = extra.map((r) => r.localId).join(",");
  // The text the generator will really read (the server builds it with the same function): the prompt with «الستايل»,
  // «ذوقي» and «هويتي» added — the counter and the length limit are on all of it
  const sentFor = (prompt: string, refs: RefItem[], extraRefs: RefItem[]) => {
    if (!def) return undefined;
    const style = def.output !== "audio" && draft.styleId ? findStyle(draft.styleId) : undefined;
    const taste = def.output !== "audio" ? look?.tastes.find((t) => t.id === draft.tasteId) : undefined;
    const kit = def.output !== "audio" && look?.migrated && draft.brand?.on && (look.brand.colors.length || look.brand.fonts.length || look.brand.voice || look.brand.logo) ? look.brand : null;
    const logoId = kit?.logo ? extraRefs.find((r) => r.uploadId === kit.logo!.id)?.uploadId ?? null : null;
    // the order the server sends them in: frames first frame then last frame, then the logo and the taste's pictures
    const own = refStyle === "frames" ? [...refs].sort((a, b) => FRAME_ORDER.indexOf(a.role) - FRAME_ORDER.indexOf(b.role)) : refs;
    return modelPromptFor(def, prompt, [...own, ...extraRefs].map((r) => ({ id: r.uploadId ?? r.localId, kind: r.kind, name: r.name })), {
      style: style ? { text: style.text, videoText: style.videoText } : null,
      taste: taste ? { text: taste.text, refIds: extraRefs.filter((r) => r.uploadId && r.uploadId !== logoId).map((r) => r.uploadId!) } : null,
      brand: kit ? { kit, logoId } : null,
    });
  };
  const sent = sentFor(draft.prompt, draft.refs, extra);
  const sentSig = sent ? sent.parts.map((p) => `${p.part}:${p.size}`).join(",") : "";
  const ev = useMemo(
    () => (def && (extra.length || (sent && sent.parts.length > 1)) ? evaluate(def, { settings, prompt: draft.prompt, instructions, refStyle, refs: [...draft.refs, ...extra].map(refMeta), atCost, sent }, prices[def.id] ?? {}) : evRefs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evRefs, extraSig, sentSig],
  );

  // ── editing ──
  const setSetting = (k: string, v: SettingValue) => def && setDraft((d) => ({ ...d, settings: { ...d.settings, [def.id]: { ...settings, [k]: v } } }));
  const updateRef = (localId: string, patch: Partial<RefItem>) => setDraft((d) => ({ ...d, refs: d.refs.map((r) => (r.localId === localId ? { ...r, ...patch } : r)) }));
  const nextFrameRole = (refs: RefItem[]): RefRole => (refs.some((r) => r.role === "first_frame") ? "last_frame" : "first_frame");

  function switchGenerator(id: string) {
    if (id === draft.generatorId) return;
    const nd = generatorById(id);
    setDraft((d) => {
      // Stay in the reference style the user is working in when the new generator has it
      const supports = (s: RefStyle) => Boolean(nd?.modes.some((m) => m.refStyle === s));
      const style = d.refs.length && supports(refStyle) ? refStyle : d.refStyle[id] ?? defaultStyle(id);
      // Keep the prompt and every reference: incompatible ones are marked (and not sendable), never deleted
      return { ...d, generatorId: id, refStyle: { ...d.refStyle, [id]: style }, refs: style === refStyle ? d.refs : withRoles(d.refs, style) };
    });
    setNotice(nd ? `بدّلت إلى ${nd.name}. احتفظنا بالبرومبت والمراجع؛ غير المتوافق منها معلَّم بالأحمر.` : "");
  }

  function switchOutput(output: OutputKind) {
    track(`studio.kind.${output}`);
    const next = generators.find((generator) => generatorById(generator.id)?.output === output);
    if (!next) return setNotice(`لا يوجد مولّد ${output === "image" ? "صور" : output === "video" ? "فيديو" : "صوت"} متاح لحسابك الآن.`);
    switchGenerator(next.id);
  }

  function setRefStyle(s: RefStyle) {
    if (!def) return;
    setDraft((d) => ({ ...d, refStyle: { ...d.refStyle, [def.id]: s }, refs: withRoles(d.refs, s) }));
  }

  // ── uploads ──
  const runUpload = useCallback(async (item: RefItem, file: File) => {
    try {
      updateRef(item.localId, { status: "uploading", progress: 0, error: null });
      const probe = await probeFile(file, item.kind).catch((e: Error) => {
        updateRef(item.localId, { status: "rejected", error: e.message });
        return null;
      });
      if (!probe) return;
      const signed = await postJson<{ id: string; signedUrl: string }>("/api/jawad/uploads", { kind: item.kind, mime: probe.mime, bytes: file.size, fileName: file.name });
      if (!signed.ok) throw new Error(signed.body.error ?? "تعذّر بدء الرفع.");
      updateRef(item.localId, { uploadId: signed.body.id, mime: probe.mime, width: probe.width, height: probe.height, durationMs: probe.durationMs });
      await putWithProgress(signed.body.signedUrl, file, probe.mime, (p) => updateRef(item.localId, { progress: p }));
      updateRef(item.localId, { status: "checking", progress: 1 });
      const conf = await postJson<{ upload: UploadView }>("/api/jawad/uploads/confirm", { id: signed.body.id });
      if (!conf.ok) throw new Error(conf.body.error ?? "تعذّر فحص الملف.");
      const v = conf.body.upload;
      updateRef(item.localId, viewFields(v));
      if (v.status === "ready") files.current.delete(item.localId);
    } catch (e) {
      updateRef(item.localId, { status: "error", error: navigator.onLine ? (e as Error).message : "انقطع الاتصال أثناء الرفع." });
    }
  }, []);

  function addFiles(kind: RefKind, list: File[], role?: RefRole) {
    if (!def) return;
    track("studio.ref_add");
    // The new references and their files; each upload starts on its own (never from inside a state update,
    // which may run later). Their names and roles are given in the (pure) update below.
    const added = list.map((file) => ({
      file,
      item: {
        localId: uid(),
        uploadId: null,
        kind,
        name: "",
        role: role ?? "reference",
        fileName: file.name,
        status: "uploading",
        progress: 0,
        error: null,
        url: kind === "audio" ? null : URL.createObjectURL(file),
        mime: file.type,
        bytes: file.size,
        width: null,
        height: null,
        durationMs: null,
        fps: null,
      } as RefItem,
    }));
    setDraft((d) => {
      const refs = [...d.refs];
      for (const { item } of added) {
        refs.push({ ...item, name: nextName(kind, refs, d.wantNames), role: refStyle === "frames" && kind === "image" ? role ?? nextFrameRole(refs) : "reference" });
      }
      return { ...d, refs };
    });
    // Early check against this generator's limits (the server checks again)
    setTimeout(() => {
      for (const { item, file } of added) {
        files.current.set(item.localId, file);
        probeFile(file, kind)
          .then((p) => {
            const problem = fileProblem(def, { id: item.localId, kind, role: item.role, mime: p.mime, bytes: file.size, width: p.width, height: p.height, durationMs: p.durationMs, status: "ready" });
            if (problem) updateRef(item.localId, { status: "rejected", error: `لا يتوافق مع ${def.name}: ${problem}`, mime: p.mime, width: p.width, height: p.height, durationMs: p.durationMs });
            else runUpload(item, file);
          })
          .catch((e: Error) => updateRef(item.localId, { status: "rejected", error: e.message }));
      }
    }, 0);
  }

  function retryUpload(localId: string) {
    const item = draft.refs.find((r) => r.localId === localId);
    const file = files.current.get(localId);
    if (!item) return;
    if (!file) return updateRef(localId, { status: "rejected", error: "الملف الأصلي غير متاح بعد إعادة تحميل الصفحة؛ احذفه وأضفه من جديد." });
    if (item.uploadId) fetch(`/api/jawad/uploads/${item.uploadId}`, { method: "DELETE" }).catch(() => {});
    runUpload({ ...item, uploadId: null }, file);
  }

  function removeRef(localId: string) {
    const item = draft.refs.find((r) => r.localId === localId);
    if (item?.url?.startsWith("blob:")) URL.revokeObjectURL(item.url);
    files.current.delete(localId);
    setDraft((d) => ({ ...d, refs: d.refs.filter((r) => r.localId !== localId) }));
    // A finished file stays in «ملفاتي» (deleted only from there); one that never finished goes
    if (item?.uploadId && item.status !== "ready") fetch(`/api/jawad/uploads/${item.uploadId}`, { method: "DELETE" }).catch(() => {});
  }

  // ── works ──
  const loadWorks = useCallback(async (f: WorksFilter, cursor: string | null) => {
    if (!user || !allowed) return;
    setWorksLoading(true);
    setWorksError(null);
    const asked = viewRef.current;
    try {
      const { ok, body } = await call<{ items: WorkItem[]; next: string | null }>(`/api/jawad/works?filter=${f}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}${worksQuery(asked)}`);
      if (!ok) throw new Error(body.error ?? "تعذّر تحميل الأعمال.");
      // a newer search or folder was asked meanwhile: its own answer fills the list
      if (asked !== viewRef.current) return;
      setItems((cur) => (cursor ? [...cur, ...body.items.filter((n) => !cur.some((c) => c.id === n.id))] : [...cur.filter((c) => c.type === "job" && c.id.startsWith("temp-")), ...body.items]));
      setNext(body.next);
    } catch (e) {
      setWorksError(navigator.onLine ? (e as Error).message : "لا يوجد اتصال.");
    } finally {
      setWorksLoading(false);
    }
  }, [user, allowed]);

  function changeFilter(f: WorksFilter) {
    setFilter(f);
    setItems((cur) => cur.filter((c) => c.type === "job" && c.id.startsWith("temp-")));
    setNext(null);
    loadWorks(f, null);
  }
  function changeView(v: WorksView) {
    viewRef.current = v;
    setView(v);
    setNext(null);
    loadWorks(filter, null);
  }

  // Poll unfinished jobs (their state lives on the server: a refresh or a new sign-in picks it up again)
  const openIds = items.flatMap((it) => (it.type === "job" && isOpenStatus(it.status) && !it.id.startsWith("temp-") ? [it.id] : []));
  const openKey = openIds.join(",");
  useEffect(() => {
    if (!openKey) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop) return;
      if (document.hidden) {
        timer = setTimeout(tick, 4000);
        return;
      }
      try {
        const { ok, body } = await call<{ jobs: JobView[]; balance: number | null }>(`/api/jawad/jobs?ids=${openKey}`);
        if (ok) {
          setOffline(false);
          const byId = new Map(body.jobs.map((j) => [j.id, j]));
          const finished = body.jobs.filter((j) => j.status === "succeeded" || j.status === "failed").length;
          for (const j of body.jobs) if (j.status === "succeeded") track("studio.job_ok");
          if (finished && document.hidden) notifyDone(finished, body.jobs.some((j) => j.status === "failed"));
          // (the work's folder and ⭐ stay: the jobs' answer doesn't carry them)
          setItems((cur) => cur.map((it) => (it.type === "job" && byId.has(it.id) ? { ...it, ...byId.get(it.id)! } : it)));
          announceBalance(body.balance);
        }
      } catch {
        setOffline(true);
      }
      if (!stop) timer = setTimeout(tick, 5000);
    };
    timer = setTimeout(tick, 2500);
    const online = () => {
      setOffline(false);
      clearTimeout(timer);
      tick();
    };
    const offlineFn = () => setOffline(true);
    window.addEventListener("online", online);
    window.addEventListener("offline", offlineFn);
    return () => {
      stop = true;
      clearTimeout(timer);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offlineFn);
    };
  }, [openKey]);

  // ── «مكتبتي» ──
  useEffect(() => {
    if (!user || !allowed) return;
    let live = true;
    fetch("/api/jawad/library", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { access?: { active: boolean }; items?: LibraryItem[] } | null) => {
        if (live && b?.access) setLibrary({ items: b.items ?? [], active: b.access.active });
      })
      .catch(() => null);
    return () => {
      live = false;
    };
  }, [user, allowed]);

  /** A library item as a reference of the draft (its picture is the person's own checked upload). */
  const libraryRef = (it: LibraryItem, role: RefRole): RefItem => ({
    localId: uid(),
    uploadId: it.uploadId,
    kind: "image",
    name: it.name,
    role,
    fileName: it.name,
    status: "ready",
    progress: 1,
    error: null,
    url: it.url,
    mime: it.mime,
    bytes: it.bytes,
    width: it.width,
    height: it.height,
    durationMs: null,
    fps: null,
  });
  const canUseLibrary = Boolean(library?.active && def?.refLabel && evRefs?.refKinds.image?.allowed);
  /** Adds a library item as a reference; why not, or null. */
  function addLibraryRef(it: LibraryItem, role?: RefRole): string | null {
    if (draft.refs.some((r) => r.uploadId === it.uploadId)) return null;
    if (!library?.active) return "«المكتبة» مقفلة.";
    if (!evRefs?.refKinds.image?.allowed) return evRefs?.refKinds.image?.reason ?? "هذا المولد لا يقبل صورًا مرجعية.";
    if (draft.refs.some((r) => sameName(r.name, it.name))) return `يوجد مرجع آخر باسم «@${it.name}»؛ غيّر اسمه أولًا.`;
    track("studio.ref_add");
    setDraft((d) => ({ ...d, refs: [...d.refs, libraryRef(it, refStyle === "frames" ? role ?? nextFrameRole(d.refs) : "reference")] }));
    return null;
  }
  /** The prompt as typed; «@name» of a library item not added yet adds its picture by itself. */
  function onPrompt(prompt: string) {
    setDraft((d) => {
      if (!canUseLibrary || !library) return { ...d, prompt };
      const named = findMentions(prompt).map((m) => m.name);
      const add = library.items.filter((it) => named.some((n) => sameName(n, it.name)) && !d.refs.some((r) => r.uploadId === it.uploadId || sameName(r.name, it.name)));
      if (!add.length) return { ...d, prompt };
      let refs = d.refs;
      for (const it of add) refs = [...refs, libraryRef(it, refStyle === "frames" ? nextFrameRole(refs) : "reference")];
      return { ...d, prompt, refs };
    });
  }
  const libraryOptions = canUseLibrary && library ? library.items.filter((it) => !draft.refs.some((r) => r.uploadId === it.uploadId)).map((it) => ({ ...libraryRef(it, "reference"), localId: `lib:${it.id}` })) : [];

  // ── generate ── (with «برومبت ثاني وثالث», one generation per prompt, each with its own references and price)
  const pick = (names: string[] | null | undefined) => (names ? draft.refs.filter((r) => names.includes(r.name)) : draft.refs);
  const extras = def?.output === "audio" ? [] : (draft.extra ?? []).filter((x) => x.prompt.trim());
  const plan = def && extras.length
    ? [{ prompt: draft.prompt, refs: pick(draft.mainRefs) }, ...extras.map((x) => ({ prompt: x.prompt, refs: pick(x.refs) }))].map((x) => ({ ...x, ev: ((more) => evaluate(def, { settings, prompt: x.prompt, instructions, refStyle, refs: [...x.refs, ...more].map(refMeta), atCost, sent: sentFor(x.prompt, x.refs, more) }, prices[def.id] ?? {}))(lookExtra(x.refs)) }))
    : null;
  // «لامحدود»: a running pass that covers this generator at these settings makes the generation free (the server decides it again)
  const passFor = (settings: Settings) => (def ? passes.find((p) => { const d = unlimitedPass(p.pass); return !!d && passCovers(d, def.id, settings); }) ?? null : null);
  const passHere = !owner && ev?.price.ok ? passFor(ev.settings) : null;
  // a pass for this generator whose quality (or video length) the settings miss: one tap puts them right
  const passMiss = !owner && def && !passHere ? passes.map((p) => unlimitedPass(p.pass)).find((d) => d?.generatorId === def.id) ?? null : null;
  /** Puts the settings on the pass (its quality, a video no longer than the pass allows): one change for all of them. */
  const applyPass = (d: NonNullable<ReturnType<typeof unlimitedPass>>) => {
    if (!def) return;
    const patch: Settings = Object.fromEntries(Object.entries(d.match).map(([k, vals]) => [k, vals[0]]));
    if (d.kind === "video" && Number(ev?.settings.duration ?? 0) > (d.maxSec ?? UNLIMITED.maxVideoSec)) patch.duration = d.maxSec ?? UNLIMITED.maxVideoSec;
    setDraft((dr) => ({ ...dr, settings: { ...dr.settings, [def.id]: { ...settings, ...patch } } }));
  };
  const coinsOfPlan = (x: { ev: typeof ev }) => (x.ev?.price.ok ? (!owner && passFor(x.ev.settings) ? 0 : x.ev.price.coins) : 0);
  const price = plan ? (plan.every((x) => x.ev.price.ok) ? plan.reduce((t, x) => t + coinsOfPlan(x), 0) : null) : ev?.price.ok ? (passHere ? 0 : ev.price.coins) : null;
  async function submitAll() {
    track("studio.generate");
    // «دبلجة» · «غيّر الصوت» · «حرّك الشفايف»
    if (def && isVoiceTool(def.id)) track(VOICE_TOOL_TRACK[def.id]);
    if (!plan) return price != null && submit(price);
    for (const x of plan) if (x.ev.price.ok) await submit(coinsOfPlan(x), { prompt: x.prompt, refs: x.refs });
  }
  const busyUploads = draft.refs.some((r) => r.status === "uploading" || r.status === "checking");
  const blockers: string[] = [];
  if (!user) blockers.push("سجّل الدخول للتوليد.");
  else if (!allowed) blockers.push("المنصة مغلقة لحسابك حاليًا.");
  if (gen && !gen.live && !owner) blockers.push("هذا المولد غير متاح حاليًا.");
  if (busyUploads) blockers.push("انتظر حتى يكتمل رفع المراجع وفحصها.");
  if (directing) blockers.push("انتظر حتى ينتهي «المخرج الخارق» من كتابة البرومبت.");
  if (ev) for (const i of ev.issues) if (!blockers.includes(i.message)) blockers.push(i.message);
  if (plan) plan.forEach((x, n) => x.ev.issues.forEach((i) => { const m = `البرومبت ${n + 1}: ${i.message}`; if (n > 0 && !blockers.includes(m)) blockers.push(m); }));
  // the wallet is short of the price: the generate button gives way to a top-up link (the sticky bar below)
  const lowBalance = user && !owner && price != null && balance != null && balance < price;
  if (lowBalance) blockers.push(`رصيدك (${coinStr(balance)}) لا يكفي لهذا التوليد (${coinStr(price)}).`);

  // «المخرج الخارق» (video making): its price, and why it can't run now
  const directorCenti = def?.priceKeys.some((k) => k.key === DIRECTOR_PRICE_KEY) ? prices[def.id]?.[DIRECTOR_PRICE_KEY] : undefined;
  const directorCoins = directorCenti == null ? null : Math.ceil(directorCenti / 100);
  const directorWhy = !user
    ? "سجّل الدخول أولًا."
    : !allowed
      ? "المنصة مغلقة لحسابك حاليًا."
      : !draft.prompt.trim()
        ? "اكتب فكرتك في البرومبت أولًا، ثم طوّرها."
        : busyUploads
          ? "انتظر حتى يكتمل رفع المراجع."
          : submitting
            ? "انتظر حتى يبدأ التوليد."
            : !owner && directorCoins != null && balance != null && balance < directorCoins
              ? `رصيدك (${coinStr(balance)}) لا يكفي (${coinStr(directorCoins)}).`
              : null;

  async function runDirector(expectedCoins: number) {
    if (!def || directing) return;
    track("studio.director_boost");
    setDirecting(true);
    setNotice("");
    const original = draft.prompt;
    try {
      const r = await postJson<{ prompt: string; coins: number; balance: number | null; code?: string }>("/api/jawad/director", {
        idempotencyKey: uid(),
        sectionId: activeSection.id,
        generatorId: def.id,
        refStyle,
        settings: ev?.settings ?? settings,
        prompt: original,
        refs: draft.refs.filter((r) => r.uploadId && r.status === "ready").map((r) => ({ uploadId: r.uploadId, role: r.role, name: r.name })),
        expectedCoins,
        model: claude.id,
      });
      if (r.status === 409 && r.body.code === "price_changed" && typeof r.body.coins === "number") {
        const coins = r.body.coins;
        setPrices((p) => ({ ...p, [def.id]: { ...(p[def.id] ?? {}), [DIRECTOR_PRICE_KEY]: coins * 100 } }));
        return setNotice(`تغيّر سعر «المخرج الخارق» إلى ${coinStr(coins)}. اضغط «طوّر» مرة ثانية إذا تبيه.`);
      }
      if (!r.ok) return setNotice(r.body.error ?? "تعذّر تطوير البرومبت.");
      // The new prompt replaces the old one (which can be brought back)
      setBeforeDirector(original);
      setDraft((d) => ({ ...d, prompt: r.body.prompt }));
      setTouched(true);
      announceBalance(r.body.balance);
      setNotice(r.body.coins ? `طوّر «المخرج الخارق» البرومبت وخُصم ${coinStr(r.body.coins)}. راجعه ثم اضغط «توليد».` : "طوّر «المخرج الخارق» البرومبت. راجعه ثم اضغط «توليد».");
    } catch {
      setNotice("انقطع الاتصال أثناء التطوير. إذا خُصمت النقود ولم يتغير البرومبت، تواصل معنا.");
    } finally {
      setDirecting(false);
    }
  }

  /** «الفصل الذكي»: small frames of the stored video with their times (a fresh link if the old one expired). */
  async function videoFrames(): Promise<{ t: number; data: string }[]> {
    const video = draft.refs.find((r) => r.kind === "video" && r.status === "ready");
    if (!video?.uploadId || !video.durationMs) throw new Error("no video");
    const times = sfxFrameTimes(video.durationMs / 1000);
    const take = (url: string) =>
      grabFrames(url, times, VIDEO_SFX.frameSide, VIDEO_SFX.frameQuality, { by: "side", onFrame: (n) => setPreparing(`يجهّز لقطات الفيديو (${n} من ${times.length})…`) });
    const shots = await take(video.url ?? "").catch(async () => {
      const r = await call<{ uploads: UploadView[] }>(`/api/jawad/uploads?ids=${video.uploadId}`);
      const url = r.ok ? r.body.uploads[0]?.url : null;
      if (!url) throw new Error("no url");
      return take(url);
    });
    return times.map((t, i) => ({ t, data: shots[i] }));
  }

  async function submit(expectedCoins: number, one?: { prompt: string; refs: RefItem[] }, freeImage = false) {
    const P = one?.prompt ?? draft.prompt;
    const R = freeImage ? [] : one?.refs ?? draft.refs;
    if (!def || !gen || submitting) return;
    const usedSettings = freeImage ? { ...settings, count: 1 } : ev?.settings ?? settings;
    let frames: { t: number; data: string }[] | undefined;
    if (ev?.mode.id === SMART_SPLIT_MODE && needsFrames(ev.settings)) {
      setSubmitting(true);
      setSubmitError("");
      setPreparing("يجهّز لقطات الفيديو…");
      try {
        frames = await videoFrames();
      } catch {
        setSubmitError("تعذّر قراءة الفيديو في المتصفح؛ جرّب مرة ثانية أو أعد رفعه بصيغة MP4.");
        return;
      } finally {
        setPreparing("");
        setSubmitting(false);
      }
    }
    // «ذوقي» / «هويتي» (not on the welcome picture): the server adds their words and pictures itself
    const lookAsk = freeImage || def.output === "audio" ? {} : { ...(look?.tastes.some((t) => t.id === draft.tasteId) ? { tasteId: draft.tasteId } : {}), ...(look?.migrated && draft.brand?.on && (look.brand.colors.length || look.brand.fonts.length || look.brand.voice || look.brand.logo) ? { brand: draft.brand.logo ? { logo: true } : true } : {}) };
    const sig = JSON.stringify([activeSection.id, def.id, refStyle, usedSettings, P, instructions, R.map((r) => [r.uploadId, r.role, r.name]), freeImage, lookAsk]);
    if (pendingSig.current !== sig) pendingKey.current = null;
    pendingSig.current = sig;
    const idem = (pendingKey.current ??= uid());
    const tempId = `temp-${idem}`;
    const temp: JobView = {
      type: "job",
      id: tempId,
      createdAt: new Date().toISOString(),
      finishedAt: null,
      status: "validating",
      providerStatus: null,
      progress: null,
      generatorId: def.id,
      generatorName: gen.name,
      sectionId: activeSection.id,
      outputKind: def.output,
      mode: ev?.mode.id ?? "",
      prompt: P,
      instructions,
      settings: usedSettings,
      refStyle,
      refs: [],
      modelPrompt: null,
      diction: [],
      priceCoins: expectedCoins,
      charged: !owner && expectedCoins > 0,
      chargeState: "none",
      error: null,
      cancellable: false,
      outputs: [],
    };
    setSubmitting(true);
    setSubmitError("");
    if (filter === "all" || filter === def.output) setItems((cur) => [temp, ...cur.filter((c) => c.id !== tempId)]);
    try {
      if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
    } catch {
      // not available
    }
    const body = {
      idempotencyKey: idem,
      sectionId: activeSection.id,
      generatorId: def.id,
      refStyle,
      settings: usedSettings,
      prompt: P,
      instructions,
      refs: R.map((r) => ({ uploadId: r.uploadId, role: r.role, name: r.name })),
      expectedCoins,
      model: claude.id,
      ...(def.output !== "audio" && draft.styleId ? { styleId: draft.styleId } : {}),
      ...lookAsk,
      ...(freeImage ? { signupFreeImage: true } : {}),
      ...(frames ? { frames } : {}),
    };
    try {
      const r = await postJson<{ job: JobView; balance: number | null; code?: string; coins?: number; prices?: Record<string, number | null>; issues?: { message: string }[] }>("/api/jawad/generate", body);
      if (r.ok) {
        pendingKey.current = null;
        setItems((cur) => {
          const rest = cur.filter((c) => c.id !== tempId && c.id !== r.body.job.id);
          return filter === "all" || filter === def.output ? [r.body.job, ...rest] : rest;
        });
        announceBalance(r.body.balance);
        setTab("works");
        return;
      }
      setItems((cur) => cur.filter((c) => c.id !== tempId));
      if (r.status === 409 && r.body.code === "price_changed" && typeof r.body.coins === "number") {
        // The price changed since the page loaded: show the new amount and ask again (same click key)
        if (r.body.prices) setPrices((p) => ({ ...p, [def.id]: r.body.prices! }));
        setConfirm({ coins: r.body.coins, was: expectedCoins });
        return;
      }
      pendingKey.current = null;
      setSubmitError(r.body.error ?? "تعذّر بدء التوليد.");
    } catch {
      // No answer: the request may have arrived. Re-sending with the same key can never make a second job
      setItems((cur) => cur.map((c) => (c.id === tempId ? { ...temp, error: "تعذّر التأكد من وصول الطلب. أعد الإرسال (لن يُكرَّر الخصم)." } : c)));
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (!hydrated || !freeImageAvailable || !draft.prompt.trim() || submitting || welcomeStarted.current) return;
    if (new URLSearchParams(window.location.search).get("welcomeFree") !== "1") return;
    welcomeStarted.current = true;
    router.replace(window.location.pathname);
    void submit(0, undefined, true);
    // The one-shot ref prevents rerenders from starting a duplicate request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.prompt, freeImageAvailable, hydrated, router, submitting]);

  async function reuse(j: JobView) {
    track("studio.reuse");
    // a job of «أدوات الصورة»: its tool opens again on the same picture
    const toolPicture = isImageTool(j.generatorId) ? j.refs.find((r) => r.kind === "image") : undefined;
    if (toolPicture && imageTools.some((g) => g.id === j.generatorId)) return setImageTool({ uploadId: toolPicture.uploadId, url: null, width: null, height: null, tool: isImageTool(j.generatorId) ? j.generatorId : undefined });
    if (!generators.some((g) => g.id === j.generatorId)) {
      setNotice("مولد هذا العمل غير متاح الآن؛ حمّلنا البرومبت فقط.");
      setDraft((d) => ({ ...d, prompt: j.prompt, instructions: j.instructions }));
      setTab("settings");
      return;
    }
    let refs: RefItem[] = [];
    // a taste's pictures and the logo come back through «ذوقي» / «هويتي», never as ordinary references
    const kept = lookUploadIds(look);
    const jRefs = j.refs.filter((r) => !kept.has(r.uploadId) && !(j.look && /^(taste_\d+|brand_logo)(_\d+)*$/.test(r.name ?? "")));
    if (jRefs.length) {
      const { ok, body } = await call<{ uploads: UploadView[] }>(`/api/jawad/uploads?ids=${jRefs.map((r) => r.uploadId).join(",")}`);
      const byId = new Map((ok ? body.uploads : []).map((u) => [u.id, u]));
      refs = withNames(
        jRefs.map((r) => {
          const v = byId.get(r.uploadId);
          const name = r.name ?? "";
          return v ? fromView(v, r.role, name) : { localId: uid(), uploadId: r.uploadId, kind: r.kind, name, role: r.role, fileName: "", status: "missing", progress: 1, error: "هذا المرجع حُذف.", url: null, mime: "", bytes: 0, width: null, height: null, durationMs: null, fps: null };
        }),
      );
    }
    setDraft((d) => ({
      ...d,
      generatorId: j.generatorId,
      prompt: j.prompt,
      instructions: j.instructions,
      settings: { ...d.settings, [j.generatorId]: j.settings },
      refStyle: { ...d.refStyle, [j.generatorId]: j.refStyle },
      refs,
      tasteId: j.look?.tasteId ?? "",
      brand: j.look?.brand ? { on: true, logo: j.look.brand.logo } : d.brand ? { ...d.brand, on: false } : undefined,
    }));
    setNotice("حمّلنا إعدادات هذا العمل. راجعها ثم اضغط «توليد».");
    setTab("settings");
  }

  /** One of the user's works (a JAWAD result or a film picture/video) copied into a new, checked reference. */
  async function addFromWork(source: WorkSource, role?: RefRole): Promise<string | null> {
    const { ok, body } = await postJson<{ upload: UploadView }>("/api/jawad/uploads/from-output", source);
    if (!ok) return body.error ?? "تعذّر إضافته كمرجع.";
    track("studio.ref_add");
    setDraft((d) => ({ ...d, refs: [...d.refs, fromView(body.upload, refStyle === "frames" && body.upload.kind === "image" ? role ?? nextFrameRole(d.refs) : "reference", nextName(body.upload.kind, d.refs, d.wantNames))] }));
    return null;
  }

  /** A file the person put up before («ملفاتي»), used again as it is: nothing is sent twice. */
  function addMyFile(v: UploadView, role?: RefRole): string | null {
    if (!def || draft.refs.some((r) => r.uploadId === v.id)) return null;
    const as = refStyle === "frames" && v.kind === "image" ? role ?? nextFrameRole(draft.refs) : "reference";
    const problem = fileProblem(def, { id: v.id, kind: v.kind, role: as, mime: v.mime, bytes: v.bytes, width: v.width, height: v.height, durationMs: v.durationMs, status: "ready" });
    if (problem) return `لا يتوافق مع ${def.name}: ${problem}`;
    track("studio.ref_add");
    setDraft((d) => ({ ...d, refs: [...d.refs, fromView(v, as, nextName(v.kind, d.refs, d.wantNames))] }));
    return null;
  }

  /** Renames a reference (and its «@mentions» in the prompt). Returns why not, or null. */
  function renameRef(localId: string, raw: string): string | null {
    const name = cleanRefName(raw);
    if (!name) return "الاسم: حروف أو أرقام أو _ أو - بلا مسافات (حتى ٢٤ حرفًا).";
    const item = draft.refs.find((r) => r.localId === localId);
    if (!item) return null;
    if (draft.refs.some((r) => r.localId !== localId && sameName(r.name, name))) return `يوجد مرجع آخر باسم «@${name}».`;
    setDraft((d) => ({ ...d, prompt: renameMentions(d.prompt, item.name, name), refs: d.refs.map((r) => (r.localId === localId ? { ...r, name } : r)) }));
    return null;
  }

  async function useAsRef(o: OutputView) {
    track("studio.use_as_ref");
    const err = await addFromWork({ outputId: o.id });
    if (err) return setNotice(err);
    setNotice("أضفناه إلى المراجع.");
    setTab("settings");
  }

  /** «نسخة ثانية»: the same prompt, settings and references, generated again (a new result, same price). */
  async function variation(j: JobView) {
    if (!user || !allowed) return setNotice("سجّل الدخول للتوليد.");
    if (!allGenerators.some((g) => g.id === j.generatorId)) return setNotice("مولد هذا العمل غير متاح الآن.");
    track("studio.variation");
    setNotice("");
    const tempId = `temp-${uid()}`;
    const temp: JobView = { ...j, id: tempId, createdAt: new Date().toISOString(), finishedAt: null, status: "validating", providerStatus: null, progress: null, error: null, cancellable: false, outputs: [], chargeState: "none" };
    setItems((cur) => [temp, ...cur]);
    const r = await postJson<{ job: JobView; balance: number | null; coins?: number; code?: string }>("/api/jawad/generate", {
      idempotencyKey: uid(),
      sectionId: j.sectionId,
      generatorId: j.generatorId,
      refStyle: j.refStyle,
      settings: j.settings,
      prompt: j.prompt,
      instructions: j.instructions,
      refs: j.refs.map((x) => ({ uploadId: x.uploadId, role: x.role, name: x.name ?? "" })),
      expectedCoins: j.priceCoins,
      model: claude.id,
      // the same taste and brand (the server places their pictures again; the ones sent above are set aside)
      ...(j.look?.tasteId ? { tasteId: j.look.tasteId } : {}),
      ...(j.look?.brand ? { brand: j.look.brand.logo ? { logo: true } : true } : {}),
    }).catch(() => null);
    setItems((cur) => cur.filter((c) => c.id !== tempId));
    if (!r) return setNotice("انقطع الاتصال، جرّب مرة ثانية.");
    if (!r.ok) {
      if (r.status === 409 && r.body.code === "price_changed" && typeof r.body.coins === "number") return setNotice(`تغيّر السعر إلى ${coinStr(r.body.coins)}؛ اضغط «استخدم الإعدادات» ثم «توليد» لتأكيده.`);
      return setNotice(r.body.error ?? "تعذّر بدء التوليد.");
    }
    setItems((cur) => [r.body.job, ...cur.filter((c) => c.id !== r.body.job.id)]);
    announceBalance(r.body.balance);
  }

  /** Kling 4.5 «اعتمد بـ1080p»: the draft's own shot again at full quality (the price is shown and confirmed first). */
  async function finalize(j: JobView, coins?: number): Promise<void> {
    if (!user || !allowed) return setNotice("سجّل الدخول للتوليد.");
    track("studio.variation");
    setNotice("");
    const r = await postJson<{ job: JobView; balance: number | null; coins?: number; code?: string }>("/api/jawad/generate", {
      idempotencyKey: `k45f-${j.id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40)}-${coins ?? 0}`,
      sectionId: j.sectionId,
      generatorId: K45_FINAL_ID,
      refStyle: "none",
      settings: { duration: j.settings.duration ?? 5 },
      prompt: "",
      instructions: "",
      refs: [],
      draftOf: j.id,
      ...(coins != null ? { expectedCoins: coins } : {}),
    }).catch(() => null);
    if (!r) return setNotice("انقطع الاتصال، جرّب مرة ثانية.");
    if (!r.ok) {
      if (r.status === 409 && r.body.code === "price_changed" && typeof r.body.coins === "number") {
        if (coins == null && window.confirm(`اعتماد اللقطة بدقة 1080p بـ ${coinStr(r.body.coins)}؟`)) return finalize(j, r.body.coins);
        return;
      }
      return setNotice(r.body.error ?? "تعذّر بدء الاعتماد.");
    }
    setItems((cur) => [r.body.job, ...cur.filter((c) => c.id !== r.body.job.id)]);
    announceBalance(r.body.balance);
    setNotice("بدأنا نسخة 1080p من نفس اللقطة.");
  }

  async function cancel(j: JobView) {
    const { ok, body } = await postJson<{ balance: number | null }>(`/api/jawad/jobs/${j.id}/cancel`, {});
    if (!ok) return setNotice(body.error ?? "تعذّر الإلغاء.");
    announceBalance(body.balance);
    const r = await call<{ jobs: JobView[] }>(`/api/jawad/jobs?ids=${j.id}`);
    if (r.ok) setItems((cur) => cur.map((it) => (it.id === j.id ? r.body.jobs[0] ?? it : it)));
  }

  // ── «جواد»: fills the form (never generates) ──
  function assistantDraft(): AssistantDraft {
    return {
      generatorId: def?.id ?? draft.generatorId,
      prompt: draft.prompt,
      instructions: draft.instructions,
      settings: ev?.settings ?? settings,
      refStyle,
      styleId: def?.output === "audio" ? "" : draft.styleId ?? "",
      extra: def?.output === "audio" ? [] : draft.extra ?? [],
      mainRefs: draft.mainRefs ?? null,
      refs: draft.refs.filter((r) => r.uploadId && r.status === "ready").map((r) => ({ uploadId: r.uploadId!, name: r.name, kind: r.kind, role: r.role, width: r.width, height: r.height, durationMs: r.durationMs })),
    };
  }
  function applyAssistant(set: AssistantSet, views: UploadView[]): string[] {
    setDraft((d) => {
      const gid = set.generatorId && generators.some((g) => g.id === set.generatorId) ? set.generatorId : d.generatorId;
      const nd = generatorById(gid);
      const supports = (st: RefStyle) => Boolean(nd?.modes.some((m) => m.refStyle === st));
      const was: RefStyle = d.refStyle[d.generatorId] ?? defaultStyle(d.generatorId);
      let style: RefStyle = set.refStyle ?? (gid !== d.generatorId ? (d.refs.length && supports(was) ? was : d.refStyle[gid] ?? defaultStyle(gid)) : was);
      if (style !== "none" && !supports(style)) style = defaultStyle(gid);
      let refs = d.refs.filter((r) => !set.removeRefs?.some((n) => sameName(n, r.name)));
      let prompt = set.prompt ?? d.prompt;
      for (const e of set.editRefs ?? []) {
        refs = refs.map((r) => (sameName(r.name, e.name) ? { ...r, name: e.newName ?? r.name, role: e.role ?? r.role } : r));
        if (e.newName && set.prompt === undefined) prompt = renameMentions(prompt, e.name, e.newName);
      }
      for (const a of set.addRefs ?? []) {
        const v = views[a.attachment - 1];
        if (v && !refs.some((r) => r.uploadId === v.id)) refs = [...refs, fromView(v, a.role, a.name)];
      }
      if (style !== was && style === "frames") refs = withRoles(refs, style);
      const base = { ...(nd ? defaultSettings(nd) : {}), ...(d.settings[gid] ?? {}) };
      return {
        ...d,
        generatorId: gid,
        prompt,
        instructions: set.instructions ?? d.instructions,
        refStyle: { ...d.refStyle, [gid]: style },
        settings: set.settings ? { ...d.settings, [gid]: { ...base, ...set.settings } } : d.settings,
        refs,
        styleId: set.styleId === undefined ? d.styleId : set.styleId === "none" ? "" : set.styleId,
        extra: set.extra === undefined ? d.extra : set.extra,
        mainRefs: set.extra === undefined ? d.mainRefs : set.mainRefs ?? null,
      };
    });
    setTouched(true);
    setNotice("");
    return [];
  }
  // ── «جاهز بضغطة»: a card fills the form (never generates; no AI call) ──
  function applyReady(app: ReadyApp, values: ReadyValues, gid: string) {
    const nd = generatorById(gid);
    if (!nd || !generators.some((g) => g.id === gid)) return setNotice("هذا المولّد غير متاح لحسابك الحين.");
    const form = composeReady(app, values);
    // a picture or clip already added fills the card's slot (the first ready one of its kind); the rest are let go
    const kept: RefItem[] = [];
    const used: typeof form.slots = [];
    for (const slot of form.slots) {
      const r = draft.refs.find((x) => x.kind === slot.kind && x.status === "ready" && !kept.some((k) => k.localId === x.localId));
      if (!r) continue;
      kept.push({ ...r, name: slot.name, role: slot.role ?? "reference" });
      used.push(slot);
    }
    const add = form.slots.filter((s) => !used.includes(s));
    setDraft((d) => ({
      ...d,
      generatorId: gid,
      prompt: form.prompt,
      settings: { ...d.settings, [gid]: fitSettings(nd, form.settings) },
      refStyle: { ...d.refStyle, [gid]: form.refStyle },
      refs: kept,
      styleId: form.styleId,
      extra: [],
      mainRefs: null,
      wantNames: add.map((s) => ({ name: s.name, kind: s.kind })),
    }));
    setReadySide(composerSideOf(app, values));
    setBeforeDirector(null);
    setTouched(true);
    setTab("settings");
    setNotice(
      `جهّزنا «${app.name}» على ${generators.find((g) => g.id === gid)?.name ?? nd.name}.` +
        (used.length ? ` استخدمنا مرجعك الموجود كـ ${used.map((s) => `@${s.name}`).join(" و")}؛ بدّله إذا مو هو.` : "") +
        (add.length ? ` أضف ${add.map((s) => s.what).join(" و")} من «المراجع» (ياخذ اسم ${add.map((s) => `@${s.name}`).join(" و")} تلقائيًا)، ثم اضغط «توليد».` : " راجع البرومبت واضغط «توليد».")
    );
  }
  // ── «معرض الناس»: «جرّبه» fills the form with a work's kind, generator (or one of the same kind), shape, style and
  // prompt — never its references: the person's own pictures take the names the prompt mentions ──
  function applyGallery(item: Pick<GalleryCard, "id" | "kind" | "title" | "generatorId" | "generatorName" | "prompt" | "settings" | "styleId" | "refStyle" | "refNames">) {
    const t = buildTryDraft(item, generators);
    if (!t) return setNotice(`ما فيه مولّد ${item.kind === "video" ? "فيديو" : "صور"} متاح لحسابك الحين.`);
    const gid = t.generatorId;
    setDraft((d) => ({
      ...d,
      generatorId: gid,
      prompt: t.prompt,
      instructions: "",
      settings: { ...d.settings, [gid]: t.settings },
      refStyle: { ...d.refStyle, [gid]: t.refStyle },
      refs: t.refs,
      styleId: t.styleId,
      extra: [],
      mainRefs: null,
      wantNames: t.wantNames,
    }));
    setReadySide(null);
    setBeforeDirector(null);
    setTouched(true);
    setTab("settings");
    const gname = generators.find((g) => g.id === gid)?.name ?? generatorById(gid)?.name ?? gid;
    setNotice(
      `جهّزنا ${item.title ? `«${item.title}»` : "العمل"} من معرض الناس على ${gname}` +
        (t.fellBack ? ` (مولّده «${item.generatorName}» مو متاح لحسابك، فاخترنا واحد من نفس النوع).` : " بنفس الإعدادات.") +
        (t.wantNames.length ? ` أضف صورك أنت بالترتيب: ${t.wantNames.map((w) => `@${w.name}`).join("، ")}، وبتاخذ هالأسماء تلقائيًا.` : " عدّل اللي تبيه واضغط «توليد».")
    );
  }
  // opened from the gallery or a shared work's page (?gallery=<id>): the work is read from the server once the draft is restored
  const galleryTaken = useRef(false);
  useEffect(() => {
    if (!hydrated || galleryTaken.current) return;
    const id = new URLSearchParams(window.location.search).get("gallery");
    if (!id) return;
    galleryTaken.current = true;
    try {
      window.history.replaceState(null, "", window.location.pathname);
    } catch {
      // the address keeps ?gallery=; it was already taken
    }
    call<{ item: GalleryCard }>(`/api/jawad/gallery/${encodeURIComponent(id)}`)
      .then(({ ok, body }) => {
        if (!ok || !body.item) return setNotice(body.error ?? "هذا العمل ما عاد موجود في المعرض.");
        track("studio.gallery_try");
        applyGallery(body.item);
      })
      .catch(() => setNotice("انقطع الاتصال، ما قدرنا نجيب العمل من المعرض."));
    // applyGallery reads this render's generators only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  const composerPersons = draft.refs.flatMap((r) => (r.kind === "image" && r.status === "ready" && r.url ? [{ name: r.name, url: r.url }] : []));
  const composerResults = items.flatMap((it) => (it.type === "job" && it.status === "succeeded" ? it.outputs.filter((o) => o.kind === "image" && o.url).map((o) => ({ id: o.id, url: o.url! })) : [])).slice(0, 8);

  const canUseAsRef = (o: OutputView) => (!evRefs ? "" : evRefs.refKinds[o.kind]?.allowed ? null : evRefs.refKinds[o.kind]?.reason ?? "غير مدعوم هنا");
  const openCount = openIds.length + items.filter((i) => i.id.startsWith("temp-")).length;

  if (!gen || !def || !ev) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <span className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-jw-surface-2 text-jw-muted"><Icon name="sparkles" size={26} /></span>
        <h1 className="mb-2 text-lg font-semibold">{unified ? "الاستوديو الإبداعي" : section.name}</h1>
        <p className="text-sm text-jw-muted">لا يوجد مولد متاح في هذا القسم حاليًا. سيظهر هنا فور تفعيله.</p>
      </div>
    );
  }

  const generateLabel = price == null ? "توليد" : `توليد`;
  return (
    <div className="jw-sec" data-jw-section={def.output}>
      <h1 className="sr-only">{unified ? `الاستوديو الإبداعي — ${def.output === "image" ? "الصور" : def.output === "video" ? "الفيديو" : "الصوت"}` : section.name}</h1>
      {/* Phones: two tabs that keep their own state */}
      <div className="sticky top-[calc(var(--jw-header-h)+var(--jw-bar-h))] z-20 grid grid-cols-2 border-b border-jw-line bg-jw-bg/95 backdrop-blur lg:hidden" role="tablist">
        {(["settings", "works"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`relative py-2.5 text-sm ${tab === t ? "text-jw-ink" : "text-jw-muted"}`}>
            {t === "settings" ? "الإعدادات" : "أعمالي"}
            {t === "works" && openCount > 0 && <span className="ms-1.5 inline-grid size-5 place-items-center rounded-full bg-jw-accent text-[10px] text-[var(--jw-on-accent)]">{openCount}</span>}
            <span className={`absolute inset-x-6 bottom-0 h-0.5 rounded-full ${tab === t ? "bg-jw-accent" : ""}`} />
          </button>
        ))}
      </div>

      {/* Desktop: settings on the LEFT (~1/3), works on the RIGHT (~2/3), whatever the writing direction */}
      <div dir="ltr" className="mx-auto max-w-[1600px] lg:grid lg:h-[calc(100dvh-var(--jw-header-h)-var(--jw-bar-h))] lg:grid-cols-[minmax(340px,1fr)_minmax(0,2fr)]">
        <aside dir="rtl" aria-label="إعدادات التوليد" className={`${tab === "settings" ? "flex" : "hidden"} min-h-0 flex-col lg:flex lg:border-r lg:border-jw-line`}>
          <div className="jw-scroll min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
            {unified && <div className="jw-kind-switch" role="tablist" aria-label="اختر نوع التوليد">
              {STUDIO_KINDS.map((kind) => {
                const available = generators.some((generator) => generatorById(generator.id)?.output === kind.id);
                const active = def.output === kind.id;
                return <button key={kind.id} type="button" role="tab" aria-selected={active} disabled={!available} data-kind={kind.id} onClick={() => switchOutput(kind.id)}>
                  <span className="jw-kind-icon"><Icon name={kind.icon} size={20} /></span>
                  <span><b>{kind.label}</b><small>{kind.hint}</small></span>
                </button>;
              })}
            </div>}
            <SectionHint kind={def.output} />
            <GeneratorCard gen={gen} owner={owner} onOpen={() => setPicker(true)} />
            <CompareGenerators
              kind={def.output}
              generators={generators}
              currentId={def.id}
              prices={prices}
              owner={owner}
              atCost={atCost}
              balance={balance}
              blockedReason={!user ? "سجّل الدخول أولًا." : !allowed ? "المنصة مغلقة لحسابك حاليًا." : busyUploads ? "انتظر حتى يكتمل رفع المراجع وفحصها." : directing ? "انتظر حتى ينتهي «المخرج الخارق» من كتابة البرومبت." : submitting ? "انتظر حتى يبدأ التوليد." : null}
              prompt={draft.prompt}
              instructions={draft.instructions}
              settings={ev.settings}
              saved={draft.settings}
              refStyle={refStyle}
              refs={draft.refs}
              styleId={draft.styleId ?? ""}
              model={claude.id}
              hasExtra={extras.length > 0}
              items={items}
              onJobs={(jobs) => setItems((cur) => [...jobs.filter((j) => filter === "all" || filter === j.outputKind), ...cur.filter((c) => !jobs.some((j) => j.id === c.id))])}
              onPick={(id) => (switchGenerator(id), setTab("settings"))}
            />
            {def.output === "image" && (
              <ClaudeCodeCard<JobView>
                prompt={draft.prompt}
                aspect={String(ev?.settings.aspect ?? "1:1")}
                styleId={draft.styleId ?? ""}
                styleText={draft.styleId ? findStyle(draft.styleId)?.text ?? "" : ""}
                refUrls={draft.refs.filter((r) => r.kind === "image" && r.url).map((r) => r.url!)}
                sectionId={activeSection.id}
                disabledReason={!user ? "سجّل الدخول للرسم بـ حيدرا ماكس." : !allowed ? "المنصة مغلقة لحسابك." : null}
                onSaved={(job) => {
                  track("studio.claude_draw");
                  setItems((cur) => (filter === "all" || filter === "image" ? [job, ...cur.filter((c) => c.id !== job.id)] : cur));
                  setTab("works");
                }}
              />
            )}
            {notice && (
              <p className="flex items-start gap-2 rounded-lg border border-jw-line bg-jw-surface-2 px-3 py-2 text-xs text-jw-muted" role="status">
                <Icon name="info" size={14} className="mt-0.5 shrink-0" />
                <span className="flex-1"><Coined text={notice} /></span>
                <button type="button" onClick={() => setNotice("")} aria-label="إخفاء"><Icon name="x" size={12} /></button>
              </p>
            )}
            {readySide && def.output === "image" && (
              <button type="button" className="jw-btn !min-h-9 w-full gap-1.5 text-xs" onClick={() => setComposer({ person: composerPersons[0]?.name ?? "", side: readySide })}>
                <Icon name="layers" size={14} /> ركّب صورتك على الثامبنيل بعد التوليد
              </button>
            )}
            <RefsStrip
              def={def}
              ev={evRefs ?? ev}
              refStyle={refStyle}
              onRefStyle={setRefStyle}
              refs={draft.refs}
              canUpload={Boolean(user && allowed)}
              owner={owner}
              uploadBlockedReason={!user ? "سجّل الدخول لرفع المراجع." : !allowed ? "المنصة مغلقة لحسابك." : null}
              onAdd={addFiles}
              onPickWork={addFromWork}
              library={user && allowed ? library : null}
              onPickLibrary={addLibraryRef}
              onPickFile={addMyFile}
              onRename={renameRef}
              prompt={draft.prompt}
              onRetry={retryUpload}
              onRemove={removeRef}
              onRole={(id, role) => updateRef(id, { role })}
            />
            {user && allowed && imageTools.length > 0 && def.output === "image" && (() => {
              const pic = draft.refs.find((r) => r.kind === "image" && r.status === "ready" && r.uploadId && /^image\/(png|jpeg|webp)$/.test(r.mime));
              return pic ? (
                <button type="button" className="jw-btn !min-h-9 w-full gap-1.5 text-xs !border-jw-accent/50 text-jw-accent" onClick={() => (track("studio.image_tools"), setImageTool({ uploadId: pic.uploadId!, url: pic.url, width: pic.width, height: pic.height }))}>
                  <Icon name="wand" size={14} /> أدوات الصورة على «@{pic.name}»: امسح جزء، وسّعها، ارفع دقتها
                </button>
              ) : null;
            })()}
            {def.output !== "audio" && <StylePicker value={draft.styleId ?? ""} onChange={(id) => (setDraft((d) => ({ ...d, styleId: id })), setTouched(true), id && track("studio.style"))} />}
            {def.output !== "audio" && (
              <TasteBrand
                look={look}
                onLook={setLook}
                owner={owner}
                def={def}
                refStyle={refStyle}
                settings={settings}
                extra={extra}
                tasteId={draft.tasteId ?? ""}
                onTaste={onTaste}
                brand={draft.brand ?? { on: false, logo: false }}
                onBrand={(brand) => (setDraft((d) => ({ ...d, brand })), setTouched(true))}
              />
            )}
            <ReadyApps generators={generators} owner={owner} onUse={applyReady} />
            <GalleryStrip signedIn={Boolean(user)} onTry={applyGallery} />
            <PromptBox
              def={def}
              ev={ev}
              sent={sent}
              prompt={draft.prompt}
              instructions={draft.instructions}
              refs={draft.refs}
              onPrompt={onPrompt}
              library={libraryOptions}
              onPickLibrary={(localId) => {
                const it = library?.items.find((x) => `lib:${x.id}` === localId);
                const err = it ? addLibraryRef(it) : "ما لقينا هذا العنصر.";
                if (err) setNotice(err);
                return !err;
              }}
              onInstructions={(instructions) => setDraft((d) => ({ ...d, instructions }))}
              touched={touched}
              onTouched={() => (setTouched(true), draft.prompt.trim() && track("studio.prompt"))}
              locked={directing ? "«المخرج الخارق» يكتب البرومبت…" : null}
              onSubmit={() => {
                if (user && price != null && !blockers.length && !submitting) void submitAll();
              }}
            />
            {def.output !== "audio" && (
              <MorePrompts
                refs={draft.refs.map((r) => r.name)}
                extra={draft.extra ?? []}
                mainRefs={draft.mainRefs ?? null}
                onChange={(extra, mainRefs) => (setDraft((d) => ({ ...d, extra, mainRefs })), setTouched(true))}
              />
            )}
            <PromptHelpers kind={def.output} prompt={draft.prompt} onPrompt={onPrompt} disabled={directing} generatorId={def.id} />
            {directorCoins != null && (
              <DirectorBoost
                coins={directorCoins}
                disabledReason={directorWhy}
                busy={directing}
                canUndo={beforeDirector != null && beforeDirector !== draft.prompt}
                onRun={() => runDirector(directorCoins)}
                onUndo={() => {
                  setDraft((d) => ({ ...d, prompt: beforeDirector ?? d.prompt }));
                  setBeforeDirector(null);
                  setNotice("رجعنا برومبتك السابق.");
                }}
              />
            )}
            <OutputSettings
              ev={ev}
              values={ev.settings}
              onChange={setSetting}
              voiceCoins={def?.provider.id === "jawad" ? voiceCoins({}, prices[def.id] ?? {}) : def && def.priceKeys.some((k) => k.key === VOICE_DESIGN_KEY) ? voiceCoins(prices[def.id] ?? {}, prices[JAWAD_VOICE_ID]) : def?.id === VOICE_CHANGE_ID ? voiceCoins(prices["elevenlabs-eleven-v4"] ?? {}) : undefined}
              voiceProvider={def?.provider.id === "jawad" ? "jawad" : "elevenlabs"}
            />
          </div>

          {/* Always reachable: the button sticks to the bottom of the panel */}
          <div className="sticky bottom-0 space-y-2 border-t border-jw-line bg-jw-surface/95 p-3 backdrop-blur">
            {passHere && (
              <p className="flex flex-wrap items-center gap-x-2 rounded-xl bg-[#1f3fe0] px-3 py-2 text-xs font-bold text-white" role="status">
                <span>{unlimitedPass(passHere.pass)?.sub ? "📅 اشتراكك: هذا التوليد مجاني" : "⚡ لامحدود: هذا التوليد مجاني"}</span>
                <span className="font-medium opacity-85">{passHere.fastLeft > 0 ? `سريع · باقي لك ${passHere.fastLeft} ${def?.output === "video" ? "ثانية" : "صورة"}` : "توليد بطيء: ينتظر شوي قبل ما يبدأ"}</span>
              </p>
            )}
            {passMiss && (
              <button
                type="button"
                className="w-full rounded-xl border border-[#3d5cff] bg-[#3d5cff]/10 px-3 py-2 text-start text-xs font-bold text-jw-ink"
                onClick={() => applyPass(passMiss)}
              >
                <span className="block text-jw-danger">⚠️ انتبه: هذا التوليد خارج {passMiss.sub ? "اشتراكك" : "لامحدودك"}{passMiss.quality ? ` (${passMiss.sub ? "اشتراكك" : "لامحدودك"} بدقة ${passMiss.quality}${passMiss.kind === "video" ? ` ولين ${passMiss.maxSec ?? UNLIMITED.maxVideoSec} ثانية` : ""})` : passMiss.sub ? " (اشتراكك بجودة متوسطة ومقاس عادي)" : ""}، فبيخصم من رصيدك.</span>
                <span className="mt-1 block">⚡ اضغط هنا وتصير الإعدادات على {passMiss.sub ? "اشتراكك" : "لامحدودك"} ويطلع مجاني ←</span>
              </button>
            )}
            {!user ? (
              <LoginLink className="jw-btn jw-btn-primary h-12 w-full text-base">سجّل الدخول للتوليد</LoginLink>
            ) : lowBalance ? (
              // the free picture is spent and the wallet is short: the way on is a ¤10 top-up («تجربة»), not a dead button
              <Link href={`${CREDITS.base}?pack=try`} className="jw-btn jw-btn-primary h-12 w-full text-base">
                اشحن ١٠ ريال وكمّل ←
              </Link>
            ) : (
              <button
                type="button"
                className="jw-btn jw-btn-primary h-12 w-full text-base"
                disabled={blockers.length > 0 || submitting || price == null}
                aria-disabled={blockers.length > 0}
                aria-describedby="jw-gen-why"
                onClick={() => price != null && void submitAll()}
              >
                {submitting ? <span className="jw-spinner" /> : <Icon name="sparkles" size={18} />}
                {generateLabel}
                {price != null && (
                  <span className="ms-1 flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--jw-on-accent)_15%,transparent)] px-2 py-0.5 text-sm">
                    {/* the owner sees the very price a customer sees (and the note below: nothing is taken from him) */}
                    {passHere ? "مجاني ⚡" : <Riyal halalas={price} size={15} />}
                  </span>
                )}
              </button>
            )}
            <div id="jw-gen-why" aria-live="polite">
              {preparing && <p className="text-xs text-jw-muted" role="status">{preparing}</p>}
              {submitError && <p className="text-xs text-jw-danger" role="alert">{submitError}</p>}
              {user && blockers.length > 0 && !submitError && <p className="text-xs text-jw-muted"><Coined text={blockers[0]} /></p>}
              {owner && price != null && <p className="text-[11px] text-jw-faint">كصاحب المنصة لا يُخصم منك؛ يُسجَّل السعر للمتابعة فقط.</p>}
            </div>
          </div>
        </aside>

        <div dir="rtl" className={`${tab === "works" ? "flex" : "hidden"} min-h-[60dvh] min-w-0 flex-col lg:flex lg:min-h-0`}>
          <WorksPanel
            items={items}
            filter={filter}
            onFilter={changeFilter}
            view={view}
            onView={changeView}
            onMarked={(type, id, mark) => setItems((cur) => cur.map((it) => (it.type === type && it.id === id ? { ...it, ...mark } : it)))}
            loading={worksLoading}
            hasMore={Boolean(next)}
            onMore={() => next && loadWorks(filter, next)}
            error={worksError}
            offline={offline}
            signedIn={Boolean(user)}
            allowed={allowed}
            onReuse={reuse}
            onVariation={variation}
            onFinalize={finalize}
            onUseAsRef={useAsRef}
            onCancel={cancel}
            onRetrySubmit={(j) => submit(j.priceCoins)}
            canUseAsRef={canUseAsRef}
            onEdited={(j, balance) => {
              setItems((cur) => (filter === "all" || filter === j.outputKind ? [j, ...cur.filter((c) => c.id !== j.id)] : cur));
              announceBalance(balance);
              setTab("works");
            }}
            onImageTool={user && allowed && imageTools.length ? (o) => (track("studio.image_tools"), setImageTool({ outputId: o.id, url: o.url, width: o.width, height: o.height })) : undefined}
          />
        </div>
      </div>

      {user && allowed && (
        <AssistantChat
          open={chatOpen}
          onOpen={() => {
            track("studio.assistant");
            setDirectorOpen(false);
            setChatOpen(true);
          }}
          onClose={() => setChatOpen(false)}
          section={activeSection}
          getDraft={assistantDraft}
          onApply={applyAssistant}
          generatorName={(id) => generators.find((g) => g.id === id)?.name ?? id}
          onThumbnail={(t) => (track("studio.compose_person"), setComposer(t))}
          canAttach
          storage={user.id}
        />
      )}
      {user && allowed && (
        <DirectorChat
          open={directorOpen}
          onOpen={() => {
            track("studio.director_chat");
            setChatOpen(false);
            setDirectorOpen(true);
          }}
          onClose={() => setDirectorOpen(false)}
          loginHref={null}
          generators={directorGenerators}
        />
      )}
      {composer && (
        <ThumbnailComposer
          key={`${composer.person}:${composer.side}`}
          open
          onClose={() => setComposer(null)}
          persons={composerPersons}
          results={composerResults}
          initial={composer}
          onKeep={(v) => {
            setDraft((d) => ({ ...d, refs: [...d.refs, fromView(v, "reference", nextName("image", d.refs, d.wantNames))] }));
            setNotice("أضفت الصورة المركّبة كمرجع.");
          }}
        />
      )}

      <GeneratorPicker open={picker} onClose={() => setPicker(false)} generators={unified ? generators.filter((g) => generatorById(g.id)?.output === def.output) : generators} current={gen.id} onPick={(id) => (track("studio.generator"), switchGenerator(id))} owner={owner} title={unified ? `اختر مولّد ${def.output === "image" ? "الصور" : def.output === "video" ? "الفيديو" : "الصوت"}` : undefined} />

      <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)} title={confirm?.coins === 0 ? "هذا التوليد مجاني" : "تغيّر السعر"}>
        {confirm && (
          <div className="space-y-4 p-4">
            <p className="text-sm">
              {confirm.coins === 0 ? (
                <>هذا التوليد مجاني لك (عرض أو تجربة مجانية)، ولن يُخصم من رصيدك شيء.</>
              ) : (
                <>تغيّر سعر هذا التوليد من <b><Riyal halalas={confirm.was} size={13} /></b> إلى <b><Riyal halalas={confirm.coins} size={13} /></b>. لم يُخصم شيء بعد.</>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" className="jw-btn" onClick={() => setConfirm(null)}>إلغاء</button>
              <button
                type="button"
                className="jw-btn jw-btn-primary"
                onClick={() => {
                  const c = confirm.coins;
                  setConfirm(null);
                  submit(c);
                }}
              >
                {confirm.coins === 0 ? "ولّد مجانًا" : <>أوافق على <Riyal halalas={confirm.coins} size={14} /> وولّد</>}
              </button>
            </div>
          </div>
        )}
      </Dialog>
      {imageTools.length > 0 && (
        <ImageTools
          open={Boolean(imageTool)}
          onClose={() => setImageTool(null)}
          source={imageTool}
          tools={imageTools}
          prices={prices}
          owner={owner}
          balance={balance}
          onCreated={(j) => {
            setImageTool(null);
            setItems((cur) => (filter === "all" || filter === "image" ? [j, ...cur.filter((c) => c.id !== j.id)] : cur));
            setTab("works");
          }}
        />
      )}
    </div>
  );
}
