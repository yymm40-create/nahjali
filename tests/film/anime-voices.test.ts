import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyAnimeState, normalizeScene } from "@config/film-anime-studio";
import { ADMIN_EMAILS } from "@config/site";
import type { FilmProject } from "@/lib/film/types";

// «ستوديو الأنمي» · «🎚️ الصوت»: its scenes' lines are spoken and corrected with the film maker's own voices code. The real
// code on tables in memory; ElevenLabs, Claude's diction and the wallet are stood in for.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, n: 0, spoken: [] as Row[], held: false }));

vi.mock("@/lib/supabase/admin", async () => ({ createAdminClient: (await import("../helpers/film-db")).filmDb(h) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: () => {} }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ upload: async (path: string) => ({ data: { path } }), createSignedUrls: async (p: string[]) => ({ data: p.map((path) => ({ path, signedUrl: `https://files/${path}` })) }) }) } }));
vi.mock("@/lib/jawad/server/runtime", async (real) => ({ ...(await real<object>()), keyConfigured: () => true }));
vi.mock("@/lib/jawad/server/voices", () => ({ audioDurationMs: () => 1200, resolveVoice: async (_u: string, v: string) => ({ ok: true, provider: "elevenlabs", voiceId: v }) }));
vi.mock("@/lib/jawad/server/providers/elevenlabs", async (real) => ({ ...(await real<object>()), elevenPremadeVoices: async () => [{ voiceId: "ReadyReadyReady1", name: "George", labels: { gender: "male" } }], elevenAccountVoices: async () => [{ voiceId: "KeeperKeeper0001", name: "ناصر الحارس" }, { voiceId: "SheikhSheikh0001", name: "الشيخ" }], elevenSpeech: async (o: Row) => (h.spoken.push(o), Buffer.from("mp3")) }));
vi.mock("@/lib/jawad/server/diction", async (real) => ({ ...(await real<object>()), prepareSpeech: async (text: string) => ({ text, languageCode: "ar", fixes: [], usd: 0 }) }));
vi.mock("@/lib/film/usage", async (real) => ({ ...(await real<object>()), startJob: async () => ({ job: { id: "j1", status: "running" }, created: true }), succeedJob: async () => {}, failJob: async () => {} }));
vi.mock("@/lib/film/access", () => ({ requireFilmApiUser: async () => ({ id: "u1", email: "u1@x.com" }), getOwnedProject: async () => structuredClone(h.tables.film_projects[0]) }));
vi.mock("@/lib/film/journey", () => ({ withProjectClaude: (_p: unknown, _e: unknown, _m: unknown, fn: () => unknown) => fn() }));
vi.mock("@/lib/film/anime-gift", async (real) => ({ ...(await real<object>()), giftHeld: async () => h.held }));

const voices = await import("@/lib/film/voices");
const { POST } = await import("@/app/api/film/projects/[id]/voices/route");
const { animeState } = await import("@/lib/film/anime-studio");

