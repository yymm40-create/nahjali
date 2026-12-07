// Passes a signed R2 link on through the site's own domain, for networks that block R2's domain (lib/r2-relay).
// Only links to the site's own bucket, and only signed ones: whoever holds one could already use it directly.

export const runtime = "nodejs";
export const maxDuration = 60;

function target(req: Request): URL | null {
  const raw = new URL(req.url).searchParams.get("u");
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const account = (process.env.R2_ACCOUNT_ID ?? "").trim();
  const bucket = (process.env.R2_BUCKET ?? "").trim();
  if (!account || !bucket) return null;
  if (u.protocol !== "https:" || u.hostname !== `${account}.r2.cloudflarestorage.com`) return null;
  if (!u.pathname.startsWith(`/${encodeURIComponent(bucket)}/`) || !u.searchParams.get("X-Amz-Signature")) return null;
  return u;
}

const PASS = ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified", "content-disposition"];

export async function GET(req: Request) {
  const u = target(req);
  if (!u) return new Response("Not found", { status: 404 });
  const range = req.headers.get("range");
  const res = await fetch(u, { headers: range ? { range } : {} }).catch(() => null);
  if (!res) return new Response("Bad gateway", { status: 502 });
  const headers = new Headers({ "cache-control": "private, max-age=3600" });
  for (const h of PASS) {
    const v = res.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers });
}

export async function PUT(req: Request) {
  const u = target(req);
  if (!u) return new Response("Not found", { status: 404 });
  const body = await req.arrayBuffer();
  const res = await fetch(u, { method: "PUT", headers: { "content-type": req.headers.get("content-type") || "application/octet-stream" }, body }).catch(() => null);
  if (!res) return new Response("Bad gateway", { status: 502 });
  return new Response(res.ok ? null : await res.text().catch(() => ""), { status: res.status, headers: { etag: res.headers.get("etag") ?? "" } });
}
