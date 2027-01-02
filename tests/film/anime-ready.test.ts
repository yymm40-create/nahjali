import { existsSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isReadyId, ownHeroPrompt, READY_IDS, readyPath, readyPoster, readyShot, readyState } from "@config/film-anime-ready";
import { ANIME_MODELS, PROMPT_LIMIT, promptFate, readAnimeState, refsFor } from "@config/film-anime-studio";
import { VIDEO_MODELS } from "@config/film";
import { ANIME_STYLE_IDS } from "@config/film-anime";
import { creativeMethod } from "@config/jawad/creative";

// «افتح المشروع جاهز» (the owner, 2 January 2027: «البروجكت حقنا كامل نازل الشخص بحيث يقدر بس ينسخ البرومت او بس يضيف صورته
// ويسوي»). The real studio runs on tables in memory; the site's pictures come from public/, Claude and the generator are fakes.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, n: 0, sent: [] as Row[], asked: 0, background: [] as (() => unknown)[], files: new Map<string, Uint8Array>(), gone: "" }));

vi.mock("@/lib/supabase/admin", async () => ({ createAdminClient: (await import("../helpers/film-db")).filmDb(h) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (f: () => unknown) => void h.background.push(f) }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({
  createSignedUrls: async (p: string[]) => ({ data: p.map((path) => ({ path, signedUrl: `https://x/${path}` })) }),
  download: async (p: string) => (h.files.has(p) ? { data: new Blob([new Uint8Array(h.files.get(p)!)]), error: null } : { data: null, error: { message: "gone" } }),
  upload: async (p: string, b: Uint8Array) => (h.files.set(p, new Uint8Array(b)), { error: null }),
}) } }));
vi.mock("@/lib/film/usage", () => ({ startJob: async (o: Row) => ({ job: { id: `job-${++h.n}`, ...o }, created: true }), succeedJob: async () => {}, failJob: async () => {}, payerOf: async (_p: string, u: unknown) => u }));
vi.mock("@/lib/jawad/server/unlimited", () => ({ passFit: async () => null }));
vi.mock("@/lib/film/anime-gift", async (real) => ({ ...(await real<object>()), giftView: async () => null, giftHeld: async () => false, giftCovers: async () => false, checkGiftRun: async () => {} }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/editor/server", () => ({}));
vi.mock("@/lib/film/intake", () => ({ ownUpload: async () => null }));
vi.mock("@/lib/film/skill-picker", () => ({ pickFilmSkills: async () => ({ ids: [], usd: 0, tokens: 0 }), filmSkillsNote: () => "" }));
vi.mock("@/lib/film/anthropic", () => ({ callClaudeJson: async () => (h.asked++, { data: { prompt: "written again" }, usage: {} }), claudeCost: () => 0, totalTokens: () => 0 }));
vi.mock("@/lib/film/director", () => ({ VIDEO_OP: "director_video", MAX_VIDEOS_AT_ONCE: 10, klingDraftOpen: () => false, directorVersions: async () => [], submitVideo: async (_p: unknown, _j: string, _a: string, o: Row) => void h.sent.push(o) }));
vi.mock("@/lib/film/sheets", () => ({ startImage: async () => {} }));
vi.stubGlobal("fetch", async (url: string) => {
  const file = `public${new URL(url).pathname}`;
  return h.gone && file.includes(h.gone) ? new Response("no", { status: 404 }) : new Response(new Uint8Array(readFileSync(file)));
});

const { openReadyProject } = await import("@/lib/film/anime-ready");
const studio = await import("@/lib/film/anime-studio");
type Project = Parameters<typeof studio.animeAction>[0];
const user = { id: "u1", email: "u1@x.com" };
const project = () => structuredClone(h.tables.film_projects[0]) as unknown as Project;
const act = async (input: Row) => {
  await studio.animeAction(project(), user, input as Parameters<typeof studio.animeAction>[2]);
  for (const f of h.background.splice(0)) await f();
};
const box = () => readAnimeState(project().intake)!.scenes[0];
const sent = () => String((h.sent.at(-1) as Row).prompt);
/** The hero drawn again, from the person's picture. */
const drawHero = async () => {
  const path = "u1/hero-mine.png";
  h.files.set(path, new Uint8Array(await sharp({ create: { width: 64, height: 36, channels: 3, background: "#456" } }).png().toBuffer()));
  h.tables.film_assets.push({ id: "mine", project_id: project().id, kind: "image", ref_key: "CHR-01", status: "generated", storage_path: path, created_at: new Date(2e12).toISOString(), meta: { anime: true } });
};

beforeEach(() => Object.assign(h, { tables: { film_projects: [], film_assets: [], film_jobs: [] }, sent: [], asked: 0, background: [], files: new Map(), gone: "" }));

describe("the ready shots", () => {
  it("each is a whole project the studio reads back as it is, and sends on the prompt it came with", () => {
    for (const id of READY_IDS) {
      const s = readyState(id);
      expect(readAnimeState(JSON.parse(JSON.stringify({ anime: s }))), id).toEqual(s);
      const [scene] = s.scenes;
      const shot = readyShot(id);
      expect(ANIME_STYLE_IDS as readonly string[], id).toContain(shot.style);
      expect(scene.builder.style, id).toBe(shot.style);
      expect(scene.refs, id).toEqual(shot.elements.map((e) => e.id));
      expect(scene.refs.length, id).toBeLessThanOrEqual(refsFor(scene.model));
      expect([scene.prompt, promptFate(scene)], id).toEqual([shot.prompt, "send"]);
      expect(shot.prompt.length, id).toBeLessThanOrEqual(PROMPT_LIMIT["kling-4.5"]);
      expect(scene.seconds, id).toBeLessThanOrEqual(VIDEO_MODELS["kling-4.5"].maxSeconds);
      expect(s.elements[0], id).toMatchObject({ id: s.ready!.hero, kind: "character" });
      expect(s.elements[0].controls?.outfit?.length, id).toBeGreaterThan(40);
      for (const p of scene.pastPrompts ?? []) expect(p.text.length, id).toBeLessThanOrEqual(PROMPT_LIMIT[p.model!]);
      expect(existsSync(`public${readyPoster(id)}`), id).toBe(true);
    }
    expect(ANIME_MODELS).toContain("magi-2.5");
    expect(isReadyId("toString")).toBe(false);
  });

  it("every shot of «ملف التعليم» opens its project", () => {
    const opens = creativeMethod("anime-top5")!.steps.flatMap((s) => (s.open ? [s.open.href] : []));
    expect(opens.sort()).toEqual(READY_IDS.map(readyPath).sort());
  });

  it("tells another hero by his picture: nothing of the first one's face, hair or age is left", () => {
    const first = { look: /white hair|about 17|\bboy\b/i, basket: /half-lidded|about 18|black hair|youth/i, box: /late 50s|grey hair|grey stubble|old champion/i, cut: /grey hair|grey strands|pale steel|\bold\b/i, giant: /brown hair|small blacksmith|\bboy\b/i } as const;
    for (const id of READY_IDS) {
      const { prompt } = readyShot(id);
      const own = ownHeroPrompt(id, prompt);
      if (!(id in first)) expect(own, id).toBeNull();
      else {
        const gone = first[id as keyof typeof first];
        expect(prompt, id).toMatch(gone);
        expect(own, id).not.toMatch(gone);
        expect(own, id).toMatch(/exactly as in panel 1/i);
        expect(own!.length, id).toBeLessThanOrEqual(PROMPT_LIMIT["kling-4.5"]);
      }
      expect(ownHeroPrompt(id, `${prompt} `), id).toBeNull();
    }
    const { magi } = readyShot("box") as { magi: string };
    expect(ownHeroPrompt("box", magi)).not.toMatch(/late 50s|grey hair|old champion/i);
  });
});

describe("«افتح المشروع جاهز»", () => {
  it("opens the shot as the person's project, with its pictures in his own folder", async () => {
    const { id } = await openReadyProject(user, "giant");
    expect(h.tables.film_projects).toMatchObject([{ id, user_id: "u1", title: readyShot("giant").title, kind: "film", workflow_version: 2 }]);
    const pics = h.tables.film_assets;
    expect(pics.map((a) => a.ref_key)).toEqual(readyShot("giant").elements.map((e) => e.id));
    for (const a of pics) {
      expect(a).toMatchObject({ project_id: id, kind: "image", status: "generated", mime: "image/webp", meta: { anime: true, ready: true } });
      expect(String(a.storage_path).startsWith(`u1/${id}/anime/`)).toBe(true);
      expect(h.files.get(String(a.storage_path))!.length).toBe(a.bytes);
    }
  });

  it("makes nothing when a picture cannot be had, or the shot is not one of them", async () => {
    h.gone = "look/CHR-02";
    await expect(openReadyProject(user, "look")).rejects.toThrow("جرّب مرة ثانية");
    await expect(openReadyProject(user, "nope")).rejects.toThrow("ما انلقى");
    expect([h.tables.film_projects.length, h.tables.film_assets.length]).toEqual([0, 0]);
  });

  it("is made as it is: the shot's own prompt goes, on its own pictures, and no one writes it again", async () => {
    await openReadyProject(user, "look");
    await act({ action: "scene_generate", id: "EP1-S1", resolution: "480p" });
    expect(sent()).toContain(readyShot("look").prompt);
    expect(h.tables.film_assets.find((a) => String(a.ref_key).startsWith("PANELS-"))?.meta).toMatchObject({ panels: ["CHR-01", "CHR-02", "LOC-01"] });
    expect([h.asked, box().pastPrompts]).toEqual([0, undefined]);
  });

  it("with the person's picture in the hero's place: told by it, and the first words stay beside the box", async () => {
    await openReadyProject(user, "look");
    await drawHero();
    await act({ action: "scene_generate", id: "EP1-S1", resolution: "480p" });
    expect(sent()).toContain("face, hair, age and build exactly as in panel 1");
    expect(sent()).not.toMatch(/white hair|about 17/);
    expect(box().pastPrompts).toEqual([{ text: readyShot("look").prompt, model: "kling-4.5" }]);
    expect(h.asked).toBe(0);
    // (made again: the same words, kept once)
    await act({ action: "scene_generate", id: "EP1-S1", resolution: "480p" });
    expect(box().pastPrompts).toHaveLength(1);
  });

  it("the same from «المخرج الذكي», and never over the person's own words", async () => {
    await openReadyProject(user, "giant");
    await drawHero();
    await act({ action: "director_run", episode: "EP1" });
    expect(sent()).toContain("a lone blacksmith");
    await act({ action: "scene_save", scene: { ...box(), prompt: "mine, wild brown hair tied back" } });
    await act({ action: "scene_generate", id: "EP1-S1", resolution: "480p" });
    expect(sent()).toContain("mine, wild brown hair tied back");
  });
});
