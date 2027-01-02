import { beforeAll, describe, expect, it, vi } from "vitest";
import { findRecipe, RECIPES, recipeText } from "@/lib/mcp/recipes";

const user = { id: "11111111-1111-1111-1111-111111111111", email: "person@example.com", app_metadata: {} };
vi.mock("@/lib/mcp/user", () => ({ tokenUser: vi.fn(async () => user) }));
vi.mock("@/lib/mcp/tokens", async (real) => ({ ...(await real<object>()), verify: () => ({ uid: user.id, iat: 1 }) }));
vi.setConfig({ testTimeout: 60_000 });

let post: (req: Request) => Promise<Response>;
beforeAll(async () => void (post = (await import("@/app/api/mcp/route")).POST), 60_000);
const rpc = async (method: string, params: object = {}) => (await post(new Request("https://site.test/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), headers: { authorization: "Bearer x" } }))).json();

describe("the ready commands", () => {
  it("every step names only tools the connector has, and a paid job says to ask first", async () => {
    const tools = new Set((await rpc("tools/list")).result.tools.map((t: { name: string }) => t.name));
    for (const r of RECIPES) {
      const named = [...r.steps.join("\n").matchAll(/`([a-z_]+)`/g)].map((m) => m[1]);
      expect(named.length, r.id).toBeGreaterThan(0);
      expect(named.filter((n) => !tools.has(n)), r.id).toEqual([]);
      expect(recipeText(r)).toContain("Never start a paid step before the person agreed to its price");
    }
  });

  it("are read by a tool and as prompts, with the person's own words", async () => {
    const init = await rpc("initialize", { protocolVersion: "2025-06-18" });
    expect(init.result.capabilities).toHaveProperty("prompts");
    const list = (await rpc("prompts/list")).result.prompts;
    expect(list.map((p: { name: string }) => p.name)).toEqual(RECIPES.map((r) => r.id));
    const got = await rpc("prompts/get", { name: "anime", arguments: { request: "فارس يحمي قريته" } });
    expect(got.result.messages[0]).toMatchObject({ role: "user", content: { type: "text", text: expect.stringContaining("فارس يحمي قريته") } });
    const tool = await rpc("tools/call", { name: "jawad_command", arguments: { command: "anime", request: "فارس يحمي قريته" } });
    expect(tool.result.structuredContent.instructions).toBe(got.result.messages[0].content.text);
    expect((await rpc("prompts/get", { name: "nothing" })).error.code).toBe(-32602);
    expect((await rpc("tools/call", { name: "jawad_command", arguments: {} })).result.structuredContent.commands).toHaveLength(RECIPES.length);
  });

  it("are found by name, and name no partner", () => {
    expect(findRecipe("/كاروسيل")?.id).toBe("carousel");
    expect(findRecipe("شي ثاني")).toBeNull();
    expect(JSON.stringify(RECIPES)).not.toMatch(/higgs|wavespeed|eleven|\bfal\b/i);
  });
});
