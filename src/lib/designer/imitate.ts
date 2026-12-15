// «المصمم الذكي» · «🎯 قلّد أي تصميم» on the server: the design the person likes is read (Claude plans its layers),
// taken apart into named layers (Nano Banana 3's layer decomposition on fal) and kept as a design of its own chat; then a
// layer's words are retyped in its own typeface, or a layer is replaced by what the person describes (Nano Banana 3's edit
// on fal), one layer at a time. Hiding a layer and putting the layers back together happen in the browser, for nothing.
// Pure parts and prices: config/designer-imitate.ts. Server only; needs FAL_KEY and ANTHROPIC_API_KEY.

import { randomUUID } from "crypto";
import sharp, { type OverlayOptions } from "sharp";
import { UserError } from "@/lib/api";
import { refundCoins, reserveCoins, settleCoins } from "@/lib/coins";
import { callClaudeJson, claudeCost, isLeader } from "@/lib/film/anthropic";
import { falFile, falReady, falRun } from "@/lib/jawad/server/providers/fal";
import { ProviderError } from "@/lib/jawad/server/providers/common";
import { JAWAD_BUCKET } from "@/lib/jawad/server/runtime";
import { storage } from "@/lib/storage";
import { NB3_MODELS } from "@config/jawad/nano-banana-3";
import { DEFAULT_PLAN, IMITATE, READ_USD, editUsd, retextCeilingUsd, retextTries, dominantInk, readBest, hasRealAlpha, inkOf, keyWhite, recolor, fitInto, layerBox, placeLayer, type PlaceStep, isImitateKind, isWordKind, nearestNb3Aspect, pickBackground, readWants, softKeyWhite, planDescriptions, readPlan, replacePrompt, retextPrompt, splitUsd, type ImitateKind, type PlanLayer } from "@config/designer-imitate";
import { deleteChat, getChat, lastDesignAt, saveChat, type Turn } from "./chats";
import { addFile, fileBytes, fileLinks, uploadBytes } from "./files";
import { layerId, type Design, type ImageLayer } from "./layers";
import { cutPlace, nearestAspect } from "./split";

export const imitateReady = () => falReady() && Boolean(process.env.ANTHROPIC_API_KEY);

// ───────────── reading the design: the plan of layers ─────────────

const PLAN_SYSTEM = `You look at a FINISHED design (a poster, an invitation, a card, a thumbnail, a social post) that a person likes and wants to make their own version of. Plan how to TAKE IT APART into ${IMITATE.minLayers} to ${IMITATE.maxLayers} layers, back to front, so each layer is something the person would change as ONE unit.

Rules:
- Layer 1 is ALWAYS the clean background alone: the scenery, sky, patterns and borders, with NOTHING laid over it (no people, no words, no logo). Say that in its description.
- The other layers are what stands over it, grouped the way a person thinks: the main title; the other words and badges; the logo; the people or their photos; the main landmark or object; the frames or panels; the information bar. Never one layer per word.
- "kind": background (layer 1 only), title, text, info, people, scene, logo, frame, other.
- "name": two or three ARABIC words the person reads in a list.
- "what": ONE ENGLISH sentence saying what is in this layer and ONLY this layer, concrete enough that an image model can pull it out (for words: "all the invitation text lines, exactly as written"; for people: "the five men's face portraits only"; for a frame: "the empty gold arched frames, without the people inside").
- At most ${IMITATE.maxLayers} layers. A plain photo with nothing laid over it still gets the background and its main subject.`;

const PLAN_SCHEMA = {
  type: "object",
  required: ["layers"],
  additionalProperties: false,
  properties: {
    layers: {
      type: "array",
      items: {
        type: "object",
        required: ["kind", "name", "what"],
        additionalProperties: false,
        properties: {
          kind: { type: "string", enum: ["background", "title", "text", "info", "people", "scene", "logo", "frame", "other"] },
          name: { type: "string", description: "اسم عربي قصير" },
          what: { type: "string", description: "English: what is in this layer only" },
        },
      },
    },
  },
} as const;

