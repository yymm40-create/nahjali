// «الجواد في كلاود وشات جي بي تي» · the connector's tools. Server only.
//
// Each tool calls the same route handler the person's page calls (callRoute, inside actAs), so a connector can do only
// what the person may do on the site, at the site's prices, from the person's own wallet. Where a section finishes its
// work in the browser (the designs «حيدرا ماكس» draws in code, the motion and the export of «حيدرة كت», the steps of
// «الطالب الذكي»), the tool says so and gives the link that opens that very conversation or project on the site, where
// the page goes on by itself.

import { unlimitedStatus } from "@/lib/jawad/server/unlimited";
import { createHash, randomBytes } from "node:crypto";
import { coinStr } from "@config/coins";
import { FILM_STYLES } from "@config/film-styles";
import { generatorById } from "@config/jawad/generators";
import { LEVELS } from "@config/jawad/student";
import { PROJECT_KINDS } from "@/lib/editor/model";
import { coinBalance } from "@/lib/coins";
import { loadRuntime } from "@/lib/jawad/server/runtime";
import { createAdminClient } from "@/lib/supabase/admin";
import { outputFile } from "@/lib/jawad/student/actions";
import { uploadFromBuffer, uploadViews, type UploadRow, type UploadView } from "@/lib/jawad/server/uploads";
import { JAWAD_BUCKET } from "@/lib/jawad/server/runtime";
import { storage } from "@/lib/storage";
import { requireEditorProject } from "@/lib/editor/server";
import { appendChat } from "@/lib/editor/chat";
import { saveLabChat } from "@/lib/editor/lab-chats";
import { downloadPublic } from "./fetch-file";
import { freeFor } from "@/lib/jawad/server/access";
import { isAdmin } from "@config/site";
import type { User } from "@supabase/supabase-js";
import { ANIME_TOOLS } from "./anime";
import { callRoute, RouteError } from "./call-route";
import { AT_ONCE, BATCH_MAX, batchId, goOn, notStarted, openBatch, priceAll, readBatch, requireTotal, waitingOf, type Batch } from "./batch";
import { findRecipe, RECIPES, recipeText } from "./recipes";
import { sign } from "./tokens";
import { VIEW_META } from "./view";
import { note, takeVideoFx } from "@/lib/jawad/server/video-effects-state";
import { FX_TEXT } from "@config/jawad/haidara-effects";
import * as studioGenerate from "@/app/api/jawad/generate/route";
import * as studioJobs from "@/app/api/jawad/jobs/route";
import * as studioVoices from "@/app/api/jawad/voices/route";
import * as contentChat from "@/app/api/content/chat/route";
import * as contentChats from "@/app/api/content/chats/route";
import * as contentProduce from "@/app/api/content/produce/route";
import * as contentMedia from "@/app/api/content/generate/route";
import * as designerChat from "@/app/api/designer/chat/route";
import * as designerChats from "@/app/api/designer/chats/route";
import * as studentProjects from "@/app/api/jawad/student/projects/route";
import * as studentProject from "@/app/api/jawad/student/projects/[id]/route";
import * as editorProjects from "@/app/api/jawad/editor/projects/route";
import * as mahdiSheikh from "@/app/api/mahdi/sheikh/route";

export interface ToolCtx {
  user: User;
  origin: string;
  signal?: AbortSignal;
}
type Json = Record<string, unknown>;
export interface ToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: Json;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  /** client-specific hints (ChatGPT: which argument receives a file the person attached) */
  _meta?: Json;
  run: (args: Json, c: ToolCtx) => Promise<Json>;
}

const UUID = /^[0-9a-f-]{36}$/i;
const str = (v: unknown, max = 4000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const sar = (halalas: number | null | undefined) => (halalas == null ? null : coinStr(halalas));
const obj = (properties: Json, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });

// ─────────────────────────────── the wallet ───────────────────────────────

const balance: ToolDef = {
  name: "jawad_balance",
  title: "رصيدي في الجواد",
  description: "Shows the person's JAWAD AI wallet balance (in Saudi riyals) and the link to top it up.",
  inputSchema: obj({}),
  annotations: { readOnlyHint: true },
  run: async (_a, c) => {
    const b = await coinBalance(c.user.id);
    // «لامحدود»: the passes running for the person — their generations are free (the studio and studio_generate decide it)
    const passes = (await unlimitedStatus(c.user.id).catch(() => [])).map((p) => ({ generator_id: p.generatorId, name: p.name, ...(p.quality ? { quality: p.quality } : {}), until: p.until, fast_left: p.fastLeft, unit: p.kind === "video" ? "seconds" : "pictures", note: p.kind === "video" ? `Free at ${p.quality ?? "its quality"}, videos up to 15 s; after the fast balance it is slower.` : "Free; after the fast balance it is slower." }));
    return { balance: sar(b), balance_halalas: b, unlimited: await freeFor(c.user), unlimited_passes: passes, top_up: `${c.origin}/jawad-ai/coins` };
  },
};

// ─────────────────────────────── the person's files ───────────────────────────────
// One store for every section (the studio's references, محمد باقر's and كاظم's attachments, the student's sources,
// حيدرة كت's library): a file is added once and its upload_id is used anywhere.

const fileOut = (u: UploadView) => ({ upload_id: u.id, kind: u.kind, name: u.fileName, status: u.status, ...(u.error ? { error: u.error } : {}), width: u.width, height: u.height, duration_ms: u.durationMs, url: u.url });

const addFile: ToolDef = {
  name: "jawad_add_file",
  title: "أضف ملف",
  description:
    "Adds a file (image PNG/JPG/WEBP, video MP4/MOV, audio MP3/WAV/M4A/AAC/OGG/FLAC/AMR/AIFF/WebM, or PDF; up to 100 MB) to the person's JAWAD AI files and returns its upload_id, usable as a reference in studio_generate, as an attachment in carousel_chat / designer_chat, as a source in student_new, or in haidara_new_project. In ChatGPT pass the file the person attached as `file`. Otherwise pass a public `url`. In Claude, files attached to the chat cannot reach this tool: give the person jawad_upload_page instead.",
  inputSchema: obj({
    url: { type: "string", description: "A public link to the file." },
    file: { type: "object", description: "A file the person attached in ChatGPT.", properties: { download_url: { type: "string" }, file_id: { type: "string" } }, required: ["download_url"], additionalProperties: true },
    name: { type: "string", description: "Optional file name." },
  }),
  annotations: { openWorldHint: true },
  _meta: { "openai/fileParams": ["file"] },
  run: async (a, c) => {
    const f = a.file && typeof a.file === "object" ? (a.file as Json) : null;
    const url = str(f?.download_url, 4000) || str(a.url, 4000);
    if (!url) throw new Error("أرسل الملف أو رابطه.");
    const got = await downloadPublic(url, c.signal);
    const row = await uploadFromBuffer(c.user.id, got.bytes, str(a.name, 200) || got.name);
    const [view] = await uploadViews([row]);
    return fileOut(view);
  },
};

