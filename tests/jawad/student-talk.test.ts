import { describe, expect, it } from "vitest";
import { advance, isGo, matchOption, newTalk, pagesLabel, parsePages, TALK_LEVELS, TALK_PURPOSES, type TalkSource, type TalkState } from "@config/jawad/student-talk";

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
