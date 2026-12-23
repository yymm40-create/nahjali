import { describe, expect, it } from "vitest";
import {
  advance, afterOptions, buddyOptions, checkOptions, doneMove, FOCUS_NOTE, goLine, isGo, langLine, looksLikeCode, matchOpening, matchOption, newTalk, pagesLabel, parsePages, pictureOptions,
  QUIZ_MAX, readTalk, readTestAsk, sadiq, SHEET_OPTION, speechCode, TALK_LANGS, TALK_LEVELS, TALK_PURPOSES, type TalkSource, type TalkState,
} from "@config/jawad/student-talk";

describe("«الطالب الذكي» · the pages a student names", () => {
  it("reads ranges, lists and the whole file, in Arabic or ASCII digits", () => {
    expect(parsePages("من ١٢ إلى ١٥", 100)).toEqual([12, 13, 14, 15]);
    expect(parsePages("12-14", 100)).toEqual([12, 13, 14]);
    expect(parsePages("صفحة ٥ و ٩", 100)).toEqual([5, 9]);
    expect(parsePages("٥، ٧، ١٠-١٢", 100)).toEqual([5, 7, 10, 11, 12]);
    expect(parsePages("كله", 100)).toBe("all");
    expect(parsePages("أول ٣ صفحات", 100)).toEqual([1, 2, 3]);
    expect(parsePages("آخر 2 صفحات", 10)).toEqual([9, 10]);
    expect(parsePages("من 95 الى 120", 100)).toEqual([95, 96, 97, 98, 99, 100]);
  });
  it("finds no page in a topic", () => {
    expect(parsePages("فصل الخلية", 100)).toBeNull();
  });
  it("labels pages shortly", () => {
    expect(pagesLabel([12, 13, 14, 20], 50)).toBe("الصفحات 12–14، 20");
    expect(pagesLabel("all", 50)).toBe("كل الصفحات (50)");
  });
});

describe("«الطالب الذكي» · typed words are buttons", () => {
  it("matches an option typed with or without hamza and diacritics", () => {
    expect(matchOption("مراجعة للإختبار", TALK_PURPOSES)).toBe("exam");
    expect(matchOption("ثانوي", TALK_LEVELS)).toBe("ثانوي");
    expect(matchOption("شي ثاني تماما", TALK_PURPOSES)).toBeNull();
  });
  it("takes «ابدأ», «يلا», «موافق» as agreeing to the price", () => {
    expect(isGo("ابدأ")).toBe(true);
    expect(isGo("يلا")).toBe(true);
    expect(isGo("موافق")).toBe(true);
    expect(isGo("ابدأ بس اختصرها مرة وخلها نقاط قصيرة جدا لو سمحت")).toBe(false);
  });
});

