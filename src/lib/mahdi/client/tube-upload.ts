// BROWSER ONLY. «المهدي تيوب»: the owner's video file goes straight from the browser to storage — one signed PUT up to
// 100 MB, and above that in 32 MB parts, three at a time (a part that fails is sent again, and a cut connection waits
// for the internet to come back), so a long lecture of a few gigabytes does not start over. The site never carries it.
import { mahdiFetch } from "./fetch";

const API = "/api/mahdi/tube/upload";
const AT_ONCE = 3;
const TRIES = 6;

export interface TubeUploadRef {
  path: string;
  /** set while a multi-part upload is open (needed to stop it) */
  uploadId?: string;
}

interface Started {
  path: string;
  mime: string;
  signedUrl?: string;
  multipart?: { uploadId: string; partSize: number };
}

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const online = () => (navigator.onLine ? Promise.resolve() : new Promise<void>((ok) => window.addEventListener("online", () => ok(), { once: true })));

class Stopped extends Error {}

function put(url: string, body: Blob, contentType: string | null, onLoaded: (bytes: number) => void, signal: AbortSignal) {
  return new Promise<string | null>((ok, fail) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    if (contentType) xhr.setRequestHeader("content-type", contentType);
    xhr.upload.onprogress = (e) => onLoaded(e.loaded);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? ok(xhr.getResponseHeader("ETag")) : fail(Object.assign(new Error("تعذّر الرفع."), { status: xhr.status })));
    xhr.onerror = () => fail(new Error("انقطع الاتصال أثناء الرفع."));
    xhr.onabort = () => fail(new Stopped("أُلغي الرفع."));
    if (signal.aborted) return fail(new Stopped("أُلغي الرفع."));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}

/**
 * Uploads the owner's video; `onProgress` gets 0…1, `onRef` the stored path as soon as it is known (so leaving the page
 * can stop and delete it). Resolves with the path once the whole file is in storage.
 */
export async function uploadTubeFile(file: File, onProgress: (ratio: number) => void, signal: AbortSignal, onRef: (ref: TubeUploadRef) => void): Promise<string> {
  const started = await mahdiFetch<Started>(API, { method: "POST", json: { action: "start", name: file.name, type: file.type, size: file.size } });
  onRef({ path: started.path, uploadId: started.multipart?.uploadId });
  if (!started.multipart) {
    if (!started.signedUrl) throw new Error("تعذّر تجهيز الرفع.");
    await put(started.signedUrl, file, started.mime, (b) => onProgress(b / file.size), signal);
    onProgress(1);
    return started.path;
  }

  const { uploadId, partSize } = started.multipart;
  const count = Math.max(1, Math.ceil(file.size / partSize));
  const loaded = new Map<number, number>();
  const etags = new Map<number, string>();
  const report = () => onProgress(Math.min(1, [...loaded.values()].reduce((a, b) => a + b, 0) / file.size));
  const links = new Map<number, string>();
  const todo = Array.from({ length: count }, (_, i) => i + 1);

  async function link(n: number) {
    const have = links.get(n);
    if (have) return have;
    // this part and the next ones that have no link yet, twenty at a time
    const ask = [n, ...todo.filter((m) => m > n && !links.has(m) && !etags.has(m))].slice(0, 20);
    const r = await mahdiFetch<{ urls: { part: number; url: string }[] }>(API, { method: "POST", json: { action: "parts", path: started.path, uploadId, parts: ask } });
    for (const u of r.urls) links.set(u.part, u.url);
    const url = links.get(n);
    if (!url) throw new Error("تعذّر تجهيز الرفع.");
    return url;
  }

  async function send(n: number) {
    const body = file.slice((n - 1) * partSize, Math.min(file.size, n * partSize));
    for (let attempt = 1; ; attempt++) {
      if (signal.aborted) throw new Stopped("أُلغي الرفع.");
      await online();
      try {
        const etag = await put(await link(n), body, null, (b) => (loaded.set(n, b), report()), signal);
        // without ETag in the storage's CORS «ExposeHeaders» the browser cannot read a part's receipt
        if (!etag) throw Object.assign(new Error("التخزين ما سمح بقراءة إيصال الجزء (إعداد CORS: ExposeHeaders ETag)."), { fatal: true });
        etags.set(n, etag);
        loaded.set(n, body.size);
        report();
        return;
      } catch (e) {
        const err = e as Error & { status?: number; fatal?: boolean };
        if (err instanceof Stopped || err.fatal || attempt >= TRIES) throw err;
        // a link that ran out: a fresh one next time
        if (err.status === 403) links.delete(n);
        loaded.set(n, 0);
        report();
        await sleep(Math.min(20_000, 1000 * 2 ** (attempt - 1)));
      }
    }
  }

  const queue = [...todo];
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
      for (let n = queue.shift(); n; n = queue.shift()) await send(n);
    }),
  );
  await mahdiFetch(API, { method: "POST", json: { action: "complete", path: started.path, uploadId, parts: [...etags].map(([part, etag]) => ({ part, etag })) } });
  onRef({ path: started.path });
  onProgress(1);
  return started.path;
}

/** Stops an upload that will not be published and deletes what arrived (best effort; also on leaving the page). */
export function dropTubeUpload(ref: TubeUploadRef, coverPath: string | null) {
  void fetch(API, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "drop", path: ref.path, uploadId: ref.uploadId, coverPath }) }).catch(() => null);
}

/** What the browser can tell about a chosen video before any upload: its length, and a picture of an early frame. */
export function readVideoFile(file: File): Promise<{ seconds: number; cover: Blob | null }> {
  return new Promise((done) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    let seconds = 0;
    let over = false;
    const finish = (cover: Blob | null) => {
      if (over) return;
      over = true;
      URL.revokeObjectURL(url);
      done({ seconds, cover });
    };
    // a file the browser cannot open (an unusual codec) still uploads; its length is then typed by the owner
    const giveUp = setTimeout(() => finish(null), 8000);
    v.preload = "auto";
    v.muted = true;
    v.playsInline = true;
    v.onloadedmetadata = () => {
      seconds = Number.isFinite(v.duration) ? v.duration : 0;
      // one second in (the very first frame is often black)
      v.currentTime = Math.min(1, seconds / 2);
    };
    v.onseeked = () => {
      clearTimeout(giveUp);
      try {
        const scale = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight, 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
        canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((b) => finish(b), "image/jpeg", 0.82);
      } catch {
        finish(null);
      }
    };
    v.onerror = () => {
      clearTimeout(giveUp);
      finish(null);
    };
    v.src = url;
  });
}

/** Uploads the picture of a video; returns its stored path (null when it could not go up: a project works without one). */
export async function uploadTubeCover(cover: Blob): Promise<string | null> {
  try {
    const { path, signedUrl } = await mahdiFetch<{ path: string; signedUrl: string }>(API, { method: "POST", json: { action: "cover" } });
    const res = await fetch(signedUrl, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: cover });
    return res.ok ? path : null;
  } catch {
    return null;
  }
}
