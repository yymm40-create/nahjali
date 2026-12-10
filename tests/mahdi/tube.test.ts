import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DOORS, parentOf, tabOf, titleOf } from "@/components/mahdi/nav";
import { cleanPoints, cleanTubeInput, cleanTubePatch, pointsByPart, tubeLine, tubeText } from "@/lib/mahdi/tube/clean";
import { addHref, partNoOf, resolveAddStep, shortsHref, tubeTabOf, watchHref } from "@/lib/mahdi/tube/links";
import { partAtSec, projectRatio, reachedEnd, resumeList, savedList, secOf, shortsFeed, tagsOf, tubeByTopic } from "@/lib/mahdi/tube/list";
import { checkParts, fmtClock, fmtLength, parseClock, partsLabel, partsNeeded, partTitle, splitParts } from "@/lib/mahdi/tube/split";
import { canAddMore, canManage, cleanReason, fmtViews, hiddenByReports, maxBytesFor, sortTube, TUBE_OPEN, tubeSortOf, viewsChip, viewsLine } from "@/lib/mahdi/tube/open";
import { tubeFileType, type TubeProject } from "@/lib/mahdi/tube/types";
import { embedUrl, thumbOf, youtubeIdOf, youtubeStartOf } from "@/lib/mahdi/tube/youtube";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const exists = (p: string) => existsSync(new URL(`../../${p}`, import.meta.url));
const lengths = (parts: { startSec: number; endSec: number }[]) => parts.map((p) => p.endSec - p.startSec);

describe("«المهدي تيوب»: splitting", () => {
  it("a short clip is one part up to 3 minutes, then near-equal parts", () => {
    expect(splitParts(180, "short")).toEqual([{ partNo: 1, startSec: 0, endSec: 180 }]);
    const two = splitParts(181, "short");
    expect(two).toHaveLength(2);
    expect(lengths(two)).toEqual([91, 90]);
    expect(two[1].startSec).toBe(two[0].endSec);
    expect(splitParts(600, "short")).toHaveLength(4);
  });

  it("a long clip is one part up to an hour; longer lectures split under one project", () => {
    expect(splitParts(3600, "long")).toHaveLength(1);
    expect(lengths(splitParts(3601, "long"))).toEqual([1801, 1800]);
    const h2m30 = splitParts(9000, "long");
    expect(h2m30).toHaveLength(3);
    expect(lengths(h2m30)).toEqual([3000, 3000, 3000]);
    expect(h2m30.at(-1)!.endSec).toBe(9000);
    expect(partsNeeded(9000, "long")).toBe(3);
  });

  it("splits a stretch (from … to …) and gives more parts when asked, never fewer", () => {
    const r = splitParts(400, "short", 100);
    expect(r[0].startSec).toBe(100);
    expect(r.at(-1)!.endSec).toBe(500);
    expect(r).toHaveLength(3);
    expect(splitParts(400, "short", 0, 5)).toHaveLength(5);
    expect(splitParts(400, "short", 0, 1)).toHaveLength(3);
    expect(splitParts(0.5, "short")).toEqual([]);
  });

  it("refuses wrong cuts", () => {
    expect(checkParts(splitParts(9000, "long"), "long", 9000)).toBeNull();
    expect(checkParts([], "short", 100)).toMatch(/أجزاء/);
    expect(checkParts([{ startSec: 0, endSec: 181 }], "short", 200)).toMatch(/3 دقايق/);
    expect(checkParts([{ startSec: 0, endSec: 3601 }], "long", 4000)).toMatch(/ساعة/);
    expect(checkParts([{ startSec: 0, endSec: 120 }], "short", 100)).toMatch(/يتعدّى/);
    expect(checkParts([{ startSec: 50, endSec: 50 }], "short", 100)).toMatch(/بعد بدايته/);
    expect(checkParts([{ startSec: 0, endSec: 60 }, { startSec: 30, endSec: 90 }], "short", 100)).toMatch(/قبل ما يخلص/);
    expect(checkParts([{ startSec: -1, endSec: 60 }], "short", 100)).toMatch(/غير صحيح/);
    expect(checkParts([{ startSec: 0, endSec: 60 }], "short", 0)).toMatch(/غير معروف/);
    // a gap (a cut-out stretch) is allowed
    expect(checkParts([{ startSec: 0, endSec: 60 }, { startSec: 90, endSec: 150 }], "short", 200)).toBeNull();
  });

  it("writes and reads clock times", () => {
    expect(fmtClock(45)).toBe("0:45");
    expect(fmtClock(725)).toBe("12:05");
    expect(fmtClock(3723)).toBe("1:02:03");
    expect(parseClock("1:30")).toBe(90);
    expect(parseClock("١:٠٢:٠٣")).toBe(3723);
    expect(parseClock("90")).toBe(90);
    expect(parseClock("1:75")).toBeNull();
    expect(parseClock("abc")).toBeNull();
    expect(partTitle(2, 3)).toBe("الجزء 2 من 3");
    expect(partTitle(1, 1)).toBe("");
    expect(partsLabel(2)).toBe("جزءان");
    expect(partsLabel(3)).toBe("3 أجزاء");
    expect(fmtLength(4800)).toBe("1 س 20 د");
  });
});

