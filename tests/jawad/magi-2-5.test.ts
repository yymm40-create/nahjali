import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generatorById } from "@config/jawad/generators";
import { MAGI_EDIT_ID, MAGI_ID, magiEditSec } from "@config/jawad/magi-2-5";
import { firstBody, magiAsk, magiEditAsk, secondBody } from "@/lib/jawad/server/magi";
import { accountRefusal, sandCancel, sandPartner, sandReady, sandSubmit, sandTask } from "@/lib/jawad/server/providers/sand";
import { ProviderError } from "@/lib/jawad/server/providers/common";
import { REALFACE_KEYS } from "@/lib/jawad/server/providers/realface";
import { REALFACE_OFF } from "@config/jawad/realface";
import { faultProvider } from "@/lib/platform-fault-alert";
import { isPlatformFault } from "@/lib/platform-fault";

const img = (role = "reference") => ({ kind: "image", role });
const settings = { ratio: "9:16", duration: 8, audio: true };
const text = magiAsk({ settings, prompt: "a cat", refs: [], urls: [] });

describe("what each partner is sent", () => {
  it("from text", () => {
    expect(firstBody(text)).toEqual({ endpoint: "sand/magi-2.5/text-to-video", input: { prompt: "a cat", resolution: "1080p", generate_audio: true, duration: 8, aspect_ratio: "9:16" } });
    expect(secondBody(text)).toEqual({ endpoint: "sand-ai/magi-2.5/text-to-video", input: { prompt: "a cat", generate_audio: true, duration: 8, aspect_ratio: "9:16" } });
  });
  it("first and last frame: the shape follows the picture", () => {
    const a = magiAsk({ settings: { ...settings, ratio: "auto" }, prompt: "x", refs: [img("first_frame"), img("last_frame")], urls: ["u1", "u2"] });
    expect(firstBody(a)).toEqual({ endpoint: "sand/magi-2.5/image-to-video", input: { prompt: "x", resolution: "1080p", generate_audio: true, duration: 8, aspect_ratio: "adaptive", image_url: "u1", end_image_url: "u2" } });
    expect(secondBody(a)).toEqual({ endpoint: "sand-ai/magi-2.5/image-to-video", input: { prompt: "x", generate_audio: true, duration: 8, image: "u1", last_image: "u2" } });
  });
  it("references keep their kinds and order", () => {
    const a = magiAsk({ settings, prompt: "x", refs: [img(), { kind: "audio", role: "reference" }, { kind: "video", role: "reference" }, img()], urls: ["i1", "a1", "v1", "i2"] });
    expect(firstBody(a).input).toMatchObject({ image_urls: ["i1", "i2"], video_urls: ["v1"], audio_urls: ["a1"] });
    expect(secondBody(a)!.input).toMatchObject({ reference_images: ["i1", "i2"], reference_videos: ["v1"], reference_audios: ["a1"] });
  });
  it("an edit: no seconds or shape; sounds go to the first partner only", () => {
    const refs = [{ kind: "video", role: "reference" }, img()];
    const a = magiEditAsk({ settings: { task: "edit", audio: false }, prompt: "night", refs, urls: ["v", "i"] });
    expect(firstBody(a)).toEqual({ endpoint: "sand/magi-2.5/video-edit", input: { prompt: "night", resolution: "1080p", generate_audio: false, video_urls: ["v"], image_urls: ["i"] } });
    expect(secondBody(a)).toEqual({ endpoint: "sand-ai/magi-2.5/video-edit", input: { prompt: "night", generate_audio: false, video: "v", reference_images: ["i"] } });
    const withSound = magiEditAsk({ settings: {}, prompt: "x", refs: [...refs, { kind: "audio", role: "reference" }], urls: ["v", "i", "a"] });
    expect(firstBody(withSound).input.audio_urls).toEqual(["a"]);
    expect(secondBody(withSound)).toBeNull();
  });
  it("a continuation: references go to the first partner only", () => {
    const s = { task: "extend", direction: "backward", duration: 6, audio: true };
    const a = magiEditAsk({ settings: s, prompt: "x", refs: [{ kind: "video", role: "reference" }], urls: ["v"] });
    expect(firstBody(a)).toEqual({ endpoint: "sand/magi-2.5/video-extension", input: { prompt: "x", resolution: "1080p", generate_audio: true, video_urls: ["v"], extension_mode: "backward", duration: 6 } });
    expect(secondBody(a)).toEqual({ endpoint: "sand-ai/magi-2.5/video-extend", input: { prompt: "x", generate_audio: true, video: "v", direction: "backward", duration: 6 } });
    expect(secondBody(magiEditAsk({ settings: s, prompt: "x", refs: [{ kind: "video", role: "reference" }, img()], urls: ["v", "i"] }))).toBeNull();
  });
  it("no words, or too many, is refused before anything is sent", () => {
    expect(() => magiAsk({ settings, prompt: " ", refs: [], urls: [] })).toThrow(ProviderError);
    expect(() => magiAsk({ settings, prompt: "a".repeat(15_001), refs: [], urls: [] })).toThrow(ProviderError);
  });
});

