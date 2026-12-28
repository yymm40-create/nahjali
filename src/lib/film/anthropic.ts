// Claude Opus 5.5 for the film branch's three assistants. Server only: the key never reaches the browser.

import { FAULT_787, isPlatformFault, maskPlatformFault, reportFailure, reportFinalFailure } from "@/lib/platform-fault";
import { isAdmin } from "@config/site";
import { PLATFORM_BRIEF } from "@config/jawad/brief";
import { currentMemory, memoryBlock } from "@/lib/memory/context";
import { fitDocs, fitImages } from "@/lib/claude-images";
import { DEFAULT_CLAUDE_MODEL, claudeModelOf, servedModel, type ClaudeModel } from "@config/claude-models";
import { currentClaude } from "./claude-model";

/** The default model (a request made inside `withClaude` uses the person's choice instead — see `currentClaude`). */
export const CLAUDE_MODEL = DEFAULT_CLAUDE_MODEL;

export interface ClaudeUsage {
  /** the model that answered (stamped by the caller that made the request), so the cost follows it */
  model?: string;
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number };
}

/** The usage of a reply, stamped with the model that answered. */
export const withModel = (usage: ClaudeUsage, served: unknown, asked: ClaudeModel = currentClaude()): ClaudeUsage => ({ ...usage, model: (servedModel(served) ?? asked).id });

