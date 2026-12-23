// «الطالب الذكي» before signing in: the visitor talks with صادق at once, a few messages are answered free, and signing in
// moves the whole conversation (its messages, its files and the message that was waiting) into the account. The rules and
// the words are in config/jawad/student-guest.ts. Server only.
//
// • Who a visitor is: a random id in a signed, httpOnly, first-party cookie (no third-party cookie anywhere). A signed,
//   dated `handoff` of it opens the same conversation in another browser: Instagram's own browser refuses Google's sign-in.
// • Where it is kept: one JSON and its files under guest/<day>/ in the section's private bucket, swept with the section's
//   other material (cleanup.ts).
// • What is counted: every answer, file and voice note writes a row in student_visits (its path starts with /guest/), then
//   the rows are counted — the visitor's, the address's in 24 hours, everyone's in 24 hours — and a row over a limit is
//   taken back. Written first and counted after, so two at the same moment never pass a limit; a count that cannot be read
//   gives nothing free. The address itself is never stored, only a keyed hash of it.

import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { UserError } from "@/lib/api";
import { sniff } from "@/lib/jawad/media";
import { isPublicOpen } from "@/lib/launch";
import { storage } from "@/lib/storage";
import { aboutFile, GUEST, guestCheckOptions, guestMove, guestOpening, guestOptions, GUEST_NOTE, mayGoOn, pageAsk, type GuestLogin, type GuestMove, type GuestView } from "@config/jawad/student-guest";
import { newTalk, OPENING, readTalk, sadiq, userMsg, type TalkState } from "@config/jawad/student-talk";
import { readBrief, STUDENT } from "@config/jawad/student";
import { PUBLIC_PERMS } from "@config/access";
import { projectAction } from "./actions";
import { askJson, type StudentPart } from "./claude";
import { getFile, putFile, sdb, signFile, type Project } from "./db";
import { cleanDrawing } from "./drawing";
import { pdfPageCount } from "./extract";
import type { Block, Doc } from "./model";
import { checkOf } from "./quiz";
import { missed, resultOutput, saveTalk, turnSchema, turnSystem, type Turn } from "./talk";

type Body = Record<string, unknown>;

interface GuestFile {
  id: string;
  kind: "image" | "pdf";
  name: string;
  mime: string;
  path: string;
  bytes: number;
  pages: number;
  /** pending: not arrived yet · ready · held: a long PDF, read after signing in */
  status: "pending" | "ready" | "held";
}

interface GuestState {
  v: 1;
  /** the visitor whose free messages this conversation uses, when it was carried on from theirs (another browser) */
  root?: string;
  talk: TalkState;
  files: GuestFile[];
  login: GuestLogin | null;
  /** what the free answers cost us so far (USD) */
  usd: number;
  /** the last message's key: sent twice (a lost connection), it is answered once */
  key?: string;
  /** moved into an account */
  claimed?: { projectId: string; userId: string };
}

// ───────────────────────────── who the visitor is ─────────────────────────────

const secret = () => process.env.JAWAD_WEBHOOK_SECRET || createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update("student-guest").digest("hex");
const mac = (what: string) => createHmac("sha256", secret()).update(what).digest("hex").slice(0, 40);
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** The day it began and 24 random characters: the day is the folder it is kept in, and swept with. */
export const newGuestId = (now = Date.now()) => `${new Date(now).toISOString().slice(0, 10).replace(/-/g, "")}${randomBytes(12).toString("hex")}`;
const ID = /^20\d{6}[0-9a-f]{24}$/;

export const guestCookie = (gid: string) => `${gid}.${mac(`cookie:${gid}`)}`;
export function readGuestCookie(v: string | undefined): string | null {
  const [gid, sig] = String(v ?? "").split(".");
  return ID.test(gid) && sig && same(sig, mac(`cookie:${gid}`)) ? gid : null;
}

