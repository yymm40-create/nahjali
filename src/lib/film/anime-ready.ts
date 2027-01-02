// «افتح المشروع جاهز» (config/film-anime-ready.ts): a shot of «ملف التعليم» opened as the person's own project of «ستوديو
// الأنمي», with its pictures, its settings and its prompt. Free: nothing is generated. Server only.

import { randomUUID } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { UserError } from "@/lib/api";
import { countUse } from "@/lib/feature-use";
import { storage } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { isReadyId, readyShot, readyState } from "@config/film-anime-ready";
import { FILM_BUCKET, projectDir } from "./types";

/** The shot's pictures, copied from the teaching page to the project's own folder. */
async function copyPictures(dir: string, elements: { id: string; picture: string }[]) {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.aljawadai.app").replace(/\/$/, "");
  return Promise.all(
    elements.map(async (e) => {
      const r = await fetch(`${site}${e.picture}`);
      if (!r.ok) throw new Error(`site picture ${e.picture}: ${r.status}`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      const path = `${dir}/ready-${e.id}.webp`;
      const up = await storage.from(FILM_BUCKET).upload(path, bytes, { contentType: "image/webp", upsert: true });
      if (up.error) throw up.error;
      return { ref_key: e.id, storage_path: path, mime: "image/webp", bytes: bytes.length };
    }),
  );
}

export async function openReadyProject(user: Pick<User, "id">, shot: unknown): Promise<{ id: string }> {
  if (!isReadyId(shot)) throw new UserError("هذا المشروع ما انلقى.", 404);
  const { title, elements, scene } = readyShot(shot);
  const id = randomUUID();
  // (the pictures first: a project without them would be drawn from its words)
  const pictures = await copyPictures(`${projectDir({ user_id: user.id, id })}/anime`, elements).catch((e) => {
    console.error("ready project: pictures", shot, e);
    throw new UserError("ما قدرت أجهّز صور المشروع الحين؛ جرّب مرة ثانية.", 502);
  });
  const db = createAdminClient();
  const made = await db.from("film_projects").insert({ id, user_id: user.id, title, story: scene.summary.slice(0, 6000), kind: "film", workflow_version: 2, intake: { anime: readyState(shot) } });
  if (made.error) throw made.error;
  // («ready»: the shot's own picture; once the hero has another, his prompt tells him by it — ownHero in anime-studio)
  const kept = await db.from("film_assets").insert(pictures.map((p) => ({ project_id: id, kind: "image", ...p, status: "generated", meta: { anime: true, ready: true } })));
  if (kept.error) {
    await db.from("film_projects").delete().eq("id", id);
    throw kept.error;
  }
  await countUse(user.id, "film.project_created");
  return { id };
}