describe("«الطالب الذكي» · the free path", () => {
  const pdf: TalkSource = { id: "s1", kind: "pdf", name: "علوم", pages: 120, status: "ready" };
  it("asks purpose → level → source → pages → what to write, then is ready for the price", () => {
    let s = newTalk();
    expect(s.step).toBe("purpose");
    s = advance(s, { pick: "exam" }, []).state;
    expect(s.step).toBe("level");
    s = advance(s, { text: "متوسط" }, []).state;
    expect(s.level).toBe("متوسط");
    expect(s.step).toBe("source");
    s = advance(s, { pick: "files" }, []).state;
    expect(s.step).toBe("material");
    s = advance(s, { event: "material" }, [pdf]).state;
    expect(s.step).toBe("pages");
    s = advance(s, { text: "من ١٢ إلى ٢٠" }, [pdf]).state;
    expect(s.pages.s1).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20]);
    expect(s.step).toBe("want");
    s = advance(s, { pick: "summary" }, [pdf]).state;
    expect(s.want).toBe("summary");
    expect(s.step).toBe("go");
  });
  it("keeps a topic: page numbers are advised first, «دوّره أنت» is the second choice", () => {
    let s: TalkState = { ...newTalk(), step: "pages" };
    s = advance(s, { text: "فصل الخلية" }, [pdf]).state;
    expect(s.step).toBe("pages");
    expect(s.focus).toContain("فصل الخلية");
    const ask = s.messages[s.messages.length - 1];
    expect(ask.text).toContain("الأحسن تكتب أرقام صفحاته");
    expect(ask.options?.map((o) => o.id)).toEqual(["find", "all"]);
    expect(advance(s, { pick: "find" }, [pdf]).find).toBe("s1");
    expect(advance(s, { text: "دوره انت" }, [pdf]).find).toBe("s1");
    expect(advance(s, { text: "من ٣ إلى ٥" }, [pdf]).find).toBeUndefined();
    s = advance(s, { pick: "all" }, [pdf]).state;
    expect(s.pages.s1).toBe("all");
  });
  it("takes a long pasted text as the material and a link as a video", () => {
    const s = { ...newTalk(), step: "source" as const };
    expect(advance(s, { text: "نص ".repeat(200) }, []).pasted).toBeTruthy();
    expect(advance(s, { text: "https://youtu.be/abc" }, []).link).toBe("https://youtu.be/abc");
  });
  it("a short PDF is read whole without asking", () => {
    const short: TalkSource = { id: "s2", kind: "pdf", name: "ورقة", pages: 3, status: "ready" };
    const s = advance({ ...newTalk(), step: "material" as const }, { event: "material" }, [short]).state;
    expect(s.step).toBe("want");
  });
  it("the quick question skips the level and the source", () => {
    let s = advance(newTalk(), { pick: "ask" }, []).state;
    expect(s.step).toBe("want");
    expect(s.level).toBe("");
    s = advance(s, { text: "ما هي البناء الضوئي؟" }, []).state;
    expect(s.want).toBe("answer");
    expect(s.step).toBe("go");
  });
  it("a quick question asked in the first message goes straight to its price", () => {
    const s = advance(newTalk(), { text: "عندي سؤال: ليش السماء زرقاء بالنهار؟" }, []).state;
    expect(s.purpose).toBe("ask");
    expect(s.ask).toContain("السماء");
    expect(s.step).toBe("go");
  });
  it("files attached from the first message skip «where is the material»", () => {
    let s = advance(newTalk(), { text: "أبي أراجع للاختبار" }, [pdf]).state;
    expect(s.purpose).toBe("exam");
    s = advance(s, { pick: "جامعي" }, [pdf]).state;
    expect(s.source).toBe("files");
    expect(s.step).toBe("pages");
    const waiting: TalkSource = { ...pdf, status: "pending" };
    const w = advance(advance(newTalk(), { pick: "exam" }, [waiting]).state, { pick: "جامعي" }, [waiting]).state;
    expect(w.step).toBe("material");
    expect(advance(w, { event: "material" }, [pdf]).state.step).toBe("pages");
  });
});

describe("chat result PDF (poster look)", () => {
  it("prints landscape, two columns, every block type, nothing unescaped", async () => {
    const { posterHtml } = await import("@/lib/jawad/student/render/poster");
    const B = (t: string, o: object = {}) => ({ t, text: "", title: "", items: [], rows: [], sources: [], segments: [], ...o }) as never;
    const html = posterHtml(
      {
        title: "عنوان <x>",
        subtitle: "",
        chapters: [
          { title: "أول", blocks: [B("p", { text: "**مهم** عادي" }), B("note", { text: "انتبه" }), B("compare", { rows: [["أ", "ب"], ["١", "٢"]] }), B("steps", { items: [{ title: "١", text: "x" }] }), B("cards", { items: [{ title: "c", text: "d" }] }), B("question", { text: "س؟" })] },
          { title: "الخلاصة", blocks: [B("p", { text: "خلاصة" })] },
        ],
      },
      { fontFaces: "" },
    );
    expect(html).toContain("size:A4 landscape");
    expect(html).toContain("column-count:2");
    expect(html).toContain("عنوان &lt;x&gt;");
    expect(html).toContain("<b>مهم</b>");
    expect(html).toContain('class="blk note"');
    expect(html).toContain('class="blk box"');
    expect(html).toContain('class="step"');
    expect(html).toContain('class="blk q"');
    expect(html).toContain('class="blk sum"');
    expect(html).not.toContain("الفصل");
  });
});

// ───────────── the reel's promises (23 December 2026): every button is on the screen, and works typed ─────────────

const image: TalkSource = { id: "i1", kind: "image", name: "صفحة", pages: 1, status: "ready" };
const last = (s: TalkState) => s.messages[s.messages.length - 1];
const ids = (s: TalkState) => last(s).options?.map((o) => o.id) ?? [];
/** The talk after a written result. */
const opened = (more: Partial<TalkState> = {}): TalkState => {
  const s: TalkState = { ...newTalk(), step: "done", outputId: "o1", want: "summary", ...more };
  s.messages.push(sadiq("تفضل", { options: afterOptions(s) }));
  return s;
};