async function planOf(jpegB64: string, email: string | null, wants: string): Promise<{ plan: PlanLayer[]; usd: number }> {
  try {
    const r = await callClaudeJson<{ layers: unknown[] }>({
      system: PLAN_SYSTEM,
      turns: [{ role: "user", content: [{ type: "text", text: wants ? `افصل هذا التصميم إلى طبقات مرتبة من الخلف للأمام. الشخص يبي يغيّر: «${wants}». خلّ كل شي يبي يغيّره أو يشيله في طبقة لحاله (والزخرفة والإطارات حول الصور في طبقة غير الصور، وكل سطر مطلوب تعديله في طبقة لحاله إذا كان له مكان، والشعار لحاله)، وجمّع الباقي.` : "افصل هذا التصميم إلى طبقات مرتبة من الخلف للأمام." }, { type: "image64", data: jpegB64, mediaType: "image/jpeg" }] }],
      schema: PLAN_SCHEMA,
      maxTokens: 1800,
      effort: "medium",
      leader: isLeader(email),
    });
    const plan = readPlan(r.data);
    return { plan: plan.length ? plan : DEFAULT_PLAN, usd: claudeCost(r.usage) };
  } catch (e) {
    console.error("imitate plan", e);
    return { plan: DEFAULT_PLAN, usd: 0 };
  }
}

// ───────────── fal needs the picture by a link: kept for a short while, then removed ─────────────

async function withLinks<T>(userId: string, files: Buffer[], run: (urls: string[]) => Promise<T>): Promise<T> {
  const paths: string[] = [];
  try {
    const urls: string[] = [];
    for (const bytes of files) {
      const path = `designer/${userId}/tmp/${randomUUID()}.png`;
      const up = await storage.from(JAWAD_BUCKET).upload(path, bytes, { contentType: "image/png", upsert: false });
      if (up.error) throw new UserError("ما قدرنا نجهّز الصورة للإرسال؛ جرّب مرة ثانية.", 500);
      paths.push(path);
      const { data, error } = await storage.from(JAWAD_BUCKET).createSignedUrl(path, 1800);
      if (error || !data) throw new UserError("ما قدرنا نجهّز الصورة للإرسال؛ جرّب مرة ثانية.", 500);
      urls.push(data.signedUrl);
    }
    return await run(urls);
  } finally {
    if (paths.length) await storage.from(JAWAD_BUCKET).remove(paths).catch(() => null);
  }
}
const withLink = <T,>(userId: string, bytes: Buffer, run: (url: string) => Promise<T>) => withLinks(userId, [bytes], (urls) => run(urls[0]));

const friendly = (e: unknown, what: string) => (e instanceof UserError ? e : new UserError(e instanceof ProviderError && e.outcome !== "unknown" ? `${what}: تعذّر التنفيذ عند المزوّد؛ جرّب مرة ثانية.` : `${what} أخذ وقت أطول من المتوقع؛ جرّب مرة ثانية.`, 502));

// ───────────── the view the page gets ─────────────

export type DesignView = Design & { artworkUrl: string | null; imitateUrl?: string | null; finalUrl?: string | null; layers: (Design["layers"][number] & { url?: string | null })[] };

async function viewOf(userId: string, chatId: string, d: Design): Promise<DesignView> {
  const links = await fileLinks(userId, chatId);
  return { ...d, artworkUrl: d.artwork ? links.get(d.artwork) ?? null : null, imitateUrl: d.imitateOf ? links.get(d.imitateOf) ?? null : null, layers: d.layers.map((l) => (l.kind === "image" ? { ...l, url: links.get(l.fileId) ?? null } : l)) };
}

// ───────────── step 1: take the design apart ─────────────