const uploadPage: ToolDef = {
  name: "jawad_upload_page",
  title: "صفحة رفع الملفات",
  description:
    "The link to a page on JAWAD AI where the person uploads files from their own device (pictures, videos up to 200 MB, audio, PDF). Use it in Claude (attached chat files cannot reach the tools) or for big files. After the person says they uploaded, call jawad_my_files to get the upload_ids.",
  inputSchema: obj({}),
  annotations: { readOnlyHint: true },
  run: async (_a, c) => ({ upload_page: `${c.origin}/jawad-ai/connect/upload`, next: "Give the person this link; when they say they are done, call jawad_my_files." }),
};

const myFiles: ToolDef = {
  name: "jawad_my_files",
  title: "ملفاتي",
  description: "The person's most recent files in JAWAD AI (newest first), with upload_id, kind, name and a link to each.",
  inputSchema: obj({ kind: { type: "string", enum: ["image", "video", "audio", "doc"] }, limit: { type: "integer", minimum: 1, maximum: 50 } }),
  annotations: { readOnlyHint: true },
  run: async (a, c) => {
    let q = createAdminClient().from("jawad_uploads").select("*").eq("user_id", c.user.id).eq("status", "ready").order("created_at", { ascending: false }).limit(Math.min(50, Math.max(1, Number(a.limit) || 15)));
    if (typeof a.kind === "string") q = q.eq("kind", a.kind);
    const { data, error } = await q;
    if (error) throw new Error("ما قدرنا نقرأ ملفاتك الحين.");
    return { files: (await uploadViews((data ?? []) as UploadRow[])).map(fileOut), upload_page: `${c.origin}/jawad-ai/connect/upload` };
  },
};

/** upload_ids from a tool's `files` argument (the person's own; each section checks them again). */
const fileIds = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => uuid(typeof x === "object" && x ? (x as Json).upload_id : x)).filter((x): x is string => !!x).slice(0, 20);

/** A tool's `files` argument: the person's files, by upload_id. */
const FILES_ARG = { type: "array", items: { type: "string" }, maxItems: 20, description: "upload_ids of the person's files (jawad_add_file / jawad_my_files) to attach." };

// ─────────────────────────── «الاستوديو الإبداعي» ───────────────────────────

const OUTPUTS = ["image", "video", "audio"] as const;

const generators: ToolDef = {
  name: "studio_generators",
  title: "مولدات الاستوديو الإبداعي",
  description:
    "Lists the creative studio's generators the person can use (images, videos, voices, sound effects, music…): their id, the modes, the settings each takes (key, allowed values, default), the prompt limit, and which reference files each mode takes (`files`: kind → min/max; `frames`: first/last frame roles). Call it before studio_generate. Files are added with jawad_add_file or jawad_upload_page.",
  inputSchema: obj({ output: { type: "string", enum: OUTPUTS, description: "Only generators of this kind." } }),
  annotations: { readOnlyHint: true },
  run: async (a, c) => {
    const rt = await loadRuntime();
    const owner = isAdmin(c.user.email);
    const list = rt.generators
      .filter((g) => g.live || (owner && g.keyConfigured))
      .map((g) => ({ g, def: generatorById(g.id) }))
      .filter((x) => x.def && (!a.output || x.def.output === a.output))
      .map(({ g, def }) => ({
        id: g.id,
        name: g.name,
        output: def!.output,
        prompt: { label: def!.prompt.label, max: def!.prompt.max, arabic: def!.prompt.arabic },
        ...(def!.extraText ? { instructions: { label: def!.extraText.label, max: def!.extraText.max } } : {}),
        modes: def!.modes.map((m) => ({
          id: m.id,
          label: m.label,
          prompt_required: m.promptRequired,
          use: m.refStyle,
          ...(Object.keys(m.refs).length ? { files: m.refs } : {}),
          ...(m.roles?.length ? { frames: m.roles } : {}),
          ...(m.needsOneOf?.length ? { needs_one_of: m.needsOneOf } : {}),
          ...(m.prompt?.label ? { prompt_label: m.prompt.label } : {}),
        })),
        settings: def!.options.map((o) =>
          o.kind === "choice"
            ? { key: o.key, label: o.label, values: o.values.map((v) => v.value), labels: o.values.map((v) => v.label), default: o.default, ...(o.picker === "voice" ? { note: "a voice id from studio_voices" } : {}) }
            : o.kind === "int"
              ? { key: o.key, label: o.label, min: o.min, max: o.max, step: o.step ?? 1, default: o.default, unit: o.unit }
              : { key: o.key, label: o.label, type: "boolean", default: o.default },
        ),
      }));
    return { generators: list, studio: `${c.origin}/jawad-ai/creative` };
  },
};

const styles: ToolDef = {
  name: "studio_styles",
  title: "ستايلات الاستوديو",
  description: "Lists the style library (style_id, name, family, what it is best for) that studio_generate can apply to images and videos.",
  inputSchema: obj({ search: { type: "string", description: "Optional words to filter by (Arabic or English)." } }),
  annotations: { readOnlyHint: true },
  run: async (a) => {
    const q = str(a.search, 80).toLowerCase();
    const all = FILM_STYLES.map((s) => ({ style_id: s.id, name: s.name, family: s.group, school: s.school, best_for: s.bestFor }));
    const hit = q ? all.filter((s) => `${s.style_id} ${s.name} ${s.family} ${s.school} ${s.best_for}`.toLowerCase().includes(q)) : all;
    return { styles: hit.slice(0, 120), total: hit.length };
  },
};

const voices: ToolDef = {
  name: "studio_voices",
  title: "الأصوات",
  description: "Lists the voices a voice generator can speak with: ElevenLabs' ready voices and the person's own saved voices (use the id as the voice setting).",
  inputSchema: obj({}),
  annotations: { readOnlyHint: true },
  run: async (_a, c) => callRoute(studioVoices.GET, { origin: c.origin, path: "/api/jawad/voices" }),
};

interface JobView {
  id: string;
  status: string;
  generatorName: string;
  priceCoins: number;
  error: string | null;
  outputs: { kind: string; url: string | null; downloadUrl: string; name: string | null }[];
}
const jobOut = (j: JobView, origin: string) => ({
  job_id: j.id,
  status: j.status,
  generator: j.generatorName,
  price: sar(j.priceCoins),
  ...(j.error ? { error: j.error } : {}),
  outputs: j.outputs.map((o) => ({ kind: o.kind, ...(o.name ? { name: o.name } : {}), url: o.url, download: o.downloadUrl?.startsWith("/") ? `${origin}${o.downloadUrl}` : o.downloadUrl })),
});