describe("«الطالب الذكي» · the opening offers what the reel promises", () => {
  it("shows the four as cards, first, with what each does, and the gift code", () => {
    const o = newTalk().messages[0].options!;
    expect(o.slice(0, 4).map((x) => x.id)).toEqual(["summarize", "simplify", "test", "buddy"]);
    for (const x of o.slice(0, 4)) {
      expect(x.group).toBe("main");
      expect(x.hint, x.id).toBeTruthy();
    }
    expect(o.map((x) => x.id)).toContain("gift");
    expect(new Set(o.map((x) => x.id)).size).toBe(o.length);
  });

  it("takes every opening button typed, exactly like pressed", () => {
    for (const o of newTalk().messages[0].options!) {
      const pressed = advance(newTalk(), { pick: o.id }, []).state;
      const typed = advance(newTalk(), { text: o.label }, []).state;
      for (const k of ["step", "purpose", "mode", "want"] as const) expect(typed[k], `${o.id} ${k}`).toBe(pressed[k]);
    }
  });

  it("understands the request in the student's own words", () => {
    expect(matchOpening("لخص لي الفصل الثالث")).toEqual({ opener: "summarize" });
    expect(matchOpening("اختبرني في الكسور")).toEqual({ opener: "test" });
    expect(matchOpening("تعال نذاكر")).toEqual({ opener: "buddy" });
    expect(matchOpening("اشرح لي الدرس")).toEqual({ opener: "simplify" });
    expect(matchOpening("عندي كود")).toEqual({ gift: true });
    // a programming student's word is not a gift code
    expect(matchOpening("اشرح لي هذا كود بايثون يطلع لي خطأ")).toEqual({ opener: "simplify" });
    expect(matchOpening("شي ما له علاقة")).toBeNull();
  });
});

describe("«الطالب الذكي» · «اختبرني» on the free path", () => {
  it("reads the difficulty, the number of questions and the topic from one sentence", () => {
    expect(readTestAsk("اختبرني في الكسور، صعب، ٨ أسئلة")).toEqual({ diff: "hard", count: 8, topic: "الكسور" });
    expect(readTestAsk("اختبرني فيها")).toEqual({ diff: "", count: 0, topic: "" });
    expect(readTestAsk("٥٠ سؤال سهل").count).toBe(QUIZ_MAX);
  });

  it("needs no file: a topic, then سهل / متوسط / صعب, then the price", () => {
    let s = advance(newTalk(), { pick: "test" }, []).state;
    s = advance(s, { pick: TALK_LEVELS[1].id }, []).state;
    expect(s.step).toBe("topic");
    s = advance(s, { text: "الكسور" }, []).state;
    expect(s.step).toBe("diff");
    expect(ids(s)).toEqual(["easy", "medium", "hard"]);
    s = advance(s, { text: "صعب" }, []).state;
    expect(s).toMatchObject({ step: "go", mode: "test", diff: "hard", focus: "الكسور" });
  });

  it("everything said at once: only the level is asked", () => {
    let s = advance(newTalk(), { text: "اختبرني في الكسور صعب ١٠ أسئلة" }, []).state;
    s = advance(s, { pick: TALK_LEVELS[1].id }, []).state;
    expect(s).toMatchObject({ step: "go", diff: "hard", count: 10, focus: "الكسور" });
  });
});

describe("«الطالب الذكي» · the explanation's language", () => {
  it("is asked before the price, and any language can be typed", () => {
    let s = advance(newTalk(), { pick: "simplify" }, [image]).state;
    s = advance(s, { pick: TALK_LEVELS[0].id }, [image]).state;
    expect(s.step).toBe("lang");
    expect(ids(s)).toEqual(TALK_LANGS.map((l) => l.id));
    expect(advance(s, { text: "عربي وانجليزي" }, [image]).state).toMatchObject({ step: "go", lang: "ar-en" });
    expect(advance(s, { text: "بالانجليزي" }, [image]).state).toMatchObject({ step: "go", lang: "en" });
    expect(advance(s, { text: "أوردو" }, [image]).state).toMatchObject({ step: "go", lang: "أوردو" });
    expect(advance(s, { pick: "other" }, [image]).state.step).toBe("lang");
  });
  it("tells the writer about a parent who knows no English, and the voice its language", () => {
    expect(langLine("ar-en")).toContain("may not know English");
    expect(langLine("")).toBe("");
    expect([speechCode(""), speechCode("ar"), speechCode("en"), speechCode("ar-en"), speechCode("أوردو")]).toEqual(["ar", "ar", "en", undefined, undefined]);
  });
});

