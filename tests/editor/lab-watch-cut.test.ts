import { afterEach, describe, expect, it, vi } from "vitest";
import { isNetworkCut, postWatch } from "@/components/jawad/editor/lab-watch";

const enc = new TextEncoder();
afterEach(() => vi.unstubAllGlobals());

describe("a connection cut while حيدرا ماكس writes", () => {
  it("is marked as a network cut (so the lab continues from what arrived), after the pieces that did arrive", async () => {
    let n = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (n++ === 0) c.enqueue(enc.encode(`{}\n${JSON.stringify({ w: "scene(" })}\n`));
        else c.error(new TypeError("network error"));
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200 })));
    const got: string[] = [];
    const e = await postWatch("/x", {}, (p) => got.push(p)).catch((x: unknown) => x);
    expect(got).toEqual(["scene("]);
    expect(isNetworkCut(e)).toBe(true);
  });
  it("a request that never connected is a network cut too, and a stopped one is not", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(isNetworkCut(await postWatch("/x", {}, () => {}).catch((x: unknown) => x))).toBe(true);
    const ac = new AbortController();
    ac.abort();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new DOMException("aborted", "AbortError"); }));
    expect(isNetworkCut(await postWatch("/x", {}, () => {}, ac.signal).catch((x: unknown) => x))).toBe(false);
  });
});
