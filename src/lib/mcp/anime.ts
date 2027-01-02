// «الجواد في كلاود وشات جي بي تي» · «ستوديو الأنمي». Server only.
//
// The tools press the studio's own buttons: the same routes as its page, at its prices, from the person's own wallet.
// Free steps are done at once (anime_edit). A paid one is priced first (anime_price, which writes and makes nothing) and
// starts only from that price, once (anime_confirm): the price is kept with what it was for, so what is confirmed is what
// was priced, and a request the client sends again never starts it twice.

import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { coinStr } from "@config/coins";
import { VIDEO_MODELS, type VideoModel } from "@config/film";
import { ANIME_PATH, ANIME_STYLE_IDS, isAnimeProject } from "@config/film-anime";
import { ANIME_MODELS, elementKey, GENRES, parseKey, readAnimeState } from "@config/film-anime-studio";
import { FILM_STYLES } from "@config/film-styles";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AnimeAction, AnimeView, StepPrice } from "@/lib/film/anime-studio";
import type { FilmProject } from "@/lib/film/types";
import * as animeNewRoute from "@/app/api/film/anime/route";
import * as animeRoute from "@/app/api/film/projects/[id]/anime/route";
import { callRoute, RouteError } from "./call-route";
import { VIEW_META } from "./view";
import type { ToolCtx, ToolDef } from "./tools";

