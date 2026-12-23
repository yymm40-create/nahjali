import { describe, expect, it } from "vitest";
import { cleanDrawing, dirOf, drawingHtml } from "@/lib/jawad/student/drawing";
import type { Question } from "@/lib/jawad/student/model";
import { checkOf, cleanQuestions, markChoices, percentOf, readAnswers, trustMarks } from "@/lib/jawad/student/quiz";
import { posterHtml } from "@/lib/jawad/student/render/poster";
import { focusChapter, quizSystem, roundRobin, shareQuestions, turnSystem } from "@/lib/jawad/student/talk";

const q = (o: Partial<Question>): Question => ({ type: "mcq", question: "س", options: [], answer: "", explanation: "لأن", segments: [], ...o });
const TEST: Question[] = [
  q({ question: "عاصمة السعودية؟", options: ["الرياض", "جدة", "الدمام", "أبها"], answer: "الرياض", topic: "المدن" }),
  q({ type: "tf", question: "الماء يغلي عند ١٠٠", options: ["صح", "خطأ"], answer: "صح", topic: "الماء" }),
  q({ type: "short", question: "عرّف التبخر", answer: "تحول السائل إلى غاز", topic: "الماء" }),
];

describe("«اختبرني» · the questions صادق wrote are checked before they are shown", () => {
  it("drops a choice without its right answer, a repeated question, and letters before the options", () => {
    const out = cleanQuestions(
      [
        q({ question: "١", options: ["أ) نعم", "ب) لا أدري"], answer: "أ) نعم" }),
        q({ question: "٢", options: ["واحد", "اثنين"], answer: "ثلاثة" }),
        q({ question: "١", options: ["x", "y"], answer: "x" }),
        q({ type: "tf", question: "٣", answer: "صحيح" }),
        q({ type: "short", question: "٤", answer: "" }),
      ],
      10,
    );
    expect(out.map((x) => [x.question, x.answer])).toEqual([["١", "نعم"], ["٣", "صح"]]);
    expect(out[0].options).toEqual(["نعم", "لا أدري"]);
  });
  it("shares the questions over a long material's parts", () => {
    expect(shareQuestions(6, 1)).toEqual([6]);
    expect(shareQuestions(6, 4).reduce((a, b) => a + b)).toBe(6);
    expect(shareQuestions(3, 5).reduce((a, b) => a + b)).toBe(3);
  });
  it("is told the difficulty, and to be honest when there is no material", () => {
    const base = { topic: "الكسور", level: "متوسط", note: "", lang: "", weak: "", avoid: [] };
    expect(quizSystem({ ...base, diff: "hard" }, 6, false)).toContain("HARD");
    expect(quizSystem({ ...base, diff: "easy" }, 6, true)).toContain("EASY");
    expect(quizSystem({ ...base, diff: "easy" }, 6, false)).toContain("There is no material");
  });
});

describe("«اختبرني» · the solution", () => {
  it("is read as typed: letters, numbers, words", () => {
    expect(readAnswers("١ أ، ٢ صح", TEST)).toEqual({ "0": "الرياض", "1": "صح" });
    expect(readAnswers("1) ب\n2) غلط\n3) يصير السائل غاز", TEST)).toEqual({ "0": "جدة", "1": "خطأ", "2": "يصير السائل غاز" });
  });
  it("a sentence with a number in it is talk, not a solution", () => {
    expect(readAnswers("ليش الماء يغلي عند 100 مو 90؟", TEST)).toEqual({});
    expect(readAnswers("ما فهمت السؤال 2", TEST)).toEqual({});
  });
  it("choices are marked by the site; a model's wrong mark of a choice is put right", () => {
    const items = markChoices(TEST, { "0": "جدة", "1": "صح", "2": "شي" });
    expect(items.map((x) => [x.n, x.mark])).toEqual([[1, "wrong"], [2, "right"]]);
    expect(items[0]).toMatchObject({ yours: "جدة", correct: "الرياض", why: "لأن" });
    const [m] = trustMarks([{ n: 1, question: "", yours: "أ", mark: "wrong", correct: "جدة", why: "" }], TEST);
    expect(m).toMatchObject({ mark: "right", yours: "الرياض", correct: "الرياض" });
  });
  it("shows the weak and strong points", () => {
    const items = [
      { n: 1, question: "", yours: "", mark: "right" as const, correct: "", why: "" },
      { n: 2, question: "", yours: "", mark: "right" as const, correct: "", why: "" },
      { n: 3, question: "", yours: "", mark: "partly" as const, correct: "", why: "" },
    ];
    expect(checkOf(items, TEST)).toMatchObject({ percent: 83, strong: ["المدن"], weak: ["الماء"] });
    // a solution from a book (no test of ours): صادق's own words
    expect(checkOf(items, [], { strong: ["الجمع"], weak: ["القسمة", "القسمة"] })).toMatchObject({ strong: ["الجمع"], weak: ["القسمة"] });
    expect(percentOf([])).toBe(0);
  });
});

