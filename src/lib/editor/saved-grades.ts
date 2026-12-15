// «💾 تلويناتي» (the owner, 15 Dec 2026: «ميزة اني اقدر احفظ تلوين لونته واسميه واستخدمه»): a grade the person made in
// the grading room — its layers and its colour correction — kept with a name of theirs on their account (every project,
// every device), and put on any clip in one press. Kept in jawad_settings («grades:<user>»), newest first.

import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";

export const SAVED_GRADES_MAX = 60;
const SIZE_MAX = 400_000;
const key = (userId: string) => `grades:${userId}`;

export interface SavedGrade {
  id: string;
  name: string;
  grades: unknown[];
  color: unknown;
  at: string;
}

export async function listGrades(userId: string): Promise<SavedGrade[]> {
  const { data } = await createAdminClient().from("jawad_settings").select("value").eq("key", key(userId)).maybeSingle();
  const list = (data?.value as { list?: unknown } | null)?.list;
  return Array.isArray(list) ? (list as SavedGrade[]).filter((g) => g && typeof g.id === "string" && typeof g.name === "string" && Array.isArray(g.grades)) : [];
}

async function write(userId: string, list: SavedGrade[]) {
  if (JSON.stringify(list).length > SIZE_MAX) throw new UserError("تلويناتك صارت كثيرة؛ احذف واحد قديم وجرّب.", 400);
  const { error } = await createAdminClient().from("jawad_settings").upsert({ key: key(userId), value: { list }, updated_at: new Date().toISOString(), updated_by: userId });
  if (error) throw new UserError("ما قدرنا نحفظ التلوين؛ جرّب مرة ثانية.", 503);
}

/** `{ name, grades, color }` → kept first in the list (a same name is replaced). */
export async function saveGrade(userId: string, b: { name?: unknown; grades?: unknown; color?: unknown }): Promise<SavedGrade[]> {
  const name = String(b.name ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  if (!name) throw new UserError("اكتب اسم للتلوين.", 400);
  if (!Array.isArray(b.grades)) throw new UserError("ما وصل التلوين.", 400);
  const g: SavedGrade = { id: crypto.randomUUID(), name, grades: b.grades.slice(0, 8), color: b.color ?? null, at: new Date().toISOString() };
  const list = [g, ...(await listGrades(userId)).filter((x) => x.name !== name)].slice(0, SAVED_GRADES_MAX);
  await write(userId, list);
  return list;
}

export async function deleteGrade(userId: string, id: unknown): Promise<SavedGrade[]> {
  const list = (await listGrades(userId)).filter((x) => x.id !== String(id ?? ""));
  await write(userId, list);
  return list;
}