/** One generation, as the person's robot describes it. */
const GENERATION_ARGS: Json = {
  generator_id: { type: "string" },
  prompt: { type: "string", description: "What to make. Arabic is fine where the generator says so." },
  instructions: { type: "string", description: "Only for generators that take a second text (e.g. how a voice performs)." },
  settings: { type: "object", description: "Setting key → value, from studio_generators. Missing keys take the default.", additionalProperties: { type: ["string", "number", "boolean"] } },
  style_id: { type: "string", description: "Optional style from studio_styles (images and videos)." },
  files: {
    type: "array",
    description: "Reference files (upload_ids from jawad_add_file / jawad_my_files). With use=frames, give each a role: first_frame or last_frame. A name lets the prompt mention it as @name.",
    maxItems: 20,
    items: { type: "object", properties: { upload_id: { type: "string" }, role: { type: "string", enum: ["first_frame", "last_frame", "reference"] }, name: { type: "string" } }, required: ["upload_id"], additionalProperties: false },
  },
  use: { type: "string", enum: ["references", "frames"], description: "How the files are used (the mode's `use` in studio_generators). Default: references." },
};
/** The same as the studio's own request (without its price and key). */
async function generationOf(a: Json) {
  const id = str(a.generator_id, 120);
  const rt = await loadRuntime();
  const g = rt.generators.find((x) => x.id === id);
  if (!g) throw new Error("ما لقينا هذا المولد. استخدم studio_generators.");
  const settings = a.settings && typeof a.settings === "object" ? a.settings : {};
  const refs = (Array.isArray(a.files) ? a.files : [])
    .map((f) => (f && typeof f === "object" ? (f as Json) : {}))
    .filter((f) => uuid(f.upload_id))
    .slice(0, 20)
    .map((f) => ({ uploadId: f.upload_id, role: f.role === "first_frame" || f.role === "last_frame" ? f.role : "reference", ...(str(f.name, 40) ? { name: str(f.name, 40) } : {}) }));
  return {
    sectionId: g.sectionId,
    generatorId: id,
    prompt: str(a.prompt, 40_000),
    instructions: str(a.instructions, 5_000),
    settings,
    ...(str(a.style_id, 120) ? { styleId: str(a.style_id, 120) } : {}),
    refStyle: refs.length ? (a.use === "frames" ? "frames" : "references") : "none",
    refs,
    // «لامحدود»: a pass's generator is put on its quality so it is free
    fitPass: true,
  };
}

const generate: ToolDef = {
  name: "studio_generate",
  title: "توليد من الاستوديو",
  description:
    "Starts one generation in the creative studio (charged to the person's wallet at the site's price). ALWAYS call it first WITHOUT confirm_price_halalas: nothing is charged, and it returns the exact price. Tell the person the price, and only after they agree call it again with the same arguments plus quote_id and confirm_price_halalas set to that price (in a client that shows the price with an approve button, the person may press it instead: then only follow it). Then poll studio_job_status until the job is done (videos take minutes). Settings keys and values come from studio_generators.",
  inputSchema: obj(
    {
      ...GENERATION_ARGS,
      confirm_price_halalas: { type: "integer", description: "The price the person agreed to, in halalas (from the first call)." },
      quote_id: { type: "string", description: "With confirm_price_halalas: the quote_id of the first call. One quote makes one generation, however many times it is sent." },
    },
    ["generator_id"],
  ),
  annotations: { openWorldHint: true },
  _meta: VIEW_META,
  run: async (a, c) => {
    const { refs, settings, ...request } = await generationOf(a);
    const id = request.generatorId;
    const confirm = typeof a.confirm_price_halalas === "number" ? Math.round(a.confirm_price_halalas) : null;
    const body = {
      ...request,
      settings,
      refs,
      expectedCoins: confirm ?? -1,
      // one quote is one job, whoever sends it and whenever (the approve button, a client's retry); without a quote, the
      // same request repeated within ten minutes is the same job
      idempotencyKey: `mcp-${createHash("sha256").update(JSON.stringify([c.user.id, id, a.prompt, a.instructions, settings, a.style_id, refs, a.use, confirm, str(a.quote_id, 40) || Math.floor(Date.now() / 600_000)])).digest("base64url").slice(0, 40)}`,
    };
    try {
      const r = await callRoute<{ job: JobView; created: boolean; balance: number | null }>(studioGenerate.POST, { origin: c.origin, path: "/api/jawad/generate", body, signal: c.signal });
      return { started: true, new_job: r.created, job: jobOut(r.job, c.origin), balance: sar(r.balance), next: "Call studio_job_status with this job_id until status is done or failed." };
    } catch (e) {
      const d = (e as { data?: Json }).data;
      if (d?.code === "price_changed") {
        const quoteId = randomBytes(8).toString("hex");
        return {
          started: false,
          needs_confirmation: true,
          price: sar(Number(d.coins)),
          price_halalas: d.coins,
          ...(confirm !== null ? { price_changed: true, old_price: sar(confirm) } : {}),
          quote_id: quoteId,
          approve_with: "studio_generate",
          generator: (await loadRuntime()).generators.find((g) => g.id === id)?.name,
          lines: d.lines,
          next: `Nothing was charged. Ask the person to approve ${sar(Number(d.coins))}; if they agree, call studio_generate again with the same arguments, quote_id=${quoteId} and confirm_price_halalas=${d.coins}.`,
        };
      }
      throw e;
    }
  },
};

const jobStatus: ToolDef = {
  name: "studio_job_status",
  title: "حالة التوليد",
  description: "The state of studio jobs (up to 30 ids): status, and when done the links to the results (images, videos, audio). Links last a short time; call again for fresh ones.",
  inputSchema: obj({ job_ids: { type: "array", items: { type: "string" }, maxItems: 30 } }, ["job_ids"]),
  annotations: { readOnlyHint: true },
  _meta: VIEW_META,
  run: async (a, c) => {
    const ids = (Array.isArray(a.job_ids) ? a.job_ids : []).map(uuid).filter((x): x is string => !!x);
    const r = await callRoute<{ jobs: JobView[]; balance: number | null }>(studioJobs.GET, { origin: c.origin, path: "/api/jawad/jobs", query: { ids: ids.join(",") } });
    return { jobs: r.jobs.map((j) => jobOut(j, c.origin)), balance: sar(r.balance) };
  },
};