/** A link of the conversation for another browser: for the minutes it takes to open it there. */
const HANDOFF_MS = 3 * 3600_000;
export function guestHandoff(gid: string, now = Date.now()) {
  const until = (now + HANDOFF_MS).toString(36);
  return `${gid}.${until}.${mac(`handoff:${gid}:${until}`)}`;
}
export function readHandoff(v: string | null | undefined, now = Date.now()): string | null {
  const [gid, until, sig] = String(v ?? "").split(".");
  return ID.test(gid) && until && sig && same(sig, mac(`handoff:${gid}:${until}`)) && parseInt(until, 36) > now ? gid : null;
}

export const guestId = async () => readGuestCookie((await cookies()).get(GUEST.cookie)?.value);
export const guestCookieOptions = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: GUEST.keepDays * 86400 };

/** The section is open to visitors: the site's launch switch is on (and the section is one it opens). */
export const guestsWelcome = async () => (PUBLIC_PERMS as readonly string[]).includes("student") && (await isPublicOpen().catch(() => false));

// ───────────────────────────── the counting ─────────────────────────────

type Kind = "talk" | "file" | "voice";
/** Rows of the visitors' use in student_visits (the statistics page leaves them out: insights.ts). */
export const GUEST_PATHS = "/guest/";
const LIMITS: Record<Kind, { mine: number; address: number; all: number | null }> = {
  talk: { mine: GUEST.free, address: GUEST.perIpDay, all: GUEST.perDay },
  file: { mine: GUEST.files, address: GUEST.uploadsPerIpDay, all: null },
  voice: { mine: GUEST.voices, address: GUEST.uploadsPerIpDay, all: null },
};
const DAY = 24 * 3600_000;

/** One home's IPv6 addresses change by the minute: its network (the first half) is what is counted. */
export function network(ip: string) {
  if (!ip.includes(":") || /^::ffff:\d+\./i.test(ip)) return ip.replace(/^::ffff:/i, "");
  const [head, tail] = ip.split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "").toLowerCase()).join(":");
}

const visitorOf = (gid: string) => mac(`visitor:${gid}`);
const rows = () => sdb().from("student_visits").select("id", { count: "exact", head: true });
async function counted(q: PromiseLike<{ count: number | null; error: unknown }>) {
  const { count, error } = await q;
  return error || count === null ? null : count;
}
const mineUsed = (gid: string, kind: Kind) =>
  counted(rows().eq("visitor", visitorOf(gid)).like("path", `${GUEST_PATHS}${kind}/%`).gte("created_at", new Date(Date.now() - (GUEST.keepDays + 1) * DAY).toISOString()));

const countedAs = (gid: string, s: GuestState) => s.root ?? gid;

type Spent = { ok: true; left: number; undo: () => Promise<void> } | { ok: false; why: "free" | "busy" };
/** Takes one from the visitor's free messages (or files, or voice notes); refused when any limit is reached. */
export async function spend(kind: Kind, gid: string, ip: string): Promise<Spent> {
  const limit = LIMITS[kind];
  const path = `${GUEST_PATHS}${kind}/${mac(`address:${network(ip)}`)}`;
  const { data, error } = await sdb().from("student_visits").insert({ user_id: null, visitor: visitorOf(gid), path }).select("id").single();
  if (error || !data) {
    console.error("student guest count", (error as { message?: string } | null)?.message);
    return { ok: false, why: "busy" };
  }
  const undo = async () => void (await sdb().from("student_visits").delete().eq("id", data.id));
  const since = new Date(Date.now() - DAY).toISOString();
  const [mine, address, all] = await Promise.all([
    mineUsed(gid, kind),
    counted(rows().eq("path", path).gte("created_at", since)),
    limit.all === null ? 0 : counted(rows().like("path", `${GUEST_PATHS}${kind}/%`).gte("created_at", since)),
  ]);
  if (mine !== null && mine > limit.mine) {
    await undo();
    return { ok: false, why: "free" };
  }
  if (mine === null || address === null || all === null || address > limit.address || (limit.all !== null && all > limit.all)) {
    await undo();
    return { ok: false, why: "busy" };
  }
  return { ok: true, left: limit.mine - mine, undo };
}

// ───────────────────────────── the conversation ─────────────────────────────

const folder = (gid: string) => `guest/${gid.slice(0, 4)}-${gid.slice(4, 6)}-${gid.slice(6, 8)}`;
const statePath = (gid: string) => `${folder(gid)}/${gid}.json`;

