// «ملف التعليم» of the reel «توب ٥ لقطات أنمي» (/jawad-ai/creative/anime-top5, 2 January 2027): every clip of the reel with
// its numbered sheet and the exact prompt that made it (config/film-anime-ready.json, written from the works themselves).
// It teaches the technique of each shot, never its story (the owner).
import ready from "../film-anime-ready.json";
import { readyPath, type ReadyId } from "../film-anime-ready";
import { HAPPY_WAN_EDIT_ID } from "./generators";
import type { CreativeMethod, CreativeStep } from "./creative";

const M = "/jawad-ai/creative/anime-top5";
const at = (f: string) => `${M}/${f}`;
type Id = ReadyId;

const clip = (id: Id | "box-kling", alt: string) => ({ src: at(`${id}.mp4`), poster: at(`${id}-poster.webp`), alt });
const sheet = (id: Id) => ({ src: at(`${id}-sheet.jpg`), alt: "الشيت المرقّم: حطه الإطار الأول", wide: true, save: at(`${id}-sheet.jpg`) });
const AR = (n: number) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
const kling = (id: Id, label = "برومبت اللقطة") => ({
  label,
  tool: "Kling 4.5",
  settings: `${AR(ready[id].seconds)} ث · 16:9`,
  note: "الإطار الأول: الشيت المرقّم اللي فوق.",
  text: ready[id].prompt,
  use: null,
});

/** The shot's whole project: made as it is, or with the visitor's own picture in the hero's place. */
const open = (id: Id, text = "ينفتح لك في ستوديو الأنمي بصوره وإعداداته والبرومبت. ولّده مثل ما هو، أو حط صورتك مكان البطل.") => ({ href: readyPath(id), label: "🎬 افتح المشروع جاهز", text });