/** A batch as the conversation reads it: each generation's own state, what waits for a place, what did not start. */
async function batchOut(b: Batch, c: ToolCtx): Promise<Json> {
  const ids = b.items.flatMap((x) => (x.job ? [x.job] : []));
  const r = ids.length ? await callRoute<{ jobs: JobView[]; balance: number | null }>(studioJobs.GET, { origin: c.origin, path: "/api/jawad/jobs", query: { ids: ids.join(",") } }) : { jobs: [], balance: null };
  const label = new Map(b.items.map((x) => [x.job, x.label]));
  const jobs = r.jobs.map((j) => ({ label: label.get(j.id), ...jobOut(j, c.origin) })).sort((x, y) => ids.indexOf(x.job_id) - ids.indexOf(y.job_id));
  const waiting = waitingOf(b);
  const making = waiting.length > 0 || jobs.some((j) => !["succeeded", "failed", "cancelled"].includes(j.status));
  return {
    batch_id: b.id,
    state: making ? "working" : "done",
    agreed: sar(b.total),
    jobs,
    ...(waiting.length ? { waiting } : {}),
    not_started: notStarted(b),
    balance: sar(r.balance),
    next: making ? `Call studio_batch with this batch_id to follow.${waiting.length ? ` ${AT_ONCE} are made at once; those waiting start by themselves, nothing more to approve.` : ""}` : "All are over. A failed generation's money went back to the wallet by itself; one that did not start was never charged.",
  };
}

const generateMany: ToolDef = {
  name: "studio_generate_many",
  title: "توليدات كثيرة بطلب واحد",
  description:
    `Several generations of the creative studio in one request (2 to ${BATCH_MAX}: the scenes of a story, a product from several sides, one prompt on several generators…), with ONE total price and ONE approval. Use it instead of repeating studio_generate. Call it first WITHOUT confirm_price_halalas: nothing is charged, and it returns each one's price and the total. Tell the person the total; only after they agree call it again with the same items plus quote_id and confirm_price_halalas = the total (or they press the approve button in the card: then only follow it). ${AT_ONCE} are made at once and the rest start by themselves. Follow with studio_batch. Each is charged when it starts; one that fails gets its money back by itself.`,
  inputSchema: obj(
    {
      items: {
        type: "array",
        minItems: 2,
        maxItems: BATCH_MAX,
        items: obj({ label: { type: "string", description: "A short name the person knows it by («المشهد ١»)." }, ...GENERATION_ARGS }, ["generator_id"]),
      },
      confirm_price_halalas: { type: "integer", description: "The total the person agreed to, in halalas (from the first call)." },
      quote_id: { type: "string", description: "With confirm_price_halalas: the quote_id of the first call. One quote makes one batch, however many times it is sent." },
    },
    ["items"],
  ),
  annotations: { openWorldHint: true },
  _meta: VIEW_META,
  run: async (a, c) => {
    const raw = (Array.isArray(a.items) ? a.items : []).filter((x): x is Json => !!x && typeof x === "object");
    if (raw.length < 2) throw new Error("أرسل توليدين أو أكثر. لتوليد واحد استخدم studio_generate.");
    if (raw.length > BATCH_MAX) throw new Error(`أكثر شي ${BATCH_MAX} توليد في الطلب الواحد.`);
    const items = await Promise.all(raw.map(async (x, i) => ({ label: str(x.label, 60) || `توليد ${i + 1}`, body: (await generationOf(x)) as Json })));
    const confirm = typeof a.confirm_price_halalas === "number" ? Math.round(a.confirm_price_halalas) : null;
    const quote = str(a.quote_id, 40);
    // the same yes again (the button pressed twice, a client's retry): the batch it already made
    const id = confirm !== null && quote ? batchId(c.user.id, quote, items, confirm) : null;
    const had = id ? await readBatch(id, c.user.id) : null;
    if (had) return { started: true, new_batch: false, ...(await batchOut(await goOn(had), c)) };

    const prices = await priceAll(c.origin, items);
    const total = prices.reduce((x, y) => x + y, 0);
    if (!id || confirm !== total) {
      const quoteId = randomBytes(8).toString("hex");
      return {
        started: false,
        needs_confirmation: true,
        price: sar(total),
        price_halalas: total,
        ...(confirm !== null && confirm !== total ? { price_changed: true, old_price: sar(confirm) } : {}),
        quote_id: quoteId,
        approve_with: "studio_generate_many",
        requests: items.map((x, i) => ({ label: x.label, price: sar(prices[i]) })),
        next: `Nothing was charged. Ask the person to approve ${sar(total)} for all ${items.length}; if they agree, call studio_generate_many again with the same items, quote_id=${quoteId} and confirm_price_halalas=${total}.`,
      };
    }
    await requireTotal(c.user, total);
    const batch = await openBatch({ id, user: c.user.id, origin: c.origin, at: Date.now(), total, open: true, items: items.map((x, i) => ({ ...x, price: prices[i], state: "waiting" as const })) });
    return { started: true, new_batch: true, ...(await batchOut(await goOn(batch), c)) };
  },
};

const batchStatus: ToolDef = {
  name: "studio_batch",
  title: "حالة التوليدات الكثيرة",
  description: "The state of a request made with studio_generate_many: each generation's own state with its links when done, those waiting for a place, and those that did not start. Links last a short time; call again for fresh ones.",
  inputSchema: obj({ batch_id: { type: "string" } }, ["batch_id"]),
  _meta: VIEW_META,
  run: async (a, c) => {
    const b = await readBatch(str(a.batch_id, 60), c.user.id);
    if (!b) throw new Error("ما لقينا هذا الطلب.");
    return batchOut(await goOn(b), c);
  },
};

// ───────────────────────── «صانع الكاروسيل» (محمد باقر) ─────────────────────────

const contentLink = (origin: string, id: string) => `${origin}/jawad-ai/content?chat=${id}`;
const editorLink = (origin: string, e: { id: string; lab?: string }) => `${origin}/jawad-ai/editor/${e.id}${e.lab ? `?lab=${e.lab}` : ""}`;

