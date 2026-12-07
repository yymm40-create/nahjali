// The browser reaches the files in Cloudflare R2 straight away (signed links). Some networks block R2's domain: then a
// picture or a video shows broken and an upload fails although the file is fine. The same signed link is then sent
// through the site's own domain (/api/r2-relay), which passes it on to R2. Client-safe: no secrets here.

/** R2's own S3 domain (every signed link of the site's files is on it). */
export const isR2Url = (u: string | null | undefined): u is string => {
  if (!u) return false;
  try {
    return new URL(u, "https://x").hostname.endsWith(".r2.cloudflarestorage.com");
  } catch {
    return false;
  }
};

/** The same signed link, through the site's domain. */
export const relayUrl = (u: string) => `/api/r2-relay?u=${encodeURIComponent(u)}`;

/** Vercel takes at most ~4.5 MB in a request body; a relayed upload stays under this. */
export const RELAY_MAX_BYTES = 4_200_000;

/** A picture too big for the relay, made smaller (JPEG, longest side shrunk until it fits). null: it is not a picture. */
export async function shrinkForRelay(file: Blob): Promise<Blob | null> {
  if (!file.type.startsWith("image/") || typeof createImageBitmap !== "function") return null;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return null;
  for (const [side, q] of [[2560, 0.9], [2048, 0.86], [1600, 0.82], [1280, 0.8]] as const) {
    const s = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", q));
    if (out && out.size <= RELAY_MAX_BYTES) return out;
  }
  return null;
}

/**
 * PUTs a file to its signed upload link: straight to R2, and when that cannot be reached (a network error, not an
 * answer from R2) through the site's domain. null: neither went through.
 */
export async function putSigned(url: string, body: Blob, contentType: string): Promise<Response | null> {
  const direct = await fetch(url, { method: "PUT", headers: { "content-type": contentType }, body }).catch(() => null);
  if (direct || !isR2Url(url)) return direct;
  let send: Blob | null = body;
  let type = contentType;
  if (body.size > RELAY_MAX_BYTES) {
    send = await shrinkForRelay(body);
    type = "image/jpeg";
  }
  if (!send) return null;
  return fetch(relayUrl(url), { method: "PUT", headers: { "content-type": type }, body: send }).catch(() => null);
}
