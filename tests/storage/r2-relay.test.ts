import { afterEach, describe, expect, it, vi } from "vitest";
import { isR2Url, relayUrl } from "@/lib/r2-relay";
import { GET, PUT } from "@/app/api/r2-relay/route";

const ACC = "abc123";
const signed = `https://${ACC}.r2.cloudflarestorage.com/nahjali/film/p/x.jpg?X-Amz-Expires=3600&X-Amz-Signature=deadbeef`;

describe("R2 relay links", () => {
  it("knows R2's own links", () => {
    expect(isR2Url(signed)).toBe(true);
    expect(isR2Url("https://www.aljawadai.app/files/x.png")).toBe(false);
    expect(isR2Url("/api/r2-relay?u=x")).toBe(false);
    expect(isR2Url(null)).toBe(false);
  });
  it("sends the same signed link through the site", () => {
    expect(relayUrl(signed)).toBe(`/api/r2-relay?u=${encodeURIComponent(signed)}`);
  });
});

describe("/api/r2-relay", () => {
  afterEach(() => vi.unstubAllGlobals());
  const env = () => {
    process.env.R2_ACCOUNT_ID = ACC;
    process.env.R2_BUCKET = "nahjali";
  };
  const req = (u: string, init?: RequestInit) => new Request(`https://www.aljawadai.app/api/r2-relay?u=${encodeURIComponent(u)}`, init);

  it("refuses anything but a signed link to the site's own bucket", async () => {
    env();
    for (const u of [
      "https://evil.example.com/nahjali/x.jpg?X-Amz-Signature=1",
      `https://other.r2.cloudflarestorage.com/nahjali/x.jpg?X-Amz-Signature=1`,
      `https://${ACC}.r2.cloudflarestorage.com/otherbucket/x.jpg?X-Amz-Signature=1`,
      `https://${ACC}.r2.cloudflarestorage.com/nahjali/x.jpg`,
      `http://${ACC}.r2.cloudflarestorage.com/nahjali/x.jpg?X-Amz-Signature=1`,
    ]) {
      expect((await GET(req(u))).status).toBe(404);
    }
  });

  it("passes a picture on, with its range", async () => {
    env();
    const f = vi.fn(async () => new Response("img", { status: 206, headers: { "content-type": "image/jpeg", "content-range": "bytes 0-2/3" } }));
    vi.stubGlobal("fetch", f);
    const res = await GET(req(signed, { headers: { range: "bytes=0-2" } }));
    expect(res.status).toBe(206);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(await res.text()).toBe("img");
    expect(String((f.mock.calls[0] as unknown[])[0])).toBe(signed);
  });

  it("passes an upload on to R2", async () => {
    env();
    const f = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", f);
    const res = await PUT(req(signed, { method: "PUT", headers: { "content-type": "image/png" }, body: "abc" }));
    expect(res.status).toBe(200);
    const init = (f.mock.calls[0] as unknown[])[1] as RequestInit;
    expect(init.method).toBe("PUT");
    expect((init.headers as Record<string, string>)["content-type"]).toBe("image/png");
  });
});