type Json = Record<string, unknown>;
const db = () => createAdminClient();
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const str = (v: unknown, max = 4000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const obj = (properties: Json, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const WORK_ID = { type: "string", description: "The work's id, from anime_works or anime_new." };
const RESOLUTIONS = ["480p", "720p", "1080p"] as const;
/** Pictures of characters, places and objects priced together, at most. */
const MAX_DRAWN = 8;
/** How long a tool waits for the studio's robots before it answers «still working» (the step goes on by itself). */
const WAIT_MS = 45_000;
/** A step still marked as working after this was cut off: the route's own limit has passed. */
const LOST_MS = 15 * 60_000;
/** A price stands this long. */
const QUOTE_MS = 60 * 60_000;

const link = (c: ToolCtx, id: string) => `${c.origin}${ANIME_PATH}/${id}`;
const styleName = (id: string) => FILM_STYLES.find((s) => s.id === id)?.name ?? id;
const generatorName = (id: string) => VIDEO_MODELS[id as VideoModel]?.label ?? "";
/** A failure as the person may read it: never with the name of who runs the generator for us. */
const said = (e: string | null | undefined) => (e && /higgs|wave\s*speed|\bfal\b|fal\.(?:ai|run)|byteplus|runware|replicate/i.test(e) ? "ما ضبط التوليد؛ جرّب مرة ثانية." : e);

/** The person's own anime work (the site also opens a team's or an allowed person's: not here). */
async function ownWork(id: unknown, c: ToolCtx): Promise<FilmProject> {
  const { data } = typeof id === "string" && UUID.test(id) ? await db().from("film_projects").select("*").eq("id", id).eq("user_id", c.user.id).maybeSingle() : { data: null };
  if (!data || !isAnimeProject(data as FilmProject)) throw new Error("ما لقينا هذا العمل في أعمالك. شوف anime_works.");
  if (!readAnimeState((data as FilmProject).intake)) throw new Error(`هذا عمل قديم يكمل من الموقع: ${c.origin}/jawad-ai/film/${(data as FilmProject).id}`);
  return data as FilmProject;
}

type Answer = { view: AnimeView; warning?: string; editorId?: string; price?: StepPrice };
const press = (c: ToolCtx, id: string, action: AnimeAction) => callRoute<Answer>(animeRoute.POST, { origin: c.origin, path: `/api/film/projects/${id}/anime`, body: action, params: { id } });
const look = (c: ToolCtx, id: string) => callRoute<Answer>(animeRoute.GET, { origin: c.origin, path: `/api/film/projects/${id}/anime`, params: { id } });

// ───────────── a work, as the person's robot reads it ─────────────

const MAKING = new Set(["generating", "queued"]);
const DONE = new Set(["generated", "approved"]);

function workOut(c: ToolCtx, p: Pick<FilmProject, "id" | "title">, v: AnimeView) {
  const s = v.state;
  const videos = Object.entries(v.videos).flatMap(([key, list]) => list.map((x) => ({ ...x, holds: x.scenes ?? [key] })));
  const sceneStatus = (id: string) => {
    const mine = videos.filter((x) => x.holds.includes(id));
    if (mine.some((x) => MAKING.has(x.status))) return "generating";
    if (mine.some((x) => DONE.has(x.status) && x.url)) return "ready";
    if (s.scenes.find((x) => x.id === id)?.queued) return "waiting_for_earlier_scene";
    return mine.length ? "failed" : "not_made";
  };
  return {
    work_id: p.id,
    title: p.title,
    style: styleName(s.builder.style),
    ratio: s.brief.ratio,
    ...(s.brief.seconds ? { length_seconds: s.brief.seconds } : {}),
    script: s.script.text ? { text: s.script.text.slice(0, 6000), characters: s.script.text.length } : s.script.pdf ? { pdf: s.script.pdf.name } : null,
    idea: s.brief.idea.slice(0, 1000),
    script_read_into_scenes: s.extracted,
    episodes: s.episodes.map((e) => ({
      episode_id: e.id,
      title: e.title,
      scenes: s.scenes
        .filter((x) => x.episode === e.id)
        .map((x) => ({ scene_id: x.id, title: x.title, what_happens: x.summary, dialogue: x.dialogue, seconds: x.seconds, generator: generatorName(x.model), generator_id: x.model, elements: x.elements, status: sceneStatus(x.id) })),
    })),
    elements: s.elements.map((e) => {
      const all = v.pictures[elementKey(e.id, 1)] ?? [];
      const shown = all.find((x) => x.chosen) ?? all.find((x) => x.url);
      const making = all.some((x) => MAKING.has(x.status));
      return { element_id: e.id, kind: e.kind, name: e.name, about: e.about, look: e.look, picture: making ? "drawing" : shown?.url ? "ready" : all.length ? "failed" : "not_drawn", ...(shown?.url ? { picture_url: shown.url } : {}), ...(!making && !shown?.url && all[0]?.error ? { error: said(all[0].error) } : {}) };
    }),
    videos: videos.map((x) => ({
      video_id: x.id,
      scenes: x.holds,
      status: MAKING.has(x.status) ? "generating" : DONE.has(x.status) ? "ready" : "failed",
      ...(x.url ? { url: x.url } : {}),
      generator: generatorName(x.model),
      resolution: x.resolution,
      seconds: x.seconds,
      chosen: x.chosen,
      ...(x.error ? { error: said(x.error) } : {}),
      ...(x.draftOpen ? { can_be_made_1080p: true } : {}),
    })),
    still_making: v.running > 0 || s.scenes.some((x) => x.queued),
    open_on_site: link(c, p.id),
  };
}

// ───────────── the prices said, and what was started from them ─────────────

interface Quote {
  state: "quoted" | "working" | "done" | "failed" | "stale";
  user: string;
  total: number;
  steps: { of: AnimeAction; price: StepPrice }[];
  at: string;
  error?: string;
  warning?: string;
}
const quoteKey = (work: string, quote: string) => `mcp-anime:${work}:${quote}`;
const ago = (q: Quote) => Date.now() - new Date(q.at).getTime();

async function quotesOf(work: string) {
  const { data } = await db().from("jawad_settings").select("key,value").like("key", `mcp-anime:${work}:%`);
  return ((data ?? []) as { key: string; value: Quote }[]).sort((a, b) => a.value.at.localeCompare(b.value.at));
}
/**
 * What a step itself made: a long work holds hundreds of pictures and videos, and the page in the conversation shows (and
 * loads) only these.
 */
function stepResults(q: Quote, v: AnimeView) {
  const s = v.state;
  const since = new Date(q.at).getTime() - 5_000;
  const elements = new Set<string>();
  const scenes = new Set<string>();
  const finals = new Set<string>();
  for (const { of } of q.steps) {
    if (of.action === "element_draw") elements.add(parseKey(of.key)?.id ?? of.key);
    if (of.action === "scene_generate") scenes.add(of.id);
    if (of.action === "director_run") for (const x of s.scenes) if (of.scenes?.length ? of.scenes.includes(x.id) : x.episode === of.episode) scenes.add(x.id);
    if (of.action === "video_final") finals.add(of.assetId);
  }
  const videos = Object.entries(v.videos).flatMap(([key, list]) => list.filter((x) => (x.finalOf && finals.has(x.finalOf)) || (new Date(x.createdAt).getTime() >= since && (x.scenes ?? [key]).some((id) => scenes.has(id)))));
  const making = videos.some((x) => MAKING.has(x.status)) || s.scenes.some((x) => x.queued && scenes.has(x.id)) || [...elements].some((id) => (v.pictures[elementKey(id, 1)] ?? []).some((x) => MAKING.has(x.status)));
  return { videos: videos.map((x) => x.id), elements: [...elements], still_making: making };
}
/** The work with nothing but what a step made (to follow it without reading a whole season again each time). */
function onlyStep(c: ToolCtx, p: Pick<FilmProject, "id" | "title">, q: Quote, v: AnimeView) {
  const w = workOut(c, p, v);
  const made = stepResults(q, v);
  return { work_id: w.work_id, title: w.title, elements: w.elements.filter((e) => made.elements.includes(e.element_id)), videos: w.videos.filter((x) => made.videos.includes(x.video_id)), step_results: made, still_making: made.still_making, open_on_site: w.open_on_site };
}

/** The step this connector started on the work and is still at. */
const workingNow = (all: { value: Quote }[]) => all.find((q) => q.value.state === "working" && ago(q.value) < LOST_MS);
const note = async (key: string, value: Quote) => {
  const { error } = await db().from("jawad_settings").update({ value }).eq("key", key);
  if (error) console.error("mcp anime: a step's note was not kept", key, error.message);
};

const LABEL: Partial<Record<AnimeAction["action"], string>> = { script_write: "كتابة السكربت", extract: "قراءة السكربت لمشاهد وشخصيات", element_draw: "رسم صورة", scene_generate: "فيديو مشهد", director_run: "فيديو الحلقة", video_final: "نسخة 1080p" };

async function quote(c: ToolCtx, p: FilmProject, actions: AnimeAction[]) {
  const steps: Quote["steps"] = [];
  let view: AnimeView | null = null;
  for (const of of actions) {
    const r = await press(c, p.id, { action: "price", of });
    steps.push({ of, price: r.price! });
    view = r.view;
  }
  const total = steps.reduce((n, x) => n + x.price.total, 0);
  const sum = (k: "video" | "writing" | "pictures") => steps.reduce((n, x) => n + x.price[k], 0);
  const id = randomBytes(8).toString("hex");
  // (yesterday's prices leave by themselves)
  const old = (await quotesOf(p.id)).filter((q) => ago(q.value) > 24 * QUOTE_MS).map((q) => q.key);
  if (old.length) await db().from("jawad_settings").delete().in("key", old);
  const value: Quote = { state: "quoted", user: c.user.id, total, steps, at: new Date().toISOString() };
  const { error } = await db().from("jawad_settings").insert({ key: quoteKey(p.id, id), value, updated_by: c.user.id });
  if (error) throw new Error("ما قدرنا نحسب السعر الحين؛ جرّب مرة ثانية.");
  const s = view!.state;
  const makes = steps.flatMap((x) => x.price.made);
  const undrawn = s.elements.filter((e) => makes.some((m) => m.scenes.some((sc) => s.scenes.find((y) => y.id === sc)?.elements.some((k) => parseKey(k)?.id === e.id))) && !(view!.pictures[elementKey(e.id, 1)] ?? []).some((x) => x.url));
  return {
    started: false,
    needs_confirmation: true,
    work_id: p.id,
    quote_id: id,
    step: [...new Set(steps.map((x) => LABEL[x.of.action]))].join("، "),
    price: coinStr(total),
    price_halalas: total,
    price_parts: {
      ...(makes.length ? { video: coinStr(sum("video")) } : {}),
      ...(sum("writing") ? { director_writing_estimate: coinStr(sum("writing")) } : {}),
      ...(sum("pictures") ? { pictures_estimate: coinStr(sum("pictures")) } : {}),
    },
    ...(makes.length ? { videos: makes.map((m) => ({ ...m, generator: generatorName(m.generator) })), note: "The video price is the most that is taken for it. The director's writing is an estimate: it is settled to its real use." } : { note: "An estimate: it is settled to the real use." }),
    ...(undrawn.length ? { without_a_picture: undrawn.map((e) => e.name) } : {}),
    ...(actions.some((a) => a.action === "extract") && s.extracted ? { warning: "Reading again replaces the work's episodes and scenes." } : {}),
    next: `Nothing was charged or started. Tell the person the price (${coinStr(total)}); only if they agree, call anime_confirm with work_id, quote_id and confirm_price_halalas=${total}.`,
    open_on_site: link(c, p.id),
  };
}

// ───────────── the tools ─────────────

const STYLES_SAID = ANIME_STYLE_IDS.map((id) => `${id} (${styleName(id)})`).join(", ");
const LOOK_ARGS = {
  title: { type: "string" },
  style: { type: "string", enum: [...ANIME_STYLE_IDS], description: `The look: ${STYLES_SAID}.` },
  genre: { type: "string", enum: GENRES.map((g) => g.id), description: GENRES.map((g) => `${g.id} (${g.label})`).join(", ") },
  ratio: { type: "string", enum: ["16:9", "9:16", "1:1"] },
};

const animeNew: ToolDef = {
  name: "anime_new",
  title: "عمل أنمي جديد",
  description:
    "Starts a new work in JAWAD AI's anime studio «ستوديو الأنمي» from the person's idea or full script (Arabic is fine). Free: nothing is generated. Then the studio's steps, each priced first: anime_price step=write_script (optional: turns a short idea into a script), step=read_script (reads it into episodes, scenes, characters, places and objects), step=draw_elements (their pictures), then step=episode_video or step=scene_video.",
  inputSchema: obj({ text: { type: "string", description: "The idea or the whole script, in the person's words." }, ...LOOK_ARGS, seconds: { type: "integer", minimum: 0, maximum: 45, description: "The whole length. 0 or missing: automatic." } }, ["text"]),
  annotations: { destructiveHint: false, openWorldHint: false },
  run: async (a, c) => {
    const text = str(a.text, 60_000);
    if (!text) throw new Error("اكتب فكرتك أو السكربت.");
    const builder = { ...(a.style ? { style: str(a.style, 40) } : {}), ...(a.genre ? { genre: str(a.genre, 40) } : {}) };
    const { id } = await callRoute<{ id: string }>(animeNewRoute.POST, { origin: c.origin, path: "/api/film/anime", body: { title: str(a.title, 120), idea: text, ratio: str(a.ratio, 8) || undefined, quick: { builder, seconds: Number(a.seconds) || 0 } } });
    return { work_id: id, next: "Call anime_price with step=read_script (or write_script first if the person gave only a short idea and wants a script).", open_on_site: link(c, id) };
  },
};

const animeWorks: ToolDef = {
  name: "anime_works",
  title: "أعمالي في ستوديو الأنمي",
  description:
    "Without work_id: the person's anime works, newest first. With work_id: that work's script, episodes, scenes, characters / places / objects with their pictures, and its videos with their state and links (links last an hour; call again for fresh ones). Also how to follow a step: call it again with last_step_only every minute or so until still_making is false and last_step is done or failed.",
  inputSchema: obj({ work_id: WORK_ID, last_step_only: { type: "boolean", description: "With work_id: only what the last paid step made, with its state. Use it to follow a step: a long work is a very long answer." } }),
  annotations: { readOnlyHint: true },
  _meta: VIEW_META,
  run: async (a, c) => {
    if (!a.work_id) {
      const { data, error } = await db().from("film_projects").select("id,title,updated_at,series_id,intake").eq("user_id", c.user.id).order("updated_at", { ascending: false }).limit(200);
      if (error) throw new Error("ما قدرنا نقرأ أعمالك الحين.");
      const works = ((data ?? []) as FilmProject[]).flatMap((p) => {
        const s = !p.series_id && isAnimeProject(p) ? readAnimeState(p.intake) : null;
        return s ? [{ work_id: p.id, title: p.title, style: styleName(s.builder.style), episodes: s.episodes.length, scenes: s.scenes.length, elements: s.elements.length, updated_at: p.updated_at, open_on_site: link(c, p.id) }] : [];
      });
      return { works: works.slice(0, 50), total: works.length, studio: `${c.origin}${ANIME_PATH}` };
    }
    const p = await ownWork(a.work_id, c);
    const r = await look(c, p.id);
    const last = (await quotesOf(p.id)).filter((q) => q.value.state !== "quoted" && q.value.state !== "stale").at(-1)?.value;
    const lost = last?.state === "working" && ago(last) >= LOST_MS;
    return {
      ...(last && a.last_step_only === true ? onlyStep(c, p, last, r.view) : { ...workOut(c, p, r.view), ...(last ? { step_results: stepResults(last, r.view) } : {}) }),
      ...(last ? { last_step: { step: LABEL[last.steps[0]?.of.action], state: lost ? "failed" : last.state, ...(last.error ? { error: last.error } : lost ? { error: "الخطوة انقطعت؛ احسب سعرها من جديد." } : {}), ...(last.warning ? { warning: last.warning } : {}) } } : {}),
      ...(r.warning ? { warning: said(r.warning) } : {}),
    };
  },
};

const EDITS = ["details", "script", "element", "add_element", "element_picture", "scene", "add_scene", "episode_generator", "choose_video", "assemble"] as const;
const animeEdit: ToolDef = {
  name: "anime_edit",
  title: "تعديل عمل الأنمي",
  description:
    "The anime studio's free steps on a work, done at once. change: details (title, style, genre, ratio) · script (script: the new text) · element (element_id + name / about / look) · add_element (kind, name, about, look) · element_picture (element_id + upload_id: use the person's own picture as it is) · scene (scene_id + title / what_happens / dialogue / seconds / generator_id / elements) · add_scene (episode_id, title) · episode_generator (episode_id + generator_id, for the episode made in one generation) · choose_video (video_id: the take to keep) · assemble (episode_id: puts its videos in order in the editor and returns its link). Anything else (removing, voices, plans) is on the site.",
  inputSchema: obj(
    {
      work_id: WORK_ID,
      change: { type: "string", enum: [...EDITS] },
      ...LOOK_ARGS,
      script: { type: "string" },
      element_id: { type: "string" },
      kind: { type: "string", enum: ["character", "location", "prop"] },
      name: { type: "string" },
      about: { type: "string", description: "Who or what it is, one line in Arabic." },
      look: { type: "string", description: "How it looks, for its picture." },
      upload_id: { type: "string", description: "From jawad_add_file / jawad_my_files." },
      scene_id: { type: "string" },
      episode_id: { type: "string" },
      what_happens: { type: "string" },
      dialogue: { type: "string", description: "«الاسم: الجملة», one per line." },
      seconds: { type: "integer", minimum: 3, maximum: 60 },
      generator_id: { type: "string", enum: [...ANIME_MODELS], description: ANIME_MODELS.map((m) => `${m} (${VIDEO_MODELS[m].label}, up to ${VIDEO_MODELS[m].maxSeconds} s)`).join(", ") },
      elements: { type: "array", items: { type: "string" }, maxItems: 20, description: "The element_ids in the scene." },
      video_id: { type: "string" },
    },
    ["work_id", "change"],
  ),
  annotations: { destructiveHint: false, openWorldHint: false },
  run: async (a, c) => {
    const p = await ownWork(a.work_id, c);
    // (a step being written saves the whole work when it ends: a change made meanwhile would be lost)
    if (workingNow(await quotesOf(p.id))) throw new Error("فيه خطوة شغالة على هذا العمل الحين؛ انتظرها تخلص (anime_works).");
    const has = (k: string) => typeof a[k] === "string";
    const some = (pairs: [string, string][]) => Object.fromEntries(pairs.filter(([k]) => has(k)).map(([k, to]) => [to, a[k]]));
    const s = readAnimeState(p.intake)!;
    const action = ((): AnimeAction => {
      switch (a.change) {
        case "details":
          return { action: "brief", ...some([["title", "title"], ["style", "style"], ["genre", "genre"], ["ratio", "ratio"]]) };
        case "script":
          if (!str(a.script)) throw new Error("اكتب السكربت.");
          return { action: "script", text: str(a.script, 60_000) };
        case "element":
          return { action: "element_save", id: str(a.element_id, 20), ...some([["name", "name"], ["about", "about"], ["look", "look"]]) };
        case "add_element":
          return { action: "element_add", kind: a.kind === "location" || a.kind === "prop" ? a.kind : "character", name: str(a.name, 80), about: str(a.about, 600), look: str(a.look, 3000) };
        case "element_picture":
          return { action: "element_upload", key: str(a.element_id, 20), fileId: str(a.upload_id, 60) };
        case "scene": {
          const elements = Array.isArray(a.elements) ? a.elements.map(String).filter((k) => s.elements.some((e) => e.id === parseKey(k)?.id)) : null;
          return { action: "scene_save", scene: { id: str(a.scene_id, 20), ...some([["title", "title"], ["what_happens", "summary"], ["dialogue", "dialogue"], ["generator_id", "model"]]), ...(typeof a.seconds === "number" ? { seconds: a.seconds } : {}), ...(elements ? { elements, refs: elements } : {}) } };
        }
        case "add_scene":
          return { action: "scene_add", episode: str(a.episode_id, 20), title: str(a.title, 200) };
        case "episode_generator":
          return { action: "episode_model", episode: str(a.episode_id, 20), model: str(a.generator_id, 40) };
        case "choose_video":
          return { action: "video_pick", assetId: str(a.video_id, 60) };
        case "assemble":
          return { action: "assemble", episode: str(a.episode_id, 20) };
      }
      throw new Error("اختر نوع التعديل.");
    })();
    const r = await press(c, p.id, action);
    const title = action.action === "brief" && str(a.title) ? str(a.title, 120) : p.title;
    return { done: true, ...(r.editorId ? { editor: `${c.origin}/jawad-ai/editor/${r.editorId}` } : {}), work: workOut(c, { id: p.id, title }, r.view) };
  },
};

const STEPS = ["write_script", "read_script", "draw_elements", "scene_video", "episode_video", "final_1080p"] as const;
const animePrice: ToolDef = {
  name: "anime_price",
  title: "سعر خطوة في الأنمي",
  description:
    "The price of a paid step in the anime studio, in Saudi riyals. It starts nothing and charges nothing. step: write_script (the screenwriter turns the idea into a script) · read_script (reads the script into episodes, scenes, characters, places and objects) · draw_elements (element_ids: draws their pictures) · scene_video (scene_id) · episode_video (episode_id: the whole episode in one generation, or as few as its length allows; scene_ids to make only those, also to make them again) · final_1080p (video_id that has can_be_made_1080p). Tell the person the price and ask; then anime_confirm.",
  inputSchema: obj(
    {
      work_id: WORK_ID,
      step: { type: "string", enum: [...STEPS] },
      element_ids: { type: "array", items: { type: "string" }, minItems: 1, maxItems: MAX_DRAWN },
      scene_id: { type: "string" },
      episode_id: { type: "string" },
      scene_ids: { type: "array", items: { type: "string" }, maxItems: 60 },
      video_id: { type: "string" },
      resolution: { type: "string", enum: [...RESOLUTIONS], description: "scene_video and episode_video. Default 480p." },
    },
    ["work_id", "step"],
  ),
  annotations: { readOnlyHint: true },
  _meta: VIEW_META,
  run: async (a, c) => {
    const p = await ownWork(a.work_id, c);
    const resolution = RESOLUTIONS.find((r) => r === a.resolution) ?? "480p";
    const ids = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(String))];
    switch (a.step) {
      case "write_script":
        return quote(c, p, [{ action: "script_write" }]);
      case "read_script":
        return quote(c, p, [{ action: "extract" }]);
      case "draw_elements": {
        const keys = ids(a.element_ids);
        if (!keys.length || keys.length > MAX_DRAWN) throw new Error(`اختر من ١ إلى ${MAX_DRAWN} عناصر (element_ids).`);
        return quote(c, p, keys.map((key) => ({ action: "element_draw", key })));
      }
      case "scene_video":
        return quote(c, p, [{ action: "scene_generate", id: str(a.scene_id, 20), resolution, takes: 1 }]);
      case "episode_video":
        return quote(c, p, [{ action: "director_run", episode: str(a.episode_id, 20), by: "one", resolution, ...(ids(a.scene_ids).length ? { scenes: ids(a.scene_ids) } : {}) }]);
      case "final_1080p":
        return quote(c, p, [{ action: "video_final", assetId: str(a.video_id, 60) }]);
    }
    throw new Error("اختر الخطوة.");
  },
};

