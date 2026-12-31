"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { putWithProgress } from "@/components/jawad/studio/upload";
import { api, postJson } from "@/lib/fetch";
import { thumbOf } from "@/lib/storage/public";
import { LEARN, fmtDuration, pairEpisodes, titleFromFile } from "@config/learn";
import { PRODUCT_LABEL, type CoursePage, type Product } from "@config/course";
import type { CourseView, DayView, LessonView } from "@/lib/learn/server";

interface Grant { id: string; course_id: string; email: string; created_at: string }
interface Flag { id: string; email: string; lesson_id: string | null; session_id: string | null; kind: string; detail: string; created_at: string }
interface Sess { id: string; email: string; lesson_id: string; started_at: string; last_seen: string; served_s: number; pieces: number; revoked: boolean; revoked_reason: string; ip: string }
interface Code { id: string; course_id: string; code: string; price_sar: number }
type Page = CoursePage & { coverUrl: string | null };
interface Data { courses: CourseView[]; grants: Grant[]; codes?: Code[]; pages?: Record<string, Page>; flags: Flag[]; sessions: Sess[] }
interface Up { p: number; label: string; err?: string }

const URL = "/api/learn/admin";
const KIND: Record<string, string> = { tamper: "عبث بعلامة الحساب", too_fast: "طلب أجزاء أسرع من المشاهدة", day_cap: "وصل الحد اليومي", many_sessions: "جلسات كثيرة معًا" };
const when = (iso: string) => new Date(iso).toLocaleString("ar-SA", { dateStyle: "short", timeStyle: "short" });

