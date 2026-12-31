// What run.mjs checks in the browser: the pages at two sizes, and everything the player does.
import { join } from "node:path";

export async function check({ browser, base, out, uuid, marks, posts, sessions, video, only }) {
  let bad = 0;
  const ok = (name, yes, extra = "") => { console.log(yes ? "  ✓" : "  ✗", name, yes ? "" : extra); if (!yes) bad++; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const open = async (path, w, h, phone = false) => {
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: h, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone });
    page.on("pageerror", (e) => { bad++; console.log("  ✗ page error:", e.message); });
    await page.goto(base + path);
    await page.waitForSelector(path.startsWith("/admin") ? "textarea" : ".ln-page h1");
    return page;
  };
  const shot = (page, name, fullPage = false) => page.screenshot({ path: join(out, `${name}.png`), fullPage });
  const fits = async (page, name) => { const o = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]); ok(`${name}: nothing sticks out sideways`, o[0] <= o[1], o.join(" > ")); };
  const v = (page, f) => page.evaluate(`(() => { const v = document.querySelector("video"); return ${f}; })()`);
  const until = (page, f, ms = 25000) => page.waitForFunction(`(() => { const v = document.querySelector("video"); return ${f}; })()`, { timeout: ms }).then(() => true, () => false);
  const course = `/jawad-ai/learn/${uuid(1)}`;
  const ep = (i) => `${course}/${uuid(100 + i)}`;

  let page;
  // —— a computer ——
  if (!only || only === "desk") {
  page = await open("/jawad-ai/learn", 1280, 860);
  await shot(page, "desk-1-courses");
  await page.close();
  page = await open(ep(1), 1280, 860);
  ok("a page opened from its address waits for ▶", !!(await page.waitForSelector(".lp-cover .lp-big")));
  await page.click(".lp-cover .lp-big");
  ok("▶ plays", await until(page, "v.currentTime > 1 && !v.paused"));
  // (stopped while the seconds are measured, so a slow machine changes nothing)
  await page.keyboard.press("KeyK");
  ok("K pauses", await until(page, "v.paused", 5000));
  const at = () => v(page, "v.currentTime");
  const t0 = await at();
  await page.keyboard.press("KeyL");
  await page.keyboard.press("ArrowRight");
  ok("L and → skip 10 s forward each", Math.abs((await at()) - t0 - 20) < 0.3, await at());
  await page.keyboard.press("KeyJ");
  ok("J goes back 10 s", Math.abs((await at()) - t0 - 10) < 0.3, await at());
  const track = await page.$eval("[data-track]", (e) => { const r = e.getBoundingClientRect(); return [r.left, r.width, r.top + r.height / 2]; });
  await page.mouse.move(track[0] + track[1] * 0.7, track[2]);
  await page.waitForSelector(".lp-tip");
  ok("the time shows over the line", (await page.$eval(".lp-tip", (e) => e.textContent)) === "0:49");
  await shot(page, "desk-3-watch");
  await page.mouse.down();
  await page.mouse.move(track[0] + track[1] * 0.5, track[2], { steps: 4 });
  await page.mouse.up();
  ok("dragging the line goes there (left to right)", await until(page, "v.currentTime >= 34.5 && v.currentTime < 35.5 && !v.seeking"), await v(page, "v.currentTime"));
  await page.click('[data-act="menu"]');
  await page.click('[data-act="rate"][data-value="1.5"]');
  ok("speed 1.5×", (await v(page, "v.playbackRate")) === 1.5);
  await page.keyboard.press("KeyM");
  ok("M mutes", await v(page, "v.muted"));
  await page.keyboard.press("KeyF");
  ok("F fills the screen, with the name tag inside", await until(page, 'document.fullscreenElement?.classList.contains("lp") && !!document.fullscreenElement.querySelector(\'[data-wm="layer"]\')'));
  await page.keyboard.press("KeyF");
  await until(page, "!document.fullscreenElement");
  const stopped = await v(page, "v.currentTime");
  await page.keyboard.press("KeyK");
  await until(page, "!v.paused && v.readyState > 2");
  await sleep(700);
  await page.keyboard.press("KeyK");
  await until(page, "v.paused");
  await sleep(500);
  ok("where he stopped reaches the account", Math.abs((marks[uuid(101)]?.t ?? 0) - stopped) < 6, JSON.stringify(marks));
  // the floating window carries the whole box
  await page.keyboard.press("KeyK");
  await page.click('[data-act="pip"]');
  if (await until(page, '!!document.querySelector(".lp-away:not([hidden])")', 8000)) {
    ok("the floating window carries the name tag with the picture", await page.evaluate(() => { const d = window.documentPictureInPicture.window.document; return !!d.querySelector("video") && !!d.querySelector('[data-wm="layer"]'); }));
    await sleep(1500);
    ok("…it goes on playing there, and the tag's guard stays calm", await page.evaluate(() => { const x = window.documentPictureInPicture.window.document.querySelector("video"); return !x.paused && x.readyState > 2; }));
    await page.evaluate(() => window.documentPictureInPicture.window.document.querySelector('[data-act="play"]').click());
    ok("…its buttons work", await page.evaluate(() => window.documentPictureInPicture.window.document.querySelector("video").paused));
    await page.evaluate(() => window.documentPictureInPicture.window.close());
    ok("…closing it brings the picture back", await until(page, '!!document.querySelector(".lp-slot video")'));
  } else console.log("  – no floating window in this browser");
  await page.close();
  }
  if (!only || only === "end") {
  // the end, and the next one
  page = await open(ep(1), 1280, 860);
  await page.click(".lp-cover .lp-big");
  await until(page, "v.currentTime > 0.3");
  await page.click('[data-act="menu"]');
  await page.click('[data-act="rate"][data-value="1.5"]');
  await page.keyboard.press("Digit9");
  await page.evaluate(() => { const x = document.querySelector("video"); if (x.paused) document.querySelector('[data-act="play"]').click(); });
  ok("it reaches its end and offers the next", await until(page, '!!document.querySelector(".lp-after")', 20000), await v(page, "[v.currentTime, v.duration, v.paused, v.readyState].join()"));
  await shot(page, "desk-4-end");
  ok("the next episode starts by itself", await until(page, `location.pathname.endsWith("${uuid(102)}") && v.currentTime > 0.5 && !v.paused`, 15000));
  ok("…with the speed he chose", (await v(page, "v.playbackRate")) === 1.5);
  await sleep(1200);
  await page.goBack();
  ok("back returns to the one before", await until(page, `document.querySelector(".yt-title").textContent.startsWith("1.")`));
  await page.close();
  ok("the finished one is marked finished", marks[uuid(101)]?.done === true, JSON.stringify(marks[uuid(101)]));

  }
  if (!only || only === "resume") {
  marks[uuid(103)] = { t: 30, done: false, at: Date.now() + 60_000 };
  page = await open(course, 1280, 860);
  await sleep(400);
  ok("«أكمل المشاهدة» leads to the last one", (await page.$eval(".yt-go", (e) => e.getAttribute("href"))) === ep(3));
  await shot(page, "desk-2-episodes");
  await page.click(".yt-go");
  await page.waitForSelector(".lp");
  if (await page.waitForSelector(".lp-cover .lp-big", { timeout: 1500 }).catch(() => null)) await page.click(".lp-cover .lp-big");
  ok("it goes on from where he stopped", await until(page, "v.currentTime >= 30 && v.currentTime < 40 && !v.paused"), await v(page, "v.currentTime"));
  const last = [...sessions.values()].at(-1);
  ok("…without fetching the beginning", last.from > 1, `piece ${last.from}`);
  await page.evaluate(() => document.querySelector('[data-wm="tag"]').remove());
  ok("taking the name tag off stops the video", await until(page, '!!document.querySelector(".lp-msg")', 4000));
  ok("…and the site is told", posts.some((p) => p.beat?.bad));
  await page.close();

  }
  // —— a phone ——
  if (!only || only === "phone") {
  page = await open("/jawad-ai/learn", 390, 844, true);
  await shot(page, "phone-1-courses");
  await fits(page, "courses");
  await page.close();
  page = await open(course, 390, 844, true);
  await shot(page, "phone-2-episodes");
  await fits(page, "episodes");
  await page.close();
  page = await open(ep(4), 390, 844, true);
  // the iPhone has no full screen for a box
  await page.evaluate(() => { Element.prototype.requestFullscreen = undefined; });
  await page.tap(".lp-cover .lp-big");
  ok("phone: a tap plays", await until(page, "v.currentTime > 0.5 && !v.paused"));
  await shot(page, "phone-3-watch");
  await fits(page, "episode");
  const box = await page.$eval(".lp", (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  const twice = async (x, y) => { await page.touchscreen.tap(x, y); await sleep(60); await page.touchscreen.tap(x, y); };
  await until(page, '!document.querySelector(".lp-bar.on")', 8000);
  await page.touchscreen.tap(box[0] + box[2] * 0.5, box[1] + box[3] * 0.5);
  await sleep(400);
  ok("phone: with the controls away, a tap in the middle brings them and does not press the button under it", !(await v(page, "v.paused")) && !!(await page.$(".lp-bar.on")));
  await sleep(400);
  await twice(box[0] + box[2] * 0.9, box[1] + box[3] * 0.3);
  ok("phone: two taps on the right skip 10 s", await until(page, "v.currentTime > 10.5 && v.currentTime < 18", 4000), await v(page, "v.currentTime"));
  await sleep(500);
  if (!(await page.$(".lp-bar.on"))) await page.touchscreen.tap(box[0] + box[2] * 0.3, box[1] + box[3] * 0.25);
  await page.waitForSelector(".lp-bar.on");
  await page.tap('[data-act="full"]');
  await until(page, '!!document.querySelector(".lp-page")');
  await sleep(1500);
  const r = await page.$eval(".lp", (e) => { const q = e.getBoundingClientRect(); return [q.left, q.top, q.width, q.height].map(Math.round); });
  ok("phone: full screen turns the picture on its side and fills the phone", r.join() === "0,0,390,844", r.join());
  ok("…and the tag's guard stays calm", !(await page.$(".lp-msg")));
  const show = async () => { if (!(await page.$(".lp-bar.on"))) { await page.touchscreen.tap(195, 200); await page.waitForSelector(".lp-bar.on"); } };
  await show();
  await shot(page, "phone-4-full");
  // (stopped, so the controls stay while a slow machine finds the line)
  await sleep(400);
  await show();
  await page.evaluate(() => document.querySelector('.lp-mid [data-act="play"]').click());
  ok("…its middle button stops it", await until(page, "v.paused", 4000));
  const line = await page.$eval("[data-track]", (e) => { const q = e.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height * 0.5]; });
  await page.touchscreen.tap(line[0], line[1]);
  ok("…its line works there too", await until(page, "v.currentTime >= 34 && v.currentTime < 40", 6000), await v(page, "v.currentTime"));
  await page.close();

  }
  // —— the owner's screen ——
  if (!only || only === "owner") {
  page = await open("/admin/learn", 1280, 900);
  ok("an older lesson gets a picture from its own video", await page.waitForResponse((x) => x.url().includes("/api/learn/admin") && (x.request().postData() ?? "").includes('"lesson_thumb"'), { timeout: 15000 }).then(() => true, () => false));
  await page.waitForFunction(() => !document.body.textContent.includes("أجهّز صور"), { timeout: 30000 }).catch(() => null);
  const before = posts.length;
  const input = (await page.$$("input[type=file][multiple]")).at(-1);
  await input.uploadFile(video, join(out, "t1.jpg"));
  const done = await page.waitForFunction(() => document.body.textContent.includes("صار محميًا"), { timeout: 40000 }).then(() => true, () => false);
  const said = posts.slice(before).map((p) => p.action).filter(Boolean);
  ok("the owner adds episodes to an empty course in one pick: section, lesson, pieces, picture", done && ["day_save", "lesson_create", "lesson_finish", "lesson_thumb"].every((a) => said.includes(a)), said.join());
  await shot(page, "desk-5-owner", true);
  await page.close();
  }
  return bad;
}