const carouselChat: ToolDef = {
  name: "carousel_chat",
  title: "صانع الكاروسيل · محمد باقر",
  description:
    "Talks to «محمد باقر», JAWAD AI's carousel and content maker (Arabic). Send the person's request or answer as `message`; pass chat_id to continue the same conversation. He asks questions (shown in `questions`: relay them, or answer from what the person said), then plans the carousel. When `slides_to_draw` appears, call carousel_produce. When `media` appears, call carousel_media. A motion piece is handed to «حيدرة كت»: give the person `haidara_link`. Each reply is charged at the site's price.",
  inputSchema: obj({ message: { type: "string" }, chat_id: { type: "string", description: "To continue a conversation." }, files: FILES_ARG }, ["message"]),
  annotations: { openWorldHint: true },
  run: async (a, c) => {
    const r = await callRoute<Json & { chatId: string; text: string; questions: unknown; pending: Json | null; editor: { id: string; title: string; lab?: string } | null; media: unknown; spent?: number }>(contentChat.POST, {
      origin: c.origin,
      path: "/api/content/chat",
      body: { chatId: uuid(a.chat_id), message: str(a.message, 20_000), attachments: fileIds(a.files) },
      signal: c.signal,
    });
    return {
      chat_id: r.chatId,
      reply: r.text,
      ...(r.questions ? { questions: r.questions } : {}),
      ...(r.pending ? { slides_to_draw: r.pending, next: "Call carousel_produce with this chat_id (again while running is true)." } : {}),
      ...(r.media ? { media: r.media, media_next: "Call carousel_media with this chat_id (again while running is true)." } : {}),
      ...(r.editor ? { haidara_link: editorLink(c.origin, r.editor) } : {}),
      spent_in_chat: sar(r.spent),
      open_on_site: contentLink(c.origin, r.chatId),
    };
  },
};

const carouselProduce: ToolDef = {
  name: "carousel_produce",
  title: "رسم شرائح الكاروسيل",
  description:
    "Draws the next slides of the carousel «محمد باقر» planned (a few per call, charged at the site's price). Call again while `running` is true; then give the person the slide links. `retry` redraws given slide numbers or \"failed\". If `drawn_in_browser` is true, these slides are drawn in code on the site: give the person `open_on_site` and they continue there by themselves.",
  inputSchema: obj(
    {
      chat_id: { type: "string" },
      retry: { description: "Slide numbers to redraw, or \"failed\".", oneOf: [{ type: "string", enum: ["failed"] }, { type: "array", items: { type: "integer" } }] },
    },
    ["chat_id"],
  ),
  annotations: { openWorldHint: true },
  _meta: VIEW_META,
  run: async (a, c) => {
    const chatId = uuid(a.chat_id);
    if (!chatId) throw new Error("chat_id غير صحيح.");
    const r = await callRoute<Json & { slides: Json[]; failed: Json[]; running: boolean; total: number; todo: number[]; code?: unknown; spent?: number; report?: string | null }>(contentProduce.POST, {
      origin: c.origin,
      path: "/api/content/produce",
      body: { chatId, ...(a.retry !== undefined ? { retry: a.retry } : {}) },
      signal: c.signal,
    });
    return {
      running: r.running && !r.code,
      total: r.total,
      left: r.todo,
      slides: r.slides.map((s) => ({ n: s.n, url: s.url, download: s.download, ...(s.videoUrl ? { video: s.videoUrl, video_download: s.videoDownload } : {}) })),
      failed: r.failed,
      ...(r.report ? { report: r.report } : {}),
      ...(r.code ? { drawn_in_browser: true, note: "These slides are drawn in code in the browser: open the link and the site draws them by itself." } : {}),
      spent_in_chat: sar(r.spent),
      open_on_site: contentLink(c.origin, chatId),
    };
  },
};

const carouselMedia: ToolDef = {
  name: "carousel_media",
  title: "صور وفيديوهات محمد باقر",
  description: "Makes the pictures and videos «محمد باقر» handed over in a conversation (charged at the site's price). Call again while `running` is true, then give the person the links.",
  inputSchema: obj({ chat_id: { type: "string" }, retry_failed: { type: "boolean" } }, ["chat_id"]),
  annotations: { openWorldHint: true },
  _meta: VIEW_META,
  run: async (a, c) => {
    const chatId = uuid(a.chat_id);
    if (!chatId) throw new Error("chat_id غير صحيح.");
    const r = await callRoute<Json & { items: Json[]; running: boolean; spent?: number }>(contentMedia.POST, { origin: c.origin, path: "/api/content/generate", body: { chatId, ...(a.retry_failed ? { retry: "failed" } : {}) }, signal: c.signal });
    return { running: r.running, items: r.items.map((x) => ({ name: x.name, kind: x.kind, state: x.state, url: x.url, download: x.download, ...(x.error ? { error: x.error } : {}) })), spent_in_chat: sar(r.spent), open_on_site: contentLink(c.origin, chatId) };
  },
};

const carouselChats: ToolDef = {
  name: "carousel_conversations",
  title: "محادثاتي مع محمد باقر",
  description: "Without chat_id: the person's carousel conversations (id, title). With chat_id: that conversation's last messages and every slide link.",
  inputSchema: obj({ chat_id: { type: "string" } }),
  annotations: { readOnlyHint: true },
  run: async (a, c) => {
    const id = uuid(a.chat_id);
    if (!id) return callRoute(contentChats.GET, { origin: c.origin, path: "/api/content/chats" });
    const r = await callRoute<{ chat: Json & { messages: Json[] } }>(contentChats.GET, { origin: c.origin, path: "/api/content/chats", query: { id } });
    const messages = r.chat.messages.slice(-12).map((m) => ({
      role: m.role,
      text: typeof m.text === "string" ? m.text.slice(0, 3000) : "",
      ...(m.slides ? { slides: ((m.slides as { items: Json[] }).items ?? []).map((s) => ({ n: s.n, url: s.url, download: s.download, ...(s.videoUrl ? { video: s.videoUrl } : {}) })) } : {}),
      ...(m.media ? { media: ((m.media as { items: Json[] }).items ?? []).map((x) => ({ name: x.name, state: x.state, url: x.url })) } : {}),
    }));
    return { chat_id: id, title: r.chat.title, pending: r.chat.pending, messages, spent_in_chat: sar(Number(r.chat.spent)), open_on_site: contentLink(c.origin, id) };
  },
};

// ───────────────────────────── «المصمم الذكي» (كاظم) ─────────────────────────────

const designerLink = (origin: string, id: string) => `${origin}/jawad-ai/designer?chat=${id}`;

