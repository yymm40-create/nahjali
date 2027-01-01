// «طرق إبداعية»: one prompt of a method and what the Creative Studio is opened with from it. Kept apart from
// config/jawad/creative.ts (every method, with all its prompts) so the prompt box sends the browser only this.

export type CreativePrompt = {
  /** what it makes, in Arabic */
  label: string;
  /** the generator */
  tool: string;
  /** settings in short Arabic, e.g. «٨ ث · 1080p · 9:16» */
  settings?: string;
  /** the references attached, each with its @tag */
  refs?: { tag: string; name: string; src?: string }[];
  note?: string;
  text: string;
  /** «جرّبه في الاستوديو»: the generator and settings it was made with (inferred from `tool`/`settings` when absent; null = no button) */
  use?: PromptUse | null;
};

/** What the Creative Studio is opened with from a method: the same generator, settings and style; the person adds their own references. */
export type PromptUse = {
  generatorId: string;
  settings?: Record<string, string | number | boolean>;
  /** a style from the studio's style map (config/film-styles) */
  styleId?: string;
  refStyle?: "references" | "frames" | "none";
};

const DIGITS = (t: string) => t.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

/** The studio set-up of a prompt: its own `use`, else read from the generator name and the settings line. */
export function promptUse(p: CreativePrompt): PromptUse | null {
  if (p.use !== undefined) return p.use;
  const tool = p.tool;
  const set = DIGITS(p.settings ?? "");
  const ratio = set.match(/\b(16:9|9:16|1:1|4:3|3:4|3:2|2:3)\b/)?.[1];
  const hasRefs = Boolean(p.refs?.some((r) => r.tag.startsWith("@")));
  if (/GPT Image 2(?!\.\d)/.test(tool)) {
    const q = /متوسطة/.test(tool + set) ? "medium" : /عالية/.test(tool + set) ? "high" : undefined;
    return { generatorId: "openai-gpt-image-2", settings: { ...(ratio ? { aspect: ratio } : {}), ...(q ? { quality: q } : {}) } };
  }
  const video = /Wan 3\.0/.test(tool) ? "wan-3-0" : /Seedance 2\.0/.test(tool) ? "byteplus-seedance-2-0" : null;
  if (!video) return null;
  const sec = set.match(/(\d+)\s*ث/)?.[1];
  const res = set.match(/\b(480p|720p|1080p)\b/)?.[1];
  return {
    generatorId: video,
    settings: { ...(ratio ? { ratio } : {}), ...(res ? { resolution: res } : {}), ...(sec ? { duration: Number(sec) } : {}) },
    ...(hasRefs ? { refStyle: "references" as const } : {}),
  };
}