const SHOTS: CreativeStep[] = [
  {
    mark: "٥",
    title: "النظرة قبل المواجهة",
    videos: [clip("look", "النظرة قبل المواجهة")],
    body: [
      "قبل الضربة كل شي يسكت. الأجسام واقفة، ويتحرك بس القماش والشعر والضوء.",
      "في البرومبت أول ٦ لقطات سكون، وكل لقطة أقرب من اللي قبلها: من بعيد، ثم اليد، ثم العين. بعدها سلو موشن وحدة بصمت كامل، ومن اللقطة ٨ كل شي بسرعته.",
    ],
    open: open("look"),
    images: [sheet("look")],
    tip: "طوّل السكون مثل ما تبي، بس خل السلو موشن مرة وحدة. إذا تكررت راحت قوتها.",
    prompts: [kling("look")],
  },
  {
    mark: "٤",
    title: "المكان يتكسر",
    videos: [clip("basket", "المكان يتكسر")],
    body: [
      "قوة الضربة تبان من الأشياء اللي تتكسر حولها. اللاعب هادي، والمكان كله يهتز.",
      "الكسر يكبر بالترتيب: الأرض تحت رجله، ثم اللوح، ثم حفرة، ثم موجة تمشي في الشوارع. وفي الأخير الكاميرا ترتفع عشان تبان الموجة كاملة.",
    ],
    open: open("basket"),
    images: [sheet("basket")],
    tip: "اكتب وش اللي ينكسر بالاسم، وفي أي ثانية. «المكان يتكسر» بروحها ما تكفي.",
    prompts: [kling("basket")],
  },
  {
    mark: "٣",
    title: "لقطة التجميد",
    videos: [clip("box", "نسخة الريل · MAGI-2.5"), { ...clip("box-kling", "نسخة ثانية · Kling 4.5"), poster: at("box-kling-poster.webp") }],
    body: [
      "لحظة الضربة تتحول الصورة لرسمات حبر واقفة: أسود على أبيض، ثم أبيض على أسود، ثم أحمر وأسود.",
      "في البرومبت اسمها HELD impact drawings. ثلاث رسمات في نص ثانية تقريبًا بدون أي صوت، وبعدها ترجع السرعة كاملة.",
      "نسخة الريل من MAGI-2.5، وهذا ياخذ الصور وحدة وحدة بالترتيب. والنسخة الثانية من Kling 4.5 بالشيت المرقّم، ولها برومبت ثاني.",
    ],
    open: open("box", "ينفتح لك بصوره والبرومبت على نسخة Kling 4.5. ولّده مثل ما هو، أو حط صورتك مكان البطل. تبي نسخة الريل؟ غيّر المولّد إلى MAGI-2.5، ورجّع برومبته من «البرومبتات السابقة»."),
    images: [
      ...ready.box.elements.map((e, i) => ({ src: at(`box/${e.id}-s.webp`), alt: `${AR(i + 1)} · ${e.name}`, save: e.picture })),
      sheet("box"),
    ],
    tip: "خل رسمات الحبر لقطة بروحها ولها ثوانيها. إذا دمجتها مع الحركة تضيع.",
    prompts: [
      {
        label: "برومبت نسخة الريل",
        tool: "MAGI-2.5",
        settings: "١٦ ث · 1080p · 16:9",
        note: "ارفع الصور الخمس بالترتيب: image_1 هي الأولى، و image_5 هي الأخيرة.",
        text: ready.box.magi,
        use: null,
      },
      kling("box", "برومبت النسخة الثانية"),
    ],
  },
  {
    mark: "٢",
    title: "القطع المتأخر",
    videos: [clip("cut", "القطع المتأخر")],
    body: [
      "الضربة تمر بسرعة، ونتيجتها ما تبان إلا بعد ثواني. الانتظار هو اللي يشد.",
      "في البرومبت اللقطة ٥ رسمة حبر وحدة وخط رفيع، وبعدها يوقف الصوت. اللقطات ٦ و٧ و٨ شبه واقفة. دخول السيف في الغمد هو الإشارة، وبعده ينفصل كل شي مرة وحدة.",
    ],
    open: open("cut"),
    images: [sheet("cut")],
    tip: "لا تقصّر الصمت. هو نص اللقطة.",
    prompts: [kling("cut")],
  },
  {
    mark: "٢",
    title: "مكرر: الكاميرا تتحرك لهدف",
    videos: [clip("hand", "الكاميرا تتحرك لهدف")],
    body: [
      "الكاميرا لها وجهة: تلحق الشي لين يوصل، وأنت توصل معاه.",
      "في البرومبت اللقطة ٥ سلو موشن بدون أي قطع، وعلى ثلاث مراحل: الكاميرا تلف ربع لفة حول اللاعب، ثم تطير ورا الكورة، ثم توصل معاها. وكل مرحلة لها ثوانيها.",
    ],
    open: open("hand"),
    images: [sheet("hand")],
    tip: "اكتب للكاميرا من وين تبدأ، وعلى وش تركز، ووين توصل، وفي أي ثانية.",
    prompts: [kling("hand")],
  },
  {
    mark: "١",
    title: "البطء ثم السرعة",
    videos: [clip("giant", "البطء ثم السرعة")],
    body: [
      "أقوى لحظة تمشي ببطء شديد، وفجأة يرجع كل شي بسرعته الكاملة. الفرق بينهم هو اللي يعطي القوة.",
      "الترتيب في البرومبت: سكون على العين، ثم سلو موشن قرابة ٤ ثواني بدون قطع، ثم رسمات الحبر، ثم السرعة كاملة. والصوت يسكت وقت البطء ويرجع مع السرعة.",
    ],
    open: open("giant"),
    images: [sheet("giant")],
    tip: "سلو موشن وحدة بس في الفيديو كله، وخلها من ٣ إلى ٤ ثواني.",
    prompts: [kling("giant")],
  },
  {
    mark: "⚔️",
    title: "القتال اللي في آخر الريل",
    videos: [clip("fight", "القتال الكامل")],
    body: [
      "هنا تجتمع أغلب اللقطات في فيديو واحد: ٣٠ ثانية و٣٩ لقطة.",
      "الشيت فيه مربع زيادة: ٩ صور رمادية من تخطيط ثلاثي الأبعاد. المولّد ياخذ منها زاوية الكاميرا ومكان كل واحد بس، والشكل من باقي المربعات.",
      "وفي أقوى ضربة كاميرا وحدة بطيئة تمشي مع القوة: من الرجل، إلى الخصر، إلى الذراع، إلى القبضة. وبعدها ثلاث رسمات حبر.",
    ],
    open: open("fight"),
    images: [sheet("fight")],
    prompts: [kling("fight")],
  },
  {
    mark: "✨",
    title: "البداية: شخص حقيقي يصير أنمي",
    videos: [clip("hook" as Id, "الشخص أنمي والمكان حقيقي")],
    body: [
      "أول الريل فيديو حقيقي، والشخص بس يتحول أنمي. المكان يبقى مثل ما انصور.",
      "سويناه بتعديل الفيديو في Happy Wan: المقطع الأصلي، وصورة وحدة نموذج لستايل الرسم.",
      "والرجل اللي تدوس الشاشة قصيناها من أول لقطة كرة اليد، وحطيناها فوق المقطع في المونتاج.",
    ],
    images: [{ src: at("hook-style.webp"), alt: "Image 1: نموذج ستايل الرسم", save: at("hook-style.webp") }],
    prompts: [
      {
        label: "الشخص أنمي والمكان حقيقي",
        tool: "Happy Wan",
        settings: "تعديل فيديو · ٣ ث · 1080p",
        refs: [
          { tag: "Video 1", name: "مقطعك" },
          { tag: "Image 1", name: "نموذج ستايل الرسم", src: at("hook-style.webp") },
        ],
        note: "غيّر وصفين على مقطعك: المكان في أول فقرة، والشخص (الشعر واللحية واللبس) في الفقرة الثالثة.",
        text: `Edit Video 1: turn ONLY the man into a hand-drawn 2D anime character. Everything else in Video 1 stays exactly as it was filmed, real live-action footage: the room, the blue wall hanging with its white calligraphy, the cream sofa, the silver laptop in front of him, the light, the locked-off camera and the framing.

THE MAN: redraw him completely, from his hair to his fingertips, as a modern TV sports-anime character: bold clean black line art, flat two-tone cel shading with hard-edged shadow shapes, big sharp expressive brown anime eyes with white highlights, strong eyebrows, a simple straight nose, hair drawn as short black curly clumps with a few highlight shapes. Nothing photographic is left on him: no real skin, no pores, no real cloth texture. Image 1 is ONLY a sample of the drawing style (its line weight and its cel shading): take no person, place, clothes, colours or light from it.

He is still clearly the same man: short curly black hair with short sides, trimmed black beard and moustache, the same face shape and skin tone, the same dark navy hoodie with its hood, its two drawstrings and the same small white lettering on the chest.

MOTION: exactly Video 1, frame by frame: the same pose, the same size and the same place in the picture, the same head, hand and finger movements at the same moments, the same blinks; from second 0.5 to the end his mouth is closed and calm. He is anime from the very first frame to the very last frame, with one steady clean drawing all the way: no flicker, no change back to real.

One continuous shot. No cut, no zoom, no camera move, no new person or object, no added text, no glow, no effects. Correct hands with five fingers.`,
        use: { generatorId: HAPPY_WAN_EDIT_ID, settings: { task: "edit", resolution: "1080p" }, refStyle: "references" },
      },
    ],
  },
];

