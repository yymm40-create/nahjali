// «الجواد في كلاود وشات جي بي تي» · the ready commands («أنمي», «كاروسيل», «إعلان منتج»…): for each, the steps a robot walks
// with the connector's own tools. A client that knows prompts shows them by name (prompts/list); any other reads them
// with jawad_command. Pure: the connect page lists them too.

export interface Recipe {
  /** what the person types or picks */
  id: string;
  name: string;
  icon: string;
  /** one line for the person */
  about: string;
  /** what the robot asks for before it starts, only when the person did not say it */
  needs: string;
  /** the steps, each with the tool it uses in `backticks` */
  steps: string[];
}

/** Every command keeps these. */
export const RECIPE_RULES = [
  "Talk to the person in their language (usually Gulf Arabic), in short messages. Ask at most one question at a time, and nothing they already said.",
  "Never start a paid step before the person agreed to its price; a yes to one step is not a yes to the next.",
  "Show each result's link as soon as it is ready, and say plainly when something failed.",
  "Give prices, facts and the choices that exist. Do not push a dearer option.",
  "Where a tool returns open_on_site, tell the person they can continue there any time.",
];

export const RECIPES: Recipe[] = [
  {
    id: "anime",
    name: "أنمي",
    icon: "🌸",
    about: "من فكرتك لمشهد أو حلقة أنمي",
    needs: "The idea or the script. The look, the ratio and the length have defaults.",
    steps: [
      "Start the work with `anime_new`: the person's own words as they wrote them, and any look, ratio or length they chose.",
      "Price reading it into scenes with `anime_price` (step read_script), ask, then `anime_confirm`. Follow with `anime_works` and show the scenes and characters in a short list; change what they ask with `anime_edit`.",
      "Price the pictures of the characters and places with `anime_price` (step draw_elements), ask, then `anime_confirm`. Show the pictures. A picture of their own goes in with `anime_edit` (element_picture).",
      "When the pictures are right, ask: the whole episode in one generation, or one scene first? Price it with `anime_price` (episode_video or scene_video), ask, then `anime_confirm`.",
      "Follow with `anime_works` every minute or so, then give the video's link.",
    ],
  },
  {
    id: "carousel",
    name: "كاروسيل",
    icon: "🎠",
    about: "موضوعك يصير شرائح جاهزة للنشر",
    needs: "The topic. The number of slides and the look are asked by «محمد باقر» himself.",
    steps: [
      "Send the topic to «محمد باقر» with `carousel_chat`, with the person's files if they gave any. Tell them each reply has a small cost.",
      "Pass his questions to the person and send the answers back in the same chat_id.",
      "When he has slides to draw, show the plan, say the drawing is charged at the site's price, and ask. On a yes call `carousel_produce`, again while running is true.",
      "Give every slide's link in order. A slide that failed, or that they want again, goes with retry.",
      "If he hands over pictures or videos, ask, then `carousel_media`.",
    ],
  },
  {
    id: "product-ad",
    name: "إعلان منتج",
    icon: "📣",
    about: "صورة منتجك تصير إعلان فيديو",
    needs: "A picture of the product, and what the ad should say or make people do.",
    steps: [
      "Get the product's picture with `jawad_add_file`, or with `jawad_upload_page` then `jawad_my_files`.",
      "Write the ad in three short beats: what stops the viewer, what the product does, what to do now. Claim only what the person told you. Show it and take their changes.",
      "Read `studio_generators` (output image) and make one opening picture with the product as a reference: `studio_generate` without a price first, ask, then confirm. Follow with `studio_job_status` and show it.",
      "When they like it, read `studio_generators` (output video), tell them the lengths and qualities there are, and make the video from that picture the same way: price, yes, confirm.",
      "For words on screen, a voice-over and music, open the edit with `haidara_new_project` with the video and the three beats as the brief, and give the link.",
    ],
  },
  {
    id: "poster",
    name: "بوستر",
    icon: "🖼️",
    about: "تصميم أو دعوة أو غلاف",
    needs: "What it is for, and the exact words on it.",
    steps: [
      "Send the request to «كاظم» with `designer_chat`: the exact words, the size, and the person's logo or pictures as files.",
      "Pass his questions to the person and send the answers back in the same chat_id.",
      "When the design is ready to be drawn, give open_on_site: it is drawn there by itself.",
      "When they say it is drawn, read it with `designer_conversations` and give the final picture's link.",
    ],
  },
  {
    id: "montage",
    name: "مونتاج",
    icon: "🎬",
    about: "مقاطعك تصير ريل مرتب",
    needs: "The clips, and what the reel is about.",
    steps: [
      "Get the clips with `jawad_upload_page` then `jawad_my_files` (big files), or `jawad_add_file`.",
      "Write the brief with the person: the goal, the length, the order of the moments, the words on screen, the sound. Keep it to what they want.",
      "Open the edit with `haidara_new_project` with the brief and the files, and give the link: «حيدرا ماكس» continues there from the brief.",
      "If all they want is sound effects on a ready video, skip the edit: `haidara_video_effects` with the video. It is free.",
    ],
  },
  {
    id: "motion",
    name: "موشن",
    icon: "✨",
    about: "فكرة أو نص يصير موشن قرافيك",
    needs: "The text or the idea, and the length.",
    steps: [
      "Agree on the words of each scene with the person, one short line a scene.",
      "Open it with `haidara_new_project` with motion on and everything agreed as the brief, and give the link: the scenario is written there, approved by the person, then built.",
    ],
  },
  {
    id: "lesson",
    name: "درس",
    icon: "📚",
    about: "مادتك تصير ملخص وشرح واختبار",
    needs: "The text of the lesson or its PDF, and who studies it.",
    steps: [
      "Get the PDF or page pictures with `jawad_add_file` or `jawad_upload_page`, unless the person gave the text.",
      "Start the material with `student_new` and give the link: the steps continue there, each with its price.",
      "Later read what is ready with `student_materials` and give the files' links.",
    ],
  },
  {
    id: "voice",
    name: "تعليق صوتي",
    icon: "🎙️",
    about: "نصك ينقال بصوت تختاره",
    needs: "The exact text to be spoken.",
    steps: [
      "Show a few fitting voices from `studio_voices` and let the person pick.",
      "Find the voice generator in `studio_generators` (output audio) and price it with `studio_generate` without a price; ask, then confirm.",
      "Follow with `studio_job_status` and give the sound's link.",
    ],
  },
];

/** A command by what the person wrote: its id, its name, or «/name». */
export function findRecipe(v: unknown): Recipe | null {
  const q = typeof v === "string" ? v.trim().replace(/^\//, "").toLowerCase() : "";
  return q ? (RECIPES.find((r) => r.id === q || r.name === q) ?? null) : null;
}

/** The instructions a robot follows, with the person's own request at the end. */
export const recipeText = (r: Recipe, request = "") =>
  [
    `JAWAD AI command «${r.name}»: ${r.about}.`,
    `Needed before starting (ask only for what is missing): ${r.needs}`,
    `Steps:\n${r.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
    `Always:\n${RECIPE_RULES.map((s) => `- ${s}`).join("\n")}`,
    ...(request ? [`The person's request, in their words:\n${request}`] : []),
  ].join("\n\n");
