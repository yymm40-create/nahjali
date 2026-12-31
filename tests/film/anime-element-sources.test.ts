import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { elementPrompt, emptyAnimeState, faceKey, lookOf, MAX_PHOTOS, readAnimeState, readElementResearch, type AnimeElement } from "@config/film-anime-studio";

// «ارسمه من صورك أو من بحث» (the owner, 28 December 2026): an element's sheet from the person's own pictures with its
// features kept, from pictures for inspiration, or from what the robot found on the web. The studio runs on tables in
// memory; Claude, the search and the painter are fakes, so nothing is paid.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  n: 0,
  drawn: [] as (Row & { asset: string; then?: () => Promise<void> })[],
  plans: [] as { body: string; people: { id: string }[] }[],
  read: [] as { system: string; turns: { content: { type: string }[] }[] }[],
  photo: {} as Row,
  searched: [] as string[],
  found: "",
  during: undefined as (() => void) | undefined,
}));

vi.mock("@/lib/supabase/admin", () => {
  const from = (table: string) => {
    const rows = () => (h.tables[table] ??= []);
    const tests: ((r: Row) => boolean)[] = [];
    let op = "select";
    let payload: Row = {};
    const run = () => {
      if (op === "insert") {
        const row = { id: `${table}-${++h.n}`, created_at: new Date(Date.now() + h.n).toISOString(), ...structuredClone(payload) };
        rows().push(row);
        return { data: row, error: null };
      }
      const hit = rows().filter((r) => tests.every((t) => t(r)));
      if (op === "update") for (const r of hit) Object.assign(r, structuredClone(payload));
      return { data: structuredClone(hit), count: hit.length, error: null };
    };
    const one = async () => {
      const r = run();
      return { ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data };
    };
    const q: Record<string, unknown> = {
      select: () => q, order: () => q, limit: () => q,
      insert: (v: Row) => ((op = "insert"), (payload = v), q),
      update: (v: Row) => ((op = "update"), (payload = v), q),
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      neq: (k: string, v: unknown) => (tests.push((r) => r[k] !== v), q),
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
      single: one, maybeSingle: one,
      then: (ok: (v: unknown) => unknown) => Promise.resolve(ok(run())),
    };
    return q;
  };
  return { createAdminClient: () => ({ from }) };
});
vi.mock("@/lib/storage", () => ({
  storage: {
    from: () => ({
      createSignedUrls: async (p: string[]) => ({ data: p.map((path) => ({ path, signedUrl: `https://x/${path}` })) }),
      download: async () => ({ data: new Blob([new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#884422" } }).png().toBuffer())]), error: null }),
      upload: async () => ({ error: null }),
    }),
  },
}));
vi.mock("@/lib/jawad/server/runtime", () => ({ JAWAD_BUCKET: "jawad" }));
vi.mock("@/lib/jawad/server/uploads", () => ({ isUuid: () => true }));
vi.mock("@/lib/jawad/server/unlimited", () => ({ passFit: async () => null }));
vi.mock("@/lib/editor/server", () => ({}));
vi.mock("@/lib/editor/first-cut", () => ({ firstCut: () => [] }));
vi.mock("@/lib/film/intake", () => ({ ownUpload: async () => null }));
vi.mock("@/lib/film/skill-picker", () => ({ pickFilmSkills: async () => ({ ids: [], usd: 0, tokens: 0 }), filmSkillsNote: () => "" }));
vi.mock("@/lib/film/usage", () => ({ startJob: async () => ({ job: { id: "job" } }), succeedJob: async () => {}, failJob: async () => {}, payerOf: async () => ({ id: "u1" }) }));
vi.mock("@/lib/film/anime-gift", () => ({ giftCovers: async () => false, giftHeld: async () => null, giftFits: async () => null, trialShown: async () => {}, giftView: async () => null }));
vi.mock("@/lib/film/video-plan", () => ({ planJobs: async () => ({}), planSettled: async () => {}, queuePlan: async () => {}, planVideoOf: async () => null, scenePlansOf: async () => new Map(), planOf: async () => null, makePlan: async (_p: unknown, _u: unknown, source: { body: string }, people: { id: string }[]) => void h.plans.push({ body: source.body, people }) }));
vi.mock("@/lib/film/director", () => ({ VIDEO_OP: "director_video", MAX_VIDEOS_AT_ONCE: 10, klingDraftOpen: () => false }));
vi.mock("@/lib/film/anthropic", () => ({
  callClaudeJson: async (o: (typeof h.read)[number]) => (h.read.push(o), { data: h.photo, usage: {} }),
  callClaudeSearch: async (o: { prompt: string }) => (h.searched.push(o.prompt), h.during?.(), { text: h.found, sources: ["https://museum.example/a"], usd: 0.1 }),
  claudeCost: () => 0.02,
  totalTokens: () => 10,
}));
vi.mock("@/lib/film/sheets", () => ({
  startImage: async (p: { id: string }, _u: unknown, o: Row) => {
    const asset = `img-${++h.n}`;
    (h.tables.film_assets ??= []).push({ id: asset, project_id: p.id, kind: "image", ref_key: o.sheetId, status: "generating", storage_path: null, created_at: new Date(Date.now() + h.n).toISOString(), meta: o.meta });
    h.drawn.push({ ...o, asset });
  },
}));

const studio = await import("@/lib/film/anime-studio");
type Project = Parameters<typeof studio.animeAction>[0];
const user = { id: "u1", email: "u1@x.com" };
const load = () => structuredClone(h.tables.film_projects[0]) as unknown as Project;
const act = (input: Row) => studio.animeAction(load(), user, input as Parameters<typeof studio.animeAction>[2]);
const el = (id = "CHR-01") => readAnimeState(load().intake)!.elements.find((e) => e.id === id)!;
const refs = (i: number) => (h.drawn[i].refs as { id: string }[]).map((r) => r.id);
const photos = (id: string) => h.tables.film_assets.filter((a) => a.kind === "upload" && a.ref_key === id && a.status === "uploaded").map((a) => a.id);
/** The painter finished a picture. */
const finish = async (i: number) => {
  Object.assign(h.tables.film_assets.find((a) => a.id === h.drawn[i].asset)!, { status: "generated", storage_path: `p/${h.drawn[i].asset}.png` });
  await h.drawn[i].then?.();
};
const FACE = { look: "a boy with curly hair", about: "ولد", who: "the boy", gender: "boy", likeness: "He has curly black hair.", outfit: "a blue shirt", lower_body: "grey trousers" };

beforeEach(() => {
  const element = (id: string, kind: AnimeElement["kind"]): AnimeElement => ({ id, kind, name: id, look: "written look", about: "", versions: [{ v: 1, note: "" }] });
  const state = { ...emptyAnimeState(), extracted: true, elements: [element("CHR-01", "character"), element("LOC-01", "location"), element("PRP-01", "prop")] };
  Object.assign(h, {
    tables: {
      film_projects: [{ id: "p1", title: "عمل", owner_id: "u1", created_by: "u1", intake: { anime: state } }],
      jawad_uploads: [{ id: "f1", user_id: "u1", kind: "image", status: "ready", storage_path: "u/f1.png", mime: "image/png", file_name: "a.png" }],
      film_assets: [],
    },
    drawn: [], plans: [], read: [], searched: [], during: undefined, photo: FACE,
    found: "## LOOK\nA merchant in a striped robe.\n## OUTFIT\nstriped robe, white headcloth\n## FACTS\n- لبس مخطط",
  });
});

describe("«📷 صوره»: the sheet from the person's own pictures", () => {
  it("a character: his face in the style from the real photo, then the sheet from that face alone, by itself", async () => {
    await act({ action: "element_photo", id: "CHR-01", fileId: "f1", use: "keep" });
    await act({ action: "element_draw", key: "CHR-01" });
    expect(h.drawn).toHaveLength(1);
    expect(h.drawn[0]).toMatchObject({ sheetId: faceKey("CHR-01"), kind: "portrait" });
    expect(refs(0)).toEqual(photos("CHR-01"));
    expect(h.drawn[0].prompt).toContain("He has curly black hair.");
    expect((await studio.animeView(load())).running).toBe(1);
    // between the face and its sheet the page is still told that something is being made
    const { then } = h.drawn[0];
    h.drawn[0].then = undefined;
    await finish(0);
    const view = await studio.animeView(load());
    expect(view.running).toBe(1);
    expect(view.faces["CHR-01"]).toHaveLength(1);
    expect(view.pictures["CHR-01"]).toBeUndefined();
    await then!();
    expect(h.drawn).toHaveLength(2);
    expect(h.drawn[1]).toMatchObject({ sheetId: "CHR-01", kind: "sheet" });
    expect(refs(1)).toEqual([h.drawn[0].asset]);
    expect(h.drawn[1].prompt).toContain("THE SAME CHARACTER");
    // the pictures are read once, and drawing the sheet again keeps the same face
    await finish(1);
    await act({ action: "element_draw", key: "CHR-01" });
    expect(h.read).toHaveLength(1);
    expect(refs(2)).toEqual([h.drawn[0].asset]);
  });

  it("another picture of him: read again, and a new face; the old one is not used", async () => {
    await act({ action: "element_photo", id: "CHR-01", fileId: "f1", use: "keep" });
    await act({ action: "element_draw", key: "CHR-01" });
    await act({ action: "element_photo", id: "CHR-01", fileId: "f1", use: "keep" });
    await act({ action: "element_draw", key: "CHR-01" });
    expect(h.read).toHaveLength(2);
    expect(h.drawn[1]).toMatchObject({ sheetId: faceKey("CHR-01") });
    // the first face comes in late: no sheet is drawn from it
    await finish(0);
    expect(h.drawn).toHaveLength(2);
    await finish(1);
    expect(refs(2)).toEqual([h.drawn[1].asset]);
  });

  it("«مثل الصورة بالضبط»: one picture, straight from the photo, without the work's style", async () => {
    await act({ action: "element_photo", id: "CHR-01", fileId: "f1", use: "keep" });
    await act({ action: "element_photo_look", id: "CHR-01", same: true });
    await act({ action: "element_draw", key: "CHR-01" });
    expect(h.drawn).toHaveLength(1);
    expect(h.drawn[0]).toMatchObject({ sheetId: "CHR-01", kind: "sheet" });
    expect(h.drawn[0].prompt).not.toContain("STYLE (follow exactly)");
    expect(h.drawn[0].prompt).toContain("Keep it EXACTLY as it is");
  });

  it("a place and an object: redrawn in the style in one step, with the layout and the shape kept", async () => {
    h.photo = { look: "a mud-brick market", about: "سوق" };
    for (const id of ["LOC-01", "PRP-01"]) {
      await act({ action: "element_photo", id, fileId: "f1", use: "keep" });
      await act({ action: "element_draw", key: id });
    }
    expect(h.drawn.map((d) => d.sheetId)).toEqual(["LOC-01", "PRP-01"]);
    expect(refs(0)).toEqual(photos("LOC-01"));
    expect(h.drawn[0].prompt).toContain("Redraw THIS SAME place");
    expect(h.drawn[1].prompt).toContain("Redraw THIS SAME object");
  });

  it("a figure whose face is light never gets a face from a picture", async () => {
    const row = h.tables.film_projects[0] as { intake: { anime: { elements: AnimeElement[] } } };
    row.intake.anime.elements[0].faceLight = true;
    await act({ action: "element_photo", id: "CHR-01", fileId: "f1", use: "keep" });
    await act({ action: "element_draw", key: "CHR-01" });
    expect(h.drawn).toHaveLength(1);
    expect(h.drawn[0].sheetId).toBe("CHR-01");
    expect(h.drawn[0].prompt).toContain("Never copy a face");
    await expect(act({ action: "element_face", id: "CHR-01" })).rejects.toThrow();
  });

  it("takes four of each kind, and with the last one gone the written look stands again", async () => {
    for (let i = 0; i < MAX_PHOTOS; i++) await act({ action: "element_photo", id: "CHR-01", fileId: "f1", use: "keep" });
    await expect(act({ action: "element_photo", id: "CHR-01", fileId: "f1", use: "keep" })).rejects.toThrow("4");
    await act({ action: "element_draw", key: "CHR-01" });
    expect(lookOf(el())).toBe("a boy with curly hair");
    for (const photoId of photos("CHR-01")) await act({ action: "element_photo_remove", photoId });
    expect(lookOf(el())).toBe("written look");
  });
});

describe("«👥 مجموعة أشخاص»: different people in one picture", () => {
  const add = async (people: unknown, extra: Row = {}) => {
    await act({ action: "element_add", kind: "character", name: "زوار", people, ...extra });
    return "CHR-02";
  };

  it("is drawn as so many different people, from its name alone, not as one character's sheet", async () => {
    const id = await add(12);
    expect(el(id).people).toBe(12);
    await act({ action: "element_draw", key: id });
    expect(h.drawn).toHaveLength(1);
    expect(h.drawn[0]).toMatchObject({ sheetId: id, kind: "sheet" });
    const prompt = String(h.drawn[0].prompt);
    expect(prompt).toContain("A GROUP OF 12 DIFFERENT PEOPLE: «زوار»");
    expect(prompt).toContain("EXACTLY 12 DIFFERENT people");
    expect(prompt).toContain("NO TWO LOOK ALIKE");
    expect(prompt).not.toContain("turnaround — front view");
    expect(prompt).not.toContain("eye strip of");
  });

  it("holds 2 to 15 people, only on a character, and goes back to one", async () => {
    const id = await add(40);
    expect(el(id).people).toBe(15);
    await act({ action: "element_save", id, people: 8 });
    expect(el(id).people).toBe(8);
    await act({ action: "element_save", id, name: "ضيوف" });
    expect(el(id).people).toBe(8);
    await act({ action: "element_save", id, people: 1 });
    expect(el(id).people).toBeUndefined();
    await act({ action: "element_save", id: "LOC-01", people: 8 });
    expect(el("LOC-01").people).toBeUndefined();
    // a single character still needs a description
    await expect(act({ action: "element_draw", key: id })).rejects.toThrow("اكتب وصف");
  });

  it("the person's pictures are people who stand among the others: one step, no face drawn first", async () => {
    const id = await add(10);
    h.photo = { look: "pilgrims of many lands", about: "زوار" };
    await act({ action: "element_photo", id, fileId: "f1", use: "keep" });
    await act({ action: "element_draw", key: id });
    expect(h.drawn).toHaveLength(1);
    expect(h.drawn[0].sheetId).toBe(id);
    expect(refs(0)).toEqual(photos(id));
    expect(h.drawn[0].prompt).toContain("PEOPLE WHO ARE IN THE GROUP: Picture 1");
    await expect(act({ action: "element_face", id })).rejects.toThrow();
  });

  it("«وجوههم نور»: every face is light, with the light's own reference picture", async () => {
    const id = await add(5);
    await act({ action: "element_save", id, faceLight: true });
    await act({ action: "element_draw", key: id });
    expect(h.drawn[0].prompt).toContain("Every FACE is only a soft white glowing light");
    expect(h.drawn[0].prompt).toContain("Draw EVERY face EXACTLY");
    expect(h.drawn[0].prompt).not.toContain("Every face is different");
    expect(h.drawn[0].siteRefs).toHaveLength(1);
  });

  it("the director is told it is a group of extras, and the plan never makes them a lettered character", async () => {
    const id = await add(12);
    const row = h.tables.film_projects[0] as { intake: { anime: { episodes: unknown[]; scenes: { id: string; elements: string[] }[] } } };
    row.intake.anime.episodes = [{ id: "EP1", title: "الأولى" }];
    await act({ action: "scene_add", episode: "EP1", title: "الصحن" });
    const [scene] = row.intake.anime.scenes;
    scene.elements = ["CHR-01", id];
    h.photo = { prompt: "a courtyard full of pilgrims" };
    await act({ action: "scene_write", id: scene.id });
    expect(h.plans).toHaveLength(1);
    expect(h.plans[0].people.map((p) => p.id)).toEqual(["CHR-01"]);
    expect(h.plans[0].body).toContain("«زوار»: 12 people");
    const brief = JSON.stringify(h.read.at(-1));
    expect(brief).toContain("GROUP OF 12");
    expect(brief).toContain("nobody appears twice");
  });

  it("«مثل الصورة بالضبط»: the people of the picture as they are, with no other number asked for", async () => {
    const id = await add(10);
    await act({ action: "element_photo", id, fileId: "f1", use: "keep" });
    await act({ action: "element_photo_look", id, same: true });
    await act({ action: "element_draw", key: id });
    expect(h.drawn[0].prompt).toContain("every person of the attached picture, each once");
    expect(h.drawn[0].prompt).not.toContain("10 DIFFERENT");
    expect(h.drawn[0].prompt).toContain("in the picture's own art style");
  });
});

describe("«💡 صور إلهام»", () => {
  it("ride with the drawing for ideas only, after the pictures of the element itself", async () => {
    h.photo = { look: "an idea of a market", about: "سوق" };
    await act({ action: "element_photo", id: "LOC-01", fileId: "f1", use: "idea" });
    await act({ action: "element_photo", id: "LOC-01", fileId: "f1", use: "keep" });
    const [idea, keep] = photos("LOC-01");
    await act({ action: "element_draw", key: "LOC-01" });
    expect(refs(0)).toEqual([keep, idea]);
    expect(h.drawn[0].prompt).toContain("INSPIRATION ONLY: Picture 2");
  });

  it("alone, a character is drawn at once: no face is copied from them", async () => {
    await act({ action: "element_photo", id: "CHR-01", fileId: "f1", use: "idea" });
    await act({ action: "element_draw", key: "CHR-01" });
    expect(h.drawn.map((d) => d.sheetId)).toEqual(["CHR-01"]);
    expect(h.drawn[0].prompt).toContain("never copy a picture, a real person's face");
  });
});

describe("«🔎 ابحث لي»", () => {
  it("writes the look from what it found, shows the facts and sources, draws nothing, and goes back", async () => {
    await act({ action: "element_research", id: "CHR-01", topic: "لبس تجار الأحساء" });
    expect(h.searched[0]).toContain("لبس تجار الأحساء");
    expect(el().look).toBe("A merchant in a striped robe.");
    expect(el().research).toMatchObject({ topic: "لبس تجار الأحساء", facts: "- لبس مخطط", sources: ["https://museum.example/a"] });
    expect(h.drawn).toHaveLength(0);
    await act({ action: "element_research_undo", id: "CHR-01" });
    expect(el().look).toBe("written look");
    expect(el().research).toBeUndefined();
  });

  it("keeps what was changed elsewhere in the work while it searched", async () => {
    h.during = () => {
      const row = h.tables.film_projects[0] as { intake: { anime: { elements: AnimeElement[] } } };
      row.intake.anime.elements[1].look = "changed meanwhile";
    };
    await act({ action: "element_research", id: "CHR-01", topic: "لبس التجار" });
    expect(el().look).toBe("A merchant in a striped robe.");
    expect(el("LOC-01").look).toBe("changed meanwhile");
  });

  it("dresses a character who has his own face, and leaves his features", async () => {
    await act({ action: "element_photo", id: "CHR-01", fileId: "f1", use: "keep" });
    await act({ action: "element_draw", key: "CHR-01" });
    await act({ action: "element_research", id: "CHR-01", topic: "لبس التجار" });
    expect(el().controls?.outfit).toBe("striped robe, white headcloth");
    expect(el().seen?.likeness).toBe("He has curly black hair.");
  });

  it("needs a topic, and changes nothing when nothing clear was found", async () => {
    await expect(act({ action: "element_research", id: "CHR-01", topic: " " })).rejects.toThrow();
    h.found = "لا شي";
    await expect(act({ action: "element_research", id: "CHR-01", topic: "شي" })).rejects.toThrow();
    expect(el().look).toBe("written look");
  });

  it("reads the headings, and keeps them out of each other", () => {
    expect(readElementResearch("## LOOK\nA\nB\n\n## FACTS\n- س")).toEqual({ look: "A B", outfit: "", facts: "- س" });
    expect(readElementResearch("nothing")).toBeNull();
  });
});

describe("«كتاب القصص السينمائي»: its ready master goes with the drawing", () => {
  const BOARD = "/film/storybook-cinema-master.png";
  const pickStyle = (style: string) => {
    (h.tables.film_projects[0] as { intake: { anime: { builder: { style: string } } } }).intake.anime.builder.style = style;
  };
  const site = (i: number) => h.drawn[i].siteRefs as string[] | undefined;

  it("a base sheet is drawn from the board, named by its place, with no cel line asked for; another style is as before", async () => {
    pickStyle("storybook-cinema");
    await act({ action: "element_draw", key: "CHR-01" });
    expect(site(0)).toEqual([BOARD]);
    expect(h.drawn[0].prompt).toContain("STYLE BOARD: Picture 1 (attached)");
    expect(h.drawn[0].prompt).not.toContain("clean line art and flat cel shading");
    pickStyle("nahj-ali");
    await act({ action: "element_draw", key: "PRP-01" });
    expect(site(1)).toEqual([]);
    expect(h.drawn[1].prompt).not.toContain("STYLE BOARD");
  });

  it("comes after the person's pictures, for the face and for the sheet from it", async () => {
    pickStyle("storybook-cinema");
    await act({ action: "element_photo", id: "CHR-01", fileId: "f1", use: "keep" });
    await act({ action: "element_draw", key: "CHR-01" });
    expect(h.drawn[0].sheetId).toBe(faceKey("CHR-01"));
    expect(site(0)).toEqual([BOARD]);
    expect(h.drawn[0].prompt).toContain("STYLE BOARD: Picture 2 (attached)");
    await finish(0);
    expect(h.drawn[1].sheetId).toBe("CHR-01");
    expect(site(1)).toEqual([BOARD]);
    expect(h.drawn[1].prompt).toContain("STYLE BOARD: Picture 2 (attached)");
  });

  it("stays out of «مثل الصورة بالضبط» and of a version, and before the face light", async () => {
    pickStyle("storybook-cinema");
    await act({ action: "element_photo", id: "PRP-01", fileId: "f1", use: "keep" });
    await act({ action: "element_photo_look", id: "PRP-01", same: true });
    await act({ action: "element_draw", key: "PRP-01" });
    expect(site(0)).toEqual([]);
    const c = (h.tables.film_projects[0] as { intake: { anime: { elements: AnimeElement[] } } }).intake.anime.elements[0];
    c.faceLight = true;
    await act({ action: "element_draw", key: "CHR-01" });
    expect(site(1)).toEqual([BOARD, "/film/masoom-light.jpg"]);
    await finish(1);
    c.versions.push({ v: 2, note: "wet cloak" });
    await act({ action: "element_draw", key: "CHR-01-V2" });
    expect(site(2)).toEqual(["/film/masoom-light.jpg"]);
    expect(h.drawn[2].prompt).not.toContain("STYLE BOARD");
  });
});

describe("«البلوكبستر»: photographed, not drawn", () => {
  const DRAWN = /line art|cel shading|no photographic texture|Redraw|redrawn|Only the drawing changes/i;
  const pickStyle = (style: string) => {
    (h.tables.film_projects[0] as { intake: { anime: { builder: { style: string } } } }).intake.anime.builder.style = style;
  };

  it("a character's sheet is made straight from his photo, in one picture, with nothing asked to be drawn", async () => {
    pickStyle("blockbuster");
    await act({ action: "element_photo", id: "CHR-01", fileId: "f1", use: "keep" });
    await act({ action: "element_draw", key: "CHR-01" });
    expect(h.drawn).toHaveLength(1);
    expect(h.drawn[0]).toMatchObject({ sheetId: "CHR-01", kind: "sheet" });
    expect(refs(0)).toEqual(photos("CHR-01"));
    expect(h.drawn[0].prompt).toContain("Photograph THIS SAME character again");
    expect(h.drawn[0].prompt).toContain("real human photographed");
    expect(h.drawn[0].prompt).not.toMatch(DRAWN);
    expect((await studio.animeView(load())).real).toBe(true);
  });

  it("the director is told the scene is filmed, above his animation rules; an anime scene is as it was", async () => {
    const brief = async (style: string) => {
      const st = (h.tables.film_projects[0] as { intake: { anime: ReturnType<typeof emptyAnimeState> } }).intake.anime;
      st.builder.style = style;
      st.episodes = [{ id: "EP1", title: "ح" }];
      st.scenes = [];
      await act({ action: "scene_add", episode: "EP1", title: "الشارع" });
      h.photo = { prompt: "SHOTS" };
      h.read.length = 0;
      await act({ action: "scene_write", id: readAnimeState(load().intake)!.scenes[0].id });
      return JSON.stringify(h.read.at(-1)!.turns);
    };
    const real = await brief("blockbuster");
    expect(real).toContain("LIVE ACTION — this work's style is REAL");
    expect(real).toContain("MOTION: live action at 24 frames");
    expect(real).not.toContain("DRAWINGS:");
    const anime = await brief("seinen");
    expect(anime).toContain("DRAWINGS:");
    expect(anime).not.toContain("LIVE ACTION");
  });

  it("a place, a prop and a group are real too; an anime style is as it was", () => {
    const style = { styleText: "Modern blockbuster cinema.", real: true };
    expect(elementPrompt({ kind: "location", look: "a street", ...style })).toContain("A real photograph");
    expect(elementPrompt({ kind: "prop", look: "a burger", ...style })).toContain("A real photograph");
    const group = elementPrompt({ kind: "character", look: "men in the street", people: 12, pictures: { keep: 1, as: "style", ideas: 0 }, ...style });
    expect(group).toContain("EXACTLY 12 DIFFERENT people");
    expect(group).toContain("real human photographed");
    expect(group).not.toMatch(DRAWN);
    expect(elementPrompt({ kind: "character", look: "a boy", styleText: "2D anime" })).toContain("clean line art and flat cel shading");
  });
});

describe("what is saved", () => {
  it("an element keeps its pictures' reading and its search when it is read back; without them it is as before", () => {
    const read = (e: Row) => readAnimeState({ anime: { ...emptyAnimeState(), elements: [e] } })!.elements[0];
    const e = { id: "CHR-01", kind: "character", name: "س", look: "l", about: "", versions: [], photoLook: "same", seen: { sig: "x", look: "seen", likeness: "f", gender: "man" }, research: { topic: "t", facts: "f", sources: ["https://a"], was: { look: "l", outfit: "" } } };
    expect(read(e)).toMatchObject({ photoLook: "same", seen: e.seen, research: e.research });
    const plain = read({ id: "CHR-01", kind: "character", name: "س", look: "l", about: "", versions: [] });
    expect(["photoLook", "seen", "research"].some((k) => k in plain)).toBe(false);
    expect(elementPrompt({ kind: "prop", look: "a cup", styleText: "ANIME" })).toContain("STYLE (follow exactly): ANIME");
  });
});
