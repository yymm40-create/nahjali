import { describe, expect, it } from "vitest";
import { sizeNote } from "@/lib/content/chat";
import { aspectLine, ASPECT_CHOICES, CAROUSEL_ASPECTS } from "@config/content";
import type { Turn } from "@/lib/content/chats";

// إيمان, 2 Dec 2026: «انا اخترت تقريبا 9:16 / سواها مقاس مربع» — the size the carousel was made in was never written
// anywhere she could read it. It is a visible line now: once before the carousel is made, and with the carousel that is.
const user = (text: string): Turn => ({ role: "user", text });
const bot = (text: string): Turn => ({ role: "assistant", text });

describe("the carousel's size is a visible line", () => {
  it("names the size in words and in numbers, for every size the site makes", () => {
    for (const a of Object.keys(CAROUSEL_ASPECTS) as (keyof typeof CAROUSEL_ASPECTS)[]) {
      const line = aspectLine(a);
      expect(line).toContain("📐 المقاس");
      expect(line).toContain(a);
    }
    expect(aspectLine("9:16")).toContain("ستوري");
    expect(aspectLine("1:1")).toContain("مربع");
  });
  it("is said once before the carousel is made, with the sizes she can ask for", () => {
    const first = sizeNote([user("سو لي كاروسيل")], "تمام", "1:1", false);
    expect(first).toContain(aspectLine("1:1"));
    expect(first).toContain(ASPECT_CHOICES);
    expect(first).toContain("قبل ما نبدأ");
    // the next step of the look does not say it again
    expect(sizeNote([user("سو لي كاروسيل"), bot(`تمام\n\n${first}`)], "", "1:1", false)).toBe("");
  });
  it("is said again with the carousel that is being made, even after the first line (the size may have changed)", () => {
    const history = [user("سو لي كاروسيل"), bot(`تمام\n\n${aspectLine("1:1")}`), user("خله ستوري")];
    const making = sizeNote(history, "تمام، أبدأ", "9:16", true);
    expect(making).toContain(aspectLine("9:16"));
    expect(making).toContain("مقاس ثاني");
  });
  it("is never doubled beside the robot's own «📐» line", () => {
    expect(sizeNote([user("x")], `هذي النصوص\n📐 المقاس: مربع 1:1`, "1:1", false)).toBe("");
    expect(sizeNote([user("x")], `هذي النصوص\n📐 المقاس: مربع 1:1`, "1:1", true)).toBe("");
  });
});