const designChat: ToolDef = {
  name: "designer_chat",
  title: "المصمم الذكي · كاظم",
  description:
    "Talks to «كاظم», JAWAD AI's designer (posters, posts, covers, ads; Arabic). Send the person's request or answer; pass chat_id to continue. When a design is ready to be drawn (`design_ready`), it is drawn by «حيدرا ماكس» in code on the site: give the person `open_on_site` — the page draws it by itself — and later read it back with designer_conversations. Each reply is charged at the site's price.",
  inputSchema: obj({ message: { type: "string" }, chat_id: { type: "string" }, files: FILES_ARG }, ["message"]),
  annotations: { openWorldHint: true },
  run: async (a, c) => {
    const r = await callRoute<Json & { chatId: string; text: string; questions: unknown; pending: boolean; spent?: number }>(designerChat.POST, { origin: c.origin, path: "/api/designer/chat", body: { chatId: uuid(a.chat_id), message: str(a.message, 20_000), attachments: fileIds(a.files) }, signal: c.signal });
    return {
      chat_id: r.chatId,
      reply: r.text,
      ...(r.questions ? { questions: r.questions } : {}),
      ...(r.pending ? { design_ready: true, next: "Give the person open_on_site: the design is drawn there by itself. Then designer_conversations shows the result." } : {}),
      spent_in_chat: sar(r.spent),
      open_on_site: designerLink(c.origin, r.chatId),
    };
  },
};

const designChats: ToolDef = {
  name: "designer_conversations",
  title: "تصاميمي",
  description: "Without chat_id: the person's design conversations. With chat_id: its last messages and the designs (final PNG and artwork links).",
  inputSchema: obj({ chat_id: { type: "string" } }),
  annotations: { readOnlyHint: true },
  run: async (a, c) => {
    const id = uuid(a.chat_id);
    if (!id) return callRoute(designerChats.GET, { origin: c.origin, path: "/api/designer/chats" });
    const r = await callRoute<{ chat: Json & { messages: Json[] } }>(designerChats.GET, { origin: c.origin, path: "/api/designer/chats", query: { id } });
    const messages = r.chat.messages.slice(-12).map((m) => {
      const d = m.design as Json | undefined;
      return { role: m.role, text: typeof m.text === "string" ? m.text.slice(0, 3000) : "", ...(d ? { design: { state: d.state, final: d.finalUrl ?? null, artwork: d.artworkUrl ?? null, ...(d.error ? { error: d.error } : {}) } } : {}) };
    });
    return { chat_id: id, title: r.chat.title, waiting_to_draw: r.chat.pending, messages, open_on_site: designerLink(c.origin, id) };
  },
};

// ───────────────────────────── «الطالب الذكي» (صادق) ─────────────────────────────

const studentLink = (origin: string, id: string) => `${origin}/jawad-ai/student/${id}`;

const studentNew: ToolDef = {
  name: "student_new",
  title: "مادة جديدة · الطالب الذكي",
  description:
    "Starts a new material in «الطالب الذكي» (JAWAD AI's study assistant «صادق») from a text the person gives (lesson, chapter, notes) and/or their files (PDF or page pictures, as upload_ids), with «صادق يكمل تلقائيًا» on. The study steps (reading, understanding, then outputs such as summaries, explanations, slides, quizzes, mind maps, recordings) continue on the site: give the person `open_on_site`. Follow it with student_materials.",
  inputSchema: obj(
    {
      title: { type: "string" },
      text: { type: "string", description: "The study text itself (or give files)." },
      files: { ...FILES_ARG, description: "upload_ids of PDFs or page pictures (PNG/JPG/WEBP) to study." },
      level: { type: "string", enum: [...LEVELS] },
      audience: { type: "string", description: "Who studies it (optional)." },
    },
    ["title"],
  ),
  annotations: { openWorldHint: true },
  run: async (a, c) => {
    const text = typeof a.text === "string" ? a.text.slice(0, 400_000) : "";
    const files = fileIds(a.files);
    if (!text.trim() && !files.length) throw new Error("أعط نص المادة أو ملفاتها.");
    const { id } = await callRoute<{ id: string }>(studentProjects.POST, { origin: c.origin, path: "/api/jawad/student/projects", body: { title: str(a.title, 200), level: str(a.level, 120), audience: str(a.audience, 300) } });
    const path = `/api/jawad/student/projects/${id}`;
    if (text.trim()) await callRoute(studentProject.POST, { origin: c.origin, path, params: { id }, body: { action: "source_text", body: text, name: str(a.title, 300) || "نص مكتوب" } });
    // each file goes the page's way: a source with a one-time upload address, the bytes, then the check
    const skipped: string[] = [];
    if (files.length) {
      const { data } = await createAdminClient().from("jawad_uploads").select("*").in("id", files).eq("user_id", c.user.id).eq("status", "ready");
      for (const u of (data ?? []) as UploadRow[]) {
        if (u.mime !== "application/pdf" && !/^image\/(png|jpeg|webp)$/.test(u.mime ?? "")) {
          skipped.push(u.file_name || u.id);
          continue;
        }
        const dl = await storage.from(JAWAD_BUCKET).download(u.storage_path);
        if (dl.error || !dl.data) {
          skipped.push(u.file_name || u.id);
          continue;
        }
        const bytes = new Uint8Array(await dl.data.arrayBuffer());
        const src = await callRoute<{ sourceId: string; signedUrl: string }>(studentProject.POST, { origin: c.origin, path, params: { id }, body: { action: "source_file", mime: u.mime, name: u.file_name || "ملف", bytes: bytes.length } });
        const put = await fetch(src.signedUrl, { method: "PUT", body: bytes, headers: { "content-type": u.mime ?? "application/octet-stream" } });
        if (!put.ok) {
          skipped.push(u.file_name || u.id);
          continue;
        }
        await callRoute(studentProject.POST, { origin: c.origin, path, params: { id }, body: { action: "source_confirm", sourceId: src.sourceId } });
      }
    }
    await callRoute(studentProject.POST, { origin: c.origin, path, params: { id }, body: { action: "auto", on: true } }).catch(() => null);
    return { project_id: id, ...(skipped.length ? { files_not_used: skipped, note: "Only PDFs and page pictures can be study sources." } : {}), open_on_site: studentLink(c.origin, id), next: "Give the person open_on_site: «صادق» goes on there (prices are shown before anything is charged)." };
  },
};

const studentList: ToolDef = {
  name: "student_materials",
  title: "موادي في الطالب الذكي",
  description: "Without project_id: the person's study materials. With project_id: its stage and outputs, with links to every finished file (PDF, PPTX, audio…).",
  inputSchema: obj({ project_id: { type: "string" } }),
  annotations: { readOnlyHint: true },
  run: async (a, c) => {
    const id = uuid(a.project_id);
    if (!id) {
      const r = await callRoute<{ projects: Json[] }>(studentProjects.GET, { origin: c.origin, path: "/api/jawad/student/projects" });
      return { materials: r.projects.map((p) => ({ project_id: p.id, title: p.title, stage: p.stage, open_on_site: studentLink(c.origin, String(p.id)) })) };
    }
    const s = await callRoute<{ project: Json; outputs: { id: string; kind: string; title: string; status: string; files: string[]; error: string | null }[] }>(studentProject.GET, { origin: c.origin, path: `/api/jawad/student/projects/${id}`, params: { id } });
    const outputs = await Promise.all(
      s.outputs.map(async (o) => ({
        kind: o.kind,
        title: o.title,
        status: o.status,
        ...(o.error ? { error: o.error } : {}),
        files: Object.fromEntries(await Promise.all(o.files.map(async (n) => [n, await outputFile(c.user.id, o.id, n).catch(() => null)] as const))),
      })),
    );
    return { project_id: id, title: s.project.title, stage: s.project.stage, outputs, open_on_site: studentLink(c.origin, id) };
  },
};