describe("«المهدي تيوب»: YouTube links", () => {
  const id = "dQw4w9WgXcQ";
  it("takes the id from every form of a video link", () => {
    for (const url of [
      `https://www.youtube.com/watch?v=${id}`,
      `https://youtube.com/watch?v=${id}&t=90s`,
      `https://m.youtube.com/watch?v=${id}`,
      `https://youtu.be/${id}?si=abc`,
      `youtu.be/${id}`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/embed/${id}?start=4`,
      `https://www.youtube.com/live/${id}`,
      `https://www.youtube-nocookie.com/embed/${id}`,
    ])
      expect(youtubeIdOf(url), url).toBe(id);
  });
  it("refuses other sites and links with no video", () => {
    for (const url of [`https://vimeo.com/${id}`, `https://evil.com/watch?v=${id}`, `https://youtube.com.evil.com/watch?v=${id}`, "https://www.youtube.com/@channel", "https://www.youtube.com/watch?v=short", "", "not a link", "javascript:alert(1)"])
      expect(youtubeIdOf(url), url).toBeNull();
  });
  it("reads the start second and builds the frame's address", () => {
    expect(youtubeStartOf(`https://youtu.be/${id}?t=90`)).toBe(90);
    expect(youtubeStartOf(`https://youtu.be/${id}?t=1m30s`)).toBe(90);
    expect(youtubeStartOf(`https://youtu.be/${id}`)).toBe(0);
    const src = embedUrl(id, 60, 120, { origin: "https://www.aljawadai.app" });
    expect(src).toContain("youtube-nocookie.com/embed/");
    expect(src).toContain("enablejsapi=1");
    expect(src).toContain("start=60");
    expect(src).toContain("end=120");
    expect(thumbOf(id)).toContain(id);
  });
});