const fresh = (): GuestState => ({ v: 1, talk: { ...newTalk(), messages: [sadiq(OPENING, { options: guestOpening() })] }, files: [], login: null, usd: 0 });

async function load(gid: string): Promise<GuestState | null> {
  const { data, error } = await storage.from(STUDENT.bucket).download(statePath(gid));
  if (error || !data) {
    // not begun yet; anything else is a fault, never an empty conversation written over the real one
    if (error?.statusCode === "404") return null;
    throw new Error(`student guest: ${error?.message ?? "no data"}`);
  }
  const s = JSON.parse(Buffer.from(await data.arrayBuffer()).toString("utf8")) as GuestState;
  const talk = readTalk(s.talk);
  return s.v === 1 && talk ? { ...s, talk } : null;
}
const save = (gid: string, s: GuestState) => putFile(statePath(gid), JSON.stringify(s), "application/json");

function viewOf(gid: string | null, s: GuestState, left: number): GuestView {
  return {
    messages: s.talk.messages,
    files: s.files.filter((f) => f.status !== "pending").map((f) => ({ id: f.id, kind: f.kind, name: f.name, pages: f.pages, ready: f.status === "ready" })),
    left,
    login: s.login,
    handoff: gid ? guestHandoff(gid) : null,
  };
}
const leftOf = async (gid: string, s: GuestState) => {
  const n = await mineUsed(countedAs(gid, s), "talk").catch(() => null);
  return n === null ? 0 : Math.max(0, GUEST.free - n);
};

/** What the page opens with: the conversation of this browser, or the first message. */
export async function guestView(gid: string | null): Promise<GuestView> {
  const s = gid ? await load(gid).catch(() => null) : null;
  if (!gid || !s) return viewOf(null, fresh(), GUEST.free);
  // moved to an account: a new conversation, on what is left of the same free messages
  if (s.claimed) return viewOf(null, fresh(), await leftOf(gid, s));
  return viewOf(gid, s, await leftOf(gid, s));
}

/**
 * The same conversation in another browser: its own copy, under its own id (whoever holds the first browser never sees what
 * is written in the second), and still the same visitor for the free messages.
 */
export async function forkGuest(gid: string): Promise<string | null> {
  const s = await load(gid);
  if (!s || s.claimed) return null;
  const id = newGuestId();
  // its own files too: signing in from one of the two moves that one's away
  const ids = new Map<string, string>();
  const files = await Promise.all(
    s.files
      .filter((f) => f.status !== "pending")
      .map(async (f) => {
        const fid = randomUUID();
        const path = `${folder(id)}/${id}-${fid}.${f.path.split(".").pop()}`;
        const { error } = await storage.from(STUDENT.bucket).copy(f.path, path);
        if (error) return null;
        ids.set(f.id, fid);
        return { ...f, id: fid, path };
      }),
  );
  const mine = (list: string[]) => list.map((x) => ids.get(x)).filter((x) => x !== undefined);
  await save(id, { ...s, root: countedAs(gid, s), files: files.filter((f) => f !== null), talk: { ...s.talk, take: mine(s.talk.take), used: mine(s.talk.used) } });
  return id;
}

/** The visitor's conversation to go on with. One that moved to an account is over: the next is new, on the same count. */
export async function openGuest(gid: string | null): Promise<{ gid: string; state: GuestState }> {
  const s = gid ? await load(gid) : null;
  if (!gid || s?.claimed) return { gid: newGuestId(), state: { ...fresh(), ...(gid && s ? { root: countedAs(gid, s) } : {}) } };
  return { gid, state: s ?? fresh() };
}

const begun = (s: GuestState) => s.talk.messages.some((m) => m.role === "user") || s.files.some((f) => f.status !== "pending") || Boolean(s.login);
/** Pages waiting to be used: arrived, and صادق has not answered about them yet. */
const waiting = (s: GuestState) => s.files.filter((f) => f.status === "ready" && !s.talk.used.includes(f.id));