// ───────────────────────────── «حيدرة كت» (حيدرا ماكس) ─────────────────────────────

const KINDS = Object.keys(PROJECT_KINDS) as (keyof typeof PROJECT_KINDS)[];

const haidaraNew: ToolDef = {
  name: "haidara_new_project",
  title: "مشروع جديد في حيدرة كت",
  description:
    "Opens a new edit in «حيدرة كت», JAWAD AI's video editor, with the person's request handed to its assistant «حيدرا ماكس» (editing, captions, colour, and motion graphics he builds in code). Write the full brief: the goal, the text or script, the style, the length, the music. The editing, the motion and the export run in the browser: give the person `open_on_site` and «حيدرا ماكس» continues there from the brief. (For a motion piece planned with a storyboard, carousel_chat can also hand one over.)",
  inputSchema: obj(
    {
      title: { type: "string" },
      kind: { type: "string", enum: KINDS, description: "reel 9:16 (default), horizontal 16:9, podcast, poem." },
      brief: { type: "string", description: "Everything «حيدرا ماكس» should know and do, in the person's words." },
      files: { ...FILES_ARG, description: "upload_ids of the clips, pictures and sounds to put in the edit's library." },
      motion: { type: "boolean", description: "A motion-graphics piece: opens «مختبر الموشن», where «حيدرا ماكس» writes the scenario from the brief by himself, then builds it in code." },
    },
    ["brief"],
  ),
  annotations: { openWorldHint: true },
  run: async (a, c) => {
    const brief = str(a.brief, 7800);
    if (!brief) throw new Error("اكتب الطلب.");
    const { id } = await callRoute<{ id: string }>(editorProjects.POST, { origin: c.origin, path: "/api/jawad/editor/projects", body: { title: str(a.title, 120), kind: KINDS.includes(a.kind as never) ? a.kind : "reel" } });
    // the brief is what حيدرا ماكس reads first at every answer (as محمد باقر hands a package over)
    const { error } = await createAdminClient()
      .from("editor_chats")
      .upsert({ project_id: id, user_id: c.user.id, messages: [], handoff: `طلب الشخص (من محادثته مع كلاود أو شات جي بي تي):\n${brief}`, chats: 1, updated_at: new Date().toISOString() });
    if (error) console.error("mcp haidara handoff", error.message);
    const p = await requireEditorProject(id, c.user.id);
    // the person's files, pointed at from the edit's library (they stay where they are), as محمد باقر hands them over
    const files = fileIds(a.files);
    let added = 0;
    if (files.length) {
      const { data } = await createAdminClient().from("jawad_uploads").select("*").in("id", files).eq("user_id", c.user.id).eq("status", "ready");
      const rows = ((data ?? []) as UploadRow[])
        .filter((u) => u.kind !== "doc")
        .map((u) => ({
          project_id: id,
          user_id: c.user.id,
          kind: u.kind,
          bucket: "jawad",
          path: u.storage_path,
          name: String(u.file_name ?? "").slice(0, 200) || (u.kind === "video" ? "فيديو" : u.kind === "audio" ? "صوت" : "صورة"),
          mime: u.mime ?? (u.kind === "video" ? "video/mp4" : u.kind === "audio" ? "audio/mpeg" : "image/png"),
          bytes: u.bytes ?? 0,
          duration_ms: u.duration_ms,
          width: u.width,
          height: u.height,
          origin: "jawad",
          status: "ready",
          meta: { hasAudio: u.kind !== "image", fromConnector: true },
        }));
      if (rows.length) {
        const { error: e } = await createAdminClient().from("editor_assets").insert(rows);
        if (e) console.error("mcp haidara assets", e.message);
        else added = rows.length;
      }
    }
    await appendChat(p, [{ role: "assistant", text: `📨 وصلني طلبك من محادثتك مع كلاود أو شات جي بي تي${added ? `، ومعه ${added} ملفات في المكتبة` : ""}. قول لي «ابدأ» وأنفّذه، أو اسألني عن أي جزء منه.` }]).catch(() => {});
    // a motion piece: «مختبر الموشن» with the brief, writing its scenario by itself when opened
    let lab: string | undefined;
    if (a.motion === true) {
      const title = str(a.title, 100) || "موشن";
      const r = await saveLabChat(p, c.user.id, { title, state: { brief: brief.slice(0, 6000), seconds: 15, chat: [{ role: "user", text: `📨 ${brief.slice(0, 1800)}` }], autoPlan: true } }).catch((e: unknown) => (console.error("mcp haidara lab", e), null));
      if (r?.id) lab = r.id;
    }
    return {
      project_id: id,
      open_on_site: editorLink(c.origin, { id, lab }),
      brief_saved: !error,
      files_added: added,
      ...(lab ? { motion_lab: true } : {}),
      next: lab ? "Give the person open_on_site: «مختبر الموشن» writes the scenario by itself, they approve it, and it is built in code there." : "Give the person open_on_site: they open it and tell «حيدرا ماكس» to start.",
    };
  },
};

const haidaraList: ToolDef = {
  name: "haidara_projects",
  title: "مشاريعي في حيدرة كت",
  description: "The person's edits in «حيدرة كت» (id, title, kind) with the link that opens each.",
  inputSchema: obj({}),
  annotations: { readOnlyHint: true },
  run: async (_a, c) => {
    const r = await callRoute<{ projects: Json[] }>(editorProjects.GET, { origin: c.origin, path: "/api/jawad/editor/projects" });
    return { projects: r.projects.map((p) => ({ project_id: p.id, title: p.title, kind: p.kind, updated: p.updatedAt ?? p.updated_at, open_on_site: `${c.origin}/jawad-ai/editor/${p.id}` })) };
  },
};

// ─────────────────────────────── «لأجل المهدي»: الشيخ الذكي ───────────────────────────────