const user = { id: "u1", email: "u1@x.com" };
const scene = (n: number, dialogue: string, prompt = "") => ({ ...normalizeScene({ id: `EP1-SC0${n}`, episode: "EP1", title: `مشهد ${n}`, model: "happy-wan", mode: "text", seconds: 5, dialogue }, emptyAnimeState().builder)!, prompt });
const project = () => structuredClone(h.tables.film_projects[0]) as unknown as FilmProject;
const kept = () => animeState(project());
const post = async (body: Row) => {
  const r = await POST(new Request("http://x/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: "p1" }) } as never);
  return { status: r.status, body: (await r.json()) as Row };
};

beforeEach(() => {
  Object.assign(h, {
    n: 0, spoken: [], held: false,
    tables: {
      film_versions: [],
      film_assets: [],
      film_voice_cast: [{ project_id: "p1", speaker: "محمود", voice: "v:1" }],
      film_projects: [{
        id: "p1", user_id: "u1", title: "العاصفة",
        intake: { anime: {
          ...emptyAnimeState(), extracted: true,
          episodes: [{ id: "EP1", title: "الحلقة ١", groups: [{ id: "EP1-G1", scenes: ["EP1-SC01", "EP1-SC02"], model: "happy-wan", prompt: "0-2s | محمود says \"تعال هنا\"\n5-7s | سعد says \"حاضر يا قائد\"" }] }],
          scenes: [scene(1, "محمود (يصرخ): تعال هنا", "0-2s | محمود says \"تعال هنا\""), scene(2, "سعد: حاضر يا قائد\nمحمود: أسرع")],
        } },
      }],
    },
  });
});

describe("an anime scene's lines and the voices", () => {
  it("are read from the scenes, with their feeling", async () => {
    expect((await voices.voiceLines("p1")).map((l) => [l.key, l.speaker, l.line, l.feeling])).toEqual([
      ["EP1-SC01:0", "محمود", "تعال هنا", "يصرخ"], ["EP1-SC02:0", "سعد", "حاضر يا قائد", undefined], ["EP1-SC02:1", "محمود", "أسرع", undefined],
    ]);
  });

  it("spoken for a mouth that already moves: the feeling and the quick pace go before the words, never inside them", async () => {
    await voices.speakLine(project(), user, "EP1-SC01:0", "key-12345678", "[excited]", "off", undefined, true);
    await voices.speakLine(project(), user, "EP1-SC02:1", "key-22345678", "", "off");
    expect(h.spoken.map((s) => s.text)).toEqual([expect.stringMatching(/^\[.*quick natural delivery\] تعال هنا$/), "أسرع"]);
    expect(h.tables.film_assets.map((r) => [r.ref_key, r.kind, (r.meta as Row).text, (r.meta as Row).fast])).toEqual([["line:EP1-SC01:0", "audio", "تعال هنا", true], ["line:EP1-SC02:1", "audio", "أسرع", undefined]]);
    await expect(voices.speakLine(project(), user, "EP1-SC02:0", "key-32345678")).rejects.toThrow("اختر صوتًا لـ«سعد» أولًا");
  });

  it("«✏️ عدّلها»: the words change in the scene, in its prompt and in its generation's, and nothing else does", async () => {
    expect(await voices.editLine(project(), "EP1-SC01:0", "  تعال   بسرعة ")).toEqual({ key: "EP1-SC01:0", line: "تعال بسرعة", inPrompt: true });
    const [one, two] = kept().scenes;
    expect([one.dialogue, one.prompt, two.dialogue]).toEqual(["محمود (يصرخ): تعال بسرعة", "0-2s | محمود says \"تعال بسرعة\"", "سعد: حاضر يا قائد\nمحمود: أسرع"]);
    expect(kept().episodes[0].groups![0].prompt).toBe("0-2s | محمود says \"تعال بسرعة\"\n5-7s | سعد says \"حاضر يا قائد\"");
    expect(await voices.editLine(project(), "EP1-SC02:1", "أسرع يا سعد")).toMatchObject({ inPrompt: false });
    expect(kept().scenes[1].dialogue).toBe("سعد: حاضر يا قائد\nمحمود: أسرع يا سعد");
    await expect(voices.editLine(project(), "EP1-SC09:0", "شيء")).rejects.toThrow("ما لقينا هذه الجملة");
    await expect(voices.editLine(project(), "EP1-SC01:0", "   ")).rejects.toThrow("اكتب الجملة");
  });

  it("the voices kept in the site's ElevenLabs account are the owner's to see and to pick; nobody else's", async () => {
    const owner = { id: "u1", email: ADMIN_EMAILS[0] };
    h.tables.jawad_voices = [{ id: "7d0f4b1e-0000-4000-8000-000000000001", user_id: "u1", name: "الشيخ", origin: "design", provider: "elevenlabs", provider_voice_id: "SheikhSheikh0001", created_at: "2026-12-01" }];
    // (one of them is already in the owner's library: shown once)
    expect((await voices.castChoices(owner)).map((v) => [v.group, v.name, v.value.slice(0, 2)])).toEqual([["mine", "الشيخ", "v:"], ["mine", "ناصر الحارس", "c:"], ["ready", "George · رجل", "p:"]]);
    expect((await voices.castChoices(user)).map((v) => v.value.slice(0, 2))).toEqual(["v:", "p:"]);

    await expect(voices.setCast(project(), user, "سعد", "c:KeeperKeeper0001")).rejects.toThrow("اختر صوتًا");
    await voices.setCast(project(), owner, "سعد", "c:KeeperKeeper0001");
    await voices.speakLine(project(), owner, "EP1-SC02:0", "key-12345678", "", "off", undefined, true);
    expect(h.spoken.map((s) => [s.voiceId, s.text])).toEqual([["c:KeeperKeeper0001", "[quick natural delivery] حاضر يا قائد"]]);
  });

  it("whatever voice is chosen, the cast table's own check takes its row, and it is read back as chosen", async () => {
    // the check itself, from the file that made the table: an account voice («c:») was refused by it on the live site
    const sql = readFileSync("supabase/migrations/0025_jawad_library.sql", "utf8");
    const check = new RegExp(/film_voice_cast \([\s\S]*?voice ~ '([^']+)'/.exec(sql)![1]);
    const owner = { id: "u1", email: ADMIN_EMAILS[0] };
    h.tables.jawad_voices = [];
    for (const v of ["c:KeeperKeeper0001", "c:BrKeRgI6Ivb2zWjD6qte", "p:ReadyReadyReady1", "v:7d0f4b1e-0000-4000-8000-000000000001"]) {
      await voices.setCast(project(), owner, "سعد", v);
      const row = h.tables.film_voice_cast.find((r) => r.speaker === "سعد")!;
      expect(check.test(String(row.voice)), `${v} → ${row.voice}`).toBe(true);
      expect((await voices.voiceCast("p1"))["سعد"]).toBe(v);
    }
  });

  it("the free film has no voices in it: said with its reason, and nothing is spoken; casting and correcting stay open", async () => {
    h.held = true;
    const r = await post({ action: "speak", key: "EP1-SC01:0", idempotencyKey: "key-12345678" });
    expect([r.status, r.body.gift, h.spoken.length]).toEqual([402, "sound", 0]);
    expect((await post({ action: "edit_line", key: "EP1-SC02:0", text: "حاضر" })).status).toBe(200);
  });
});