describe("«المهدي تيوب»: the owner's input is cleaned", () => {
  const good = { title: "  محاضرة​  رجب ", kind: "long", source: "youtube", youtubeId: "dQw4w9WgXcQ", durationSec: 9000, parts: splitParts(9000, "long"), speaker: "الشيخ", topic: "رجب", about: "سطر\r\n\n\n\nسطر" };

  it("accepts a good project and cleans its words", () => {
    const r = cleanTubeInput(good);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.title).toBe("محاضرة رجب");
    expect(r.value.about).toBe("سطر\n\nسطر");
    expect(r.value.parts).toHaveLength(3);
    expect(r.value.published).toBe(true);
    expect(r.value.filePath).toBeNull();
  });

  it("refuses what is wrong", () => {
    expect(cleanTubeInput(null).ok).toBe(false);
    expect(cleanTubeInput({ ...good, title: "  " }).ok).toBe(false);
    expect(cleanTubeInput({ ...good, kind: "medium" }).ok).toBe(false);
    expect(cleanTubeInput({ ...good, youtubeId: "bad" }).ok).toBe(false);
    expect(cleanTubeInput({ ...good, source: "file", filePath: "../etc/passwd" }).ok).toBe(false);
    expect(cleanTubeInput({ ...good, durationSec: 50000 }).ok).toBe(false);
    // the server checks the parts again: a long part in «القصار» is refused
    expect(cleanTubeInput({ ...good, kind: "short" }).ok).toBe(false);
    expect(cleanTubeInput({ ...good, parts: [{ startSec: 0, endSec: 9000 }] }).ok).toBe(false);
  });

  it("takes an uploaded file only from its own folder", () => {
    const path = "tube/12345678-1234-1234-1234-123456789abc.mp4";
    const r = cleanTubeInput({ ...good, source: "file", youtubeId: null, filePath: path, coverPath: "tube/x.jpg" });
    expect(r.ok && r.value.filePath).toBe(path);
    expect(r.ok && r.value.coverPath).toBeNull();
    expect(tubeFileType("video/mp4", "a.mp4")?.ext).toBe("mp4");
    expect(tubeFileType("", "a.MOV")?.ext).toBe("mov");
    expect(tubeFileType("video/x-msvideo", "a.avi")).toBeNull();
  });

  it("keeps key moments inside their part, in order, once each", () => {
    expect(cleanPoints([{ at: 30, text: "ب" }, { at: 10, text: "أ" }, { at: 10, text: "مكرر" }, { at: 500, text: "برّا" }, { at: 1.5, text: "كسر" }, "x"], 0, 100)).toEqual([
      { at: 10, text: "أ" },
      { at: 30, text: "ب" },
    ]);
    const spread = pointsByPart([{ at: 5, text: "أ" }, { at: 70, text: "ب" }], [{ startSec: 0, endSec: 60 }]);
    expect(spread.byPart[0]).toHaveLength(1);
    expect(spread.outside).toHaveLength(1);
    expect(tubeLine("a\u0000b\nc", 10)).toBe("a b c");
    expect(tubeText(5, 10)).toBe("");
  });

  it("an edit changes only what was sent", () => {
    expect(cleanTubePatch({}).ok).toBe(false);
    expect(cleanTubePatch({ title: "" }).ok).toBe(false);
    expect(cleanTubePatch({ published: "yes" }).ok).toBe(false);
    expect(cleanTubePatch({ parts: [{ id: "nope" }] }).ok).toBe(false);
    const r = cleanTubePatch({ published: false, speaker: " س " });
    expect(r.ok && r.value).toEqual({ published: false, speaker: "س" });
  });
});

describe("«المهدي تيوب»: progress and lists", () => {
  const part = (id: string, partNo: number, startSec: number, endSec: number) => ({ id, partNo, startSec, endSec, title: "", points: [] });
  const project = (id: string, kind: "short" | "long", parts: ReturnType<typeof part>[], topic = ""): TubeProject => ({
    id,
    title: id,
    about: "",
    kind,
    speaker: "س",
    topic,
    source: "youtube",
    youtubeId: "dQw4w9WgXcQ",
    durationSec: 9000,
    coverUrl: null,
    published: true,
    sortOrder: 0,
    createdAt: "2026-12-11",
    parts,
    views: 0,
    createdBy: null,
    mine: false,
    by: null,
  });
  const long = project("L", "long", [part("a", 1, 0, 3000), part("b", 2, 3000, 6000), part("c", 3, 6000, 9000)], "رجب");
  const short = project("S", "short", [part("s1", 1, 0, 100), part("s2", 2, 100, 200)]);
  const at = (positionSec: number, done = false, saved = false, updatedAt = "2026-12-11T10:00:00Z") => ({ positionSec, done, saved, updatedAt });

  it("a part is watched from 95%", () => {
    expect(reachedEnd({ startSec: 0, endSec: 100 }, 94)).toBe(false);
    expect(reachedEnd({ startSec: 0, endSec: 100 }, 95)).toBe(true);
    const r = projectRatio(long, { a: at(3000, true), b: at(4500) });
    expect(r.doneParts).toBe(1);
    expect(r.done).toBe(false);
    expect(r.ratio).toBeCloseTo(0.5);
  });

  it("lists what to resume, what I kept, the shorts and a topic", () => {
    const progress = { b: at(4500, false, false, "2026-12-11T11:00:00Z"), s1: at(50, false, true), a: at(1, false) };
    expect(resumeList([long, short], progress).map((x) => x.part.id)).toEqual(["b", "s1"]);
    expect(savedList([long, short], progress).map((x) => x.part.id)).toEqual(["s1"]);
    expect(shortsFeed([long, short]).map((x) => x.part.id)).toEqual(["s1", "s2"]);
    expect(tubeByTopic([long, short], " رجب ")).toEqual([long]);
    expect(tagsOf([long, short], "topic")).toEqual(["رجب"]);
  });

  it("a second of the source opens the part that plays it (the Rajab lectures' ?t=)", () => {
    expect(partAtSec(long, 3500)?.partNo).toBe(2);
    expect(partAtSec(long, 0)?.partNo).toBe(1);
    expect(partAtSec(long, 9000)).toBeNull();
    expect(secOf("754")).toBe(754);
    expect(secOf("-3")).toBeNull();
    expect(secOf(null)).toBeNull();
  });
});

