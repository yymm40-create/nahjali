import { beforeEach, describe, expect, it, vi } from "vitest";

// a tiny jawad_settings, with the length its key really allows
const rows = new Map<string, unknown>();
const removed: string[] = [];
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        in: async (_c: string, keys: string[]) => ({ data: keys.filter((k) => rows.has(k)).map((key) => ({ key, value: rows.get(key) })), error: null }),
        eq: (_c: string, key: string) => ({ maybeSingle: async () => ({ data: rows.has(key) ? { value: rows.get(key) } : null, error: null }) }),
      }),
      upsert: async (r: { key: string; value: unknown }) => {
        if (r.key.length > 64) return { error: new Error("key too long") };
        rows.set(r.key, structuredClone(r.value));
        return { error: null };
      },
      delete: () => ({ in: async (_c: string, keys: string[]) => { keys.forEach((k) => rows.delete(k)); return { error: null }; } }),
    }),
  }),
}));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ remove: async (p: string[]) => { removed.push(...p); } }) } }));
vi.mock("@/lib/jawad/server/runtime", () => ({ JAWAD_PUBLIC_BUCKET: "jawad-public", publicUrl: (p: string) => `/files/jawad-public/${p}` }));

import { dropExtras, loadExtras, loadMarks, saveExtras, saveMark, withExtras } from "@/lib/learn/extras";
import type { CourseView } from "@/lib/learn/server";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const pic = (n: number) => `course/${id(n)}.jpg`;

describe("what a lesson shows", () => {
  beforeEach(() => { rows.clear(); removed.length = 0; });

  it("keeps the words when the picture changes, and removes the picture it replaces", async () => {
    await saveExtras(id(1), { about: "أول حلقة" }, "owner");
    await saveExtras(id(1), { thumb: pic(1), auto: true }, "owner");
    const x = await saveExtras(id(1), { thumb: pic(2), auto: false }, "owner");
    expect(x).toEqual({ thumb: pic(2), auto: false, about: "أول حلقة" });
    expect(removed).toEqual([pic(1)]);
  });
  it("takes only a file of its own folder", async () => {
    expect((await saveExtras(id(1), { thumb: "../secret.jpg" }, "owner")).thumb).toBeNull();
  });
  it("puts them on the lessons, and goes with a deleted lesson", async () => {
    await saveExtras(id(1), { thumb: pic(1) }, "owner");
    const course = { id: id(9), days: [{ id: id(8), lessons: [{ id: id(1) }, { id: id(2) }] }] } as unknown as CourseView;
    const [c] = await withExtras([course]);
    expect(c.days[0].lessons.map((l) => l.thumb)).toEqual([`/files/jawad-public/${pic(1)}`, null]);
    await dropExtras([id(1), id(2)]);
    expect((await loadExtras([id(1)])).size).toBe(0);
    expect(removed).toEqual([pic(1)]);
  });
});

describe("where a person stopped, on the account", () => {
  beforeEach(() => rows.clear());
  it("keeps every lesson in the person's one row, and ignores what is not a second", async () => {
    await saveMark(id(5), id(1), { t: 42.26, done: false });
    await saveMark(id(5), id(2), { t: 10, done: true });
    await saveMark(id(5), id(1), {});
    const m = await loadMarks(id(5));
    expect(m[id(1)]).toMatchObject({ t: 42.3, done: false });
    expect(m[id(2)].done).toBe(true);
    expect(await loadMarks(id(6))).toEqual({});
  });
});
