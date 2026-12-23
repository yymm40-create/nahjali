import { beforeEach, describe, expect, it, vi } from "vitest";
import { afterOptions, newTalk, sadiq, type TalkState } from "@config/jawad/student-talk";
import { UserError } from "@/lib/api";

// The conversation on the server, end to end, with no model and no wallet behind it: what is priced before it runs, what
// is free, the code's free limit, the test and its correction, «عدل؟», and a page photographed in the middle.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  chat: null as unknown,
  sources: [] as Row[],
  outputs: [] as Row[],
  attempts: [] as Row[],
  asked: [] as { system: string; parts: Row[] }[],
  answer: null as unknown,
  free: false,
  plan: null as unknown,
  gift: null as { cap: number; left: number; until: string | null } | null,
  turns: [] as { label: string; free: boolean }[],
  codes: {} as Record<string, string[]>,
}));

const Q = vi.hoisted(() => ({ n: 0, uid: (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}` }));
vi.mock("@/lib/jawad/student/db", () => {
  const from = (table: string) => {
    let payload: Row | null = null;
    let op = "select";
    const run = () => {
      if (table === "student_projects") {
        if (op === "update" && payload && "chat" in payload) h.chat = structuredClone(payload.chat);
        return { data: { id: "p1", user_id: "u1", title: "محادثة جديدة", level: "", chat: h.chat }, error: null };
      }
      if (table === "student_outputs") {
        if (op === "insert") {
          const row = { id: Q.uid(++Q.n), files: {}, ...payload };
          h.outputs.push(row);
          return { data: row, error: null };
        }
        return { data: h.outputs, error: null };
      }
      if (table === "student_quiz_attempts" && op === "insert") h.attempts.push(payload!);
      if (table === "student_sources" && op === "insert") h.sources.push({ id: `s${h.sources.length + 1}`, path: null, ...payload });
      return { data: null, error: null };
    };
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "order", "limit", "in", "neq", "delete"]) q[k] = () => q;
    for (const k of ["insert", "update"]) q[k] = (v: Row) => ((op = k), (payload = v), q);
    q.single = q.maybeSingle = async () => run();
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve(ok(run()));
    return q;
  };
  return {
    sdb: () => ({ from }),
    sources: async () => h.sources,
    getOutput: async (_u: string, id: string) => {
      const o = h.outputs.find((x) => x.id === id);
      if (!o) throw new Error("no output");
      return o;
    },
    getFile: async () => Buffer.from("x"),
    putFile: async () => {},
    saveOutput: async () => {},
    addVersion: async () => {},
    signFile: async () => "https://x/y.png",
    touch: async () => {},
  };
});
vi.mock("@/lib/jawad/student/claude", async (orig) => ({
  ...(await orig<typeof import("@/lib/jawad/student/claude")>()),
  askJson: async (o: { system: string; parts: Row[] }) => {
    h.asked.push(o);
    return { data: h.answer, usd: 0.02 };
  },
}));
vi.mock("@/lib/claude-run", () => ({
  robotTurn: async (_u: unknown, _m: unknown, label: string, fn: () => Promise<Row>, _x: unknown, o: { free?: boolean }) => {
    h.turns.push({ label, free: Boolean(o?.free) });
    return { ...(await fn()), coins: o?.free ? 0 : 30 };
  },
}));
vi.mock("@/lib/coins", async (orig) => ({ ...(await orig<typeof import("@/lib/coins")>()), coinsRequired: async () => true, loadPricing: async () => {} }));
vi.mock("@/lib/access", async (orig) => ({ ...(await orig<typeof import("@/lib/access")>()), studentFreeFor: async () => h.free }));
vi.mock("@/lib/jawad/student/gift", () => ({ giftFor: async (_u: unknown, n: number) => (h.gift && h.gift.left >= n ? h.gift : null) }));
vi.mock("@/lib/access-perks", () => ({ claudeFor: async (_e: unknown, m: string) => m }));
vi.mock("@/lib/jawad/server/subscriptions", () => ({ robotSub: async () => h.plan }));
vi.mock("@/lib/redeem-code", () => ({
  redeemCode: async (_u: unknown, code: string) => {
    const w = h.codes[code.toUpperCase()];
    if (!w) throw new UserError("الكود غير صحيح.", 403);
    return { ok: true, open: true, first: true, welcome: w };
  },
}));

const { talkAction, talkQuizHandler } = await import("@/lib/jawad/student/talk");

const user = { id: "u1", email: "student@example.com" };
const jobs: { kind: string; input: Row }[] = [];
/** actions.ts `paid`, without the wallet: the price first, the step once agreed to. */
const paid = async (_u: unknown, b: Row, o: { kind: string; usd: number | object; input?: Row }) => {
  const covered = h.gift && h.gift.left >= 200;
  const free = h.free || o.usd === 0;
  if (!free && (!b.confirm || (b.gift === true && !covered))) return { quote: 200, balance: 5000, ...(covered ? { gift: { left: h.gift!.left, until: null } } : {}) };
  jobs.push({ kind: o.kind, input: o.input ?? {} });
  return { job: { id: `j${jobs.length}` } };
};
const say = async (body: Row) => {
  await talkAction(user, { id: "p1", user_id: "u1", title: "محادثة جديدة", level: "", chat: h.chat } as never, { key: "k", ...body }, paid as never, async () => ({}));
  return h.chat as TalkState;
};
const last = (s: TalkState) => s.messages[s.messages.length - 1];
const start = (more: Partial<TalkState> = {}, msg = sadiq("تفضل", { options: afterOptions({ want: "summary", outputId: "x", buddy: false }) })) => {
  h.chat = { ...newTalk(), level: "متوسط", step: "done", ...more, messages: [msg] };
};
const RESULT = { title: "الخلية", subtitle: "", chapters: [{ title: "التعريف", blocks: [{ t: "p", text: "الخلية وحدة البناء", title: "", items: [], rows: [], sources: [], segments: [] }] }] };
const addResult = () => {
  const id = Q.uid(++Q.n);
  h.outputs.push({ id, kind: "summary", title: "الخلية", content: RESULT, files: {}, settings: {} });
  return id;
};
const TEST = [
  { type: "mcq", question: "وحدة البناء؟", options: ["الخلية", "العظم"], answer: "الخلية", explanation: "كل كائن من خلايا", segments: [], topic: "الخلية" },
  { type: "short", question: "وش وظيفة النواة؟", options: [], answer: "تتحكم في الخلية", explanation: "", segments: [], topic: "النواة" },
];
const addTest = () => {
  const id = Q.uid(++Q.n);
  h.outputs.push({ id, kind: "quiz", title: "اختبار", content: { questions: TEST }, files: {}, settings: {} });
  return id;
};
const NOTHING = { reply: "تمام", verdict: "none", of_test: false, check: [], strong: [], weak: [], drawing: { kind: "none", title: "", nodes: [] }, rewrite: false, title: "", subtitle: "", chapters: [] };

beforeEach(() => {
  Object.assign(h, { chat: newTalk(), sources: [], outputs: [], attempts: [], asked: [], answer: NOTHING, free: false, plan: null, gift: null, turns: [], codes: { EK14: ["حد مجاني ¤5"] } });
  jobs.length = 0;
});

describe("the price comes before anything paid", () => {
  it("«اختبرني» on a topic: free questions, a price, and only «ابدأ» makes it", async () => {
    await say({ text: "اختبرني في الكسور صعب ٨ أسئلة" });
    let s = await say({ text: "متوسط" });
    expect(jobs).toHaveLength(0);
    expect(h.asked).toHaveLength(0);
    expect(last(s).quote?.coins).toBe(200);
    expect(last(s).text).toContain("8 أسئلة");
    expect(last(s).text).toContain("من معلوماتي العامة");
    s = await say({ text: "يلا" });
    expect(s.step).toBe("working");
    expect(jobs).toEqual([{ kind: "talk_quiz", input: expect.objectContaining({ topic: "الكسور", diff: "hard", parts: [{ pieces: [], count: 8 }] }) }]);
  });

  it("the photographed English lesson: Arabic + English, with the drawing, from the picture only", async () => {
    h.sources = [{ id: "i1", kind: "image", name: "lesson.jpg", pages: 1, status: "ready", ord: 0, body: null, path: "x" }];
    await say({ pick: "simplify" });
    await say({ pick: "متوسط" });
    let s = await say({ text: "عربي وانجليزي" });
    expect(last(s).quote?.coins).toBe(200);
    expect(last(s).text).toContain("العربي + الإنجليزي");
    s = await say({ pick: "go" });
    expect(jobs[0]).toMatchObject({ kind: "talk_read", input: { lang: "ar-en", draw: true, want: "explain" } });
  });

  it("a summary asks the writer for the exam points", async () => {
    h.sources = [{ id: "i1", kind: "image", name: "p.jpg", pages: 1, status: "ready", ord: 0, body: null, path: "x" }];
    await say({ pick: "summarize" });
    await say({ pick: "متوسط" });
    await say({ text: "ابدأ" });
    expect(jobs[0]).toMatchObject({ kind: "talk_read", input: { marks: true, want: "summary" } });
  });

  it("an offer not taken is dropped: the next «ابدأ» starts nothing old", async () => {
    start({ outputId: addResult(), buddy: true });
    await say({ pick: "video" });
    await say({ text: "ليش السماء زرقا؟" });
    expect(jobs).toHaveLength(0);
    expect((h.chat as TalkState).pending).toBeNull();
  });
});

describe("a conversation begun before signing in (student-guest)", () => {
  it("the message that waited gets its price first, and is answered once agreed", async () => {
    start({ open: true });
    h.answer = { ...NOTHING, reply: "المطر من بخار يتكثف." };
    let s = await say({ text: "وكيف تتكون الأمطار؟" });
    expect(h.asked).toHaveLength(0);
    expect(last(s).quote?.coins).toBeGreaterThan(0);
    s = await say({ pick: "go" });
    expect(last(s)).toMatchObject({ text: "المطر من بخار يتكثف.", coins: 30 });
    expect(JSON.stringify(h.asked[0].parts)).toContain("وكيف تتكون الأمطار؟");
  });

  it("the picture sent before is still on the table", async () => {
    h.sources = [{ id: "i1", kind: "image", name: "p.jpg", pages: 1, status: "ready", ord: 0, body: null, path: "x" }];
    start({ open: true, take: ["i1"], used: ["i1"], buddy: true });
    await say({ text: "وش يعني السطر الثاني؟" });
    expect(h.asked[0].parts.filter((x) => x.type === "image")).toHaveLength(1);
  });

  it("a long PDF that waited asks for its pages", async () => {
    h.sources = [{ id: "f1", kind: "pdf", name: "كتاب.pdf", pages: 40, status: "ready", ord: 0, body: null, path: "x" }];
    start({ open: true, purposeNote: "لخص لي الفصل الأول" });
    const s = await say({ event: "material" });
    expect(s.step).toBe("pages");
    expect(last(s).text).toContain("40 صفحة");
  });

  it("its gift code works there", async () => {
    start({ open: true });
    const s = await say({ text: "EK14" });
    expect(last(s).text).toContain("¤5");
    expect(s.step).toBe("done");
  });

  it("a PDF of an answer given before signing in", async () => {
    start({ open: true, outputId: addResult(), want: "explain" });
    await say({ text: "PDF" });
    expect(jobs).toEqual([{ kind: "talk_file", input: expect.objectContaining({ format: "pdf" }) }]);
  });
});

describe("«صديق المذاكرة»", () => {
  it("says what a reply costs once, then judges what the student explained", async () => {
    start({ outputId: addResult() });
    h.answer = { ...NOTHING, reply: "قريب! النواة تتحكم، مو الغشاء.", verdict: "partly" };
    let s = await say({ text: "الغشاء هو اللي يتحكم في الخلية، عدل؟" });
    expect(h.asked).toHaveLength(0);
    expect(last(s).quote?.coins).toBeGreaterThan(0);
    s = await say({ pick: "go" });
    expect(last(s)).toMatchObject({ verdict: "partly", coins: 30 });
    expect(JSON.stringify(h.asked[0].parts)).toContain("الغشاء هو اللي يتحكم في الخلية");
    // agreed once: the next one is answered at once
    s = await say({ text: "يعني النواة هي المتحكم، صح؟" });
    expect(h.asked).toHaveLength(2);
    expect(last(s).quote).toBeUndefined();
  });

  it("a page photographed in the middle goes with the reply; «صحّح حلي» shows the correction and the weak points", async () => {
    start({ outputId: addResult(), buddy: true, used: [] });
    (h.chat as TalkState).used = ["old"];
    h.sources = [{ id: "i9", kind: "image", name: "حلي.jpg", pages: 1, status: "ready", ord: 0, body: null, path: "x" }];
    let s = await say({ event: "material" });
    expect(last(s).options?.map((o) => o.id)).toEqual(["explainthis", "fixthis", "quiz"]);
    h.answer = { ...NOTHING, reply: "صححته", check: [{ n: 1, question: "٣×٤", yours: "11", mark: "wrong", correct: "12", why: "ثلاث أربعات" }, { n: 2, question: "٢×٢", yours: "4", mark: "right", correct: "4", why: "" }], strong: ["جدول ٢"], weak: ["جدول ٣"] };
    s = await say({ pick: "fixthis" });
    expect(h.asked[0].parts.some((p) => p.type === "image" || p.type === "document" || JSON.stringify(p).includes("PAGES"))).toBe(true);
    expect(last(s).check).toMatchObject({ percent: 50, strong: ["جدول ٢"], weak: ["جدول ٣"] });
    expect(last(s).options?.map((o) => o.id)).toContain("weakquiz");
    // a test on exactly those points
    s = await say({ text: "اختبار على نقاط ضعفي" });
    expect(last(s).text).toContain("جدول ٣");
    await say({ pick: "go" });
    expect(jobs[0]).toMatchObject({ kind: "talk_quiz", input: { weak: "جدول ٣" } });
  });

  it("draws in the chat when asked", async () => {
    start({ outputId: addResult(), buddy: true });
    h.answer = { ...NOTHING, drawing: { kind: "cycle", title: "دورة الماء", nodes: [{ label: "تبخر", note: "", icon: "☀️" }, { label: "تكثف", note: "", icon: "☁️" }, { label: "مطر", note: "", icon: "🌧️" }] } };
    expect(last(await say({ text: "ارسمها لي" })).drawing).toMatchObject({ kind: "cycle" });
  });
});

describe("the test in the chat", () => {
  it("lands in the chat with its questions, ready to answer", async () => {
    start({ step: "working" });
    await talkQuizHandler.onSuccess!({ id: "j", project_id: "p1", user_id: "u1", input: { diff: "hard", level: "متوسط" }, result: { title: "الكسور", questions: TEST } } as never);
    const s = h.chat as TalkState;
    expect(s.step).toBe("done");
    expect(last(s).quiz?.outputId).toBe(s.quizId);
    expect(h.outputs[0]).toMatchObject({ kind: "quiz", content: { questions: TEST } });
  });

  it("choices are corrected for nothing, with the reason", async () => {
    start({ quizId: addTest() });
    const s = await say({ answers: { "0": "العظم" } });
    expect(h.asked).toHaveLength(0);
    expect(h.turns).toHaveLength(0);
    expect(last(s).check!.items[0]).toMatchObject({ mark: "wrong", correct: "الخلية", why: "كل كائن من خلايا" });
    expect(last(s).check!.weak).toEqual(["الخلية", "النواة"]);
    expect(h.attempts).toHaveLength(1);
  });

  it("«اشرح لي اللي غلطت فيه» knows which answers were wrong", async () => {
    start({ quizId: addTest(), buddy: true });
    await say({ answers: { "0": "العظم" } });
    await say({ pick: "weakexplain" });
    const sent = JSON.stringify(h.asked[0].parts);
    expect(sent).toContain("they answered: العظم");
    expect(sent).toContain("right: الخلية");
  });

  it("the solution photographed after the test is alone on the table, and the next test is on the lesson", async () => {
    const pic = (id: string) => ({ id, kind: "image", name: id, pages: 1, status: "ready", ord: 0, body: null, path: "x" });
    h.sources = [pic("lesson")];
    start({ step: "working" });
    await talkQuizHandler.onSuccess!({ id: "j", project_id: "p1", user_id: "u1", input: { diff: "easy", level: "" }, result: { title: "ت", questions: TEST } } as never);
    h.sources.push(pic("solution"));
    let s = await say({ event: "material" });
    expect(s.take).toEqual(["solution"]);
    s.buddy = true;
    h.chat = s;
    h.answer = { ...NOTHING, of_test: true, check: [{ n: 1, question: "", yours: "ب", mark: "right", correct: "", why: "" }] };
    s = await say({ pick: "fixthis" });
    // the site's own mark, whatever the model said
    expect(last(s).check!.items[0]).toMatchObject({ yours: "العظم", mark: "wrong", correct: "الخلية" });
    expect(s.take).toEqual([]);
  });

  it("a written answer is read by صادق only after its price is agreed to", async () => {
    start({ quizId: addTest() });
    h.answer = { items: [{ n: 2, mark: "right", why: "فهمتها" }] };
    let s = await say({ text: "١ أ\n٢ هي اللي تتحكم" });
    expect(last(s).quote?.coins).toBeGreaterThan(0);
    expect(h.asked).toHaveLength(0);
    s = await say({ text: "ابدأ" });
    expect(last(s).check).toMatchObject({ percent: 100, weak: [] });
    expect(last(s).coins).toBe(30);
  });

  it("no answer at all is refused, not marked", async () => {
    start({ quizId: addTest() });
    await expect(say({ answers: {} })).rejects.toThrow("جاوب على سؤال واحد");
  });
});

describe("«عندي كود هدية» in the chat", () => {
  it("from the opening, then the talk goes on where it was", async () => {
    let s = await say({ pick: "gift" });
    expect(s.step).toBe("gift");
    s = await say({ text: "WRONG99" });
    expect(s.step).toBe("gift");
    expect(last(s).text).toContain("الكود غير صحيح");
    s = await say({ text: "ek14" });
    expect(s.step).toBe("purpose");
    expect(last(s).text).toContain("حد مجاني ¤5");
    expect(last(s).options?.map((o) => o.id)).toContain("summarize");
  });

  it("the code typed while a price is waiting keeps that price", async () => {
    start({ outputId: addResult() });
    await say({ pick: "video" });
    const s = await say({ text: "EK14" });
    expect(s.pending).toMatchObject({ action: "make", make: "video" });
    expect(last(s).options?.map((o) => o.id)).toEqual(["go"]);
    await say({ pick: "go" });
    expect(jobs[0].kind).toBe("talk_video");
  });

  it("the free limit pays first and says so; once it is gone the price is said again and nothing runs", async () => {
    h.gift = { cap: 500, left: 500, until: null };
    start({ outputId: addResult() });
    let s = await say({ pick: "video" });
    expect(last(s).quote?.gift).toEqual({ left: 500 });
    h.gift = { cap: 500, left: 50, until: null };
    s = await say({ pick: "go" });
    expect(jobs).toHaveLength(0);
    expect(last(s).text).toContain("خلص حدك المجاني");
    expect(last(s).quote?.gift).toBeUndefined();
    await say({ pick: "go" });
    expect(jobs).toHaveLength(1);
  });

  it("replies go on the gift, and stop to ask when it is spent", async () => {
    h.gift = { cap: 500, left: 500, until: null };
    start({ outputId: addResult() });
    await say({ text: "وش يعني الغشاء البلازمي؟" });
    await say({ pick: "go" });
    expect(h.turns).toEqual([{ label: "الطالب الذكي · محادثة صادق", free: true }]);
    h.gift = null;
    const s = await say({ text: "والنواة وش تسوي؟" });
    expect(h.turns).toHaveLength(1);
    expect(last(s).quote?.coins).toBeGreaterThan(0);
    expect(last(s).text).toContain("خلص حدك المجاني");
  });
});

it("nobody who pays nothing is ever asked a price", async () => {
  h.free = true;
  start({ outputId: addResult() });
  await say({ text: "وش يعني الغشاء البلازمي؟" });
  expect(h.turns).toHaveLength(1);
  await say({ pick: "quiz" });
  await say({ pick: "easy" });
  expect(jobs[0].kind).toBe("talk_quiz");
});

it("a running robots plan makes the replies free: no price is asked for them, a test is still priced", async () => {
  h.plan = { mode: "fast", paid: "x", day: 1 };
  start({ outputId: addResult() });
  await say({ text: "وش يعني الغشاء البلازمي؟" });
  expect(h.turns).toHaveLength(1);
  await say({ pick: "quiz" });
  const s = await say({ pick: "easy" });
  expect(last(s).quote?.coins).toBe(200);
});