/**
 * `{ action, … }` from the visitor's page; the answer is always the whole conversation:
 *   say        { text? | pick?, key }     a message, or a button
 *   file       { name, mime, bytes }      → also `upload`: where to send the file
 *   file_ok    { fileId }                 the file arrived: checked, its pages counted
 *   media      —                          a video or a recording was attached: it needs an account
 *   on         —                          goes on without what needed an account
 */
export async function guestAction({ gid, state: s }: { gid: string; state: GuestState }, ip: string, b: Body): Promise<GuestView & { upload?: { fileId: string; signedUrl: string } }> {
  switch (b.action) {
    case "say":
      return say(gid, ip, s, b);
    case "file": {
      const mime = String(b.mime ?? "");
      const kind = mime === "application/pdf" ? "pdf" : /^image\/(png|jpeg|webp)$/.test(mime) ? "image" : null;
      if (!kind) throw new UserError("الملفات المقبولة: PDF أو صور PNG / JPG / WEBP.");
      const bytes = Number(b.bytes) || 0;
      tooBig(kind, bytes);
      const r = await spend("file", countedAs(gid, s), ip);
      if (!r.ok) throw new UserError("وصلت لحد الملفات بدون تسجيل دخول. سجّل دخولك وكمّل، محادثتك محفوظة.", 403);
      const id = randomUUID();
      const ext = kind === "pdf" ? "pdf" : mime.split("/")[1].replace("jpeg", "jpg");
      const path = `${folder(gid)}/${gid}-${id}.${ext}`;
      const { data, error } = await storage.from(STUDENT.bucket).createSignedUploadUrl(path);
      if (error || !data) throw error ?? new Error("no upload link");
      s.files.push({ id, kind, name: String(b.name ?? "").slice(0, 200) || (kind === "pdf" ? "ملف" : "صورة"), mime, path, bytes, pages: 1, status: "pending" });
      await save(gid, s);
      return { ...viewOf(gid, s, await leftOf(gid, s)), upload: { fileId: id, signedUrl: data.signedUrl } };
    }
    case "file_ok":
      await arrived(gid, s, String(b.fileId ?? ""));
      break;
    case "media":
      if (!s.login || mayGoOn(s.login)) s.login = { why: "media" };
      break;
    case "on":
      if (s.login && mayGoOn(s.login)) s.login = null;
      break;
    default:
      throw new UserError("طلب غير معروف.");
  }
  await save(gid, s);
  return viewOf(gid, s, await leftOf(gid, s));
}

function tooBig(kind: GuestFile["kind"], bytes: number) {
  if (bytes > (kind === "pdf" ? GUEST.pdfBytes : GUEST.imageBytes)) throw new UserError(`حجم الملف كبير. الحد ${Math.round((kind === "pdf" ? GUEST.pdfBytes : GUEST.imageBytes) / 1e6)} ميجا بدون تسجيل دخول.`);
}

/** The file is here: what it really is (from its bytes) and its pages; a long PDF waits for the account. */
async function arrived(gid: string, s: GuestState, fileId: string) {
  const f = s.files.find((x) => x.id === fileId);
  if (!f) throw new UserError("ما لقينا هذا الملف.", 404);
  if (f.status !== "pending") return;
  const refuse = async (why: string): Promise<never> => {
    s.files = s.files.filter((x) => x !== f);
    await storage.from(STUDENT.bucket).remove([f.path]);
    await save(gid, s);
    throw new UserError(why);
  };
  const info = await storage.from(STUDENT.bucket).info(f.path);
  if (!info) throw new UserError("ما وصل الملف. جرّب رفعه مرة ثانية.");
  // (the size said before the upload is only what the browser said)
  if (info.size > (f.kind === "pdf" ? GUEST.pdfBytes : GUEST.imageBytes)) return refuse("حجم الملف كبير. سجّل دخولك أو صغّره وجرّب مرة ثانية.");
  const buf = await getFile(f.path);
  if (f.kind === "pdf") {
    if (buf.subarray(0, 1024).toString("latin1").indexOf("%PDF-") < 0) return refuse("هذا الملف ليس PDF صالحًا.");
    const pages = await pdfPageCount(buf).catch(() => 0);
    if (!pages) return refuse("تعذّر فتح ملف PDF (قد يكون محميًا بكلمة مرور أو تالفًا).");
    f.pages = pages;
  } else if (sniff(new Uint8Array(buf.subarray(0, 32)))?.kind !== "image") return refuse("هذا الملف ليس صورة PNG أو JPG أو WEBP.");
  f.bytes = buf.length;
  if (f.kind === "pdf" && f.pages > GUEST.pdfPages) {
    f.status = "held";
    s.login = { why: "pdf", file: { name: f.name, pages: f.pages } };
    return;
  }
  f.status = "ready";
  // a page sent instead of the long file: on with it
  if (s.login && mayGoOn(s.login)) s.login = null;
  const pages = waiting(s);
  s.talk.take = pages.map((x) => x.id);
  // several pictures sent together arrive one by one: one question for all of them
  const last = s.talk.messages[s.talk.messages.length - 1];
  if (last?.role === "sadiq" && last.options?.[0]?.id === "explainthis") s.talk.messages.pop();
  s.talk.messages.push(pageAsk(pages.length));
}

