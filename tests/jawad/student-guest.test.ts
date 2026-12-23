import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GUEST, guestMove, guestOptions, leftLine, loginLine, mayGoOn } from "@config/jawad/student-guest";
import { TALK_OPENERS, type TalkState } from "@config/jawad/student-talk";
import { outsideLink } from "@/lib/in-app";
import { rulesFor } from "@/lib/rate-limit";

// «الطالب الذكي» before signing in: four messages answered, the fifth asks to sign in and is never lost, a long PDF waits
// for the account, the count is the server's (a new cookie buys nothing past the address's limit), and signing in moves the
// whole conversation. No model, no network: the storage and the tables are in memory.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  files: new Map<string, Buffer>(),
  visits: [] as Row[],
  projects: [] as Row[],
  sources: [] as Row[],
  asked: [] as { system: string; parts: Row[] }[],
  answer: null as unknown,
  fail: false,
  broken: false,
  pages: 1,
  acts: [] as Row[],
  n: 0,
}));

vi.mock("@/lib/storage", () => ({
  storage: {
    from: () => ({
      download: async (p: string) => {
        const f = h.files.get(p);
        return f ? { data: new Blob([new Uint8Array(f)]), error: null } : { data: null, error: { message: "Object not found", statusCode: "404" } };
      },
      createSignedUploadUrl: async (p: string) => ({ data: { signedUrl: `https://up/${p}` }, error: null }),
      info: async (p: string) => (h.files.has(p) ? { size: h.files.get(p)!.length } : null),
      remove: async (ps: string[]) => (ps.forEach((p) => h.files.delete(p)), { data: null, error: null }),
      copy: async (a: string, b: string) => {
        const f = h.files.get(a);
        if (f) h.files.set(b, f);
        return { data: null, error: f ? null : { message: "gone" } };
      },
      list: async (p: string) => {
        const names = new Map<string, boolean>();
        for (const k of h.files.keys()) if (k.startsWith(`${p}/`)) names.set(k.slice(p.length + 1).split("/")[0], !k.slice(p.length + 1).includes("/"));
        return { data: [...names].map(([name, file]) => ({ name, id: file ? name : null })), error: null };
      },
    }),
  },
}));
vi.mock("@/lib/jawad/student/db", () => {
  const from = (table: string) => {
    const tests: ((r: Row) => boolean)[] = [];
    let op = "select";
    let payload: Row | Row[] | null = null;
    const list = () => (table === "student_visits" ? h.visits : table === "student_projects" ? h.projects : h.sources);
    const run = () => {
      if (h.broken && table === "student_visits") return { data: null, count: null, error: { message: "down" } };
      if (op === "insert") {
        const rows = (Array.isArray(payload) ? payload : [payload!]).map((r) => ({ id: `v${++h.n}`, created_at: new Date().toISOString(), ...r }));
        if (table === "student_projects" && h.projects.some((p) => p.id === rows[0].id)) return { data: null, error: { code: "23505" } };
        list().push(...rows);
        return { data: rows[0], error: null };
      }
      const hit = list().filter((r) => tests.every((t) => t(r)));
      if (op === "delete") for (const r of hit) list().splice(list().indexOf(r), 1);
      return { data: hit[0] ?? null, count: hit.length, error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      insert: (v: Row) => ((op = "insert"), (payload = v), q),
      delete: () => ((op = "delete"), q),
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      like: (k: string, v: string) => (tests.push((r) => String(r[k]).startsWith(v.replace("%", ""))), q),
      gte: (k: string, v: string) => (tests.push((r) => String(r[k]) >= v), q),
      single: async () => run(),
      maybeSingle: async () => run(),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(ok(run())),
    };
    return q;
  };
  return {
    sdb: () => ({ from }),
    getFile: async (p: string) => h.files.get(p)!,
    putFile: async (p: string, data: string | Buffer) => void h.files.set(p, Buffer.from(data as string)),
    signFile: async (p: string) => `https://x/${p}`,
  };
});
vi.mock("@/lib/jawad/student/claude", () => ({
  askJson: async (o: { system: string; parts: Row[] }) => {
    if (h.fail) throw new Error("overloaded");
    h.asked.push(o);
    return { data: h.answer, usd: 0.02 };
  },
}));
vi.mock("@/lib/jawad/student/extract", () => ({ pdfPageCount: async () => h.pages }));
vi.mock("@/lib/jawad/student/actions", () => ({ projectAction: async (_u: unknown, _id: string, b: Row) => void h.acts.push(b) }));
vi.mock("@/lib/jawad/student/talk", () => ({
  missed: () => "",
  turnSchema: () => ({}),
  turnSystem: () => "SADIQ",
  resultOutput: async () => "o1",
  saveTalk: async (id: string, s: TalkState) => void (h.projects.find((p) => p.id === id)!.chat = structuredClone(s)),
}));
vi.mock("@/lib/launch", () => ({ isPublicOpen: async () => true }));

const g = await import("@/lib/jawad/student/guest");

const NOTHING = { reply: "الجاذبية قوة تجذب الأشياء لبعض.", verdict: "none", of_test: false, check: [], strong: [], weak: [], drawing: { kind: "none", title: "", nodes: [] } };
const IP = "5.5.5.5";
let gid = "";
const act = async (b: Row, id = gid, ip = IP) => g.guestAction(await g.openGuest(id), ip, b);
const say = (text: string, id = gid, ip = IP) => act({ action: "say", text }, id, ip);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xdb, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const send = async (kind: "pdf" | "image", name = "درس", pages = 1, id = gid) => {
  h.pages = pages;
  const r = await act({ action: "file", name, mime: kind === "pdf" ? "application/pdf" : "image/jpeg", bytes: 1000 }, id);
  h.files.set(r.upload!.signedUrl.replace("https://up/", ""), kind === "pdf" ? Buffer.from("%PDF-1.7 x") : JPG);
  return act({ action: "file_ok", fileId: r.upload!.fileId }, id);
};

beforeEach(() => {
  h.files.clear();
  Object.assign(h, { visits: [], projects: [], sources: [], asked: [], answer: NOTHING, fail: false, broken: false, pages: 1, acts: [] });
  gid = g.newGuestId();
});

describe("the four free messages", () => {
  it("answers four, and the fifth asks to sign in with its words kept", async () => {
    for (const [i, t] of ["ليش السماء زرقا؟", "وليش البحر مالح؟", "كم سرعة الضوء؟", "وش هي الجاذبية؟"].entries()) {
      const v = await say(t);
      expect(v.left).toBe(3 - i);
      expect(v.login).toBeNull();
      expect(v.messages.at(-1)!.role).toBe("sadiq");
    }
    const v = await say("وكيف تتكون الأمطار؟");
    expect(h.asked).toHaveLength(4);
    expect(v.login).toEqual({ why: "free", text: "وكيف تتكون الأمطار؟" });
    expect(v.left).toBe(0);
    // what they add after it joins it, and no trick around it gets another answer
    expect((await say("مع مثال")).login!.text).toBe("وكيف تتكون الأمطار؟\nمع مثال");
    expect((await act({ action: "on" })).login!.why).toBe("free");
    await act({ action: "media" });
    expect((await act({ action: "on" })).login!.why).toBe("free");
    expect(h.asked).toHaveLength(4);
  });

  it("the site's own questions, and what asks to sign in, take nothing from them", async () => {
    let v = await act({ action: "say", pick: "summarize" });
    expect(v.messages.at(-1)!.text).toContain("صوّر صفحاتك");
    v = await act({ action: "say", pick: "mine" });
    v = await act({ action: "say", text: "EK14" });
    expect(v.login).toEqual({ why: "code", text: "EK14" });
    expect(h.asked).toHaveLength(0);
    // they may go on without it
    v = await say("وش هي الخلية؟");
    expect(v.login).toBeNull();
    expect(v.left).toBe(3);
  });

  it("our own failure is not one of their messages", async () => {
    h.fail = true;
    await expect(say("ليش السماء زرقا؟")).rejects.toThrow("ما انحسبت عليك");
    h.fail = false;
    expect((await say("ليش السماء زرقا؟")).left).toBe(3);
  });

  it("the same message sent twice (a dropped connection) is answered once", async () => {
    await act({ action: "say", text: "ليش السماء زرقا؟", key: "k1" });
    const v = await act({ action: "say", text: "ليش السماء زرقا؟", key: "k1" });
    expect(h.asked).toHaveLength(1);
    expect(v.left).toBe(3);
  });

  it("many at the same moment never pass the limit", async () => {
    const opened = await g.openGuest(gid);
    const got = await Promise.all(Array.from({ length: 12 }, () => g.spend("talk", gid, IP)));
    expect(got.filter((x) => x.ok).length).toBeLessThanOrEqual(GUEST.free);
    expect(opened.gid).toBe(gid);
  });
});

describe("a new cookie buys nothing", () => {
  it("one address has its own limit, whoever it says it is", async () => {
    for (let i = 0; i < GUEST.perIpDay; i++) expect((await g.spend("talk", g.newGuestId(), IP)).ok).toBe(true);
    const v = await say("ليش السماء زرقا؟", g.newGuestId());
    expect(v.login?.why).toBe("busy");
    expect(h.asked).toHaveLength(0);
    // another address goes on
    expect((await say("ليش السماء زرقا؟", g.newGuestId(), "6.6.6.6")).login).toBeNull();
    // the address itself is never kept
    expect(JSON.stringify(h.visits)).not.toContain(IP);
  });

  it("the day's ceiling for everyone together", async () => {
    const at = new Date().toISOString();
    h.visits = Array.from({ length: GUEST.perDay }, (_, i) => ({ id: `x${i}`, visitor: `x${i}`, path: `/guest/talk/a${i}`, created_at: at }));
    expect((await say("ليش السماء زرقا؟")).login?.why).toBe("busy");
    h.visits.forEach((r) => (r.created_at = "2020-01-01T00:00:00.000Z"));
    // it was the hour, not their messages: the next day goes on, with the message that waited
    const v = await say("ليش السماء زرقا؟");
    expect(v.login).toBeNull();
    expect(v.messages.at(-2)!.text).toBe("ليش السماء زرقا؟");
  });

  it("a count that cannot be read gives nothing free", async () => {
    h.broken = true;
    expect((await say("ليش السماء زرقا؟")).login?.why).toBe("busy");
    expect(h.asked).toHaveLength(0);
  });

  it("a cookie or a link written by hand is refused, and the link dies after its hours", () => {
    expect(g.readGuestCookie(g.guestCookie(gid))).toBe(gid);
    expect(g.readGuestCookie(`${g.newGuestId()}.${g.guestCookie(gid).split(".")[1]}`)).toBeNull();
    expect(g.readGuestCookie("../../x.y")).toBeNull();
    const link = g.guestHandoff(gid);
    expect(g.readHandoff(link)).toBe(gid);
    expect(g.readHandoff(link, Date.now() + 4 * 3600_000)).toBeNull();
    expect(g.readHandoff(link.replace(/\.[^.]+\./, ".zzzzzzzzz."))).toBeNull();
    // the link is not the cookie
    expect(g.readGuestCookie(link)).toBeNull();
  });

  it("an IPv6 home is one address", () => {
    expect(g.network("2001:db8:1:2:aaaa::1")).toBe(g.network("2001:0db8:0001:0002:bbbb:cccc:0:9"));
    expect(g.network("2001:db8:1:3::1")).not.toBe(g.network("2001:db8:1:2::1"));
    expect(g.network("::ffff:5.5.5.5")).toBe("5.5.5.5");
  });

  it("its door has its own limit", () => {
    expect(rulesFor("/api/jawad/student/guest", "POST").some((r) => r.key === "student-guest")).toBe(true);
  });
});

describe("pages, pictures, long files", () => {
  it("a picture asks what to do with it for free, then is one message", async () => {
    await send("image");
    let v = await send("image");
    expect(v.messages.at(-1)!.text).toContain("الملفين");
    expect(v.left).toBe(4);
    v = await act({ action: "say", pick: "explainthis" });
    expect(v.left).toBe(3);
    expect(h.asked[0].parts.filter((p) => p.type === "image")).toHaveLength(2);
    expect(v.messages.at(-2)!.text).toBe("اشرح لي هذي ببساطة.");
    // the next message still has the page on the table
    await say("وش يعني السطر الثاني؟");
    expect(h.asked[1].parts.filter((p) => p.type === "image")).toHaveLength(2);
  });

  it("a PDF of five pages is a normal message; six pages ask to sign in and say why", async () => {
    let v = await send("pdf", "درس.pdf", 5);
    expect(v.login).toBeNull();
    v = await say("لخصها");
    expect(v.left).toBe(3);
    expect(h.asked[0].parts.filter((p) => p.type === "pdf")).toHaveLength(1);
    v = await send("pdf", "كتاب.pdf", 6);
    expect(v.login).toEqual({ why: "pdf", file: { name: "كتاب.pdf", pages: 6 } });
    expect(loginLine(v.login!)).toMatch(/6 صفحات.*لين 5 صفحات/);
    // what they say about it waits with it; it is never read free
    v = await say("لخص لي الفصل الأول");
    expect(v.login!.text).toBe("لخص لي الفصل الأول");
    expect(h.asked).toHaveLength(1);
    // another subject goes on
    v = await say("كم سرعة الضوء؟");
    expect(v.left).toBe(2);
    expect(h.asked[1].parts.filter((p) => p.type === "pdf")).toHaveLength(1);
  });

  it("the file is judged by what it is, not by what the browser said", async () => {
    const r = await act({ action: "file", name: "x", mime: "image/jpeg", bytes: 10 });
    const path = r.upload!.signedUrl.replace("https://up/", "");
    h.files.set(path, Buffer.from("<html>"));
    await expect(act({ action: "file_ok", fileId: r.upload!.fileId })).rejects.toThrow("ليس صورة");
    expect(h.files.has(path)).toBe(false);
    await expect(act({ action: "file", name: "x", mime: "application/zip", bytes: 10 })).rejects.toThrow("المقبولة");
    await expect(act({ action: "file", name: "x", mime: "application/pdf", bytes: 90_000_000 })).rejects.toThrow("كبير");
  });

  it("a solution is corrected with its weak points", async () => {
    await send("image");
    h.answer = { ...NOTHING, reply: "صححته", check: [{ n: 1, question: "١+١", yours: "٣", mark: "wrong", correct: "٢", why: "نجمع" }], weak: ["الجمع"] };
    const v = await act({ action: "say", text: "صحح حلي" });
    expect(v.messages.at(-1)!.check).toMatchObject({ percent: 0, weak: ["الجمع"] });
    expect(v.messages.at(-1)!.options!.map((o) => o.id)).toContain("weakquiz");
  });
});

describe("after signing in", () => {
  const user = { id: "u1", email: "student@example.com" };

  it("the conversation, its files and the waiting message move to the account, once", async () => {
    await send("image", "صفحة.jpg");
    await act({ action: "say", pick: "explainthis" });
    for (const t of ["س١؟", "س٢؟", "س٣؟"]) await say(t);
    await say("وهذي الرسالة الخامسة؟");
    expect(await g.guestWaiting(gid)).toBe(true);
    const id = await g.claimGuest(user, gid);
    const p = h.projects[0];
    const chat = p.chat as TalkState;
    expect(p).toMatchObject({ id, user_id: "u1", branch: "student", title: "اشرح لي هذي ببساطة." });
    expect(chat).toMatchObject({ step: "done", open: true });
    expect(chat.messages.filter((m) => m.role === "user").map((m) => m.text)).toEqual(["اشرح لي هذي ببساطة.", "س١؟", "س٢؟", "س٣؟"]);
    expect(h.sources).toEqual([expect.objectContaining({ project_id: id, user_id: "u1", name: "صفحة.jpg", status: "ready" })]);
    expect(h.files.has(String(h.sources[0].path))).toBe(true);
    expect(chat.take).toEqual([h.sources[0].id]);
    // through the section's ordinary way: the price is said there first
    expect(h.acts).toEqual([expect.objectContaining({ action: "talk", text: "وهذي الرسالة الخامسة؟" })]);
    // coming back twice opens the same one; nobody else can take it
    expect(await g.claimGuest(user, gid)).toBe(id);
    expect(await g.claimGuest({ id: "u2" }, gid)).toBeNull();
    expect(h.projects).toHaveLength(1);
    expect(h.acts).toHaveLength(1);
    // nothing of theirs stays with the visitors' files
    expect([...h.files.keys()].filter((k) => k.startsWith("guest/"))).toHaveLength(1);
  });

  it("two tabs at the same moment make one material", async () => {
    await say("ليش السماء زرقا؟");
    const ids = await Promise.all([g.claimGuest(user, gid), g.claimGuest(user, gid)]);
    expect(new Set(ids).size).toBe(1);
    expect(h.projects).toHaveLength(1);
  });

  it("a long PDF goes on with its own question, with what they said about it above", async () => {
    await send("pdf", "كتاب.pdf", 40);
    await say("لخص لي الفصل الأول");
    await g.claimGuest(user, gid);
    expect(h.sources[0]).toMatchObject({ kind: "pdf", pages: 40 });
    expect((h.projects[0].chat as TalkState).messages.at(-1)!.text).toBe("لخص لي الفصل الأول");
    expect(h.acts).toEqual([expect.objectContaining({ event: "material" })]);
  });

  it("a long PDF set aside: what they asked for after it is what goes on", async () => {
    await send("pdf", "كتاب.pdf", 40);
    await act({ action: "on" });
    await say("EK14");
    await g.claimGuest(user, gid);
    expect(h.sources).toHaveLength(1);
    expect(h.acts).toEqual([expect.objectContaining({ action: "talk", text: "EK14" })]);
  });

  it("«PDF» asked before signing in: the last answer becomes the result it is made from", async () => {
    h.answer = { ...NOTHING, reply: `**التعريف**\n• ${"الخلية وحدة البناء ".repeat(6)}\n• فيها نواة` };
    await say("وش هي الخلية؟");
    const v = await act({ action: "say", pick: "pdf" });
    expect(v.login).toMatchObject({ why: "make" });
    expect(v.left).toBe(3);
    await g.claimGuest(user, gid);
    expect(h.projects[0].chat).toMatchObject({ outputId: "o1" });
    expect(h.acts[0]).toMatchObject({ action: "talk", text: v.login!.text });
  });

  it("nothing said: nothing to bring", async () => {
    expect(await g.guestWaiting(gid)).toBe(false);
    expect(await g.claimGuest(user, gid)).toBeNull();
  });

  it("signed out again: a new conversation, on the same count", async () => {
    for (const t of ["س١؟", "س٢؟", "س٣؟"]) await say(t);
    await g.claimGuest(user, gid);
    const next = await g.openGuest(gid);
    expect(next.gid).not.toBe(gid);
    expect((await g.guestView(gid)).left).toBe(1);
    expect((await g.guestAction(next, IP, { action: "say", text: "س٤؟" })).left).toBe(0);
  });

  it("the two copies keep their own files: signing in from one leaves the other whole", async () => {
    await send("image", "صفحة.jpg");
    await act({ action: "say", pick: "explainthis" });
    const copy = (await g.forkGuest(gid))!;
    await g.claimGuest(user, copy);
    expect(h.sources).toHaveLength(1);
    expect((h.projects[0].chat as TalkState).take).toEqual([h.sources[0].id]);
    await say("وش يعني السطر الثاني؟");
    const image = h.asked[1].parts.find((p) => p.type === "image")!;
    expect(h.files.has(String(image.url).replace("https://x/", ""))).toBe(true);
  });

  it("opened in the phone's browser: the same conversation and count, its own copy", async () => {
    for (const t of ["س١؟", "س٢؟", "س٣؟", "س٤؟", "الخامسة؟"]) await say(t);
    const copy = (await g.forkGuest(g.readHandoff(g.guestHandoff(gid))!))!;
    const v = await g.guestView(copy);
    expect(v.login).toEqual({ why: "free", text: "الخامسة؟" });
    expect(v.left).toBe(0);
    await say("السادسة؟", copy);
    expect((await g.guestView(gid)).login!.text).toBe("الخامسة؟");
    await g.claimGuest(user, copy);
    expect(h.acts[0].text).toBe("الخامسة؟\nالسادسة؟");
    // and signed out in that browser: still nothing left
    expect((await g.guestView(copy)).left).toBe(0);
  });
});

describe("where a message goes", () => {
  const none = { page: false, begun: false };
  it("typed is the same as pressed", () => {
    for (const o of TALK_OPENERS) expect(guestMove({ text: o.label }, none)).toEqual(guestMove({ pick: o.id }, none));
    for (const o of guestOptions()) expect(guestMove({ text: o.label }, { page: false, begun: true }).do).toBe(guestMove({ pick: o.id }, { page: false, begun: true }).do);
  });
  it("a real request is answered at once, never turned into a menu", () => {
    for (const t of ["اختبرني في الكسور صعب", "لخص لي درس الخلية", "اشرح لي الجاذبية ببساطة", "وش معنى CO2؟"]) expect(guestMove({ text: t }, none)).toEqual({ do: "say", text: t });
  });
  it("what needs an account asks to sign in", () => {
    expect(guestMove({ pick: "video" }, { page: false, begun: true })).toMatchObject({ do: "login", why: "make" });
    for (const t of ["سوها فيديو", "أبي ملف وورد", "حولها PDF"]) expect(guestMove({ text: t }, { page: false, begun: true })).toEqual({ do: "login", why: "make", text: t });
    // speaking of a sound, or of a video, is a question
    for (const t of ["كم سرعة الصوت؟", "وش الفرق بين الصورة والفيديو؟"]) expect(guestMove({ text: t }, { page: false, begun: true }).do).toBe("say");
    expect(guestMove({ text: "ek14" }, none)).toMatchObject({ do: "login", why: "code", text: "ek14" });
    expect(guestMove({ text: "ا".repeat(GUEST.chars + 1) }, none)).toMatchObject({ do: "login", why: "long" });
  });
  it("the words on the screen", () => {
    expect(leftLine(4)).toContain("بدون تسجيل دخول");
    expect(leftLine(2)).toContain("رسالتين");
    expect(leftLine(0)).toContain("تحتاج تسجيل دخول");
    expect(mayGoOn({ why: "pdf" })).toBe(true);
    expect(mayGoOn({ why: "free" })).toBe(false);
    expect(outsideLink("https://a.com/x?c=1", "Mozilla/5.0 (iPhone) Instagram")).toBe("x-safari-https://a.com/x?c=1");
    expect(outsideLink("https://a.com/x?c=1", "Mozilla/5.0 (Linux; Android 14) Instagram")).toMatch(/^intent:\/\/a\.com\/x\?c=1#Intent;scheme=https;/);
  });
});

describe("kept no longer than it should be", () => {
  it("old days are swept whole, today's stay", async () => {
    await say("ليش السماء زرقا؟");
    h.files.set("guest/2026-01-01/old.json", Buffer.from("{}"));
    h.files.set("guest/2026-01-01/old-1.jpg", JPG);
    expect(await g.guestSweep()).toBe(2);
    expect([...h.files.keys()].filter((k) => k.startsWith("guest/"))).toHaveLength(1);
  });
  it("the counting rows are not visits in the owner's statistics", () => {
    expect(readFileSync("src/lib/jawad/student/insights.ts", "utf8")).toContain('.not("path", "like", "/guest/%")');
  });
});