const sheikhAsk: ToolDef = {
  name: "mahdi_sheikh_ask",
  title: "اسأل الشيخ الذكي (لأجل المهدي)",
  description:
    "Asks «الشيخ الذكي» of the «لأجل المهدي» app. He answers ONLY from the narrations of the Thaqalayn books stored on the site (about 38,700 hadiths, 39 books), with the source of each one; he gives no opinions, advice or fatwas. Free: it uses the person's daily allowance there, not their wallet (quick: 30 questions a day; deep: 5 a day, longer search). The person needs an account in «لأجل المهدي» (opened once on the site). Give the answer to the person as it is, with its sources, without adding to it.",
  inputSchema: obj(
    {
      question: { type: "string", description: "The person's question, in Arabic or English (up to 1000 characters)." },
      mode: { type: "string", enum: ["quick", "deep"], description: "quick (default): a fast search. deep: a longer, wider search, only 5 a day." },
    },
    ["question"],
  ),
  annotations: { readOnlyHint: false, openWorldHint: false },
  run: async (a, c) => {
    const r = await callRoute<{ messages: { role: string; body: string; sources: { url: string; title: string; source: string }[] }[]; left?: Json; renew?: Json }>(mahdiSheikh.POST, {
      origin: c.origin,
      path: "/api/mahdi/sheikh",
      body: { question: str(a.question, 1000), mode: a.mode === "deep" ? "deep" : "quick" },
      signal: c.signal,
    }).catch((e: unknown) => {
      if (e instanceof RouteError && e.status === 403) throw new Error(`افتح «لأجل المهدي» مرة وحدة وسوّ حسابك: ${c.origin}/mahdi`);
      throw e;
    });
    const answer = [...r.messages].reverse().find((m) => m.role === "sheikh");
    return { answer: answer?.body ?? "", sources: answer?.sources ?? [], questions_left_today: r.left ?? null, open_on_site: `${c.origin}/mahdi/sheikh` };
  },
};

// ───────────────────────────── the ready commands ─────────────────────────────

const command: ToolDef = {
  name: "jawad_command",
  title: "أوامر الجواد الجاهزة",
  description: `JAWAD AI's ready commands: the steps to follow with these tools for a whole job. Call it when the person names one (${RECIPES.map((r) => `${r.id} «${r.name}»`).join(", ")}) or asks for such a job from start to end, then follow the steps it returns. Without a command: the list. Free.`,
  inputSchema: obj({ command: { type: "string", enum: RECIPES.map((r) => r.id) }, request: { type: "string", description: "What the person asked for, in their words." } }),
  annotations: { readOnlyHint: true },
  run: async (a) => {
    if (!a.command) return { commands: RECIPES.map((r) => ({ command: r.id, name: r.name, about: r.about })), next: "Tell the person the names and what each does; when they pick one, call jawad_command with it." };
    const r = findRecipe(a.command);
    if (!r) throw new Error("ما لقينا هذا الأمر. استخدم jawad_command بدون command وشوف القائمة.");
    return { command: r.id, name: r.name, instructions: recipeText(r, str(a.request)) };
  },
};

/** «مؤثرات حيدرة» on a ready video. Free: nothing to price or agree to. The work runs in a route of its own. */
const videoEffects: ToolDef = {
  name: "haidara_video_effects",
  title: "مؤثرات حيدرة على الفيديو",
  description:
    "«مؤثرات حيدرة»: takes a ready video of the person's (silent or with sound, up to 3 minutes, MP4/MOV), watches it, and lays a sound effect on every moment that needs one (steps, hits, doors, whooshes…), exactly on its instant. The video's own sound and picture stay as they are. FREE: start it at once when the person asks for sound effects on a video; there is no price and no approval. Get upload_id from jawad_add_file / jawad_upload_page + jawad_my_files (a studio result: pass its link to jawad_add_file first). It takes a few minutes: call again with the same upload_id to follow it (that never starts a second one); when done it gives the finished video's link and the list of moments. `again: true` makes a new version, and also retries one that failed. Describe it to the person as «مؤثرات حيدرة»; if they ask what is behind it, say: ما أقدر أشارك تفاصيل التقنية.",
  inputSchema: obj(
    {
      upload_id: { type: "string", description: "The video, from the person's files." },
      wish: { type: "string", maxLength: 600, description: "Optional: what the person wants or doesn't want, in their words («بدون خطوات», «خل الضربات أقوى»)." },
      again: { type: "boolean", description: "Only when the person wants a new version, or to retry after a failure." },
    },
    ["upload_id"],
  ),
  _meta: VIEW_META,
  run: async (a, c) => {
    const id = uuid(a.upload_id);
    if (!id) throw new Error(FX_TEXT.pickVideo);
    const { work, start } = await takeVideoFx(c.user.id, id, str(a.wish, 600), a.again === true);
    if (start) {
      const r = await fetch(`${c.origin}/api/mcp/effects`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ work: sign("fx", { user: work.user, upload: work.upload, run: work.run }, 300) }) }).catch(() => null);
      // (not started: the row is over at once, so the next try isn't told to wait)
      if (!r?.ok) {
        await note(work, { state: "failed", step: "", error: FX_TEXT.cantMix });
        throw new Error(FX_TEXT.cantMix);
      }
    }
    const base = { effects_of: id, state: work.state, free: true };
    if (work.state === "working") return { ...base, doing: work.step, next: "Call haidara_video_effects again with the same upload_id in about 30 seconds." };
    if (work.state === "failed") return { ...base, error: work.error || FX_TEXT.cantMix, next: "Tell the person; if they want to try again, call it with again: true." };
    if (!work.result) return { ...base, message: FX_TEXT.nothing };
    const { data } = await createAdminClient().from("jawad_uploads").select("*").eq("id", work.result).eq("user_id", c.user.id).maybeSingle();
    if (!data) return { ...base, state: "failed", error: FX_TEXT.gone, next: "The finished video was deleted from their files; again: true makes a new one." };
    const [v] = await uploadViews([data as UploadRow]);
    return {
      ...base,
      message: [FX_TEXT.laid(work.effects?.length ?? 0), work.failed ? `${work.failed} ما ضبطت.` : ""].filter(Boolean).join(" "),
      upload_id: v.id,
      effects: (work.effects ?? []).map((e) => ({ at_seconds: e.at, name: e.name })),
      items: [{ kind: "video", name: v.fileName, url: v.url, download: v.url }],
    };
  },
};

export const TOOLS: ToolDef[] = [
  videoEffects,
  command,
  balance,
  addFile,
  uploadPage,
  myFiles,
  generators,
  styles,
  voices,
  generate,
  generateMany,
  batchStatus,
  jobStatus,
  carouselChat,
  carouselProduce,
  carouselMedia,
  carouselChats,
  designChat,
  designChats,
  studentNew,
  studentList,
  haidaraNew,
  haidaraList,
  ...ANIME_TOOLS,
  sheikhAsk,
];
