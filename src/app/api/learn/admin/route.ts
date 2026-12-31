import { NextResponse } from "next/server";
import { handle, requireApiUser, UserError } from "@/lib/api";
import { loadPages } from "@/lib/course/page-store";
import { coverUrl, dropPage, saveCover, savePage } from "@/lib/course/pages";
import { checkPublicFile, signPublicUpload } from "@/lib/jawad/server/admin";
import { loadExtras, saveExtras, withExtras } from "@/lib/learn/extras";
import * as L from "@/lib/learn/server";
import { isAdmin } from "@config/site";
import { storage } from "@/lib/storage";
import { JAWAD_PUBLIC_BUCKET } from "@/lib/jawad/server/runtime";
import type { Manifest } from "@config/learn";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function owner() {
  const user = await requireApiUser();
  if (!isAdmin(user.email)) throw new UserError("غير مسموح.", 404);
  return user;
}

/** The owner's view of the courses place: the tree, who was let in, the latest viewings and what was flagged. */
export const GET = handle(async () => {
  await owner();
  const [courses, extras] = await Promise.all([L.loadTree().then(withExtras), L.adminExtras()]);
  // each course's own page (its picture as a link the dashboard can show)
  const pages = Object.fromEntries([...(await loadPages(courses.map((c) => c.id)))].map(([id, p]) => [id, { ...p, coverUrl: coverUrl(p) }]));
  return NextResponse.json({ courses, ...extras, pages });
});

const dropPublic = (path: string) => storage.from(JAWAD_PUBLIC_BUCKET).remove([path]).catch(() => null);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * course_save {id?, title, summary, unlock[], published, price} · day_save {id?, courseId, title} · lesson_create {dayId, title} → {id, key}
 * lesson_restart {id} → {key} · lesson_sign {id, ns[]} → {urls} · lesson_finish {id, manifest} · lesson_rename {id, title}
 * lesson_about {id, about} · lesson_thumb {id, path | null, auto?} (the file goes up through cover_sign)
 * page_save {id, opens?, points[]?, needs?, risks[]?, pairCode?, pairLater?} · cover_sign {mime, bytes} → {path, signedUrl} · cover {id, path | null}
 * delete {kind, id} · move {kind, id, dir} · grant {courseId, email} · ungrant {id} · kill {id}
 */
export const POST = handle(async (req: Request) => {
  const user = await owner();
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  switch (b.action) {
    case "course_save":
      return NextResponse.json({ id: await L.saveCourse({ id: str(b.id) || undefined, title: b.title, summary: b.summary, unlock: b.unlock, published: b.published, price: b.price, was: b.was }) });
    case "page_save": {
      const fields = ["opens", "points", "needs", "risks", "pairCode", "pairLater"] as const;
      return NextResponse.json({ page: await savePage(str(b.id), Object.fromEntries(fields.filter((k) => b[k] !== undefined).map((k) => [k, b[k]])), user.email ?? user.id) });
    }
    case "cover_sign":
      return NextResponse.json(await signPublicUpload("course_poster", "course", str(b.mime), Number(b.bytes)));
    case "cover":
      return NextResponse.json({ page: await saveCover(str(b.id), str(b.path) || null, user.email ?? user.id) });
    case "day_save":
      return NextResponse.json({ id: await L.saveDay({ id: str(b.id) || undefined, courseId: str(b.courseId), title: b.title }) });
    case "lesson_create":
      return NextResponse.json(await L.createLesson(str(b.dayId), b.title));
    case "lesson_restart":
      return NextResponse.json(await L.restartLesson(str(b.id)));
    case "lesson_sign":
      return NextResponse.json({ urls: await L.signPieces(str(b.id), b.ns) });
    case "lesson_finish": {
      const m = b.manifest as Manifest | undefined;
      if (!m || !Array.isArray(m.segments)) throw new UserError("طلب غير صحيح.", 400);
      await L.finishLesson(str(b.id), { mime: str(m.mime), duration: Number(m.duration), initBytes: Number(m.initBytes), segments: m.segments.map((s) => ({ n: Number(s.n), start: Number(s.start), dur: Number(s.dur), bytes: Number(s.bytes) })) });
      return NextResponse.json({ ok: true });
    }
    case "lesson_rename":
      await L.renameLesson(str(b.id), b.title);
      return NextResponse.json({ ok: true });
    case "lesson_about":
      await L.requireLesson(str(b.id));
      return NextResponse.json({ extras: await saveExtras(str(b.id), { about: str(b.about) }, user.email ?? user.id) });
    case "lesson_thumb": {
      const id = str(b.id);
      await L.requireLesson(id);
      const path = str(b.path) || null;
      if (path) await checkPublicFile("course_poster", path);
      // a picture taken from the video never takes the place of one the owner chose
      const old = b.auto === true ? (await loadExtras([id])).get(id.toLowerCase()) : null;
      if (old?.thumb && !old.auto) {
        if (path) await dropPublic(path);
        return NextResponse.json({ extras: old });
      }
      return NextResponse.json({ extras: await saveExtras(id, { thumb: path, auto: b.auto === true }, user.email ?? user.id) });
    }
    case "delete": {
      const id = str(b.id);
      if (b.kind === "course") {
        await L.deleteCourse(id);
        await dropPage(id);
      } else if (b.kind === "day") await L.deleteDay(id);
      else if (b.kind === "lesson") await L.deleteLesson(id);
      else throw new UserError("طلب غير صحيح.", 400);
      return NextResponse.json({ ok: true });
    }
    case "move": {
      if (b.kind !== "course" && b.kind !== "day" && b.kind !== "lesson") throw new UserError("طلب غير صحيح.", 400);
      await L.move(b.kind, str(b.id), b.dir === "up" ? "up" : "down");
      return NextResponse.json({ ok: true });
    }
    case "grant":
      await L.grant(str(b.courseId), b.email, user.email ?? user.id);
      return NextResponse.json({ ok: true });
    case "grant_past":
      return NextResponse.json({ added: await L.grantPastBuyers(str(b.courseId), user.email ?? user.id) });
    case "code_save":
      await L.saveCode(str(b.courseId), b.code, b.price);
      return NextResponse.json({ ok: true });
    case "code_delete":
      await L.deleteCode(str(b.id));
      return NextResponse.json({ ok: true });
    case "ungrant":
      await L.ungrant(str(b.id));
      return NextResponse.json({ ok: true });
    case "kill":
      await L.revokeSession(str(b.id));
      return NextResponse.json({ ok: true });
    default:
      throw new UserError("طلب غير معروف.", 400);
  }
});