async function say(gid: string, ip: string, s: GuestState, b: Body): Promise<GuestView> {
  const key = String(b.key ?? "").slice(0, 80);
  if (key && key === s.key) return viewOf(gid, s, await leftOf(gid, s));
  const text = String(b.text ?? "").replace(/\r\n?/g, "\n").slice(0, 60_000).trim();
  const pick = typeof b.pick === "string" ? b.pick.slice(0, 40) : undefined;
  if (!text && !pick) throw new UserError("اكتب رسالتك.");
  const done = async (left?: number) => {
    if (key) s.key = key;
    await save(gid, s);
    return viewOf(gid, s, left ?? (await leftOf(gid, s)));
  };

  // a message already waits for the account: what is added joins it, so nothing they write is lost
  let again = "";
  if (s.login && !mayGoOn(s.login)) {
    if (text && text !== s.login.text) s.login.text = [s.login.text, text].filter(Boolean).join("\n").slice(0, 60_000);
    // too many visitors at that moment, not theirs used up: tried again now
    if (s.login.why !== "busy") return done(0);
    again = s.login.text ?? "";
  }
  if (s.login?.why === "pdf" && text && aboutFile(text) && !waiting(s).length) {
    s.login.text = text;
    return done();
  }
  s.login = null;

  const move: GuestMove = again && again.length <= GUEST.chars ? { do: "say", text: again } : guestMove({ text: again || text, pick }, { page: waiting(s).length > 0, begun: s.talk.messages.some((m) => m.role === "user") });
  if (move.do === "login") {
    s.login = { why: move.why, text: move.text };
    return done();
  }
  if (move.do === "ask") {
    s.talk.messages.push(userMsg(move.said), sadiq(move.reply));
    return done();
  }
  if (!move.text) throw new UserError("اكتب رسالتك.");
  const spent = await spend("talk", countedAs(gid, s), ip);
  if (!spent.ok) {
    s.login = { why: spent.why, text: move.text };
    return done(spent.why === "free" ? 0 : undefined);
  }
  try {
    await answer(s, move.text);
  } catch (e) {
    // our fault, never one of their free messages
    await spent.undo();
    console.error("student guest reply", e);
    throw new UserError("ما قدرت أرد الحين، وما انحسبت عليك هالرسالة. جرّب مرة ثانية.", 502);
  }
  return done(spent.left);
}

