import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const chat = readFileSync("src/components/jawad/content/ContentChat.tsx", "utf8");

// إيمان، ٧ ديسمبر ٢٠٢٦: «كل ما نبغي نفتح مشروع جديد في صناعة المحتوى يرجعنا على الصفحة القديمة»
describe("a new project stays open", () => {
  it("a new project (or home) is a move: the project on screen is nobody", () => {
    expect(chat).toMatch(/const fresh = \(\) => \{ moves\.current\+\+; onScreen\.current = null;/);
  });
  it("a late answer to opening a project opens nothing after the person moved", () => {
    expect(chat).toMatch(/const move = \+\+moves\.current;/);
    expect(chat).toMatch(/if \(move !== moves\.current\) return;\s*onScreen\.current = r\.chat\.id;/);
  });
  it("a drawing of another project never writes here nor reopens its project", () => {
    expect(chat).toMatch(/const take = \(r: Step\) => \{\s*if \(!here\(id\)\) return;/);
    expect(chat).toMatch(/if \(here\(id\)\) \{\s*setBusy\(""\);\s*if \(reopen\) void reopenRef\.current\(id\);/);
  });
  it("pictures and videos of another project never write here", () => {
    expect(chat).toMatch(/if \(here\(id\)\) \{\s*put\(r\.items\);/);
  });
  it("a reply that comes after the person moved stays on the server and changes nothing here", () => {
    expect(chat).toMatch(/if \(move !== moves\.current\) \{\s*void refresh\(\);\s*return;\s*\}\s*onScreen\.current = r\.chatId;/);
  });
});