/** The design the person uploaded, taken apart into named layers, as a new conversation of its own. */
export async function imitateSplit(user: { id: string; email?: string | null }, uploadId: string, wantsIn = ""): Promise<{ chatId: string; design: DesignView }> {
  if (!imitateReady()) throw new UserError("«قلّد تصميم» غير مفعّل على الخادم حاليًا.", 503);
  const up = await uploadBytes(user.id, uploadId);
  if (!up) throw new UserError("ما لقينا هذي الصورة بين مرفقاتك.", 404);
  const email = user.email ?? null;
  const wants = readWants(wantsIn);

  // the design at the working size (upright), and a small copy for Claude to look at
  const ref = await sharp(up.bytes, { failOn: "none" }).rotate().resize({ width: IMITATE.side, height: IMITATE.side, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  const meta = await sharp(ref).metadata();
  const width = meta.width ?? 1024;
  const height = meta.height ?? 1024;
  const small = await sharp(ref).resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();

  const job = `imitate-${randomUUID()}`;
  await reserveCoins(user, job, READ_USD + splitUsd(IMITATE.maxLayers), "قلّد تصميم: فصل التصميم إلى طبقات", "image");
  const first: Turn = { role: "user", text: wants ? `🎯 أبي أقلّد هذا التصميم: ${wants}` : "🎯 أبي أقلّد هذا التصميم", files: [{ id: uploadId, kind: "image", name: up.name.slice(0, 200), durationMs: null }] };
  let chatId: string | null = null;
  try {
    chatId = await saveChat(user.id, null, { messages: [first] });
    const { plan, usd: readUsd } = await planOf(small.toString("base64"), email, wants);
    const reference = await addFile({ userId: user.id, chatId, bytes: ref, name: `reference-${uploadId.slice(0, 8)}`, role: "artwork", width, height, meta: { from: uploadId, reference: true } });

    const out = await withLink(user.id, ref, async (url) => {
      try {
        return await falRun<{ layers?: { url?: string }[] }>(NB3_MODELS.layers, { image_url: url, layers: planDescriptions(plan), resolution: "2K", thinking_level: "high", aspect_ratio: nearestNb3Aspect(width, height) }, 285_000);
      } catch (e) {
        throw friendly(e, "فصل التصميم");
      }
    });
    const links = (out.layers ?? []).map((l) => l.url).filter((u): u is string => typeof u === "string");
    if (links.length < 2) throw new UserError("ما رجع الفصل بطبقات؛ جرّب مرة ثانية أو بتصميم ثاني.", 502);
    const buffers = await Promise.all(links.map((u) => falFile(u)));

    // one of them is the clean background (the design's artwork; fal returns it last): the one that covers the canvas;
    // each of the others is trimmed to its own box and placed, and takes the plan's names in order
    const coverage = await Promise.all(buffers.map(async (b) => {
      const st = await sharp(b).ensureAlpha().stats();
      return (st.channels[3]?.mean ?? 255) / 255;
    }));
    const bgAt = pickBackground(coverage);
    const bgBuffer = buffers[bgAt];
    const parts = buffers.filter((_, i) => i !== bgAt);
    const bgMeta = await sharp(bgBuffer).metadata();
    const W = bgMeta.width ?? width;
    const H = bgMeta.height ?? height;
    const bg = await addFile({ userId: user.id, chatId, bytes: await sharp(bgBuffer).png().toBuffer(), name: "background", role: "artwork", width: W, height: H, meta: { from: uploadId, imitate: true, layer: 0 } });
    const layers: ImageLayer[] = [];
    for (const [i, buf] of parts.entries()) {
      const info = plan[i + 1];
      const full = await sharp(buf).metadata();
      const trimmed = await sharp(buf).trim({ threshold: 8 }).png().toBuffer({ resolveWithObject: true }).catch(() => null);
      if (!trimmed || trimmed.info.width < 8 || trimmed.info.height < 8) continue;
      const at = cutPlace(full, trimmed, { width: full.width ?? W, height: full.height ?? H });
      const f = await addFile({ userId: user.id, chatId, bytes: at.bytes, name: `layer-${i + 1}`, role: "cutout", width: at.width, height: at.height, meta: { from: uploadId, imitate: true, layer: i + 1 } });
      const kind: ImitateKind = info && isImitateKind(info.kind) ? info.kind : "other";
      layers.push({ id: layerId(), kind: "image", fileId: f.id, x: at.x, y: at.y, w: at.w, rotate: 0, opacity: 1, flip: false, clip: false, name: info?.name ?? `طبقة ${i + 1}`, ikind: kind });
    }
    if (!layers.length) throw new UserError("ما طلع في التصميم عناصر نفصلها؛ جرّب تصميمًا ثانيًا.", 502);
    const design: Design = { id: randomUUID().slice(0, 8), aspect: nearestAspect(W, H), width: W, height: H, artwork: bg.id, textMode: "layers", layers, state: "ready", splitOf: uploadId, imitateOf: reference.id };
    const answer: Turn = { role: "assistant", text: `فككت التصميم إلى ${layers.length + 1} طبقات. اضغط على أي طبقة وسوّ فيها اللي تبي، وبعدها حمّل التصميم.`, design };
    await saveChat(user.id, chatId, { messages: [first, answer], addUsd: readUsd });
    await settleCoins(job, readUsd + splitUsd(layers.length + 1), "image");
    return { chatId, design: await viewOf(user.id, chatId, design) };
  } catch (e) {
    await refundCoins(job).catch(() => null);
    if (chatId) await deleteChat(user.id, chatId).catch(() => null);
    throw e instanceof UserError ? e : friendly(e, "فصل التصميم");
  }
}

// ───────────── step 2: change a layer ─────────────

export type EditAsk = { op: "retext"; words: string } | { op: "replace"; ask: string } | { op: "swap"; uploadId: string } | { op: "place"; step: PlaceStep } | { op: "hide" | "show" };

/** A layer's own file, upright, on the working canvas it belongs to. */
async function layerBytes(userId: string, design: Design, id: string): Promise<{ bytes: Buffer; layer: ImageLayer | null }> {
  if (id === "bg") {
    if (!design.artwork) throw new UserError("ما فيه خلفية.", 409);
    const f = await fileBytes(userId, design.artwork);
    if (!f) throw new UserError("ما لقينا ملف الخلفية.", 404);
    return { bytes: f, layer: null };
  }
  const layer = design.layers.find((l): l is ImageLayer => l.kind === "image" && l.id === id);
  if (!layer) throw new UserError("ما لقينا هذي الطبقة.", 404);
  const f = await fileBytes(userId, layer.fileId);
  if (!f) throw new UserError("ما لقينا ملف الطبقة.", 404);
  return { bytes: f, layer };
}


/** Several tries at the same words: Claude looks at the old words and the tries and picks the one in the old hand that spells them right. */
async function judge(reference: Buffer, tries: Buffer[], words: string, email: string | null): Promise<number> {
  try {
    const flat = async (b: Buffer) => (await sharp(b).flatten({ background: "#ffffff" }).resize({ width: 900, height: 900, fit: "inside" }).jpeg({ quality: 82 }).toBuffer()).toString("base64");
    const content: ({ type: "text"; text: string } | { type: "image64"; data: string; mediaType: "image/jpeg" })[] = [
      { type: "text", text: `الصورة الأولى هي الخط الأصلي (المرجع). الصور بعدها (${tries.length}) محاولات لكتابة «${words.replace(/\n/g, " / ")}» بنفس اليد. اختر المحاولة الأفضل: أولًا الحروف صحيحة ومقروءة وكل نقطة في مكانها (الياء الأخيرة نقطتان تحتها)، وثانيًا أقرب لقلم المرجع وتباين سمكه وانسيابه وحجم كلمته الكبيرة وعبارته الصغيرة. أجب برقم المحاولة (١ إلى ${tries.length}).` },
      { type: "image64", data: await flat(reference), mediaType: "image/jpeg" },
      ...(await Promise.all(tries.map(async (t) => ({ type: "image64" as const, data: await flat(t), mediaType: "image/jpeg" as const })))),
    ];
    const r = await callClaudeJson<{ best: number }>({
      system: "You are a strict judge of Arabic calligraphy: correct letters and dots first, then likeness to the reference hand.",
      turns: [{ role: "user", content }],
      schema: { type: "object", required: ["best"], additionalProperties: false, properties: { best: { type: "integer", description: "1-based number of the best try" } } },
      maxTokens: 200,
      effort: "low",
      leader: isLeader(email),
    });
    return readBest(r.data, tries.length);
  } catch (e) {
    console.error("imitate judge", e);
    return 0;
  }
}

/** Changes one layer of the person's design; returns the design as the page shows it. */
export async function imitateEdit(user: { id: string; email?: string | null }, chatId: string, id: string, ask: EditAsk): Promise<DesignView> {
  const email = user.email ?? null;
  const chat = await getChat(user.id, chatId);
  if (!chat) throw new UserError("ما لقينا هذي المحادثة.", 404);
  const at = lastDesignAt(chat.messages);
  if (at < 0) throw new UserError("ما فيه تصميم في هذي المحادثة.", 409);
  const design = chat.messages[at].design!;
  const save = async (d: Design) => {
    const messages = [...chat.messages];
    messages[at] = { ...messages[at], design: d };
    await saveChat(user.id, chatId, { messages });
    return viewOf(user.id, chatId, d);
  };

  // hiding and bringing back cost nothing and send nothing
  if (ask.op === "hide" || ask.op === "show") {
    const target = design.layers.find((l) => l.kind === "image" && l.id === id);
    if (!target) throw new UserError("ما لقينا هذي الطبقة.", 404);
    return save({ ...design, layers: design.layers.map((l) => (l.id === id && l.kind === "image" ? { ...l, hidden: ask.op === "hide" ? true : undefined } : l)) });
  }
  // «تكبير / تصغير / تحريك»: a step on a layer's place and size, free
  if (ask.op === "place") {
    const target = design.layers.find((l) => l.kind === "image" && l.id === id);
    if (!target || target.kind !== "image") throw new UserError("ما لقينا هذي الطبقة.", 404);
    const next = placeLayer(target, ask.step);
    return save({ ...design, layers: design.layers.map((l) => (l.id === id && l.kind === "image" ? { ...l, ...next } : l)) });
  }
  // «ضع صورتي»: the person's own picture takes the layer's place — nothing is generated, so nothing is charged
  if (ask.op === "swap") {
    const { bytes: oldBytes, layer: target } = await layerBytes(user.id, design, id);
    if (!target) throw new UserError("الصورة تنحط مكان طبقة، مو الخلفية.", 400);
    const up = await uploadBytes(user.id, ask.uploadId);
    if (!up) throw new UserError("ما لقينا هذي الصورة بين مرفقاتك.", 404);
    const upright = await sharp(up.bytes, { failOn: "none" }).rotate().resize({ width: IMITATE.side, height: IMITATE.side, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    // a flat picture on white (a logo saved as a file) gets its white taken out softly; one with transparency stays as it is
    const rgba = hasRealAlpha(upright.data) ? upright.data : softKeyWhite(upright.data);
    const trimmed = await sharp(rgba, { raw: { width: upright.info.width, height: upright.info.height, channels: 4 } }).png().trim({ threshold: 6 }).toBuffer({ resolveWithObject: true }).catch(() => null);
    if (!trimmed || trimmed.info.width < 8 || trimmed.info.height < 8) throw new UserError("ما قدرنا نقرأ الصورة؛ جرّب صورة ثانية.", 400);
    const oldMeta = await sharp(oldBytes).metadata();
    const f = await addFile({ userId: user.id, chatId, bytes: trimmed.data, name: `mine-${target.id}`, role: "cutout", width: trimmed.info.width, height: trimmed.info.height, meta: { swap: target.id, from: ask.uploadId } });
    const w = fitInto({ w: oldMeta.width ?? 1, h: oldMeta.height ?? 1 }, target.w, { w: trimmed.info.width, h: trimmed.info.height }, design.width);
    return save({ ...design, layers: design.layers.map((l) => (l.id === target.id && l.kind === "image" ? { ...l, fileId: f.id, w } : l)) });
  }
  if (!falReady()) throw new UserError("تعديل الطبقات غير مفعّل على الخادم حاليًا.", 503);
  const { bytes, layer } = await layerBytes(user.id, design, id);
  const meta = await sharp(bytes).metadata();
  const w = meta.width ?? 1024;
  const h = meta.height ?? 1024;

  const job = `imitate-edit-${randomUUID()}`;
  const tries = ask.op === "retext" && layer ? retextTries(layer.ikind ?? "other") : 1;
  const price = ask.op === "retext" ? retextCeilingUsd(tries) : editUsd;
  await reserveCoins(user, job, price, ask.op === "retext" ? "قلّد تصميم: كتابة كلام جديد بنفس الخط" : "قلّد تصميم: تبديل طبقة", "image");
  try {
    if (ask.op === "retext") {
      const words = ask.words.replace(/\r/g, "").trim().slice(0, IMITATE.wordsMax);
      if (!words) throw new UserError("اكتب الكلام الجديد.", 400);
      if (!layer) throw new UserError("الكلام يتغيّر في طبقات الكلام، مو في الخلفية.", 400);
      const raw = await sharp(bytes).ensureAlpha().raw().toBuffer();
      // the ink is the colour the words had in the ORIGINAL design (a layer already retyped carries the model's shade, not the original's)
      let ink = inkOf(raw);
      if (design.imitateOf) {
        const original = await fileBytes(user.id, design.imitateOf);
        if (original) {
          const ob = layerBox(layer, design, { width: w, height: h });
          const left = Math.max(0, Math.min(design.width - 2, ob.left)), top = Math.max(0, Math.min(design.height - 2, ob.top));
          const region = await sharp(original).resize(design.width, design.height, { fit: "fill" }).extract({ left, top, width: Math.max(2, Math.min(ob.width, design.width - left)), height: Math.max(2, Math.min(ob.height, design.height - top)) }).ensureAlpha().raw().toBuffer();
          ink = dominantInk(region) ?? ink;
        }
      }
      // the old words, trimmed, on white, are the hand's reference
      const crop = await sharp(bytes).trim({ threshold: 8 }).extend({ top: 30, bottom: 30, left: 40, right: 40, background: { r: 0, g: 0, b: 0, alpha: 0 } }).flatten({ background: "#ffffff" }).png().toBuffer({ resolveWithObject: true });
      const drawn = await withLink(user.id, crop.data, async (url) => {
        try {
          const out = await falRun<{ images?: { url?: string }[] }>(NB3_MODELS.edit, { prompt: retextPrompt(words), image_urls: [url], aspect_ratio: nearestNb3Aspect(crop.info.width, crop.info.height), resolution: "2K", num_images: tries, output_format: "png", background: "transparent", thinking_level: "high" }, 270_000);
          const urls = (out.images ?? []).map((i) => i.url).filter((u): u is string => typeof u === "string");
          if (!urls.length) throw new UserError("ما رجعت الكتابة الجديدة؛ جرّب مرة ثانية.", 502);
          const files = await Promise.all(urls.map((u) => falFile(u)));
          return files.length > 1 ? files[await judge(crop.data, files, words, email)] : files[0];
        } catch (e) {
          throw friendly(e, "كتابة الكلام الجديد");
        }
      });
      const { data, info } = await sharp(drawn).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      // the words come back in the OLD words' own colour (the model drifts to a nearby shade)
      const rgba = recolor(hasRealAlpha(data) ? data : keyWhite(data, 4, ink), ink);
      const trimmed = await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } }).png().trim({ threshold: 6 }).toBuffer({ resolveWithObject: true }).catch(() => null);
      if (!trimmed || trimmed.info.width < 8) throw new UserError("ما طلعت كتابة واضحة؛ جرّب مرة ثانية أو بكلام ثاني.", 502);
      const f = await addFile({ userId: user.id, chatId, bytes: trimmed.data, name: `words-${layer.id}`, role: "cutout", width: trimmed.info.width, height: trimmed.info.height, meta: { retext: layer.id, words } });
      // the new words keep the old words' place and width
      const next = design.layers.map((l) => (l.id === layer.id && l.kind === "image" ? { ...l, fileId: f.id } : l));
      await settleCoins(job, price, "image");
      return await save({ ...design, layers: next });
    }

    const request = ask.op === "replace" ? ask.ask.replace(/\s+/g, " ").trim().slice(0, IMITATE.askMax) : "";
    if (!request) throw new UserError("اكتب وش تبي يصير مكانها.", 400);
    const transparent = layer !== null;
    const ref = await sharp(bytes).flatten({ background: "#ffffff" }).png().toBuffer();
    // the background also gets the ORIGINAL design (@image2) to bring back from what a change lost (swirls, a band)
    const original = !layer && design.imitateOf ? await fileBytes(user.id, design.imitateOf) : null;
    const made = await withLinks(user.id, original ? [ref, await sharp(original).flatten({ background: "#ffffff" }).png().toBuffer()] : [ref], async (urls) => {
      try {
        const out = await falRun<{ images?: { url?: string }[] }>(NB3_MODELS.edit, { prompt: replacePrompt(request, transparent, urls.length > 1), image_urls: urls, aspect_ratio: nearestNb3Aspect(w, h), resolution: "2K", num_images: 1, output_format: "png", background: transparent ? "transparent" : "auto", thinking_level: "medium" }, 270_000);
        const u = out.images?.[0]?.url;
        if (!u) throw new UserError("ما رجعت النتيجة؛ جرّب مرة ثانية.", 502);
        return await falFile(u);
      } catch (e) {
        throw friendly(e, "تبديل الطبقة");
      }
    });
    // the result takes the layer's own pixel size, so its place and size on the design stay the same
    let fitted = await sharp(made).resize(w, h, { fit: "fill" }).png().toBuffer();
    // a layer of words comes back on white (flat colour): the white is keyed out, in the layer's own ink
    if (layer && isWordKind((layer.ikind as ImitateKind) ?? "other")) {
      const old = await sharp(bytes).ensureAlpha().raw().toBuffer();
      const { data, info } = await sharp(fitted).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      if (!hasRealAlpha(data)) fitted = await sharp(keyWhite(data, 4, inkOf(old)), { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
    }
    const f = await addFile({ userId: user.id, chatId, bytes: fitted, name: layer ? `replaced-${layer.id}` : "background", role: layer ? "cutout" : "artwork", width: w, height: h, meta: { replace: id, ask: request } });
    await settleCoins(job, editUsd, "image");
    if (!layer) return await save({ ...design, artwork: f.id });
    return await save({ ...design, layers: design.layers.map((l) => (l.id === id && l.kind === "image" ? { ...l, fileId: f.id } : l)) });
  } catch (e) {
    await refundCoins(job).catch(() => null);
    throw e instanceof UserError ? e : friendly(e, "تعديل الطبقة");
  }
}

// ───────────── the PNG: the layers put together on the server (a page cannot draw pictures from the storage and save them) ─────────────

/** The design as one PNG at its own size: the background, then every layer that is not hidden, in its place. Kept as the design's final. */
export async function imitateExport(user: { id: string }, chatId: string): Promise<Buffer> {
  const chat = await getChat(user.id, chatId);
  if (!chat) throw new UserError("ما لقينا هذي المحادثة.", 404);
  const at = lastDesignAt(chat.messages);
  if (at < 0) throw new UserError("ما فيه تصميم في هذي المحادثة.", 409);
  const design = chat.messages[at].design!;
  if (!design.artwork) throw new UserError("ما فيه خلفية للتصميم.", 409);
  const bg = await fileBytes(user.id, design.artwork);
  if (!bg) throw new UserError("ما لقينا ملف الخلفية.", 404);
  const base = await sharp(bg).resize(design.width, design.height, { fit: "fill" }).ensureAlpha().png().toBuffer();
  const parts: OverlayOptions[] = [];
  for (const l of design.layers) {
    if (l.kind !== "image" || l.hidden) continue;
    const file = await fileBytes(user.id, l.fileId);
    if (!file) continue;
    const meta = await sharp(file).metadata();
    const box = layerBox(l, design, { width: meta.width ?? 1, height: meta.height ?? 1 });
    let img = sharp(file).ensureAlpha().resize(box.width, box.height, { fit: "fill" });
    if (l.flip) img = img.flop();
    if (l.opacity < 1) img = img.linear([1, 1, 1, l.opacity], [0, 0, 0, 0]);
    let buf = await img.png().toBuffer();
    let { left, top } = box;
    if (l.rotate) {
      // turned about its centre: the turned picture is larger, so its corner moves
      const turned = await sharp(buf).rotate(l.rotate, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer({ resolveWithObject: true });
      left = Math.round(left + box.width / 2 - turned.info.width / 2);
      top = Math.round(top + box.height / 2 - turned.info.height / 2);
      buf = turned.data;
    }
    parts.push({ input: buf, left, top });
  }
  // an overlay may not reach beyond the design: what leaves it is cropped first
  const fitted: OverlayOptions[] = [];
  for (const p of parts) {
    const m = await sharp(p.input as Buffer).metadata();
    const w = m.width ?? 1, h = m.height ?? 1, l0 = p.left ?? 0, t0 = p.top ?? 0;
    const cropL = Math.max(0, -l0), cropT = Math.max(0, -t0);
    const cropW = Math.min(w - cropL, design.width - Math.max(0, l0)), cropH = Math.min(h - cropT, design.height - Math.max(0, t0));
    if (cropW < 1 || cropH < 1) continue;
    const buf = cropL || cropT || cropW < w || cropH < h ? await sharp(p.input as Buffer).extract({ left: cropL, top: cropT, width: cropW, height: cropH }).png().toBuffer() : (p.input as Buffer);
    fitted.push({ input: buf, left: Math.max(0, l0), top: Math.max(0, t0) });
  }
  const png = await sharp(base).composite(fitted).png().toBuffer();
  const saved = await addFile({ userId: user.id, chatId, bytes: png, name: `design-${design.id}`, role: "final", width: design.width, height: design.height });
  const messages = [...chat.messages];
  messages[at] = { ...messages[at], design: { ...design, final: saved.id } };
  await saveChat(user.id, chatId, { messages });
  return png;
}
