import sharp from "sharp";
import { expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ file: null as Blob | null }));
vi.mock("@/lib/jawad/server/gallery", () => ({ sharedCover: async () => h.file }));
const { GET } = await import("@/app/jawad-ai/w/[slug]/cover.jpg/route");
const get = () => GET(new Request("https://x/"), { params: Promise.resolve({ slug: "AbCdEfGh2345" }) });

it("a pasted link's picture: a light JPEG in the work's shape; nothing when the link is off or the file is not a picture", async () => {
  expect((await get()).status).toBe(404);
  h.file = new Blob(["not a picture"]);
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await get()).status).toBe(404);
  const png = await sharp({ create: { width: 2000, height: 3000, channels: 4, background: "#3355ffff" } }).png().toBuffer();
  h.file = new Blob([new Uint8Array(png)]);
  const r = await get();
  expect(r.headers.get("content-type")).toBe("image/jpeg");
  expect(await sharp(Buffer.from(await r.arrayBuffer())).metadata()).toMatchObject({ format: "jpeg", width: 800, height: 1200 });
});