describe("the drawing", () => {
  const d = cleanDrawing({ kind: "steps", title: "دورة <b>الماء</b>", nodes: [{ label: "<img src=x onerror=alert(1)>", note: "a & b", icon: "💧" }, { label: "تكثف", note: "", icon: "<script>" }] })!;
  it("escapes every word in it", () => {
    for (const icons of [true, false]) {
      const html = drawingHtml(d, { icons });
      expect(html).not.toMatch(/<img|<script|<b>الماء/);
      expect(html).toContain("&lt;img");
    }
  });
  it("«none» or a single box is no drawing", () => {
    expect(cleanDrawing({ kind: "none", title: "", nodes: [] })).toBeUndefined();
    expect(cleanDrawing({ kind: "steps", title: "", nodes: [{ label: "x", note: "", icon: "" }] })).toBeUndefined();
    expect(cleanDrawing(null)).toBeUndefined();
  });
  it("follows its language's direction", () => {
    expect([dirOf("The water cycle"), dirOf("دورة الماء (water)")]).toEqual(["ltr", "rtl"]);
  });
});

describe("«ركّز على هذي قبل الاختبار»", () => {
  const points = [{ point: "تعريف الخلية", why: "أساس الفصل" }, { point: "تعريف الخلية", why: "" }, { point: "", why: "x" }, { point: "أجزاؤها", why: "الكتاب يكررها" }];
  it("is one last chapter, each point once, saying it is an expectation", () => {
    const c = focusChapter(points, "")!;
    expect(c.focus).toBe(true);
    expect(c.blocks[1].items.map((i) => i.title)).toEqual(["تعريف الخلية", "أجزاؤها"]);
    expect(c.blocks[0].text).toContain("توقعاتي");
    expect(focusChapter([], "")).toBeNull();
    expect(focusChapter(points, "en")!.title).toMatch(/^Focus/);
  });
  it("takes from every part of a long book, not only the first", () => {
    const list = ["a1", "a2", "b1", "b2"].map((point) => ({ point, why: "" }));
    expect(roundRobin(list, 2).map((x) => x.point)).toEqual(["a1", "b1", "a2", "b2"]);
  });
  it("is printed with its tag, and the drawing with it", () => {
    const html = posterHtml({ title: "الخلية", subtitle: "", chapters: [focusChapter(points, "")!], drawing: cleanDrawing({ kind: "tree", title: "الخلية", nodes: [{ label: "نواة", note: "", icon: "" }, { label: "غشاء", note: "", icon: "" }] }) }, { fontFaces: "" } as never);
    expect(html).toContain("يتكرر غالبًا");
    expect(html).toContain("نواة");
  });
});

describe("«صديق المذاكرة» · what صادق is told", () => {
  it("judges honestly, explains why, never claims real exams; rewrites only a result that exists", () => {
    const sys = turnSystem({ level: "ثانوي", lang: "" }, false);
    expect(sys).toContain("never flatter");
    expect(sys).toContain("why the right answer is right");
    expect(sys).toContain("Never claim to know real exam questions or statistics");
    expect(sys).not.toContain("rewrite");
    expect(turnSystem({ level: "", lang: "en" }, true)).toContain("rewrite");
  });
});