describe("«الطالب الذكي» · after a result and in «صديق المذاكرة»", () => {
  it("offers the promises again under the result, before the files", () => {
    const o = afterOptions({ want: "summary", outputId: "o1", buddy: false });
    const study = o.filter((x) => x.group === "study").map((x) => x.id);
    expect(study).toEqual(expect.arrayContaining(["quiz", "buddy", "simplify", "lang", "draw", "audio", "video"]));
    expect(study).not.toContain("summarize");
    expect(o.filter((x) => x.group === "file").map((x) => x.id)).toEqual(["pdf", "docx", "slides", "mindmap", "brochure"]);
    expect(o[o.length - 1].id).toBe("gift");
  });

  it("every button on the screen does the same when its words are typed", () => {
    const screens = [opened(), opened({ want: "explain" }), opened({ outputId: "", quizId: "q1" })];
    const check = opened({ quizId: "q1" });
    check.messages.push(sadiq("صححته", { options: checkOptions(true) }));
    const buddy = opened({ buddy: true });
    buddy.messages.push(sadiq("يلا", { options: buddyOptions() }));
    const picture = opened();
    picture.messages.push(sadiq("وصلتني", { options: pictureOptions() }));
    const sheet = opened({ quizId: "q1" });
    sheet.messages.push(sadiq("اختبارك", { options: [{ id: SHEET_OPTION.id, label: SHEET_OPTION.label }] }));
    for (const s of [...screens, check, buddy, picture, sheet])
      for (const o of last(s).options!) expect(doneMove(s, { text: o.label }), o.id).toEqual(doneMove(s, { pick: o.id }));
  });

  it("a question that only mentions a thing is talk, not an order for it", () => {
    const s = opened();
    expect(doneMove(s, { text: "سرعة الصوت ٣٤٠ متر في الثانية، عدل؟" }).do).toBe("say");
    expect(doneMove(s, { text: "ليش الصوت ما ينتقل في الفراغ؟" }).do).toBe("say");
    expect(doneMove(s, { text: "أبيها فيديو" })).toEqual({ do: "make", make: "video" });
    expect(doneMove(s, { text: "ترجمها للإنجليزي" })).toEqual({ do: "read", want: "explain", lang: "en" });
    expect(doneMove(s, { text: "اختبرني فيها صعب" })).toMatchObject({ do: "quiz", diff: "hard", topic: "" });
  });

  it("a page photographed at any moment is asked about; a long file is asked its pages", () => {
    const s = advance(opened({ used: ["old"] }), { event: "material" }, [image]).state;
    expect(s.take).toEqual(["i1"]);
    expect(ids(s)).toEqual(["explainthis", "fixthis", "quiz"]);
    // two pictures sent together: one question
    const two = advance(s, { event: "material" }, [image, { ...image, id: "i2" }]).state;
    expect(two.messages.length).toBe(s.messages.length);
    expect(two.take).toEqual(["i1", "i2"]);
    const long = advance(opened({ used: ["old"] }), { event: "material" }, [{ id: "p1", kind: "pdf", name: "كتاب", pages: 90, status: "ready" }]).state;
    expect(long.step).toBe("pages");
  });

  it("says what the price covers, and that the exam points are part of the summary", () => {
    expect(goLine({ ...newTalk(), want: "summary" }, [image])).toContain("ركّز على هذي قبل الاختبار");
    expect(goLine({ ...newTalk(), want: "explain", lang: "ar-en" }, [image])).toContain("العربي + الإنجليزي");
    expect(FOCUS_NOTE.ar).toContain("مو أسئلة مضمونة");
  });

  it("knows a code from chemistry", () => {
    expect(["EK14", "ek14", "ek١٤", "ali14"].every(looksLikeCode)).toBe(true);
    expect(["CO2", "H2O2", "صفحة 14", "EK14 شكرا", "MP3"].some(looksLikeCode)).toBe(false);
  });

  it("reads a talk saved before all this", () => {
    const old = { v: 1, step: "done", outputId: "o1", messages: [], pages: {} };
    expect(readTalk(old)).toMatchObject({ step: "done", outputId: "o1", mode: "", buddy: false, lang: "", take: [], used: [] });
  });
});