describe("«المهدي تيوب»: links and steps", () => {
  it("keeps the screen in the link", () => {
    expect(watchHref("x")).toBe("/mahdi/tube/p/x");
    expect(watchHref("x", 2)).toBe("/mahdi/tube/p/x?part=2");
    expect(shortsHref("v")).toBe("/mahdi/tube/shorts?at=v");
    expect(tubeTabOf("long")).toBe("long");
    expect(tubeTabOf("nope")).toBe("short");
    expect(partNoOf("9", 3)).toBe(3);
    expect(partNoOf("x", 3)).toBe(1);
    expect(addHref()).toBe("/mahdi/tube/add");
    expect(addHref("parts")).toBe("/mahdi/tube/add?step=parts");
    expect(resolveAddStep("info", { source: false, parts: false })).toBe("source");
    expect(resolveAddStep("info", { source: true, parts: false })).toBe("kind");
    expect(resolveAddStep("info", { source: true, parts: true })).toBe("info");
  });
});

describe("«المهدي تيوب» in the app", () => {
  it("is a part of «القراءة», with its titles and its door", () => {
    for (const p of ["/mahdi/tube", "/mahdi/tube/p/abc", "/mahdi/tube/shorts", "/mahdi/tube/add"]) expect(tabOf(p)?.href, p).toBe("/mahdi/reading");
    expect(titleOf("/mahdi/tube")).toBe("المهدي تيوب");
    expect(titleOf("/mahdi/tube/p/abc")).toBe("المقطع");
    expect(titleOf("/mahdi/tube/shorts")).toBe("القصار");
    expect(titleOf("/mahdi/tube/add")).toBe("مقطع جديد");
    expect(parentOf("/mahdi/tube/p/abc")).toBe("/mahdi/tube");
    expect(parentOf("/mahdi/tube/add")).toBe("/mahdi/tube");
    expect(DOORS.reading[0]).toEqual({ href: "/mahdi/tube", label: "المهدي تيوب", icon: "video" });
  });

  it("has its pages, its SQL and a stylesheet with tokens only", () => {
    for (const p of ["", "/p/[id]", "/shorts", "/add"]) expect(exists(`src/app/mahdi/(app)/tube${p}/page.tsx`), p).toBe(true);
    expect(exists("src/app/mahdi/(app)/tube/layout.tsx")).toBe(true);
    expect(exists("supabase/migrations/0138_mahdi_tube.sql")).toBe(true);
    const css = read("src/components/mahdi/tube/tube.css");
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  });

  it("answers the Rajab lectures the way they ask (projects[].youtubeId, /mahdi/tube/p/<id>?t=)", () => {
    const majalis = read("src/components/mahdi/months/MajalisView.tsx");
    expect(majalis).toContain('"/api/mahdi/tube"');
    expect(majalis).toContain("/mahdi/tube/p/${");
    expect(read("src/lib/mahdi/server/tube.ts")).toContain("youtubeId: r.youtube_id");
    expect(read("src/components/mahdi/tube/TubeWatch.tsx")).toContain('view.get("t")');
  });
});

