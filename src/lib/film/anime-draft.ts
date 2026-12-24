// What a visitor wrote at the anime studio's door, carried from an app's own browser (Instagram refuses Google's sign-in)
// to the phone's: kept a few hours under a long random name, opened there once by /jawad-ai/anime/resume. It lives beside
// the student visitors' conversations, whose daily sweep removes it (guestSweep). Server only.

import { randomBytes } from "node:crypto";
import { UserError } from "@/lib/api";
import { getFile, putFile } from "@/lib/jawad/student/db";

export const DRAFT_COOKIE = "jw_anime_draft";
export const DRAFT_MS = 3 * 3600_000;
const TOKEN = /^(20\d{2})(\d{2})(\d{2})[0-9a-f]{32}$/;
const MAX = 40_000;

const pathOf = (token: string) => {
  const m = TOKEN.exec(token);
  return m ? `guest/${m[1]}-${m[2]}-${m[3]}/anime-${token}.json` : null;
};

export async function keepDraft(draft: unknown, now = Date.now()): Promise<string> {
  const text = JSON.stringify({ at: now, draft });
  const idea = (draft as { idea?: unknown } | null)?.idea;
  if (typeof idea !== "string" || !idea.trim() || text.length > MAX) throw new UserError("اكتب فكرتك أول، وخلها أقصر لو كانت طويلة جدًا.", 400);
  const token = `${new Date(now).toISOString().slice(0, 10).replace(/-/g, "")}${randomBytes(16).toString("hex")}`;
  await putFile(pathOf(token)!, text, "application/json");
  return token;
}

export async function readDraft(token: string | null | undefined, now = Date.now()): Promise<Record<string, unknown> | null> {
  const path = pathOf(String(token ?? ""));
  if (!path) return null;
  const s = await getFile(path).then((b) => JSON.parse(b.toString("utf8")) as { at?: number; draft?: unknown }).catch(() => null);
  return s && now - Number(s.at) < DRAFT_MS && s.draft && typeof s.draft === "object" ? (s.draft as Record<string, unknown>) : null;
}