describe("the two partners", () => {
  const ALL = [...REALFACE_KEYS, "WAVESPEED_API_KEY", "jawad_ai"];
  let calls: { url: string; init: RequestInit }[];
  const answer = (...list: (Error | [number, unknown])[]) =>
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      const a = list[calls.length - 1];
      if (!a) throw new Error("no more answers in the test");
      if (a instanceof Error) throw a;
      return new Response(JSON.stringify(a[1]), { status: a[0] });
    }));
  const to = (i: number) => new URL(calls[i].url).host;
  const failure = async () => (await sandSubmit(text, "job-1").catch((e) => e)) as ProviderError;

  beforeEach(() => {
    calls = [];
    ALL.forEach((k) => vi.stubEnv(k, ""));
    vi.stubEnv(REALFACE_KEYS[0], "id:test");
    vi.stubEnv("jawad_ai", "ws-test");
    // the owner's alert has nowhere to go
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("the first is asked first, once, with the job's own idempotency key", async () => {
    answer([200, { request_id: "r1", status: "queued" }]);
    expect(await sandSubmit(text, "job-1")).toEqual({ id: "p1:r1", partner: "p1" });
    expect(calls).toHaveLength(1);
    expect(calls[0].init.headers).toMatchObject({ Authorization: "Key id:test", "Idempotency-Key": "job-1" });
  });
  it.each([
    [403, { detail: "Insufficient balance" }],
    [402, { detail: "Not enough credits" }],
    [401, { detail: "Invalid credentials" }],
    [400, { detail: "insufficient_credits" }],
  ])("the first's account refused (%s): it goes to the second", async (status, body) => {
    answer([status, body], [200, { code: 200, data: { id: "w1" } }]);
    expect(await sandSubmit(text, "job-1")).toEqual({ id: "p2:w1", partner: "p2" });
    expect([to(0), to(1)]).toEqual(["api.higgsfield.ai", "api.wavespeed.ai"]);
    expect(calls[1].init.headers).toMatchObject({ Authorization: "Bearer ws-test" });
  });
  it("without the first's key it goes straight to the second; either name of its key works", async () => {
    vi.stubEnv(REALFACE_KEYS[0], "");
    vi.stubEnv("jawad_ai", "");
    vi.stubEnv("WAVESPEED_API_KEY", "ws-doc");
    answer([200, { data: { id: "w2" } }]);
    expect((await sandSubmit(text, "j")).partner).toBe("p2");
    expect(calls[0].init.headers).toMatchObject({ Authorization: "Bearer ws-doc" });
  });
  it.each([
    [400, "bad duration"],
    [403, "content policy: prompt rejected by moderation"],
    [404, "model not found"],
    [422, "validation"],
    [429, "queue full"],
    [503, "model disabled"],
  ])("any other refusal (%s %s) stays with the first", async (status, detail) => {
    answer([status, { detail }], [200, { data: { id: "never" } }]);
    expect(await failure()).toMatchObject({ outcome: "rejected" });
    expect(calls).toHaveLength(1);
  });
  it.each([["no answer", new Error("timeout")], ["a 500", [500, {}]], ["a 504", [504, {}]], ["a 200 without an id", [200, {}]]] as [string, Error | [number, unknown]][])(
    "%s may have been taken: unknown, and never sent again",
    async (_n, a) => {
      answer(a, [200, { data: { id: "never" } }]);
      expect(await failure()).toMatchObject({ outcome: "unknown" });
      expect(calls).toHaveLength(1);
    },
  );
  it("what the second cannot take is not sent there with a part missing", async () => {
    answer([403, { detail: "Insufficient balance" }], [200, { data: { id: "never" } }]);
    const ask = magiEditAsk({ settings: {}, prompt: "x", refs: [{ kind: "video", role: "reference" }, { kind: "audio", role: "reference" }], urls: ["v", "a"] });
    await expect(sandSubmit(ask, "j")).rejects.toMatchObject({ outcome: "rejected" });
    expect(calls).toHaveLength(1);
  });
  it("both out of balance: the platform's own fault, and no partner named", async () => {
    answer([403, { detail: "Insufficient balance at Higgsfield, see https://open.higgsfield.ai/billing" }], [400, { code: 1407, message: "WaveSpeedAI: insufficient_credits" }]);
    const e = await failure();
    expect(isPlatformFault(e.detail)).toBe(true);
    expect(faultProvider(e.detail).id).toBe("wavespeed");
    expect(e.detail + e.userMessage).not.toMatch(/higgs|wave ?speed/i);
  });
  it("the first alone out of balance names it to the owner", () => {
    const d = "magi p1 submit 403 insufficient balance or key refused: {}";
    expect(isPlatformFault(d)).toBe(true);
    expect(faultProvider(d).id).toBe("higgsfield");
  });
  it("with no key at all nothing is sent", async () => {
    ALL.forEach((k) => vi.stubEnv(k, ""));
    answer();
    expect(sandReady()).toBe(false);
    expect(await failure()).toMatchObject({ outcome: "rejected" });
    expect(calls).toHaveLength(0);
  });
  it("account refusals, told from content ones", () => {
    expect(accountRefusal(403, "Insufficient balance")).toBe(true);
    expect(accountRefusal(403, "nsfw content")).toBe(false);
    expect(accountRefusal(400, "invalid aspect_ratio")).toBe(false);
  });

  it("each request is followed at the partner that took it", async () => {
    answer([200, { status: "completed", video: { url: "https://x/1.mp4" } }], [200, { data: { status: "processing" } }], [200, { data: { status: "completed", outputs: ["https://x/2.mp4"] } }], [200, { data: { status: "failed", error: "WaveSpeed: content moderation" } }]);
    expect(await sandTask("p1:r1")).toMatchObject({ status: "succeeded", videoUrl: "https://x/1.mp4" });
    expect(calls[0].url).toBe("https://api.higgsfield.ai/requests/r1/status");
    expect((await sandTask("p2:w1")).status).toBe("running");
    expect(calls[1].url).toBe("https://api.wavespeed.ai/api/v3/predictions/w1/result");
    expect(await sandTask("p2:w1")).toMatchObject({ status: "succeeded", videoUrl: "https://x/2.mp4" });
    const failed = await sandTask("p2:w1");
    expect(failed).toMatchObject({ status: "failed", moderated: true });
    expect(failed.error).not.toMatch(/wavespeed/i);
  });
  it("a status that cannot be read throws: it is never a failed video", async () => {
    answer([502, {}]);
    await expect(sandTask("p2:w1")).rejects.toThrow();
  });
  it("only the first has a way to take a request back", async () => {
    answer();
    expect(await sandCancel("p2:w1")).toBe(false);
    expect(calls).toHaveLength(0);
    expect(sandPartner("p1:x")).toBe("p1");
  });
});