/** The priced steps, one after another; what the person is told when one of them stops. */
async function runSteps(c: ToolCtx, p: FilmProject, key: string, q: Quote): Promise<{ view: AnimeView | null; warning?: string }> {
  let view: AnimeView | null = null;
  let done = 0;
  let warning: string | undefined;
  try {
    for (const { of, price } of q.steps) {
      const r = await press(c, p.id, of.action === "scene_generate" || of.action === "director_run" || of.action === "video_final" ? { ...of, shown: price.video } : of);
      view = r.view;
      warning = said(r.warning) ?? warning;
      done++;
    }
  } catch (e) {
    const error = said(e instanceof Error ? e.message : null) ?? "صار خطأ غير متوقع.";
    // (some of it started: that is told beside what did not)
    if (!done) {
      await note(key, { ...q, state: "failed", error });
      if (e instanceof RouteError) throw new RouteError(error, e.status, e.data);
      throw new Error(error);
    }
    warning = `بدأ ${done} من ${q.steps.length}، والباقي وقف: ${error}`;
  }
  await note(key, { ...q, state: "done", ...(warning ? { warning } : {}) });
  return { view, ...(warning ? { warning } : {}) };
}

const animeConfirm: ToolDef = {
  name: "anime_confirm",
  title: "ابدأ الخطوة بعد الموافقة",
  description:
    "Starts exactly the step that anime_price priced, charged to the person's JAWAD wallet. Call it ONLY after the person agreed to that price. If the price changed since, nothing starts and the new price comes back to ask about. A quote starts once: calling again with the same quote_id only tells its state. Videos take minutes: follow them with anime_works.",
  inputSchema: obj({ work_id: WORK_ID, quote_id: { type: "string" }, confirm_price_halalas: { type: "integer", description: "The price the person agreed to, in halalas (price_halalas of anime_price)." } }, ["work_id", "quote_id", "confirm_price_halalas"]),
  annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: true },
  _meta: VIEW_META,
  run: async (a, c) => {
    const p = await ownWork(a.work_id, c);
    const id = str(a.quote_id, 40);
    const all = await quotesOf(p.id);
    const row = all.find((q) => q.key === quoteKey(p.id, id) && q.value.user === c.user.id);
    const follow = { work_id: p.id, next: "Call anime_works with this work_id and last_step_only to follow it.", open_on_site: link(c, p.id) };
    if (!row) throw new Error("هذا السعر ما انلقى؛ احسبه من جديد (anime_price).");
    const again = (q: Quote) => ({ started: false, already: true, state: q.state, ...(q.error ? { error: q.error } : {}), ...(q.warning ? { warning: q.warning } : {}), ...follow });
    if (row.value.state !== "quoted") return again(row.value);
    const actions = row.value.steps.map((x) => x.of);
    if (a.confirm_price_halalas !== row.value.total) throw new Error(`السعر ${coinStr(row.value.total)} (${row.value.total} هللة). لازم يوافق عليه الشخص نفسه.`);
    if (ago(row.value) > QUOTE_MS) return { ...(await quote(c, p, actions)), price_expired: true };
    if (workingNow(all)) throw new Error("فيه خطوة شغالة على هذا العمل الحين؛ انتظرها تخلص (anime_works).");
    // the one place a quote is taken: of two requests at the same moment, only one finds it still «quoted»
    const q: Quote = { ...row.value, state: "working", at: new Date().toISOString() };
    const { data: taken, error } = await db().from("jawad_settings").update({ value: q }).eq("key", row.key).eq("value->>state", "quoted").select("key");
    if (error) throw new Error("ما قدرنا نبدأ الحين؛ جرّب مرة ثانية.");
    if (!taken?.length) return again({ ...q });
    try {
      let now = 0;
      for (const of of actions) now += (await press(c, p.id, { action: "price", of })).price!.total;
      if (now !== q.total) {
        await note(row.key, { ...q, state: "stale" });
        return { ...(await quote(c, p, actions)), price_changed: true, old_price: coinStr(q.total) };
      }
    } catch (e) {
      await note(row.key, { ...q, state: "failed", error: said(e instanceof Error ? e.message : null) ?? undefined });
      throw e;
    }
    const run = runSteps(c, p, row.key, q);
    // the robots may need minutes: the answer goes back before the client gives up, and the step goes on
    after(() => run.catch(() => {}));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const r = await Promise.race([run, new Promise<null>((ok) => (timer = setTimeout(() => ok(null), WAIT_MS)))]).finally(() => clearTimeout(timer));
    if (!r) return { started: true, state: "working", ...follow };
    return { started: true, state: "done", ...(r.warning ? { warning: r.warning } : {}), ...follow, ...(r.view ? { work: onlyStep(c, p, q, r.view) } : {}) };
  },
};

export const ANIME_TOOLS: ToolDef[] = [animeNew, animeWorks, animeEdit, animePrice, animeConfirm];