export default function LearnAdmin() {
  const [d, setD] = useState<Data | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [newCourse, setNewCourse] = useState("");
  const [ups, setUps] = useState<Record<string, Up>>({});
  const [queue, setQueue] = useState("");
  const busy = useRef(0);

  const load = useCallback(async () => {
    try {
      setD(await api<Data>(URL));
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (busy.current > 0) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  // lessons uploaded before they had pictures: each gets one from its own video, once, quietly (the video itself is not touched)
  const tried = useRef(new Set<string>());
  const [making, setMaking] = useState(0);
  const missing = d?.courses.flatMap((c) => c.days.flatMap((x) => x.lessons)).filter((l) => l.status === "ready" && !l.thumb).map((l) => l.id).join(",") ?? "";
  const fill = useEffectEvent(async (ids: string[]) => {
    const { frameOfLesson } = await import("@/components/learn/frame");
    let made = 0;
    for (const [i, id] of ids.entries()) {
      if (busy.current > 0) break; // an upload is going: next time
      setMaking(ids.length - i);
      const file = await frameOfLesson(id).catch(() => null);
      if (file) await putThumb(id, file, true).then(() => made++, () => null);
    }
    setMaking(0);
    if (made) await load();
  });
  useEffect(() => {
    if (busy.current > 0) return;
    const ids = missing.split(",").filter((x) => x && !tried.current.has(x));
    if (!ids.length) return;
    ids.forEach((x) => tried.current.add(x));
    void fill(ids);
  }, [missing]);

  async function act(body: Record<string, unknown>, ok?: string) {
    setErr("");
    try {
      const r = await postJson<Record<string, unknown>>(URL, body);
      if (ok) setMsg(ok);
      await load();
      return r;
    } catch (e) {
      setErr((e as Error).message);
      return null;
    }
  }

  /** Cut, lock and upload one lesson's video from this browser. */
  async function upload(lessonId: string, key: string, file: File, picture: File | null = null) {
    busy.current++;
    setErr("");
    setUps((u) => ({ ...u, [lessonId]: { p: 0, label: "يجهّز…" } }));
    try {
      const { ingest } = await import("@/components/learn/ingest");
      const manifest = await ingest(file, {
        lessonId,
        key,
        sign: async (ns) => (await postJson<{ urls: Record<string, string> }>(URL, { action: "lesson_sign", id: lessonId, ns })).urls,
        onProgress: (p, label) => setUps((u) => ({ ...u, [lessonId]: { p, label } })),
      });
      await postJson(URL, { action: "lesson_finish", id: lessonId, manifest });
      setUps((u) => ({ ...u, [lessonId]: { p: 1, label: "يجهّز الصورة…" } }));
      await thumb(lessonId, file, picture);
      setUps((u) => { const n = { ...u }; delete n[lessonId]; return n; });
      setMsg("✅ انرفع الفيديو وصار محميًا.");
      await load();
    } catch (e) {
      setUps((u) => ({ ...u, [lessonId]: { p: 0, label: "", err: (e as Error).message } }));
    } finally {
      busy.current--;
    }
  }

  /** One lesson's picture: up to the public pictures, then on the lesson. */
  async function putThumb(lessonId: string, file: File, auto: boolean) {
    const signed = await postJson<{ path: string; signedUrl: string }>(URL, { action: "cover_sign", mime: file.type, bytes: file.size });
    await putWithProgress(signed.signedUrl, file, file.type, () => undefined);
    await postJson(URL, { action: "lesson_thumb", id: lessonId, path: signed.path, auto });
  }
  /** The picture the owner chose, or one from the video itself. A picture that fails never spoils the upload. */
  async function thumb(lessonId: string, video: File, picture: File | null) {
    try {
      const file = picture ?? (await (await import("@/components/learn/frame")).frameOfFile(video));
      if (file) await putThumb(lessonId, file, !picture);
    } catch (e) {
      if (picture) setErr(`الفيديو انرفع، بس صورته ما انرفعت: ${(e as Error).message}`);
    }
  }
  async function setPicture(l: LessonView, file: File) {
    setErr("");
    try {
      await putThumb(l.id, file, false);
      setMsg("انرفعت صورة الحلقة ✅");
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  /**
   * The episodes picked together, videos and pictures: in the order of their names, one after another (each waits for the one before
   * it, so the order stays and the connection is not split).
   */
  const line = useRef<Promise<unknown>>(Promise.resolve());
  function addEpisodes(c: CourseView, dayId: string | null, files: File[]) {
    const { episodes, left } = pairEpisodes(files);
    if (!episodes.length) return setErr("اختر الفيديوهات أول، والصور معها إذا تبي.");
    setErr(left.length ? `ما عرفت هذي الصور لأي حلقة: ${left.map((f) => f.name).join("، ")}. سمّها مثل اسم الفيديو، أو حطها من زر 🖼️.` : "");
    busy.current++;
    line.current = line.current.then(async () => {
      let day = dayId;
      if (!day) {
        const r = await act({ action: "day_save", courseId: c.id, title: "الحلقات" });
        day = r && typeof r.id === "string" ? r.id : null;
      }
      for (const [i, e] of episodes.entries()) {
        if (!day) return;
        setQueue(episodes.length > 1 ? `أرفع الحلقة ${i + 1} من ${episodes.length}… لا تقفل الصفحة` : "");
        const r = await act({ action: "lesson_create", dayId: day, title: titleFromFile(e.video.name) });
        if (!r || typeof r.id !== "string" || typeof r.key !== "string") return;
        await upload(r.id, r.key, e.video, e.picture);
      }
    }).finally(() => { busy.current--; setQueue(""); });
  }
  async function reupload(l: LessonView, file: File) {
    const r = await act({ action: "lesson_restart", id: l.id });
    if (r && typeof r.key === "string") void upload(l.id, r.key, file);
  }

  const name = (id: string | null) => d?.courses.flatMap((c) => c.days.flatMap((x) => x.lessons)).find((l) => l.id === id)?.title ?? "—";
  const confirmDel = (what: string) => window.confirm(`تحذف ${what}؟ ما ينرجع.`);

  if (!d) return <p className="font-bold text-muted">{err || "…"}</p>;
  return (
    <div className="space-y-6">
      <div className="card space-y-2 p-4 text-sm font-bold leading-7">
        <p>🔒 الفيديو يتقطّع ويتقفّل داخل متصفحك قبل ما يطلع من جهازك، ويتخزن في مكان خاص ما له رابط عام. الطالب يشوفه داخل المشغّل فقط: بدون زر تحميل، وبدون رابط ملف، وعليه علامة باسم حسابه، والموقع يعطيه الأجزاء بسرعة المشاهدة فقط.</p>
        <p>🖼️ مقاس صورة الحلقة: ١٢٨٠×٧٢٠ (عرض، JPG أو PNG، لين ٨ ميجا). واللي ما تحط لها صورة ناخذها من الفيديو نفسه.</p>
        <p className="text-muted">صيغة الرفع: MP4 (H.264 + AAC) هي الأفضل. ما يوجد حل يمنع تصوير الشاشة بالكامل بدون خدمة مدفوعة (DRM)، لكن كل طريقة سهلة للتحميل مقفولة وكل نسخة مسرّبة عليها اسم صاحبها.</p>
      </div>
      {err && <p className="rounded-lg bg-red-500/10 p-3 text-sm font-bold text-red-400">{err}</p>}
      {queue && <p className="rounded-lg bg-emerald-500/10 p-3 text-sm font-bold text-emerald-400">{queue}</p>}
      {making > 0 && <p className="text-sm font-bold text-muted">أجهّز صور الحلقات القديمة من فيديوهاتها… باقي {making}</p>}
      {msg && <p className="rounded-lg bg-emerald-500/10 p-3 text-sm font-bold text-emerald-400">{msg}</p>}

      <div className="card flex flex-wrap items-end gap-2 p-4">
        <label className="grid flex-1 gap-1 text-sm font-bold">
          دورة جديدة
          <input className="field" value={newCourse} onChange={(e) => setNewCourse(e.target.value)} placeholder="اسم الدورة" maxLength={LEARN.maxTitle} />
        </label>
        <button type="button" className="btn btn-primary" onClick={async () => { if (await act({ action: "course_save", title: newCourse }, "انضافت الدورة")) setNewCourse(""); }}>➕ أضف الدورة</button>
      </div>

      {d.courses.map((c) => (
        <CourseCard
          key={c.id}
          c={c}
          grants={d.grants.filter((g) => g.course_id === c.id)}
          codes={(d.codes ?? []).filter((x) => x.course_id === c.id)}
          page={d.pages?.[c.id.toLowerCase()] ?? null}
          ups={ups}
          act={act}
          addEpisodes={addEpisodes}
          setPicture={setPicture}
          reupload={reupload}
          confirmDel={confirmDel}
        />
      ))}
      {!d.courses.length && <p className="font-bold text-muted">ما فيه دورات بعد. أضف أول دورة من فوق.</p>}

      <section className="card space-y-2 p-4">
        <h2 className="text-xl font-extrabold">🚩 تنبيهات الحماية</h2>
        {!d.flags.length && <p className="text-sm font-bold text-muted">ما فيه شيء مريب.</p>}
        {d.flags.map((f) => (
          <p key={f.id} className="text-sm font-bold">
            <span className="text-amber-400">{KIND[f.kind] ?? f.kind}</span> · {f.email || "—"} · {name(f.lesson_id)} · <span className="text-muted">{when(f.created_at)}</span>
            {f.detail && <span className="text-muted" dir="ltr"> · {f.detail}</span>}
          </p>
        ))}
      </section>

      <section className="card space-y-2 p-4">
        <h2 className="text-xl font-extrabold">👁️ آخر المشاهدات</h2>
        {d.sessions.map((s) => (
          <p key={s.id} className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <span>{s.email || "—"}</span> · <span>{name(s.lesson_id)}</span> · <span className="text-muted">{when(s.started_at)}</span> · <span>{fmtDuration(s.served_s)} من الفيديو</span>
            {s.revoked ? <span className="text-muted">({s.revoked_reason === "tamper" ? "أُوقفت: عبث" : s.revoked_reason === "newer" ? "أُغلقت: جلسة أحدث" : s.revoked_reason === "ended" ? "انتهت" : "أُغلقت"})</span> : Date.now() - new Date(s.last_seen).getTime() < LEARN.staleAfter * 1000 ? <button type="button" className="chip" onClick={() => void act({ action: "kill", id: s.id }, "أُغلقت المشاهدة")}>⛔ أغلقها</button> : null}
          </p>
        ))}
        {!d.sessions.length && <p className="text-sm font-bold text-muted">لا مشاهدات بعد.</p>}
      </section>
    </div>
  );
}

type Act = (body: Record<string, unknown>, ok?: string) => Promise<Record<string, unknown> | null>;

function CourseCard({ c, grants, codes, page, ups, act, addEpisodes, setPicture, reupload, confirmDel }: { c: CourseView; grants: Grant[]; codes: Code[]; page: Page | null; ups: Record<string, Up>; act: Act; addEpisodes: (c: CourseView, dayId: string | null, files: File[]) => void; setPicture: (l: LessonView, f: File) => void; reupload: (l: LessonView, f: File) => void; confirmDel: (w: string) => boolean }) {
  const [title, setTitle] = useState(c.title);
  const [summary, setSummary] = useState(c.summary);
  const [email, setEmail] = useState("");
  const [day, setDay] = useState("");
  const [price, setPrice] = useState(c.priceSar ? String(c.priceSar) : "");
  const [copied, setCopied] = useState(false);
  const [was, setWas] = useState(c.wasSar ? String(c.wasSar) : "");
  const [codeText, setCodeText] = useState("");
  const [codePrice, setCodePrice] = useState("");
  const save = (patch: Record<string, unknown>, ok?: string) => act({ action: "course_save", id: c.id, ...patch }, ok);
  // «تفتح لمن اشترى»: ticks made quickly one after another all count (each used to be built from the course as it was
  // before the previous tick came back, so only the last one was kept). The page shows the ticks at once, and the saves
  // go one at a time, each sending the latest set.
  const [unlockShown, setUnlockShown] = useState<Product[] | null>(null);
  const unlockLatest = useRef<Product[] | null>(null);
  const unlockChain = useRef<Promise<unknown>>(Promise.resolve());
  const unlock = unlockShown ?? c.unlock;
  const toggleUnlock = (p: Product, on: boolean) => {
    const base = unlockLatest.current ?? c.unlock;
    const next = on ? [...base.filter((x) => x !== p), p] : base.filter((x) => x !== p);
    unlockLatest.current = next;
    setUnlockShown(next);
    unlockChain.current = unlockChain.current.then(async () => {
      if (unlockLatest.current !== next) return; // a later tick sends the whole set
      await save({ unlock: next }, "انحفظ");
      if (unlockLatest.current === next) {
        unlockLatest.current = null;
        setUnlockShown(null);
      }
    });
  };
  return (
    <section className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <input className="field flex-1 text-lg font-extrabold" value={title} maxLength={LEARN.maxTitle} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() && title !== c.title && void save({ title }, "انحفظ الاسم")} />
        <button type="button" className="chip" onClick={() => void act({ action: "move", kind: "course", id: c.id, dir: "up" })} aria-label="فوق">⬆️</button>
        <button type="button" className="chip" onClick={() => void act({ action: "move", kind: "course", id: c.id, dir: "down" })} aria-label="تحت">⬇️</button>
        <button type="button" className="chip" onClick={() => confirmDel(`دورة «${c.title}» بكل أيامها وفيديوهاتها`) && void act({ action: "delete", kind: "course", id: c.id }, "انحذفت الدورة")}>🗑️</button>
      </div>
      <textarea className="field" rows={2} placeholder="وصف قصير للدورة (اختياري)" maxLength={LEARN.maxSummary} value={summary} onChange={(e) => setSummary(e.target.value)} onBlur={() => summary !== c.summary && void save({ summary }, "انحفظ الوصف")} />
      <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
        <label className="flex items-center gap-1">🏷️ السعر قبل الخصم
          <input className="field w-24" inputMode="numeric" dir="ltr" placeholder="اختياري" value={was} onChange={(e) => setWas(e.target.value.replace(/\D/g, ""))} onBlur={() => was !== (c.wasSar ? String(c.wasSar) : "") && void save({ was: was || null }, "انحفظ")} />
        </label>
        <label className="flex items-center gap-1">💰 السعر بعد الخصم (سعر البيع)
          <input className="field w-24" inputMode="numeric" dir="ltr" placeholder="فاضي = غير معروضة" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} onBlur={() => price !== (c.priceSar ? String(c.priceSar) : "") && void save({ price: price || null }, price ? "انحفظ السعر" : "الدورة ما عادت معروضة للبيع")} />
        </label>
        {c.priceSar && c.published ? (
          <button type="button" className="chip" onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/jawad-ai/course/${c.id}`); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* the link is below */ } }}>{copied ? "✓ اننسخ" : "🔗 انسخ رابط الشراء"}</button>
        ) : (
          <span className="text-muted">تنباع من رابطها الخاص لما تحط سعر وتخليها «ظاهرة للطلاب».</span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm font-bold">
        <label className="flex items-center gap-1"><input type="checkbox" checked={c.published} onChange={(e) => void save({ published: e.target.checked }, e.target.checked ? "الدورة ظاهرة للطلاب" : "الدورة مخفية")} /> ظاهرة للطلاب</label>
        <span className="text-muted">تفتح لمن اشترى:</span>
        {(["live", "recorded", "combo"] as Product[]).map((p) => (
          <label key={p} className="flex items-center gap-1">
            <input type="checkbox" checked={unlock.includes(p)} onChange={(e) => toggleUnlock(p, e.target.checked)} /> {PRODUCT_LABEL[p]}
          </label>
        ))}
      </div>

      <SalePage id={c.id} page={page} codes={codes} act={act} />

      {c.days.map((x) => (
        <div key={x.id} className="space-y-2 rounded-xl border border-white/10 p-3">
          <DayHead x={x} act={act} confirmDel={confirmDel} />
          {x.lessons.map((l) => (
            <LessonRow key={l.id} l={l} up={ups[l.id]} act={act} setPicture={setPicture} reupload={reupload} confirmDel={confirmDel} />
          ))}
          <PickEpisodes label="➕ أضف حلقات هنا" onPick={(f) => addEpisodes(c, x.id, f)} />
        </div>
      ))}
      {!c.days.length && <PickEpisodes label="➕ أضف الحلقات" main onPick={(f) => addEpisodes(c, null, f)} />}
      <p className="text-xs font-bold text-muted">اختر كل الفيديوهات مرة وحدة، ومعها صورها. سمّها بالترتيب: <bdi dir="ltr">1.mp4</bdi> مع <bdi dir="ltr">1.jpg</bdi>، و <bdi dir="ltr">2.mp4</bdi> مع <bdi dir="ltr">2.jpg</bdi>… وكل صورة تروح لحلقتها.</p>
      <div className="flex flex-wrap items-end gap-2">
        <input className="field flex-1" value={day} onChange={(e) => setDay(e.target.value)} placeholder="يوم أو قسم جديد (اختياري، مثلًا: اليوم ١ — الأساسيات)" maxLength={LEARN.maxTitle} />
        <button type="button" className="btn btn-ghost" onClick={async () => { if (await act({ action: "day_save", courseId: c.id, title: day }, "انضاف اليوم")) setDay(""); }}>➕ أضف يوم</button>
      </div>

      <div className="space-y-2 border-t border-white/10 pt-3">
        <h3 className="font-extrabold">🏷️ أكواد الخصم لهذي الدورة (اللي يكتب الكود يشتري بسعره)</h3>
        <div className="flex flex-wrap gap-2">
          <input className="field flex-1" dir="ltr" value={codeText} onChange={(e) => setCodeText(e.target.value.toUpperCase())} placeholder="الكود مثل JAWAD20" maxLength={40} />
          <input className="field w-32" inputMode="numeric" dir="ltr" value={codePrice} onChange={(e) => setCodePrice(e.target.value.replace(/\D/g, ""))} placeholder="السعر بالكود" />
          <button type="button" className="btn btn-ghost" onClick={async () => { if (await act({ action: "code_save", courseId: c.id, code: codeText, price: codePrice }, "انضاف الكود")) { setCodeText(""); setCodePrice(""); } }}>أضف الكود</button>
        </div>
        {codes.map((x) => (
          <p key={x.id} className="flex items-center gap-2 text-sm font-bold" dir="ltr"><span>{x.code} → {x.price_sar}</span><button type="button" className="chip" onClick={() => void act({ action: "code_delete", id: x.id }, "انشال الكود")}>✖</button></p>
        ))}
      </div>

      <div className="space-y-2 border-t border-white/10 pt-3">
        <h3 className="font-extrabold">👥 أشخاص تضيفهم بالإيميل (بدون شراء)</h3>
        <div className="flex flex-wrap gap-2">
          <input className="field flex-1" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
          <button type="button" className="btn btn-ghost" onClick={async () => { if (await act({ action: "grant", courseId: c.id, email }, "انضاف")) setEmail(""); }}>أضف</button>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => void act({ action: "grant_past", courseId: c.id }, "انفتحت الدورة لكل مشتري الدورة الماضية (تطلع إيملاتهم تحت)")}>🎁 افتحها لكل من اشترى الدورة الماضية (كاملة أو مسجلة)</button>
        {grants.map((g) => (
          <p key={g.id} className="flex items-center gap-2 text-sm font-bold" dir="ltr"><span>{g.email}</span><button type="button" className="chip" onClick={() => void act({ action: "ungrant", id: g.id }, "انشال")}>✖</button></p>
        ))}
      </div>
    </section>
  );
}

const asLines = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);

/**
 * «صفحة البيع»: what this course's own page says beside its name and price — the picture, when the lessons open (told while none is up),
 * what the student does in it, what he needs, and the price for two (the price of the code picked here; the code itself never shows).
 */
function SalePage({ id, page, codes, act }: { id: string; page: Page | null; codes: Code[]; act: Act }) {
  const [opens, setOpens] = useState(page?.opens ?? "");
  const [points, setPoints] = useState((page?.points ?? []).join("\n"));
  const [needs, setNeeds] = useState(page?.needs ?? "");
  const [risks, setRisks] = useState((page?.risks ?? []).join("\n"));
  const [later, setLater] = useState(page?.pairLater ? String(page.pairLater) : "");
  const [up, setUp] = useState("");
  // one save at a time: two fields left quickly one after another were each built on the page as it was before the other, so the first was lost
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const queue = (body: Record<string, unknown>, ok: string) => (chain.current = chain.current.then(() => act({ ...body, id }, ok)));
  const save = (patch: Record<string, unknown>) => void queue({ action: "page_save", ...patch }, "انحفظت الصفحة");
  async function cover(file: File) {
    setUp("أرفع الغلاف…");
    try {
      const signed = await postJson<{ path: string; signedUrl: string }>(URL, { action: "cover_sign", mime: file.type, bytes: file.size });
      await putWithProgress(signed.signedUrl, file, file.type, (p) => setUp(`أرفع الغلاف… ${Math.round(p * 100)}٪`));
      await queue({ action: "cover", path: signed.path }, "انرفع الغلاف");
      setUp("");
    } catch (e) {
      setUp((e as Error).message);
    }
  }
  return (
    <details className="rounded-xl border border-white/10 p-3">
      <summary className="cursor-pointer font-extrabold">🖼️ صفحة البيع: الغلاف، وموعد الدروس، ووش يتعلم، وسعر الشخصين</summary>
      <div className="grid gap-3 pt-3 text-sm font-bold">
        <div className="flex flex-wrap items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- the picture just uploaded, shown to the owner only */}
          {page?.coverUrl && <img src={page.coverUrl} alt="غلاف الدورة" className="h-24 rounded-lg" />}
          <label className="btn btn-ghost cursor-pointer">
            {page?.coverUrl ? "غيّر الغلاف" : "➕ ارفع غلاف"}
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void cover(f); e.target.value = ""; }} />
          </label>
          {page?.coverUrl && <button type="button" className="chip" onClick={() => void queue({ action: "cover", path: null }, "انشال الغلاف")}>🗑️ شيل الغلاف</button>}
          {up && <span className="text-muted">{up}</span>}
        </div>
        <label className="grid gap-1">
          📅 متى تفتح الدروس؟ (يطلع في الصفحة لين ترفع أول فيديو، وبعدها يختفي لحاله)
          <input className="field" value={opens} maxLength={80} placeholder="مثل: الخميس ٣١ ديسمبر إن شاء الله" onChange={(e) => setOpens(e.target.value)} onBlur={() => opens.trim() !== (page?.opens ?? "") && save({ opens })} />
        </label>
        <label className="grid gap-1">
          ✅ وش بيسوي الطالب في الدورة؟ (كل سطر نقطة)
          <textarea className="field" rows={6} value={points} onChange={(e) => setPoints(e.target.value)} onBlur={() => asLines(points).join("\n") !== (page?.points ?? []).join("\n") && save({ points: asLines(points) })} />
        </label>
        <label className="grid gap-1">
          🧰 وش يحتاج؟
          <input className="field" value={needs} maxLength={200} placeholder="تحتاج حساب ورصيد في الجواد الذكي" onChange={(e) => setNeeds(e.target.value)} onBlur={() => needs.trim() !== (page?.needs ?? "") && save({ needs })} />
        </label>
        <label className="grid gap-1">
          🤝 «تشترك وأنت مطمّن» لهذي الدورة (كل سطر نقطة؛ فاضي = ما تطلع)
          <textarea className="field" rows={3} value={risks} onChange={(e) => setRisks(e.target.value)} onBlur={() => asLines(risks).join("\n") !== (page?.risks ?? []).join("\n") && save({ risks: asLines(risks) })} />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1">
            👥 كود الشخصين (يطلع سعره في الصفحة، والكود نفسه ما يطلع. وفيها زر: واحد يدفع عن الاثنين بضعف سعره)
            <select className="field" value={page?.pairCode ?? ""} onChange={(e) => save({ pairCode: e.target.value })}>
              <option value="">بدون</option>
              {page?.pairCode && !codes.some((x) => x.code === page.pairCode) && <option value={page.pairCode}>{page.pairCode} (محذوف)</option>}
              {codes.map((x) => <option key={x.id} value={x.code}>{`${x.code} → ${x.price_sar}`}</option>)}
            </select>
          </label>
          <label className="grid gap-1">
            سعر الواحد بعد ما تنزل الدروس
            <input className="field w-28" inputMode="numeric" dir="ltr" placeholder="اختياري" value={later} onChange={(e) => setLater(e.target.value.replace(/\D/g, ""))} onBlur={() => Number(later || 0) !== (page?.pairLater ?? 0) && save({ pairLater: later || 0 })} />
          </label>
        </div>
      </div>
    </details>
  );
}

function DayHead({ x, act, confirmDel }: { x: DayView; act: Act; confirmDel: (w: string) => boolean }) {
  const [t, setT] = useState(x.title);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input className="field flex-1 font-extrabold" value={t} maxLength={LEARN.maxTitle} onChange={(e) => setT(e.target.value)} onBlur={() => t.trim() && t !== x.title && void act({ action: "day_save", id: x.id, title: t }, "انحفظ")} />
      <button type="button" className="chip" onClick={() => void act({ action: "move", kind: "day", id: x.id, dir: "up" })}>⬆️</button>
      <button type="button" className="chip" onClick={() => void act({ action: "move", kind: "day", id: x.id, dir: "down" })}>⬇️</button>
      <button type="button" className="chip" onClick={() => confirmDel(`«${x.title}» بفيديوهاته`) && void act({ action: "delete", kind: "day", id: x.id }, "انحذف اليوم")}>🗑️</button>
    </div>
  );
}

/** Many files at once: the videos and their pictures. */
function PickEpisodes({ label, main, onPick }: { label: string; main?: boolean; onPick: (files: File[]) => void }) {
  return (
    <label className={`btn ${main ? "btn-primary" : "btn-ghost"} cursor-pointer`}>
      {label}
      <input type="file" multiple accept="video/*,image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) onPick(f); }} />
    </label>
  );
}

function LessonRow({ l, up, act, setPicture, reupload, confirmDel }: { l: LessonView; up?: Up; act: Act; setPicture: (l: LessonView, f: File) => void; reupload: (l: LessonView, f: File) => void; confirmDel: (w: string) => boolean }) {
  const [t, setT] = useState(l.title);
  const [about, setAbout] = useState(l.about ?? "");
  return (
    <div className="space-y-1 rounded-lg bg-white/[.03] p-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="grid h-14 w-24 cursor-pointer place-items-center overflow-hidden rounded-lg border border-white/10 text-xs font-bold text-muted" title="غيّر صورة الحلقة (١٢٨٠×٧٢٠)">
          {/* eslint-disable-next-line @next/next/no-img-element -- already made small by /files/thumb */}
          {l.thumb ? <img src={thumbOf(l.thumb, 240) ?? ""} alt="صورة الحلقة" className="h-full w-full object-cover" /> : "🖼️ صورة"}
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setPicture(l, f); e.target.value = ""; }} />
        </label>
        <input className="field flex-1" value={t} maxLength={LEARN.maxTitle} onChange={(e) => setT(e.target.value)} onBlur={() => t.trim() && t !== l.title && void act({ action: "lesson_rename", id: l.id, title: t }, "انحفظ")} />
        <span className="text-xs font-bold text-muted">{l.status === "ready" ? `✅ ${fmtDuration(l.duration)}` : "⚠️ غير مكتمل"}</span>
        <label className="chip cursor-pointer">
          {l.status === "ready" ? "استبدل" : "ارفع"}
          <input type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) reupload(l, f); e.target.value = ""; }} />
        </label>
        <button type="button" className="chip" onClick={() => void act({ action: "move", kind: "lesson", id: l.id, dir: "up" })}>⬆️</button>
        <button type="button" className="chip" onClick={() => void act({ action: "move", kind: "lesson", id: l.id, dir: "down" })}>⬇️</button>
        <button type="button" className="chip" onClick={() => confirmDel(`«${l.title}»`) && void act({ action: "delete", kind: "lesson", id: l.id }, "انحذف الفيديو")}>🗑️</button>
      </div>
      <textarea className="field" rows={1} placeholder="كلام تحت الحلقة (اختياري)" aria-label="كلام تحت الحلقة" maxLength={LEARN.maxSummary} value={about} onChange={(e) => setAbout(e.target.value)} onBlur={() => about.trim() !== (l.about ?? "") && void act({ action: "lesson_about", id: l.id, about }, "انحفظ")} />
      {up && !up.err && (
        <div className="space-y-1">
          <div className="h-2 overflow-hidden rounded bg-white/10"><div className="h-full bg-emerald-400 transition-all" style={{ width: `${Math.round(up.p * 100)}%` }} /></div>
          <p className="text-xs font-bold text-muted">{up.label} {Math.round(up.p * 100)}% — لا تقفل الصفحة</p>
        </div>
      )}
      {up?.err && <p className="text-sm font-bold text-red-400">{up.err}</p>}
    </div>
  );
}
