import { beforeEach, describe, expect, it, vi } from "vitest";

const signed = vi.hoisted(() => vi.fn(async (path: string) => ({ data: { path, token: "t" }, error: null })));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ createSignedUploadUrl: signed }) } }));

import { isSheetId } from "@/lib/film/sheet-id";
import { sheetNameFromBody } from "@/lib/film/sheet-name";
import { mapItemFromPrompt, sheetUploadUrl, versionPlan, type SheetVersion } from "@/lib/film/sheets";
import type { FilmAsset, FilmProject } from "@/lib/film/types";

const project = { id: "p1", user_id: "u1" } as unknown as FilmProject;
beforeEach(() => signed.mockClear());

describe("«📤 ارفع صورة جاهزة» on a sheet added after the film began", () => {
  it("takes a PNG for the version «🧬 نسخة من العنصر» really makes (it was refused as «not a PNG»)", async () => {
    const map = [{ id: "CHR-01", kind: "character", name: "نادر", coverage: "" }];
    const versions = [{ id: "m", kind: "sheet_understanding", ref_key: "", status: "approved", data: { sheet_map: map } }] as unknown as SheetVersion[];
    const assets = [{ id: "a", kind: "image", ref_key: "CHR-01", status: "approved", storage_path: "x.png", meta: {} }] as unknown as FilmAsset[];
    const id = versionPlan(versions, assets, "CHR-01", "لابس ثوب").item.id;
    expect(id).toBe("CHR-01-V2");
    const r = await sheetUploadUrl(project, id, "image/png");
    expect(r.path).toMatch(/\/sheets\/upload-CHR-01-V2-\d+\.png$/);
  });

  it("takes every form of ID a map can hold, and the ordinary ones as before", async () => {
    for (const id of ["CHR-01", "STY-00", "CHR-01A", "PRP-100", "ENV-02-V13", "LOC-NIGHT-01"]) await expect(sheetUploadUrl(project, id, "image/jpeg")).resolves.toMatchObject({ token: "t" });
  });

  it("never lets a bad ID into the storage path, and does not blame the picture for it", async () => {
    for (const id of ["?", "", "../CHR-01", "CHR-01/../x", "CHR-01.png", "chr-01", "STYLE-TEST", undefined, null, 5]) {
      expect(isSheetId(id)).toBe(false);
      await expect(sheetUploadUrl(project, id as string, "image/png")).rejects.toThrow("الصورة سليمة");
    }
    await expect(sheetUploadUrl(project, "CHR-01", "image/heic")).rejects.toThrow("صورة JPG أو PNG أو WEBP فقط.");
    expect(signed).not.toHaveBeenCalled();
  });

  it("the picture can then stand for the sheet: the late item joins the map with its name", () => {
    const v = [{ kind: "sheet_prompt" as const, ref_key: "CHR-01-V2", body: "## CHR-01-V2 · نادر بالثوب" }];
    expect(mapItemFromPrompt("CHR-01-V2", v)).toEqual({ id: "CHR-01-V2", kind: "character", name: "نادر بالثوب", coverage: "" });
    expect(sheetNameFromBody("CHR-01-V2")).toBe("");
  });
});