describe("the two generators", () => {
  const make = generatorById(MAGI_ID)!;
  const edit = generatorById(MAGI_EDIT_ID)!;
  const table = { "sec:1080p": 100 } as never;
  it("priced on $0.08 a second, references free", () => {
    const d = { settings: { duration: 10 }, refs: [{ kind: "video", role: "reference", durationMs: 20_000 }] } as never;
    expect(make.costUsd(d, make.modes[3])).toBeCloseTo(0.8);
    expect(make.price(d, make.modes[3], table)).toMatchObject({ ok: true });
  });
  it("an edit is paid by its clip (at least 4 s), a continuation by its new part", () => {
    const clip = (ms: number) => [{ kind: "video", role: "reference", durationMs: ms }];
    expect(edit.costUsd({ settings: { task: "edit" }, refs: clip(2500) } as never, edit.modes[0])).toBeCloseTo(0.32);
    expect(edit.costUsd({ settings: { task: "edit" }, refs: clip(12_200) } as never, edit.modes[0])).toBeCloseTo(13 * 0.08);
    expect(edit.costUsd({ settings: { task: "extend", duration: 6 }, refs: clip(20_000) } as never, edit.modes[0])).toBeCloseTo(0.48);
    expect(magiEditSec({ task: "edit" }, clip(2500), "p2")).toBe(3);
  });
  it("its partners are never named where a person can read", () => {
    const seen = [make, edit].map((g) => JSON.stringify({ ...g, sources: null })).join();
    expect(seen).not.toMatch(/higgs|wave ?speed/i);
    for (const f of ["config/jawad/knowledge.ts", "config/jawad/model-pages.ts"]) {
      const t = readFileSync(path.join(process.cwd(), f), "utf8");
      const near = t.slice(t.indexOf("MAGI-2.5"), t.indexOf("MAGI-2.5") + 900);
      expect(near).not.toMatch(/higgs|wave ?speed/i);
    }
  });
  it("«Seedance وجه واقعي» stays off", () => expect(REALFACE_OFF).toBe(true));
});