export const ANIME_TOP5: CreativeMethod = {
  slug: "anime-top5",
  kicker: "ملف التعليم",
  title: "٥ لقطات لا يخلو منها أي أنمي",
  summary: "كل لقطة في الريل بالفيديو والشيت والبرومبت مثل ما كتبناه حرفيًا. انسخ البرومبت، أو افتح المشروع جاهز وحط صورتك مكان البطل.",
  cover: at("cover.webp"),
  film: { src: at("film.mp4"), poster: at("film-poster.webp") },
  facts: [
    { k: "وين انصنعت", v: "ستوديو الأنمي" },
    { k: "المولّد", v: "Kling 4.5" },
    { k: "لقطة التجميد", v: "MAGI-2.5" },
    { k: "تحويل الشخص أنمي", v: "Happy Wan" },
    { k: "المرجع", v: "شيت واحد مرقّم لكل لقطة" },
    { k: "المدة", v: "من ٨ إلى ٣٠ ثانية" },
  ],
  steps: [
    {
      mark: "📂",
      title: "كيف تستخدم الملف",
      body: [
        "أسهل طريقة: اضغط «افتح المشروع جاهز» تحت اللقطة. ينفتح لك في ستوديو الأنمي بكل صوره والبرومبت.",
        "بعدها تختار: ولّده مثل ما هو، أو حط صورتك ونرسمك مكان البطل بنفس لبسه، والبرومبت يتعدل بروحه.",
        "تبي تسويها بروحك؟ نزّل الشيت وحطه الإطار الأول في Kling 4.5، والصق البرومبت، واختر نفس المدة.",
        "الشيت صورة وحدة فيها الشخصيات والمكان والأغراض، وكل مربع عليه رقم. لما يقول البرومبت PANEL 1 يقصد المربع رقم\u00a0١.",
      ],
      tip: "أول ربع ثانية من الفيديو يطلع فيها الشيت نفسه. قصها في المونتاج.",
    },
    ...SHOTS,
  ],
  fixes: [
    { problem: "أول الفيديو يطلع فيه الشيت", fix: "هذا طبيعي. البرومبت يطلب من المولّد يثبّت الشيت ربع ثانية ثم يقطع للفيلم. قص البداية في المونتاج." },
    { problem: "الوجه طلع مختلف عن الشيت", fix: "تأكد إن الشيت هو الإطار الأول، وإن رقم الشخصية في البرومبت نفس رقم مربعها." },
    { problem: "الضربة ما لها قوة", fix: "زيد السكون قبلها، وخل المكان يتأثر بعدها." },
    { problem: "السلو موشن طلع في أكثر من لقطة", fix: "اكتب رقم اللقطة الوحيدة اللي فيها سلو موشن، واكتب إن باقي اللقطات full speed." },
    { problem: "رسمات الحبر ما طلعت", fix: "خلها لقطة بروحها ولها ثوانيها، ولا تدمجها مع لقطة الحركة." },
  ],
  faq: [
    { q: "أقدر أحط صورتي مكان البطل؟", a: "إي. افتح المشروع جاهز، واضغط «📷 حط صورتك مكانه»، ثم «🎨 ارسمني مكانه». نرسمك بستايل اللقطة وبلبس البطل، والشيت والبرومبت يتعدلون بروحهم." },
    { q: "فتح المشروع بفلوس؟", a: "لا، فتحه مجاني. الرسم والتوليد بس من رصيدك." },
    { q: "أقدر أغيّر المكان والشخصيات كلها؟", a: "إي. خل ترتيب اللقطات وثوانيها مثل ما هي، وغيّر الباقي. القوة في الترتيب." },
    { q: "وين ألقى المولّدات؟", a: "Kling 4.5 و MAGI-2.5 في ستوديو الأنمي وفي الاستوديو الإبداعي، وتعديل الفيديو Happy Wan في الاستوديو الإبداعي." },
  ],
  cta: { title: "جاهز تسوي لقطتك؟", text: "ارسم شخصياتك ومكانك في ستوديو الأنمي، والشيت المرقّم يتركب لك بروحه.", href: "/jawad-ai/anime", label: "🎌 ستوديو الأنمي" },
};
