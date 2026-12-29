import { beforeEach, describe, expect, it, vi } from "vitest";

// «المصمم الذكي»: the picture a design needs is painted with the person's «نسخة GPT Image»
const h = vi.hoisted(() => ({ pick: vi.fn(), desk: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/jawad/server/gpt-image-pick", () => ({ gptImagePickOf: h.pick }));
vi.mock("@/lib/access", () => ({ unlimitedFor: async () => false }));
vi.mock("@/lib/content/jawad", () => ({ deskImage: h.desk, deskReference: vi.fn(), DeskError: class extends Error {} }));
vi.mock("@/lib/designer/chats", () => ({
  getChat: async () => ({ id: "c", messages: [], pending: { id: "d", at: 0, kind: "other", aspect: "1:1", textMode: "baked", artwork: "a poster", refs: [], layers: [], keep: null, maker: "code", picture: "a quiet lake at dawn" } }),
  saveChat: h.save,
}));
vi.mock("@/lib/designer/files", () => ({
  addFile: vi.fn(),
  addFileFromOutput: async () => ({ id: "art" }),
  attachmentsOf: async () => ({ list: [] }),
  fileBytes: vi.fn(),
  fileLinks: async () => new Map([["art", "https://x/art.png"]]),
  uploadLinks: async () => new Map(),
}));

import { codeBrief } from "@/lib/designer/produce";

describe("«نسخة GPT Image» in the smart designer", () => {
  beforeEach(() => {
    h.desk.mockReset().mockResolvedValue({ out: {}, receipt: {} });
  });
  const asked = async () => {
    const b = await codeBrief("u", "c");
    expect(b).toMatchObject({ picture: true });
    expect(h.desk).toHaveBeenCalledTimes(1);
    return h.desk.mock.calls[0][1];
  };

  it.each(["sunburst", "flare"])("2.6 %s paints with GPT Image 2.6 in that model", async (pick) => {
    h.pick.mockResolvedValue(pick);
    expect(await asked()).toMatchObject({ generatorId: "openai-gpt-image-2-6", variant: pick });
  });

  it("GPT Image 2 stays the usual, also when the choice can't be read", async () => {
    h.pick.mockResolvedValue("2");
    const a = await asked();
    expect(a.generatorId).toBe("openai-gpt-image-2");
    expect(a).not.toHaveProperty("variant");
    h.desk.mockClear();
    h.pick.mockRejectedValue(new Error("down"));
    expect((await asked()).generatorId).toBe("openai-gpt-image-2");
  });
});
