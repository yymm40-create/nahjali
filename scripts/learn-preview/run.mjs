// «دوراتي» in a real browser with made-up courses and a test video (not part of `npm test`; needs ffmpeg and Chrome):
//   node scripts/learn-preview/run.mjs [outDir] [desk|end|resume|phone|owner]   screenshots at phone and computer sizes, and the player's checks
//   node scripts/learn-preview/run.mjs --serve [port]    only the pages, to open in a browser
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const here = join(root, "scripts/learn-preview");
const serve = process.argv[2] === "--serve";
const out = serve ? join(tmpdir(), "learn-preview") : (process.argv[2] ?? join(tmpdir(), "learn-preview"));
mkdirSync(out, { recursive: true });
const alias = { "@": join(root, "src"), "@config": join(root, "config"), "next/link": join(here, "stubs.tsx"), "next/navigation": join(here, "stubs.tsx") };
await build({ entryPoints: [join(here, "entry.tsx")], bundle: true, outfile: join(out, "bundle.js"), format: "iife", jsx: "automatic", alias, define: { "process.env.NODE_ENV": '"production"' }, logLevel: "error" });
await build({ entryPoints: [join(root, "src/lib/learn/crypto.ts")], bundle: true, outfile: join(out, "crypto.mjs"), format: "esm", platform: "node", alias, logLevel: "error" });
const C = await import(join(out, "crypto.mjs"));
// the site's own base styles, so what is seen here is what the site shows
const cssFile = join(out, "site.css");
if (!existsSync(cssFile)) {
  const parts = [];
  for (const f of ["src/app/globals.css", "src/app/jawad-ai/jawad.css"]) parts.push((await postcss([tailwind({ base: root })]).process(readFileSync(join(root, f), "utf8"), { from: join(root, f) })).css);
  writeFileSync(cssFile, parts.join("\n"));
}
const video = join(out, "test.mp4");
if (!existsSync(video)) execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=25:duration=70", "-f", "lavfi", "-i", "sine=frequency=330:duration=70", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "34", "-pix_fmt", "yuv420p", "-g", "50", "-c:a", "aac", "-shortest", video]);
for (let i = 1; i <= 4; i++) if (!existsSync(join(out, `t${i}.jpg`))) execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `gradients=size=1280x720:seed=${i}:duration=1`, "-frames:v", "1", join(out, `t${i}.jpg`)]);

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const names = ["البداية: وش بنسوي في الدورة", "الشخصيات وشيت الشخصية", "القصة واللقطات من أولها لين آخرها، بعنوان طويل شوي عشان نشوف كيف ينقص", "توليد الفيديو", "الصوت والموسيقى", "المونتاج والتسليم"];
const lesson = (c, d, i, thumb) => ({ id: uuid(c * 100 + i), dayId: uuid(d), courseId: uuid(c), title: names[i - 1], position: i, status: "ready", duration: 70, thumb: thumb ? `/t${thumb}.jpg` : null, about: i === 1 ? "أول حلقة: نفتح ستوديو الأنمي ونجهّز كل شي.\nخلّ جهازك جاهز." : "" });
const course = (n, title, days) => ({ id: uuid(n), title, summary: n === 1 ? "تصنع حلقة أنمي كاملة بنفسك." : "", unlock: [], published: true, priceSar: 100, wasSar: null, position: n, days });
const courses = [
  course(1, "أنت المخرج", [{ id: uuid(11), courseId: uuid(1), title: "الحلقات", position: 1, lessons: names.map((_, i) => lesson(1, 11, i + 1, i < 4 ? i + 1 : 0)) }]),
  course(2, "دورة فيها أيام", [1, 2].map((d) => ({ id: uuid(20 + d), courseId: uuid(2), title: `اليوم ${d}`, position: d, lessons: [1, 2].map((i) => lesson(2, 20 + d, (d - 1) * 2 + i, 0)) }))),
  course(3, "دورة ما نزلت", []),
];
const marks = {};
const sessions = new Map();
const store = new Map();
const posts = [];
const state = { manifest: null };
const contentKey = Buffer.from(C.randomKey()).toString("base64");
const html = (dir = "rtl") => `<!doctype html><html lang="ar" dir="${dir}"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href="/site.css"><link rel=stylesheet href="/bundle.css"><body><div class="jw" dir="rtl" data-jw-theme="light"><div style="height:56px;background:#05070f;color:#fff;display:grid;place-items:center">JAWAD AI</div><main id=jw-main><div id=root></div></main></div><script src="/bundle.js"></script>`;
const types = { ".js": "text/javascript", ".css": "text/css", ".jpg": "image/jpeg", ".mp4": "video/mp4" };
const find = (id) => courses.flatMap((c) => c.days.flatMap((d) => d.lessons)).find((l) => l.id === id);
const server = createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const raw = Buffer.concat(await req.toArray());
  const body = () => JSON.parse(raw.toString() || "{}");
  const json = (o, code = 200) => void res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(o));
  const file = /^\/(bundle\.js|bundle\.css|site\.css|test\.mp4|t\d\.jpg)$/.exec(u.pathname)?.[1];
  if (file) return void res.writeHead(200, { "content-type": types[file.slice(file.lastIndexOf("."))] }).end(readFileSync(join(out, file)));
  if (u.pathname === "/__data") return json({ courses, marks });
  if (u.pathname.startsWith("/__store/")) { store.set(u.pathname.slice(9), new Uint8Array(raw)); return void res.writeHead(200).end(); }
  if (u.pathname === "/api/learn/play") {
    const session = randomUUID();
    const key = Buffer.from(C.randomKey()).toString("base64");
    sessions.set(session, { key, lesson: body().lessonId, from: null });
    return json({ session, key, manifest: state.manifest, label: "abc…@example.com · 1A2B3C", beatEvery: 20 });
  }
  if (u.pathname === "/api/learn/beat") {
    const b = body();
    posts.push({ beat: b });
    const s = sessions.get(b.session);
    if (s && b.t !== undefined) marks[s.lesson] = { t: b.t, done: !!b.done, at: Date.now() };
    return json({ ok: !b.end });
  }
  if (u.pathname === "/api/learn/seg") {
    const s = sessions.get(u.searchParams.get("s"));
    const n = Number(u.searchParams.get("n"));
    s.from ??= n || null;
    const plain = await C.open(await C.importKey(C.fromB64(contentKey)), store.get(String(n)), C.aad("c", "seed", n));
    return void res.writeHead(200, { "content-type": "application/octet-stream" }).end(Buffer.from(await C.seal(await C.importKey(C.fromB64(s.key)), plain, C.aad("s", u.searchParams.get("s"), s.lesson, n))));
  }
  if (u.pathname === "/api/learn/admin") {
    if (req.method === "GET") return json({ courses, grants: [], codes: [], pages: {}, flags: [], sessions: [] });
    const b = body();
    posts.push(b);
    if (b.action === "day_save") { const c = courses.find((x) => x.id === b.courseId); c.days.push({ id: uuid(900), courseId: c.id, title: b.title, position: 1, lessons: [] }); return json({ id: uuid(900) }); }
    if (b.action === "lesson_create") { const d = courses.flatMap((c) => c.days).find((x) => x.id === b.dayId); const l = { ...lesson(9, 900, 1, 0), id: randomUUID(), title: b.title, status: "draft", about: "" }; d.lessons.push(l); return json({ id: l.id, key: contentKey }); }
    if (b.action === "lesson_sign") return json({ urls: Object.fromEntries(b.ns.map((n) => [n, `/__store/${b.id}-${n}`])) });
    if (b.action === "lesson_finish") Object.assign(find(b.id), { status: "ready", duration: b.manifest.duration });
    if (b.action === "cover_sign") return json({ path: `course/${randomUUID()}.jpg`, signedUrl: `/__store/pic-${randomUUID()}` });
    if (b.action === "lesson_thumb") find(b.id).thumb = "/t2.jpg";
    if (b.action === "move" && b.kind === "lesson") { const d = courses.flatMap((c) => c.days).find((x) => x.lessons.some((l) => l.id === b.id)); const i = d.lessons.findIndex((l) => l.id === b.id); const j = b.dir === "up" ? i - 1 : i + 1; if (d.lessons[j]) [d.lessons[i], d.lessons[j]] = [d.lessons[j], d.lessons[i]]; }
    return json({ ok: true });
  }
  if (u.pathname === "/favicon.ico") return void res.writeHead(204).end();
  res.writeHead(200, { "content-type": "text/html" }).end(html());
});
await new Promise((r) => server.listen(serve ? Number(process.argv[3] ?? 4650) : 0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const { default: puppeteer } = await import(join(root, "node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js"));
const exe = [process.env.CHROME, "/opt/pw-browsers/chromium-1194/chrome-linux/chrome", "/opt/pw-browsers/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].filter(Boolean).find(existsSync);
const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--mute-audio"] });
// a run that hangs closes its browser behind it
if (!serve) setTimeout(() => void browser.close().finally(() => { console.log("too slow: stopped"); process.exit(2); }), 170_000).unref();
const seed = await browser.newPage();
await seed.goto(`${base}/blank`);
state.manifest = await seed.evaluate((k) => window.ingest(k), contentKey);
await seed.close();
console.log(`pieces: ${state.manifest.segments.length} · ${state.manifest.mime}`);
if (serve) {
  await browser.close();
  console.log(`${base}/jawad-ai/learn`);
} else {
  const { check } = await import(join(here, "check.mjs"));
  const bad = await check({ browser, base, out, uuid, marks, posts, sessions, video, only: process.argv[3] });
  await browser.close();
  server.close();
  console.log(bad ? `\n${bad} check(s) FAILED` : "\nall checks passed", "→", out);
  process.exit(bad ? 1 : 0);
}
