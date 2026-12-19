// JAWAD AI — what the studio shows for a job's state. Shared by the browser and the server.

export type JobStatus = "validating" | "queued" | "submitting" | "running" | "saving" | "succeeded" | "failed" | "cancelled";

/** The stage of a job in plain Arabic. `providerStatus` refines "running" (in the provider's queue / generating). */
export function stageLabel(status: JobStatus, providerStatus?: string | null) {
  switch (status) {
    case "validating":
      return "التحقق من الطلب";
    case "queued":
      return "بالانتظار";
    case "submitting":
      return providerStatus === "rewriting" ? "جواد يكتب البرومبت النهائي" : "الإرسال إلى المزوّد";
    case "running": {
      if (providerStatus === "queued") return "في طابور المزوّد";
      // «الفصل الذكي»
      if (providerStatus === "watching") return "حيدرا ماكس يشاهد الفيديو ويخطط الأصوات";
      if (providerStatus === "isolating") return "يفصل الحوار من صوت الفيديو";
      const made = /^sounds (\d+)\/(\d+)$/.exec(providerStatus ?? "");
      if (made) return `يصنع الأصوات (${made[1]} من ${made[2]})`;
      if (providerStatus === "mixing") return "يجهّز المسارات على طول الفيديو";
      // «النطق الدقيق»
      if (providerStatus === "diction") return "حيدرا ماكس يضبط نطق الكلمات";
      return "التوليد";
    }
    case "saving":
      return "حفظ الناتج";
    case "succeeded":
      return "اكتمل";
    case "failed":
      return "فشل";
    case "cancelled":
      return "أُلغي";
  }
}

export const isOpenStatus = (s: JobStatus) => s === "validating" || s === "queued" || s === "submitting" || s === "running" || s === "saving";

export interface OutputView {
  id: string;
  kind: "image" | "video" | "audio";
  url: string | null;
  downloadUrl: string;
  /** What this result is when a job makes several kinds (e.g. «الفصل الذكي»: dialogue / music / sfx). */
  name: string | null;
  mime: string;
  width: number | null;
  height: number | null;
  durationMs: number | null;
}

export interface JobView {
  type: "job";
  id: string;
  createdAt: string;
  finishedAt: string | null;
  status: JobStatus;
  providerStatus: string | null;
  /** Only a real percentage from the provider (none of the current providers report one). */
  progress: number | null;
  generatorId: string;
  generatorName: string;
  sectionId: string;
  outputKind: "image" | "video" | "audio";
  mode: string;
  prompt: string;
  instructions: string;
  settings: Record<string, string | number | boolean>;
  refStyle: "none" | "frames" | "references";
  refs: { uploadId: string; kind: "image" | "video" | "audio"; role: "first_frame" | "last_frame" | "reference"; name?: string }[];
  /** The prompt as the model received it, when «@name» mentions (or Arabic words, by «النطق الدقيق») were written its way. */
  modelPrompt: string | null;
  /** «🎨 ذوقي» / «طبّق هويتي» it was made with (their pictures are among `refs`; «نسخة ثانية» asks for them again) */
  look?: { tasteId?: string; brand?: { logo: boolean } };
  /** «النطق الدقيق»: the words whose pronunciation was set, each with its full vowels. */
  diction: { word: string; vocalized: string }[];
  priceCoins: number;
  charged: boolean;
  chargeState: "none" | "held" | "settled" | "refunded";
  error: string | null;
  cancellable: boolean;
  outputs: OutputView[];
  /** «ترتيب أعمالي» (when its table exists): the folder this work sits in, and ⭐. Absent: not known. */
  folderId?: string | null;
  favourite?: boolean;
  /** Kling 4.5: a 480p draft that «اعتمد بـ1080p» can still finish (within its 14 days) */
  draftOpen?: boolean;
}

/** A picture or video made in the film maker, shown in the studio and linked to its project. */
export interface FilmItemView {
  type: "film";
  id: string;
  createdAt: string;
  kind: "image" | "video";
  url: string | null;
  downloadUrl: string | null;
  projectId: string;
  projectTitle: string;
  refKey: string;
  href: string;
  folderId?: string | null;
  favourite?: boolean;
}

export type WorkItem = JobView | FilmItemView;
export type WorksFilter = "all" | "image" | "video" | "audio";
