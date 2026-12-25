import sharp from "sharp";
import { sharedCover } from "@/lib/jawad/server/gallery";
import { COVER_MAX } from "@config/jawad/share-loop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_INPUT = 40 * 1024 * 1024;

/**
 * The preview a pasted share link shows (WhatsApp, Instagram…): the work's picture, or its video's poster frame, as a light JPEG
 * at an open address (/api is closed to robots, and WhatsApp leaves out a picture of a few megabytes). Only while the link is on.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const none = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  const file = await sharedCover((await params).slug).catch(() => null);
  if (!file || file.size > MAX_INPUT) return none();
  try {
    const out = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 80_000_000 })
      .rotate()
      .resize({ width: COVER_MAX, height: COVER_MAX, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 76, mozjpeg: true })
      .toBuffer();
    // kept for minutes only: a link its maker turned off stops showing soon after
    return new Response(new Uint8Array(out), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=300, s-maxage=300" } });
  } catch (e) {
    console.error("share cover", e);
    return none();
  }
}