/** صادق's reply: the same instructions, corrections and drawings as after signing in, with the pages just sent. */
async function answer(s: GuestState, text: string) {
  const talk = s.talk;
  const history = talk.messages
    .slice(-10)
    .filter((m) => m.text && !m.options?.some((o) => o.group === "main"))
    .map((m) => `${m.role === "user" ? "STUDENT" : "SADIQ"}: ${m.text.slice(0, 3000)}${missed(m.check)}`)
    .join("\n");
  const pages: StudentPart[] = [];
  for (const f of s.files.filter((x) => x.status === "ready" && talk.take.includes(x.id))) {
    pages.push({ type: "text", text: `«${f.name}»:` });
    pages.push(f.kind === "image" ? { type: "image", url: await signFile(f.path, 900) } : { type: "pdf", base64: (await getFile(f.path)).toString("base64") });
  }
  const r = await askJson<Turn>({
    system: `${turnSystem(talk, false)}\n${GUEST_NOTE}`,
    parts: [
      ...(pages.length ? [{ type: "text" as const, text: "PAGES the student sent:" }, ...pages] : []),
      { type: "text", text: `${history ? `EARLIER IN THE CHAT:\n${history}\n\n` : ""}${talk.weak ? `Points they missed before: ${talk.weak}\n\n` : ""}THE STUDENT NOW SAYS:\n${text}` },
    ],
    schema: turnSchema(false),
    maxTokens: 5000,
    effort: "low",
  });
  s.usd += r.usd;
  const { data } = r;
  const drawing = cleanDrawing(data.drawing);
  const items = (data.check ?? []).filter((x) => x.question?.trim() || x.yours?.trim()).slice(0, 40);
  talk.used = [...new Set([...talk.used, ...talk.take])];
  talk.step = "done";
  talk.open = true;
  talk.messages.push(userMsg(text));
  if (items.length) {
    const check = checkOf(items, [], data);
    talk.weak = check.weak.join("، ").slice(0, 500);
    talk.messages.push(sadiq(data.reply || "صححته لك 👇", { check, options: guestCheckOptions(check.weak.length > 0), ...(drawing ? { drawing } : {}) }));
  } else talk.messages.push(sadiq(data.reply || "…", { options: guestOptions(), ...(data.verdict && data.verdict !== "none" ? { verdict: data.verdict } : {}), ...(drawing ? { drawing } : {}) }));
}

// ───────────────────────────── after signing in ─────────────────────────────

