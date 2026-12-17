// The text a generator really reads: the person's prompt (each «@name» written the way the model numbers references),
// then «الستايل», «ذوقي» and «هويتي» added after it. One function for the server (what is sent) and the studio (the
// counter and the over-limit warning), so the two can never count different texts.
import { withStyle } from "@config/jawad/style-prompt";
import { labelsOf, withBrand, withTaste, type BrandKit } from "@config/jawad/taste";
import type { GeneratorDef, RefKind } from "@config/jawad/types";
import { promptForModel } from "./mentions";

/** How a generator's prompt limit counts: UTF-8 bytes (`prompt.bytes`, an Arabic letter is two) or characters. */
export const promptSize = (def: Pick<GeneratorDef, "prompt">, text: string) => (def.prompt.bytes ? new TextEncoder().encode(text).length : text.length);
export const promptUnit = (def: Pick<GeneratorDef, "prompt">) => (def.prompt.bytes ? "بايت" : "حرف");

export interface PromptAdds {
  /** «الستايل»: the library style's text (and its motion words, used for video only) */
  style?: { text: string; videoText?: string } | null;
  /** «ذوقي»: the taste's words, and the ids of its pictures sent as style references */
  taste?: { text: string; refIds: readonly string[] } | null;
  /** «هويتي»: the kit, and the id of the logo picture when it goes in as a reference */
  brand?: { kit: BrandKit; logoId: string | null } | null;
}

export type PromptPart = "prompt" | "style" | "taste" | "brand";
export const PART_AR: Record<PromptPart, string> = { prompt: "البرومبت", style: "ستايل", taste: "ذوق", brand: "هوية" };

/**
 * The prompt as the generator reads it, and how much each added part takes (in the generator's own unit). `refs`:
 * every reference sent, in the order sent (the person's, then the logo and the taste's pictures).
 */
export function modelPromptFor(def: GeneratorDef, prompt: string, refs: readonly { id: string; kind: RefKind; name?: string | null }[], adds: PromptAdds = {}) {
  const parts: { part: PromptPart; size: number }[] = [];
  let text = def.refLabel ? promptForModel(prompt, refs, def.refLabel).text : prompt;
  parts.push({ part: "prompt", size: promptSize(def, text) });
  const add = (part: PromptPart, next: string) => {
    if (next === text) return;
    parts.push({ part, size: promptSize(def, next) - promptSize(def, text) });
    text = next;
  };
  if (def.output !== "audio") {
    if (adds.style) add("style", withStyle(text, adds.style.text, def.output === "video" ? adds.style.videoText : undefined));
    if (adds.taste) add("taste", withTaste(text, adds.taste.text, labelsOf(refs, adds.taste.refIds, def.refLabel)));
    if (adds.brand) add("brand", withBrand(text, adds.brand.kit, def.output, adds.brand.logoId ? labelsOf(refs, [adds.brand.logoId], def.refLabel)[0] : null));
  }
  return { text, parts, size: promptSize(def, text) };
}
export type ModelPrompt = ReturnType<typeof modelPromptFor>;

/** «1010 + ستايل 781 = 1791 / 2048»: the counter under the prompt. */
export function promptCount(def: Pick<GeneratorDef, "prompt">, m: Pick<ModelPrompt, "parts" | "size">) {
  const adds = m.parts.filter((p) => p.part !== "prompt");
  if (!adds.length) return `${m.size} / ${def.prompt.max}`;
  return `${m.parts[0].size} + ${adds.map((p) => `${PART_AR[p.part]} ${p.size}`).join(" + ")} = ${m.size} / ${def.prompt.max}`;
}