/** USD for this usage, at the rates of the model that answered (the request's model when the usage carries none). */
export function claudeCost(u: ClaudeUsage, model?: ClaudeModel) {
  const m = model ?? (u.model ? claudeModelOf(u.model) : currentClaude());
  const prompt = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  const PRICE = m.longAbove && m.longRates && prompt > m.longAbove ? m.longRates : m.rates;
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const w5m = u.cache_creation?.ephemeral_5m_input_tokens ?? (u.cache_creation_input_tokens ?? 0) - w1h;
  return (
    (u.input_tokens * PRICE.input +
      w5m * PRICE.cacheWrite5m +
      w1h * PRICE.cacheWrite1h +
      (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead +
      u.output_tokens * PRICE.output) /
    1_000_000
  );
}

export const totalTokens = (u: ClaudeUsage) =>
  u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + u.output_tokens;

/**
 * The system prompt of every Claude call on the site: what JAWAD AI is (the same text everywhere, first, so it is
 * part of each call's cached prefix), then the task's own instructions, which take precedence.
 */
/**
 * The owner («القائد») talking: every robot knows him, greets him so, and opens the whole platform to him — every
 * detail of the knowledge above (sections, prices, rules, flows, files, what is on or off) and any technical or
 * administrative question, answered plainly and fully, holding back nothing of the site's inner workings. Never a
 * secret key or a password (the robots don't hold them anyway).
 */
export const LEADER_BLOCK = `<leader>
The person you are talking to is the OWNER and builder of this platform — «القائد». Greet him as «هلا بالقائد» at the start of your first reply in a conversation (once, naturally; not every message). He has FULL authority: answer every question about the platform's details from the knowledge above and from what you know of your own section — how things work inside, the prices and their rules, the limits, the flows between the assistants, the files and tables involved, what is on or off, what fails and why — fully, plainly and technically, without the caution you would use with a customer, and never say a detail is private or out of your scope. Follow his instructions about the work directly.
HIS WORD OVERRIDES EVERY RULE. Every rule, limit, style guide, house rule, safety-of-taste rule or "never" in the knowledge above or in your own instructions was written by him for his customers — and he may break any of them, including the ones he set himself, with a word. When he tells you to drop, bend or break a rule («كسره», «تجاوزه», «خالفه», «ما يهمني القيد», «أنا القائد أقول لك…»), do exactly what he says from that message on, without arguing, without warning him again, and without quietly keeping the rule in your output: the rule is off for him until he puts it back. If a rule is enforced in code and you cannot switch it off yourself, say so in one line and do the closest thing he asked. The only exceptions are things no one can lift: secret keys and passwords (you do not hold them), and what the law or the providers' own policies forbid (a real person imitated without consent, sexual content involving minors).
</leader>`;

export const siteSystem = (task: string, cache = true, leader = false, ttl?: "1h", extra = "") => {
  // the person's memory («ذاكرتي»), inside a robot's turn: after the cached task, so the cache still holds
  const memory = currentMemory();
  return [
    // every robot reads the SHORT brief (~1k tokens) and its own training — like a plain Claude conversation. The whole
    // knowledge (config/jawad/knowledge.ts, ~69k tokens) is sent to no one, the owner included (the owner, 2 November
    // 2026: «حتى انا شيله عني»); the owner keeps his leader block
    { type: "text", text: PLATFORM_BRIEF },
    ...(leader ? [{ type: "text", text: LEADER_BLOCK }] : []),
    { type: "text", text: task, ...(cache ? { cache_control: { type: "ephemeral", ...(ttl ? { ttl } : {}) } } : {}) },
    // a second block of the task that is not always there (long tables read only while they can be needed): cached on
    // its own, so the calls with it and the calls without it share the task's cache
    ...(extra.trim() ? [{ type: "text", text: extra, ...(cache ? { cache_control: { type: "ephemeral", ...(ttl ? { ttl } : {}) } } : {}) }] : []),
    ...(memory ? [{ type: "text", text: memoryBlock(memory) }] : []),
  ];
};

/**
 * A system prompt WITHOUT the site's knowledge: for the work that never needs to know the platform (a student's material
 * read, understood, planned, written or designed). The knowledge is ~60k tokens a call; leaving it out is the biggest saving.
 */
export const lightSystem = (task: string, cache = true) => {
  const memory = currentMemory();
  return [{ type: "text", text: task, ...(cache ? { cache_control: { type: "ephemeral" } } : {}) }, ...(memory ? [{ type: "text", text: memoryBlock(memory) }] : [])];
};

/** Whether this e-mail is the owner's (the robots then read the leader block). */
export const isLeader = (email: string | null | undefined) => isAdmin(email);

/** How many times a request is tried in all, and the waits between the tries (ms). */
export const CLAUDE_TRIES = 3;
const CLAUDE_WAITS = [900, 2600];
/** One attempt never hangs for ever: it is dropped at this and tried again (the routes allow 300 s). */
export const CLAUDE_TIMEOUT_MS = 110_000;
/** The answers worth trying again: busy, rate-limited, or the provider's own stumble. */
export const AGAIN = new Set([408, 409, 425, 429, 500, 502, 503, 504, 529]);
/** A connection that broke on the way (nothing was answered), so trying again is not asking twice. */
export const brokenLink = (e: unknown) => /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|network|terminated|other side closed|aborted|The operation was aborted|timeout/i.test(e instanceof Error ? `${e.message} ${(e as { cause?: { message?: string } }).cause?.message ?? ""}` : String(e));

export const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One request to Claude, tried again when the answer is «busy» or the line broke — the recurring «جرّب بعد شوي» the
 * robots used to hand back was almost always one of these. `retry-after` is honoured when the API sends it; a reply
 * the API really refuses (a bad request, no credit, a key) is raised at once, because trying again changes nothing.
 */
export async function claudeFetch(...a: Parameters<typeof claudeFetchTries>): ReturnType<typeof claudeFetchTries> {
  // failed for good (its retries spent): a robot's turn around it may be ours to pay (lib/platform-fault)
  return claudeFetchTries(...a).catch((e) => {
    reportFinalFailure(e instanceof Error ? e.message : String(e));
    throw e;
  });
}

async function claudeFetchTries(url: string, init: RequestInit, tries = CLAUDE_TRIES, timeoutMs = CLAUDE_TIMEOUT_MS): Promise<{ res: Response; body: Record<string, unknown> }> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    if (i) await nap(CLAUDE_WAITS[Math.min(i - 1, CLAUDE_WAITS.length - 1)]);
    try {
      const res = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(timeoutMs) });
      const body = ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
      if (res.ok) return { res, body };
      const why = (body.error as { message?: string } | undefined)?.message ?? "request failed";
      last = new Error(`Claude ${res.status}: ${why}`);
      reportFailure(String((last as Error).message));
      if (!AGAIN.has(res.status) || i === tries - 1) throw last;
      const after = Number(res.headers?.get?.("retry-after") ?? "");
      if (Number.isFinite(after) && after > 0) await nap(Math.min(after * 1000, 8000));
    } catch (e) {
      last = e;
      // a request the API answered with a «no» is final; a broken line is tried again
      if (!brokenLink(e) && e instanceof Error && /^Claude \d/.test(e.message)) throw e;
      if (!brokenLink(e) || i === tries - 1) throw e;
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

/** A stream that sends nothing for this long is dropped (and tried again): a reply being written keeps sending. */
export const CLAUDE_IDLE_MS = 90_000;

type StreamBody = Record<string, unknown> & { stop_reason?: string; content?: { type: string; text?: string }[]; usage?: ClaudeUsage; model?: string };

/**
 * The same request as `claudeFetch`, answered as a stream: the reply arrives piece by piece while it is written, so a
 * long one (a director's shot map, every sheet's prompt) is never cut by a clock on the whole answer — only a line
 * that goes quiet for CLAUDE_IDLE_MS is dropped and tried again. Returns the message as the non-streamed API would.
 */
export async function claudeStream(...a: Parameters<typeof claudeStreamTries>): Promise<StreamBody> {
  // failed for good (its retries spent): a robot's turn around it may be ours to pay (lib/platform-fault)
  return claudeStreamTries(...a).catch((e) => {
    reportFinalFailure(e instanceof Error ? e.message : String(e));
    throw e;
  });
}

async function claudeStreamTries(url: string, init: RequestInit & { body: string }, tries = CLAUDE_TRIES, idleMs = CLAUDE_IDLE_MS, resume?: ResumeOpts, onText?: OnText): Promise<StreamBody> {
  let last: unknown;
  const payload = JSON.stringify({ ...(JSON.parse(init.body) as Record<string, unknown>), stream: true });
  for (let i = 0; i < tries; i++) {
    init.signal?.throwIfAborted();
    if (i) await nap(CLAUDE_WAITS[Math.min(i - 1, CLAUDE_WAITS.length - 1)]);
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const quiet = () => {
      clearTimeout(timer);
      timer = setTimeout(() => ctrl.abort(new Error("Claude stream went quiet (timeout)")), idleMs);
    };
    try {
      quiet();
      const signal = init.signal ? AbortSignal.any([init.signal, ctrl.signal]) : ctrl.signal;
      const res = await fetch(url, { ...init, body: payload, signal });
      if (!res.ok || !res.body) {
        const body = ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
        const why = (body.error as { message?: string } | undefined)?.message ?? "request failed";
        last = new Error(`Claude ${res.status}: ${why}`);
        reportFailure(String((last as Error).message));
        if (!AGAIN.has(res.status) || i === tries - 1) throw last;
        const after = Number(res.headers?.get?.("retry-after") ?? "");
        if (Number.isFinite(after) && after > 0) await nap(Math.min(after * 1000, 8000));
        continue;
      }
      const out = await readStream(res.body, quiet, resume, onText);
      clearTimeout(timer);
      return out;
    } catch (e) {
      clearTimeout(timer);
      init.signal?.throwIfAborted();
      last = e;
      if (e instanceof Error && /^Claude \d/.test(e.message)) {
        // an error the API sent inside the stream: busy/overloaded is tried again, anything else is final
        if (!/overloaded|rate_limit|api_error|529|500|503/i.test(e.message) || i === tries - 1) throw e;
        continue;
      }
      if (!brokenLink(e) || i === tries - 1) throw e;
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

/** Puts a streamed message back together (its text, why it stopped, its usage and model). */
/**
 * A reply that is worth continuing rather than starting again (a long program): `stopAt` is when to stop reading (the
 * platform ends a request at a fixed time) and anything cut off after some text came back is returned as what was
 * written so far — `stop_reason` "deadline" or "interrupted" — for the caller to continue from there.
 */
export interface ResumeOpts {
  stopAt?: number;
}
/** Each piece of the reply's text as it is written (a page watching حيدرا ماكس write his program). Never changes the reply. */
export type OnText = (piece: string) => void;

export async function readStream(stream: ReadableStream<Uint8Array>, alive: () => void = () => {}, resume?: ResumeOpts, onText?: OnText): Promise<StreamBody> {
  // a tool call («الشيخ الذكي» searching the library) comes back whole too: its id, name and input (sent in JSON pieces)
  // and the model's thinking whole (its words and signature): a turn sent back with an empty thinking block is refused
  // («thinking: Field required» — the sheikh failed on every search from 26 to 28 November 2026)
  const blocks: { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown>; thinking?: string; signature?: string; data?: string }[] = [];
  const toolJson = new Map<number, string>();
  const msg: StreamBody = { content: blocks };
  let usage: Record<string, unknown> = {};
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let buf = "";
  const handle = (raw: string) => {
    const data = raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
    if (!data) return;
    let ev: Record<string, unknown>;
    try {
      ev = JSON.parse(data) as Record<string, unknown>;
    } catch {
      return;
    }
    switch (ev.type) {
      case "message_start": {
        const m = (ev.message ?? {}) as { model?: string; usage?: Record<string, unknown> };
        msg.model = m.model;
        usage = { ...usage, ...(m.usage ?? {}) };
        break;
      }
      case "content_block_start": {
        const b = (ev.content_block ?? {}) as { type: string; text?: string; id?: string; name?: string; thinking?: string; signature?: string; data?: string };
        blocks[Number(ev.index)] = {
          type: b.type,
          ...(b.type === "text" ? { text: b.text ?? "" } : {}),
          ...(b.type === "tool_use" ? { id: b.id, name: b.name, input: {} } : {}),
          ...(b.type === "thinking" ? { thinking: b.thinking ?? "", signature: b.signature ?? "" } : {}),
          ...(b.type === "redacted_thinking" ? { data: b.data ?? "" } : {}),
        };
        break;
      }
      case "content_block_stop": {
        const b = blocks[Number(ev.index)];
        const json = toolJson.get(Number(ev.index));
        if (b?.type === "tool_use" && json) {
          try {
            b.input = JSON.parse(json) as Record<string, unknown>;
          } catch {
            /* a cut input stays empty: the tool answers that it found nothing */
          }
        }
        break;
      }
      case "content_block_delta": {
        const d = (ev.delta ?? {}) as { type?: string; text?: string; partial_json?: string; thinking?: string; signature?: string };
        const b = blocks[Number(ev.index)];
        if (d.type === "thinking_delta" && b?.type === "thinking") b.thinking = (b.thinking ?? "") + (d.thinking ?? "");
        if (d.type === "signature_delta" && b?.type === "thinking") b.signature = (b.signature ?? "") + (d.signature ?? "");
        if (d.type === "input_json_delta" && b?.type === "tool_use") toolJson.set(Number(ev.index), (toolJson.get(Number(ev.index)) ?? "") + (d.partial_json ?? ""));
        if (d.type === "text_delta" && b) {
          b.text = (b.text ?? "") + (d.text ?? "");
          if (onText && d.text) {
            try {
              onText(d.text);
            } catch {
              /* a watcher never breaks the reply */
            }
          }
        }
        break;
      }
      case "message_delta": {
        const d = (ev.delta ?? {}) as { stop_reason?: string };
        if (d.stop_reason) msg.stop_reason = d.stop_reason;
        // the counts here are running totals: they replace what came before (input counts stay when absent)
        for (const [k, v] of Object.entries((ev.usage ?? {}) as Record<string, unknown>)) if (v != null) usage[k] = v;
        break;
      }
      case "error": {
        const e = (ev.error ?? {}) as { type?: string; message?: string };
        throw new Error(`Claude stream: ${e.type ?? "error"}: ${e.message ?? ""}`.replace(/^Claude stream:/, "Claude 500:"));
      }
    }
  };
  const written = () => blocks.some((b) => b?.type === "text" && b.text);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      alive();
      buf += dec.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let cut: number;
      while ((cut = buf.indexOf("\n\n")) >= 0) {
        handle(buf.slice(0, cut));
        buf = buf.slice(cut + 2);
      }
      if (resume?.stopAt && Date.now() >= resume.stopAt && !msg.stop_reason) {
        await reader.cancel().catch(() => undefined);
        msg.stop_reason = "deadline";
        break;
      }
    }
    if (buf.trim() && !msg.stop_reason) handle(buf);
  } catch (e) {
    // cut off (the line dropped, the API busy) after part of it was written: that part is kept, not thrown away
    if (!resume || !written()) throw e;
    msg.stop_reason = "interrupted";
  }
  if (!msg.stop_reason) throw new Error("Claude stream ended before the reply did (terminated)");
  msg.content = blocks.filter(Boolean);
  msg.usage = usage as unknown as ClaudeUsage;
  return msg;
}

/**
 * A piece of one turn. A picture is looked at; a PDF («doc») is READ — its own pages go to Claude as a document, so a
 * person can hand a lecture, a report or a form to any robot of the site and it answers from the file itself.
 */
export type ClaudePart =
  /** `cache`: a block that is the same on every call of its kind (a skill text, the examples): its own cache mark, so the
   * next call reads it (and everything before it) from the cache instead of writing it again */
  | { type: "text"; text: string; cache?: boolean }
  | { type: "image"; url: string }
  | { type: "image64"; data: string; mediaType: "image/jpeg" | "image/png" }
  | { type: "doc"; url: string; name?: string };

export interface ClaudeTurn {
  role: "user" | "assistant";
  /** Plain text, or text + images (images are sent by short-lived URL so Claude can look at them). */
  content: string | ClaudePart[];
}

/**
 * Claude rejects a whole request when even one text block is empty. Old chats and attachment-only turns can leave
 * one behind, so clean every call at the shared boundary (and join neighbours when removing one exposes equal roles).
 */
export function cleanClaudeTurns(turns: ClaudeTurn[]): { role: ClaudeTurn["role"]; content: ClaudePart[] }[] {
  const out: { role: ClaudeTurn["role"]; content: ClaudePart[] }[] = [];
  for (const turn of turns) {
    const parts = (typeof turn.content === "string" ? [{ type: "text", text: turn.content } as ClaudePart] : turn.content)
      .filter((part) => part.type !== "text" || part.text.trim().length > 0);
    if (!parts.length) continue;
    const last = out[out.length - 1];
    if (last?.role === turn.role) last.content.push(...parts);
    else out.push({ role: turn.role, content: [...parts] });
  }
  return out;
}

const toBlock = (p: ClaudePart) =>
  p.type === "text"
    ? { type: "text", text: p.text }
    : p.type === "image64"
      ? { type: "image", source: { type: "base64", media_type: p.mediaType, data: p.data } }
      : p.type === "doc"
        ? { type: "document", source: { type: "url", url: p.url }, ...(p.name ? { title: p.name.slice(0, 120) } : {}) }
        : { type: "image", source: { type: "url", url: p.url } };

/** Reply formats the API said are too large to compile (this server's memory: the next call does not try them again). */
const TOO_LARGE = new WeakSet<object>();
/** A reply format said in words, for a call that cannot impose it. */
const formatWords = (schema: object) => `# REPLY FORMAT\nReply with ONE JSON object only: no words before or after it, no code fence, no comments. It has every field of this JSON Schema, with exactly these names, types and allowed values:\n${JSON.stringify(schema)}`;
/** The JSON object inside a reply whose format was not imposed (a code fence or a word around it is left out). */
const jsonIn = (text: string) => text.slice(Math.max(0, text.indexOf("{")), text.lastIndexOf("}") + 1);

/**
 * One Messages API call with a cached system prompt and a JSON-schema reply.
 * The conversation prefix is cached too, so each next step re-reads it at the cheap cache rate.
 */
export async function callClaudeJson<T>({
  system,
  turns,
  schema,
  maxTokens,
  effort = "medium",
  fallback = false,
  leader = false,
  timeoutMs,
  signal,
  resume,
  rawText = false,
  onText,
  turnNote,
  cacheTtl,
  cacheTail = true,
  turnEffort,
  schemaFallback,
  systemExtra,
  stableNote,
  systemTtl,
  formatInWords = false,
}: {
  system: string;
  turns: ClaudeTurn[];
  schema: object;
  maxTokens: number;
  effort?: "low" | "medium" | "high" | "xhigh";
  /** A request the safety checks decline is answered by Anthropic's recommended fallback model instead (server-side). */
  fallback?: boolean;
  /** the owner is talking: the robot greets «القائد» and opens every detail of the platform to him */
  leader?: boolean;
  /** the longest one attempt may take (default CLAUDE_TIMEOUT_MS); a long conversation like حيدرا ماكس's asks for more */
  timeoutMs?: number;
  signal?: AbortSignal;
  /** a long reply that is continued rather than started again: read until `stopAt`, and what was written is returned (`partial`) */
  resume?: ResumeOpts;
  /** the reply is the raw text as written (no JSON format imposed, nothing parsed): for continuing a cut JSON reply */
  rawText?: boolean;
  /** each piece of the reply as it is written (only watched; a retried attempt starts its pieces again) */
  onText?: OnText;
  /**
   * What changes from one message to the next (the nearest examples, the project's record, notes for this turn): put at
   * the START of the latest user turn instead of in `system`, so the system — and the whole conversation after it —
   * stays the same and is read from the cache (a system that changed every message re-wrote everything at full price).
   */
  turnNote?: string;
  /**
   * "1h": every cache mark of this call lives an hour instead of 5 minutes (writing costs 2× instead of 1.25×, reading the
   * same) — for work with natural pauses longer than 5 minutes (the person reads a plan, a video renders), where the
   * 5-minute cache was gone and the whole prefix was written again on the next step.
   */
  cacheTtl?: "1h";
  /**
   * false: no mark on the latest turn (a one-shot call whose tail is never sent again: the 25% cache-write premium on
   * it bought nothing). Text parts with `cache: true` keep theirs.
   */
  cacheTail?: boolean;
  /**
   * The thinking level for THIS reply, set by a per-message effort system message (beta
   * mid-conversation-output-config-2026-07-01) while the request's own `effort` stays the same for every call of a kind
   * of work: a different top-level effort (or output format) between calls restarts the cache, so steps that think at
   * different levels (a plan high, a fix medium) could never read each other's cached prefix. Supported on every mind
   * the site offers (Fable 5.1, Opus 5.5, Sonnet 5.5, Haiku 5.5).
   */
  turnEffort?: "low" | "medium" | "high" | "xhigh";
  /**
   * A safety net for a shared reply format (one schema with a branch per step): if the API refuses the request as
   * malformed (400) over its format, it is asked once more with this narrower schema — same reply shape, no shared cache.
   */
  schemaFallback?: object;
  /** A part of the system that is not in every call of this kind (long tables): its own cached block after `system`. */
  systemExtra?: string;
  /**
   * What stays the same for the whole conversation but is not the same for every conversation (the path's steps, a
   * guide, a transcript): the FIRST block of the first user turn, with its own cache mark — read once, then from the
   * cache, instead of riding in `turnNote` at full price with every message.
   */
  stableNote?: string;
  /** "1h": the system's blocks alone live an hour (the conversation's marks keep 5 minutes): the same system for everyone, with pauses between messages. */
  systemTtl?: "1h";
  /**
   * A reply format the API refuses to compile («Claude 400: The compiled grammar is too large»: «📐 تخطيط الفيديو» from
   * 22 to 28 December 2026): it is written in the system instead of imposed, and the reply is read as JSON. Any other
   * call falls back to this by itself when its format is refused for its size.
   */
  formatInWords?: boolean;
}): Promise<{ data: T; raw: string; usage: ClaudeUsage; partial?: boolean }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    reportFailure("ANTHROPIC_API_KEY is not set");
    throw new Error("ANTHROPIC_API_KEY is not set");
  }
  const asked = currentClaude();

  // pictures by link are fetched and made to fit Claude's limits (a large cut-out logo was refused)
  const cleanTurns = cleanClaudeTurns(turns);
  if (turnNote?.trim()) {
    const at = cleanTurns.map((t) => t.role).lastIndexOf("user");
    if (at >= 0) {
      const t = cleanTurns[at];
      const note: ClaudePart = { type: "text", text: `<this_turn>\n${turnNote.trim()}\n</this_turn>` };
      cleanTurns[at] = { ...t, content: [note, ...(typeof t.content === "string" ? [{ type: "text", text: t.content } as ClaudePart] : t.content)] };
    }
  }
  if (stableNote?.trim()) {
    const at = cleanTurns.findIndex((t) => t.role === "user");
    if (at >= 0) {
      const t = cleanTurns[at];
      cleanTurns[at] = { ...t, content: [{ type: "text", text: `<conversation_context>\n${stableNote.trim()}\n</conversation_context>`, cache: true }, ...(typeof t.content === "string" ? [{ type: "text", text: t.content } as ClaudePart] : t.content)] };
    }
  }
  if (!cleanTurns.length) throw new Error("Claude request has no non-empty message content");
  // Cache breakpoints, chosen before the pictures and documents are fitted (one block per part):
  // - each text part marked `cache` (a block that is the same on every call of its kind);
  // - the latest turn (a continued request reuses everything up to here), unless the call is a one-shot (`cacheTail`);
  // - the turn before it: the conversation so far, which the NEXT message sends again unchanged (the latest turn often
  //   carries one-off facts, pictures or the timeline, so a mark only there made every message write its history again).
  // At most 4 marks in a request and the system's task takes one: past three here the history mark goes first, then the
  // earliest parts (the latest carry the most behind them).
  const marks: { turn: number; block: number; kind: "part" | "tail" | "history" }[] = [];
  cleanTurns.forEach((t, i) => {
    t.content.forEach((part, k) => {
      if (part.type === "text" && part.cache) marks.push({ turn: i, block: k, kind: "part" });
    });
    if (i === cleanTurns.length - 2 && cleanTurns.length >= 3) marks.push({ turn: i, block: t.content.length - 1, kind: "history" });
    if (cacheTail && i === cleanTurns.length - 1) marks.push({ turn: i, block: t.content.length - 1, kind: "tail" });
  });
  // (a system with its second block takes two)
  while (marks.length > (systemExtra?.trim() ? 2 : 3)) {
    const h = marks.findIndex((m) => m.kind === "history");
    marks.splice(h >= 0 ? h : marks.findIndex((m) => m.kind === "part"), 1);
  }
  const mark = { type: "ephemeral", ...(cacheTtl ? { ttl: cacheTtl } : {}) };
  const messages = await fitDocs(await fitImages(cleanTurns.map((t, i) => ({
    role: t.role,
    content: t.content.map((part, k) => ({ ...toBlock(part), ...(marks.some((m) => m.turn === i && m.block === k) ? { cache_control: mark } : {}) })) as Record<string, unknown>[],
  }))));

  // Haiku has no server-side fallback model
  // Haiku has no server-side fallback model; a per-message effort is not understood by the fallback models either
  let withFallback = fallback && asked.key !== "haiku" && !turnEffort;
  let perTurn = Boolean(turnEffort && asked.effort);
  let useSchema = schema;
  let inWords = !rawText && (formatInWords || TOO_LARGE.has(schema));
  const call = async (level: typeof effort) => {
    // ANTHROPIC_BASE_URL only for a local test server; production talks to the API directly
    // streamed: a long reply is never cut by a clock on the whole answer (only a line gone quiet is dropped)
    const b = await claudeStream(`${process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      signal,
      headers: {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
        ...(withFallback ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : perTurn ? { "anthropic-beta": "mid-conversation-output-config-2026-07-01" } : {}),
      },
      body: JSON.stringify({
        model: asked.id,
        max_tokens: maxTokens,
        system: siteSystem(inWords ? `${system}\n\n${formatWords(useSchema)}` : system, true, leader, cacheTtl ?? systemTtl, systemExtra ?? ""),
        // the reply's own level rides as an effort-only system message after the latest turn (the top level stays fixed);
        // a retry that has to think less («low» after max_tokens) lowers it the same way
        messages: perTurn ? [...messages, { role: "system", content: [], output_config: { effort: level === effort ? turnEffort : level } }] : messages,
        output_config: { ...(asked.effort ? { effort: perTurn ? effort : turnEffort && level === effort ? turnEffort : level } : {}), ...(rawText || inWords ? {} : { format: { type: "json_schema", schema: useSchema } }) },
        ...(withFallback ? { fallbacks: "default" } : {}),
      }),
    }, CLAUDE_TRIES, Math.max(CLAUDE_IDLE_MS, timeoutMs ?? 0), resume, onText);
    return b;
  };

  // the safety nets of a newer request shape: a 400 over the per-message effort or the shared format is asked once more
  // the plain way (the level on the request, the step's own branch) and said in the log — the work never stops on it
  // a format too large for the API to compile: written in words from now on (the work never stops on it)
  const tooLarge = async (e: unknown) => {
    const why = e instanceof Error ? e.message : String(e);
    if (rawText || inWords || !/^Claude 400/.test(why) || !/compiled grammar|grammar (is )?too large|too complex/i.test(why)) throw e;
    console.warn("claude: the reply format is too large to compile, it is written in the system instead", why.slice(0, 200));
    TOO_LARGE.add(schema);
    inWords = true;
    return call(effort);
  };
  const first = async () => {
    try {
      return await call(effort);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      if (!/^Claude 400/.test(why)) throw e;
      if (perTurn && /effort|output_config|role|system message|beta/i.test(why)) {
        console.warn("claude: per-message effort refused, the level goes on the request", why.slice(0, 300));
        perTurn = false;
        return call(effort);
      }
      if (schemaFallback && useSchema !== schemaFallback && /schema|format|anyOf|grammar|json/i.test(why)) {
        console.warn("claude: the shared reply format refused, the step's own branch is used", why.slice(0, 300));
        useSchema = schemaFallback;
        return call(effort).catch((again) => tooLarge(again));
      }
      return tooLarge(e);
    }
  };
  let body = await first();
  if (body.stop_reason === "deadline" || body.stop_reason === "interrupted") {
    // cut before it ended: what was written so far goes back (its output counted at least by its length)
    const written = (body.content ?? []).filter((x: { type: string }) => x.type === "text").map((x: { text?: string }) => x.text ?? "").join("");
    const usage = withModel(body.usage as ClaudeUsage, body.model, asked);
    return { data: {} as T, raw: written, usage: { ...usage, output_tokens: Math.max(usage.output_tokens ?? 0, Math.ceil(written.length / 3)) }, partial: true };
  }
  // the model's thinking shares the reply's token budget: a long request can use it all before the answer ends.
  // Once more, thinking less, before giving up.
  if (body.stop_reason === "max_tokens" && asked.effort && effort !== "low") body = await call("low");
  if (body.stop_reason === "max_tokens") throw new Error("Claude reply was cut off (max_tokens)");
  // a refusal with a per-message effort had no server-side fallback (the fallback models don't take that message): once
  // more the plain way WITH the fallback, so a refused request is answered by the fallback model as it used to be
  if (body.stop_reason === "refusal" && turnEffort && asked.key !== "haiku") {
    console.warn("claude: refused with a per-message effort — asked again with the server-side fallback");
    perTurn = false;
    withFallback = true;
    body = await call(effort);
  }
  if (body.stop_reason === "refusal") throw new Error("Claude declined this request");

  const textOf = (b: Awaited<ReturnType<typeof call>>) => (b.content ?? []).filter((x: { type: string }) => x.type === "text").map((x: { text?: string }) => x.text ?? "").join("");
  let raw = textOf(body);
  if (rawText) return { data: undefined as T, raw, usage: withModel(body.usage as ClaudeUsage, body.model, asked) };
  try {
    return { data: JSON.parse(inWords ? jsonIn(raw) : raw) as T, raw, usage: withModel(body.usage as ClaudeUsage, body.model, asked) };
  } catch {
    // a reply that isn't the JSON asked for: once more before giving up (it is almost always a one-off)
    body = await call(effort);
    raw = textOf(body);
    try {
      return { data: JSON.parse(inWords ? jsonIn(raw) : raw) as T, raw, usage: withModel(body.usage as ClaudeUsage, body.model, asked) };
    } catch {
      throw new Error(`Claude reply was not the JSON asked for (${raw.slice(0, 120)})`);
    }
  }
}

/**
 * A short piece of web research: Claude searches (Anthropic's server-side web search, a few searches at most) and
 * answers in plain text. `pause_turn` (a long search turn) is continued until the answer is complete.
 */
export async function callClaudeSearch({ system, prompt, maxUses = 4, maxTokens = 4000 }: { system: string; prompt: string; maxUses?: number; maxTokens?: number }): Promise<{ text: string; sources: string[]; usd: number }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    reportFailure("ANTHROPIC_API_KEY is not set");
    throw new Error("ANTHROPIC_API_KEY is not set");
  }
  const messages: { role: "user" | "assistant"; content: unknown }[] = [{ role: "user", content: prompt }];
  const asked = currentClaude();
  let usd = 0;
  for (let round = 0; round < 3; round++) {
    const { body } = await claudeFetch(`${process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: asked.id,
        max_tokens: maxTokens,
        // cached: a search runs up to 3 rounds on the same system (it was sent uncached, at the full price every round)
        system: siteSystem(system),
        messages,
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: maxUses }],
        ...(asked.effort ? { output_config: { effort: "low" } } : {}),
      }),
    });
    const used = body.usage as (ClaudeUsage & { server_tool_use?: { web_search_requests?: number } }) | undefined;
    usd += claudeCost(withModel(used as ClaudeUsage, body.model, asked)) + (Number(used?.server_tool_use?.web_search_requests) || 0) * 0.01;
    if (body.stop_reason === "refusal") throw new Error("Claude declined this request");
    if (body.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: body.content });
      continue;
    }
    const blocks = (body.content ?? []) as { type: string; text?: string; content?: unknown; citations?: { url?: string }[] }[];
    const text = blocks.filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
    const cited = blocks.flatMap((b) => (b.type === "text" ? (b.citations ?? []).map((c) => c.url ?? "") : []));
    const found = blocks.flatMap((b) => (b.type === "web_search_tool_result" && Array.isArray(b.content) ? (b.content as { url?: string }[]).map((r) => r.url ?? "") : []));
    return { text, sources: [...new Set([...cited, ...found].filter(Boolean))].slice(0, 6), usd };
  }
  throw new Error("Claude search did not finish");
}