/** The account's material this conversation becomes: always the same one, so coming back twice never makes two. */
export const projectIdOf = (gid: string) => {
  const h = createHash("sha256").update(`student-guest:${gid}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

/** Is there a conversation of this browser to bring into the account? */
export async function guestWaiting(gid: string | null) {
  const s = gid ? await load(gid).catch(() => null) : null;
  return Boolean(s && !s.claimed && begun(s));
}

/** The last answer as a written result, for «PDF», the recording or the video asked for before signing in. */
export function resultOf(talk: TalkState): Doc | null {
  const m = [...talk.messages].reverse().find((x) => x.role === "sadiq" && !x.check && x.text.length > 120);
  if (!m) return null;
  const title = [...talk.messages].reverse().find((x) => x.role === "user" && x.text.length > 3)?.text.split("\n")[0].slice(0, 90) || "شرح صادق";
  const blank = { text: "", title: "", items: [], rows: [], sources: [], segments: [] };
  const blocks: Block[] = [];
  for (const line of m.text.split("\n").map((x) => x.trim()).filter(Boolean)) {
    const bullet = line.match(/^(?:[•\-–]|\d+[.)])\s+(.*)$/)?.[1];
    const last = blocks[blocks.length - 1];
    if (!bullet) blocks.push({ ...blank, t: "p", text: line });
    else if (last?.t === "list") last.items.push({ title: "", text: bullet });
    else blocks.push({ ...blank, t: "list", items: [{ title: "", text: bullet }] });
  }
  return { title, subtitle: "", chapters: [{ title, blocks }], ...(m.drawing ? { drawing: m.drawing } : {}) };
}

/**
 * The visitor signed in: the conversation becomes a material of theirs — its messages, its files, and the message that was
 * waiting, which goes through the section's ordinary way (a price is said before anything is charged). Returns the
 * material's id; null when there is nothing to bring.
 */
export async function claimGuest(user: { id: string; email?: string | null }, gid: string): Promise<string | null> {
  const s = await load(gid);
  if (!s) return null;
  if (s.claimed) return s.claimed.userId === user.id ? s.claimed.projectId : null;
  if (!begun(s)) return null;
  const id = projectIdOf(gid);
  const files = s.files.filter((f) => f.status !== "pending");
  const moved = await Promise.all(
    files.map(async (f) => {
      const to = `${user.id}/${id}/src/${f.id}.${f.path.split(".").pop()}`;
      const { error } = await storage.from(STUDENT.bucket).copy(f.path, to);
      if (error) console.error("student guest file", error.message);
      return error ? null : { ...f, path: to };
    }),
  );
  const talk: TalkState = { ...s.talk, step: "done", open: true, pending: null };
  const title = talk.messages.find((m) => m.role === "user")?.text.split("\n")[0].slice(0, 80) || files[0]?.name || "محادثة جديدة";
  const { data, error } = await sdb()
    .from("student_projects")
    .insert({ id, user_id: user.id, title, level: "", audience: "", brief: readBrief({}), branch: "student", chat: talk })
    .select("*")
    .single();
  if (error?.code === "23505") {
    // already brought (two tabs): theirs opens, someone else's never does
    const { data: old } = await sdb().from("student_projects").select("user_id").eq("id", id).maybeSingle();
    return old?.user_id === user.id ? id : null;
  }
  if (error || !data) throw error ?? new Error("no project");
  const kept = moved.filter((f) => f !== null);
  if (kept.length) {
    const { error: e2 } = await sdb()
      .from("student_sources")
      .insert(kept.map((f, ord) => ({ id: f.id, project_id: id, user_id: user.id, ord, kind: f.kind, name: f.name, path: f.path, mime: f.mime, bytes: f.bytes, pages: f.pages, status: "ready" })));
    if (e2) console.error("student guest sources", e2.message);
  }
  // it is theirs now: a second visit opens it, and nothing of it stays with the visitors' files
  await save(gid, { v: 1, ...(s.root ? { root: s.root } : {}), talk: { ...newTalk(), messages: [] }, files: [], login: null, usd: s.usd, claimed: { projectId: id, userId: user.id } });
  await storage.from(STUDENT.bucket).remove(files.map((f) => f.path)).catch(() => null);
  await goOn(user, data as Project, talk, s.login, kept.some((f) => f.status === "held")).catch(async (e) => {
    // the message still shows in the conversation, ready to be sent again
    console.error("student guest message", e);
    if (s.login?.text) await saveTalk(id, { ...talk, messages: [...talk.messages, userMsg(s.login.text), sadiq("وصلت معي رسالتك 👆 أرسلها مرة ثانية وأرد عليك.")] }).catch(() => null);
  });
  return id;
}

/** What was waiting for the account: the long file's own question, then the message. */
async function goOn(user: { id: string; email?: string | null }, p: Project, talk: TalkState, login: GuestLogin | null, held: boolean) {
  const act = (body: Body) => projectAction(user, p.id, { action: "talk", key: randomUUID().replace(/-/g, ""), ...body });
  const text = login?.text?.trim();
  // (a long file set aside for something else stays in the material, and waits)
  if (held && (!login || login.why === "pdf")) {
    // which pages of it to read is asked first; what they said about it stays above the question
    if (text) await saveTalk(p.id, { ...talk, purposeNote: text.slice(0, 1000), messages: [...talk.messages, userMsg(text)] });
    await act({ event: "material" });
    return;
  }
  if (!text) return;
  if (login?.why === "make") {
    const doc = resultOf(talk);
    if (doc) await saveTalk(p.id, { ...talk, outputId: await resultOutput(user.id, p, "explain", doc, ""), want: "explain" });
  }
  await act({ text });
}

// ───────────────────────────── the sweep ─────────────────────────────

/** The days past the section's keeping time, whole (the daily cron). */
export async function guestSweep(now = Date.now()) {
  const store = storage.from(STUDENT.bucket);
  const before = new Date(now - (GUEST.keepDays + 1) * DAY).toISOString().slice(0, 10);
  const { data: days } = await store.list("guest", { limit: 1000 });
  let removed = 0;
  for (const d of (days ?? []).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.name) && x.name < before)) {
    const { data: files } = await store.list(`guest/${d.name}`, { limit: 2000 });
    const paths = (files ?? []).filter((f) => f.id).map((f) => `guest/${d.name}/${f.name}`);
    if (paths.length) await store.remove(paths);
    removed += paths.length;
    if (removed >= 4000) break;
  }
  return removed;
}
