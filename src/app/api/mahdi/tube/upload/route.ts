import { NextResponse } from "next/server";
import { mahdiRoute, readJson, UserError } from "@/lib/mahdi/server/api";
import { completeTubeUpload, dropTubeUpload, requireTubeMember, startTubeUpload, tubeCoverLink, uploadPartLinks } from "@/lib/mahdi/server/tube";

export const runtime = "nodejs";

/**
 * A member's (or the owner's) upload of a video file, straight from the browser to storage («mahdi-media»,
 * tube/<uuid>.<ext>; MP4, MOV or WebM, up to 500 MB for a member and 4 GB for the owner). The file never passes through the site:
 *   · `{ action: "start", name, type, size }` → one signed link (up to 100 MB), or a multi-part upload
 *   · `{ action: "parts", path, uploadId, parts: [n…] }` → the links of those parts
 *   · `{ action: "complete", path, uploadId, parts: [{ part, etag }] }` → joins them
 *   · `{ action: "cover" }` → a signed link for the picture
 *   · `{ action: "drop", path, uploadId?, coverPath? }` → stops and deletes an upload that was not published
 */
export const POST = mahdiRoute(async (req: Request) => {
  const { admin } = await requireTubeMember(req);
  const body = await readJson(req, 2 * 1024 * 1024);
  switch (body.action) {
    case "start":
      return NextResponse.json(await startTubeUpload(body, admin));
    case "parts":
      return NextResponse.json(await uploadPartLinks(body));
    case "complete":
      return NextResponse.json(await completeTubeUpload(body));
    case "cover":
      return NextResponse.json(await tubeCoverLink());
    case "drop":
      return NextResponse.json(await dropTubeUpload(body));
    default:
      throw new UserError("طلب غير معروف.", 400);
  }
});