describe("«المهدي تيوب» open to everyone (11 Dec 2026)", () => {
  it("writes the view count in Arabic digits, short", () => {
    expect(fmtViews(0)).toBe("٠");
    expect(fmtViews(7)).toBe("٧");
    expect(fmtViews(999)).toBe("٩٩٩");
    expect(fmtViews(1000)).toBe("١ ألف");
    expect(fmtViews(1250)).toBe("١٫٢ ألف");
    expect(fmtViews(999_999)).toBe("٩٩٩٫٩ ألف");
    expect(fmtViews(3_000_000)).toBe("٣ مليون");
    expect(fmtViews(4_560_000)).toBe("٤٫٥ مليون");
    expect(viewsLine(0)).toBe("بدون مشاهدات");
    expect(viewsLine(123)).toBe("١٢٣ مشاهدة");
    expect(viewsChip(0)).toBe("");
    expect(viewsChip(1200)).toBe("١٫٢ ألف مشاهدة");
  });

  it("limits a member to 10 a day and 500 MB, the owner to neither", () => {
    expect(canAddMore(0, false)).toBe(true);
    expect(canAddMore(9, false)).toBe(true);
    expect(canAddMore(10, false)).toBe(false);
    expect(canAddMore(500, true)).toBe(true);
    expect(maxBytesFor(false)).toBe(500 * 1024 ** 2);
    expect(maxBytesFor(true)).toBe(4 * 1024 ** 3);
    expect(TUBE_OPEN.perDay).toBe(10);
  });

  it("lets the uploader and the owner change a project, nobody else", () => {
    expect(canManage({ createdBy: "me" }, "me", false)).toBe(true);
    expect(canManage({ createdBy: "other" }, "me", false)).toBe(false);
    expect(canManage({ createdBy: null }, "me", false)).toBe(false);
    expect(canManage({ createdBy: "other" }, "me", true)).toBe(true);
  });

  it("hides a project at five reports and keeps a report short", () => {
    expect(hiddenByReports(4)).toBe(false);
    expect(hiddenByReports(5)).toBe(true);
    expect(cleanReason("  فيه   غناء ")).toBe("فيه غناء");
    expect(cleanReason("x".repeat(300))).toHaveLength(200);
    expect(cleanReason(42)).toBe("");
  });

  it("sorts by «الأكثر مشاهدة», keeping the list's order on ties", () => {
    const list = [
      { id: "a", views: 2 },
      { id: "b", views: 10 },
      { id: "c", views: 2 },
    ];
    expect(sortTube(list, "views").map((x) => x.id)).toEqual(["b", "a", "c"]);
    expect(sortTube(list, "new").map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(tubeSortOf("views")).toBe("views");
    expect(tubeSortOf("x")).toBe("new");
  });

  it("is its own item in the computer's side menu and in the phone's bottom bar (the owner, 11 Dec 2026)", () => {
    const shell = read("src/components/mahdi/AppShell.tsx");
    const aside = shell.slice(shell.indexOf('<aside className="m-side'), shell.indexOf("</aside>"));
    expect(aside).toContain('href="/mahdi/tube"');
    expect(aside).toContain("المهدي تيوب");
    expect(aside).toContain("!inExtra");
    const bottom = shell.slice(shell.indexOf('className="m-bottom-nav'));
    expect(bottom).toContain('href="/mahdi/tube"');
    expect(bottom).toContain('aria-label="المهدي تيوب"');
  });

  it("has its SQL and routes for views and reports, and anyone in the community may add", () => {
    const sql = read("supabase/migrations/0140_mahdi_tube_open.sql");
    expect(sql).toContain("add column if not exists views bigint not null default 0");
    expect(sql).toContain("primary key (project_id, user_id, day)");
    expect(sql).toContain("mahdi_tube_reports");
    expect(exists("src/app/api/mahdi/tube/view/route.ts")).toBe(true);
    expect(exists("src/app/api/mahdi/tube/report/route.ts")).toBe(true);
    const server = read("src/lib/mahdi/server/tube.ts");
    expect(server).toContain("requireTubeMember");
    expect(server).not.toContain("requireTubeOwner");
    expect(server).toContain('select("community")');
  });
});