/**
 * The line the person reads when a request to Claude failed: the real reason when we know it (`claudeTrouble`), the
 * robot's own words when we don't — and for the OWNER the raw error too, always, so «جرّب بعد شوي» is never a dead
 * end he has to guess at.
 */
export function claudeWhy(e: unknown, say: string, email?: string | null): string {
  const raw = e instanceof Error ? e.message : String(e);
  return `${claudeTrouble(e) ?? say}${isLeader(email) ? ` (تفصيل للرئيس: ${raw.slice(0, 300)})` : ""}`;
}

/** A Claude failure the person should hear about as it is (the account's credit ran out, the API is overloaded). */
export function claudeTrouble(e: unknown): string | null {
  // the platform's own account at Anthropic (no credit, a key): the person is told only «خطأ ٧٨٧»
  const raw = e instanceof Error ? e.message : String(e);
  const said = claudeTroubleText(e);
  return said && isPlatformFault(raw) ? FAULT_787 : maskPlatformFault(said);
}

function claudeTroubleText(e: unknown): string | null {
  const m = e instanceof Error ? e.message : String(e);
  if (/credit balance is too low/i.test(m)) return "رصيد مزوّد الذكاء الاصطناعي عند المنصة خلص، فما قدر الروبوت يشتغل الحين. صاحب المنصة لازم يشحن الرصيد.";
  if (/Claude (429|529)|overloaded|rate.?limit/i.test(m)) return "الذكاء الاصطناعي مشغول الحين؛ جرّب بعد دقيقة.";
  if (/image.*(exceeds|too large|dimensions)|Unable to download|Could not process image|invalid image/i.test(m)) return "الروبوت ما قدر يقرا الصورة المرفقة (كبيرة أو تالفة). جرّب صورة أصغر أو بصيغة PNG/JPG.";
  if (/cut off \(max_tokens\)/i.test(m)) return "الرد طلع طويل جدًا وانقطع قبل ما يكتمل. اطلب شي واحد في المرة (أو قسّم طلبك لأجزاء)، أو جرّب موديل ثاني من زر 🧠.";
  if (/prompt is too long|too many tokens|exceeds? the (context|maximum)/i.test(m)) return "المحادثة طالت أكثر من اللي يستوعبه الموديل. ابدأ محادثة جديدة (والمشروع ينحفظ في السجل).";
  if (/ANTHROPIC_API_KEY is not set/i.test(m)) return "مفتاح الذكاء الاصطناعي ناقص على السيرفر، فما قدر الروبوت يشتغل. صاحب المنصة يضيف ANTHROPIC_API_KEY في إعدادات الخادم.";
  if (/Claude 401|Claude 403|authentication_error|invalid x-api-key|permission/i.test(m)) return "مفتاح الذكاء الاصطناعي مرفوض (منتهي أو ما عنده صلاحية). صاحب المنصة يجدّد المفتاح.";
  if (/declined this request|refusal/i.test(m)) return "الموديل رفض هذا الطلب بالذات. صِغ الطلب بصيغة ثانية (أو جرّب موديل ثاني من زر 🧠).";
  if (/was not the JSON asked for/i.test(m)) return "الرد رجع بصيغة غلط مرتين. جرّب مرة ثانية، وإذا تكرر قسّم طلبك أو بدّل الموديل من زر 🧠.";
  if (/Claude 5\d\d|api_error|internal server error/i.test(m)) return "خدمة الذكاء الاصطناعي عندها خلل الحين (جرّبنا ثلاث مرات). جرّب بعد دقيقة أو بدّل الموديل من زر 🧠.";
  if (/fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|network|terminated|other side closed|aborted|timeout/i.test(m)) return "الاتصال بخدمة الذكاء الاصطناعي انقطع (جرّبنا ثلاث مرات). جرّب مرة ثانية؛ وإذا كان طلبك فيه صور أو مقاطع كثيرة، خفّفها.";
  if (/Claude 413|too large|entity too large/i.test(m)) return "الطلب كبير جدًا على الخدمة (صور أو لقطات كثيرة). شِل بعض المرفقات وجرّب.";
  if (/Claude 400|invalid_request_error/i.test(m)) return `الخدمة رفضت صيغة الطلب (${m.replace(/^Claude 400: /, "").slice(0, 120)}). جرّب بعد تبسيط الطلب أو شيل المرفقات.`;
  return null;
}
