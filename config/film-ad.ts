// «📣 إعلان» — the film maker's ad path (the owner, 23 Nov 2026: «فرع خاص للإعلانات، نفس الموجود»; «ماحط لي ان ارفع صور
// مرجعية لبراندي»). Made like «🎓 درس لطلابك»: the ad is given written, as a YouTube link or as a video from the device
// (a reference ad «ونقلده»: سجاد understands its style, rhythm and camera and carries them onto the person's brand), the
// brand's pictures are given from the start (the logo, the product, the colours), سجاد confirms his understanding, the
// screenwriter writes the ad straight away (one approval), and the person's request (length, generator, how many people)
// goes as it is. The brand's pictures reach سجاد, the screenwriter, the sheet maker (put on the sheet map by themselves:
// the logo and the product as they are, so the real product goes to every generation as a reference) and the director;
// a reference ad's frames and سجاد's reading of them reach the director, so the ad's shots follow it. Edit freely.

/** An ad's length (seconds). */
export const AD_SECONDS = { min: 5, best: 30, max: 120 } as const;

// «استوديو الإعلانات» (the owner, 14 Dec 2026: «خذ من صانعة الإعلانات في هقزفيلد كل شي وضيفه في صانع الإعلانات»): the
// kinds of ad a marketing studio makes (UGC, review, unboxing, tutorial, try-on, hyper motion, TV spot, micro drama,
// a talking product, inside the product, a jingle, motion from the logo, free), the hook styles, the ad's goal and the
// product's camera moves — written in our own words. سجاد reads the kind from the person's words (or keeps the one he
// picked), and its rules reach the screenwriter (the plan), the sheet maker (who is in it) and the director (the camera).

/** What kind of ad it is: its shape for the screenwriter and the director, and who is in it for the sheet maker. */
export const AD_FORMATS = [
  { id: "auto", icon: "🤖", ar: "سجاد يختار", hint: "يختار النوع الأنسب من فكرتك وصورك", cast: "", rules: "" },
  {
    id: "hypermotion", icon: "🌀", ar: "هايبر موشن", hint: "المنتج هو البطل: ماكرو، سرعة متغيرة، ودخول جوا المنتج — بدون ناس ولا كلام",
    cast: "بدون شخصيات: المنتج وحده (وأي سوائل أو جزيئات أو أجزاء منه).",
    rules: "إعلان منتج سينمائي بتصوير حاسوبي (CGI) فائق الواقعية: المنتج بطل كل لقطة، لقطات ماكرو قريبة جدًا لخاماته وتفاصيله، تسارع وتباطؤ في نفس اللقطة (speed ramp)، حركات كاميرا مستحيلة (الدخول جوا المنتج، الطيران حوله، المرور خلال أجزائه)، سوائل وجزيئات وضوء تتحرك حوله، إيقاع سريع على ضربات الموسيقى. بدون ناس وبدون كلام ولا تعليق صوتي إلا إذا طلبه. النهاية لقطة بطل نظيفة للمنتج كامل.",
  },
  {
    id: "ugc", icon: "🤳", ar: "يوجي سي (شخص يكلّم الكاميرا)", hint: "شخص عادي يصوّر نفسه بالجوال ويكلّمك عن المنتج",
    cast: "شخصية واحدة (المقدّم): شكل عادي طبيعي كأنه زبون، ولبسه يومي.",
    rules: "شكل فيديو جوال حقيقي (UGC): شخص يمسك الجوال أو يحطه قدامه ويكلّم الكاميرا مباشرة في مكان عادي (بيت، سيارة، مطبخ)، إضاءة طبيعية، كاميرا يدوية فيها اهتزاز خفيف، قطعات سريعة. أول ثانيتين: جملة الهوك وهو ينظر للكاميرا. بعدها يوري المنتج بيده ويستخدمه، وينهي بالدعوة. الكلام عفوي قصير بلغة الإعلان. هو ممثل يقدّم المنتج: لا تخليه يدّعي إنه زبون حقيقي ولا يذكر أرقام أو نتائج ما قالها صاحب البراند.",
  },
  {
    id: "review", icon: "⭐", ar: "مراجعة منتج", hint: "تجربة صادقة: المشكلة، يجرّب المنتج، النتيجة",
    cast: "شخصية واحدة (المجرّب).",
    rules: "مراجعة منتج: شخص يوري المشكلة اللي عنده، يفتح المنتج ويجرّبه قدام الكاميرا، ويوري النتيجة بعينه (مو بأرقام). لقطات قريبة لليد والمنتج وقت الاستخدام، ولقطة وجه لردة الفعل. لا شهادات مزيفة ولا تقييمات بنجوم ولا أرقام ما قالها صاحب البراند.",
  },
  {
    id: "unboxing", icon: "📦", ar: "فتح الصندوق", hint: "اليد تفتح العلبة، تكشف المنتج، وأول استخدام",
    cast: "يدين فقط (بدون وجه) إلا إذا طلب شخصًا.",
    rules: "فتح صندوق: لقطات قريبة من فوق أو بزاوية ٣/٤ ليدين تفتح العلبة بتشويق، تطلّع المنتج وتلفّه قدام الكاميرا، تفاصيل الخامة والقطع، ثم أول استخدام. أصوات الكرتون والورق والنقرات واضحة (ASMR). إيقاع هادي يتسارع عند الكشف.",
  },
  {
    id: "tutorial", icon: "🧭", ar: "شرح الاستخدام", hint: "خطوة ١، ٢، ٣: كيف تركّبه أو تستخدمه",
    cast: "يدين أو شخص واحد يشرح.",
    rules: "شرح خطوات: كل خطوة لقطة واضحة قريبة لليد والمنتج بالترتيب (ركّب، شغّل، استخدم، النتيجة)، كاميرا ثابتة أو من فوق، بدون زحمة. عدد الخطوات ٣ إلى ٥. أرقام الخطوات تنضاف في المونتاج، مو داخل التوليد.",
  },
  {
    id: "beforeafter", icon: "🔄", ar: "قبل وبعد", hint: "الحال قبل المنتج، وبعده",
    cast: "حسب الفكرة (أحيانًا بدون ناس).",
    rules: "قبل وبعد: نفس المكان ونفس الزاوية مرتين — قبل (المشكلة واضحة، ألوان باهتة باردة) ثم بعد (نفس الشي محلول، ألوان صافية دافية)، والانتقال بينهم قطع على ضربة أو مسحة. النتيجة تنعرض بالصورة مو بادعاء، ولا تبالغ بنتيجة ما قالها صاحب البراند.",
  },
  {
    id: "problem", icon: "😣", ar: "مشكلة وحل", hint: "مشكلة يعرفها الكل، والمنتج هو الحل",
    cast: "شخصية واحدة غالبًا.",
    rules: "مشكلة وحل: أول ٣ ثواني المشكلة بشكل مبالغ فيه شوي ويضحك أو يزعّج (يعرفها الجمهور على طول)، ثم دخول المنتج كلحظة تحوّل، ثم الحياة بعده أسهل، ونهاية بالمنتج والدعوة.",
  },
  {
    id: "versus", icon: "⚔️", ar: "مقارنة", hint: "الطريقة القديمة ضد المنتج",
    cast: "حسب الفكرة.",
    rules: "مقارنة: شاشة مقسومة أو قطعات متبادلة بين الطريقة القديمة (متعبة، مكلفة، فوضوية) والمنتج (سهل ونظيف) في نفس الموقف. لا تذكر اسم منافس ولا تظهر شعاره، والمقارنة بالصورة لا بادعاءات أو أرقام ما قالها صاحب البراند.",
  },
  {
    id: "tryon", icon: "👕", ar: "تجربة لبس", hint: "للملابس والإكسسوارات: يلبسها ويتحرك فيها",
    cast: "شخصية واحدة تلبس المنتج.",
    rules: "تجربة لبس: الشخص يلبس المنتج قدام المراية أو الكاميرا، يلف ويتحرك فيه، لقطات قريبة للقماش والتفاصيل والقصّة، ولقطة كاملة للإطلالة. المنتج بنفس لونه وقصّته بالضبط.",
  },
  {
    id: "tvspot", icon: "📺", ar: "إعلان تلفزيوني", hint: "قصة سينمائية قصيرة بشخصيات وتحوّل ونهاية بالبراند",
    cast: "شخصية أو شخصيتين حسب القصة.",
    rules: "إعلان تلفزيوني سينمائي: قصة قصيرة كاملة (بداية، تحوّل، ذروة، نهاية) بشخصيات وإضاءة وكاميرا أفلام، المنتج يدخل في لحظة التحوّل بشكل طبيعي، والنهاية لقطة البراند. صوت ومؤثرات وموسيقى سينمائية.",
  },
  {
    id: "drama", icon: "🎭", ar: "دراما قصيرة", hint: "شخصية، مشكلة، والمنتج يقلب الموقف (ميكرو دراما)",
    cast: "٢ إلى ٣ شخصيات بالكثير.",
    rules: "ميكرو دراما: موقف درامي أو كوميدي سريع (خلاف، مفاجأة، إحراج) يمسك المشاهد من أول ثانية، والمنتج هو اللي يقلب الموقف في النقطة الحاسمة، ونهاية فيها ضحكة أو راحة. حوار قصير واضح بلغة الإعلان. الشكل (واقعي، كرتون، صلصال، دمى، كروشيه، ورق…) يجي من ستايل صانع الأفلام.",
  },
  {
    id: "talking", icon: "🗣️", ar: "المنتج يتكلم", hint: "المنتج يصير شخصية حية ويكلّمك",
    cast: "المنتج نفسه شخصية: شيته يحافظ على شكله الحقيقي بالضبط ويضيف عيون وفم وتعابير فقط.",
    rules: "منتج يتكلم: المنتج يصحى ويصير شخصية (عيون وفم وتعابير بدون ما يتغير شكله أو ألوانه أو كتابته)، يكلّم المشاهد عن نفسه وعن مشكلة يحلها، بحركة كرتونية لطيفة. صوته واضح ومميز بلغة الإعلان.",
  },
  {
    id: "inside", icon: "🔬", ar: "رحلة من الداخل", hint: "الكاميرا تدخل جوا المنتج أو الجسم وتوري كيف يشتغل",
    cast: "بدون شخصيات غالبًا (أجزاء المنتج وما يمر فيه).",
    rules: "رحلة من الداخل: الكاميرا تصغر وتدخل جوا المنتج (أو المكان اللي يشتغل فيه) وتمشي مع اللي يمر فيه مرحلة مرحلة — كل مرحلة لقطة ماكرو فيها حدث واضح يبين وش تسوي — ثم تطلع وتكشف المنتج كامل. علمي ومشوّق، بدون ادعاءات صحية أو أرقام ما قالها صاحب البراند.",
  },
  {
    id: "singing", icon: "🎵", ar: "إعلان مغنّى", hint: "جنقل قصير يعلق في الراس",
    cast: "حسب الفكرة (مغنّي، شخصيات، أو المنتج نفسه).",
    rules: "إعلان مغنّى (جنقل): كلمات قصيرة بقافية سهلة بلغة الإعلان تتكرر فيها جملة البراند، والصورة تتحرك على الإيقاع (قطعات على الضربات). المغني أو الشخصيات يغنون بتزامن شفاه واضح.",
  },
  {
    id: "motion", icon: "✨", ar: "موشن من الشعار", hint: "بدون منتج ملموس: الشعار والألوان والأشكال تتحرك",
    cast: "بدون شخصيات: الشعار وألوان البراند وأشكال بسيطة.",
    rules: "موشن جرافيك بدون منتج ملموس: الشعار وألوان البراند وأشكال وخطوط تتحرك وتتحول بسلاسة (لا كتابة يولّدها المولّد؛ الكلام والأرقام تنضاف في المونتاج)، إيقاع على الموسيقى، ونهاية بالشعار ثابت.",
  },
  {
    id: "free", icon: "🃏", ar: "حر", hint: "أنت توصف الفكرة، والمخرج يخرجها كما يشوف",
    cast: "حسب الفكرة.",
    rules: "حر: نفّذ وصف صاحب البراند كما هو، والمخرج يختار الأنسب للكاميرا والإيقاع.",
  },
] as const;
export type AdFormat = (typeof AD_FORMATS)[number]["id"];
export const adFormat = (v: unknown) => AD_FORMATS.find((f) => f.id === v) ?? null;

/** How the ad opens (its first 1–3 seconds). Social proof and numbers only when the person gave them. */
export const AD_HOOKS = [
  { id: "question", ar: "سؤال", how: "سؤال مباشر يمس المشاهد" },
  { id: "problem", ar: "مشكلة", how: "المشكلة واضحة من أول لقطة" },
  { id: "visual", ar: "صورة تشد", how: "لقطة غريبة أو جميلة توقف الإصبع" },
  { id: "demo", ar: "عرض مباشر", how: "المنتج يشتغل قدامك من أول ثانية" },
  { id: "curiosity", ar: "فضول", how: "شي ناقص يخلي المشاهد يكمل" },
  { id: "offer", ar: "عرض", how: "العرض أو السعر أول شي (إذا قاله صاحب البراند)" },
  { id: "proof", ar: "ثقة", how: "رقم أو شهادة أو عدد زبائن (إذا قالها صاحب البراند فقط)" },
] as const;
export type AdHook = (typeof AD_HOOKS)[number]["id"];
export const adHook = (v: unknown) => AD_HOOKS.find((h) => h.id === v) ?? null;

/** What the ad is for. */
export const AD_OBJECTIVES = [
  { id: "sales", ar: "مبيعات" },
  { id: "leads", ar: "تواصل ورسائل" },
  { id: "traffic", ar: "زيارة المتجر أو الموقع" },
  { id: "awareness", ar: "تعريف بالبراند" },
  { id: "engagement", ar: "تفاعل" },
] as const;
export type AdObjective = (typeof AD_OBJECTIVES)[number]["id"];
export const adObjective = (v: unknown) => AD_OBJECTIVES.find((o) => o.id === v) ?? null;

/**
 * The product's camera moves (a marketing studio's motion presets, in our words): each one an Arabic name for the person
 * and the move as the director writes it into the generation (English, like the rest of the prompt).
 */
export const AD_MOTIONS = [
  { id: "liquid-wrap", ar: "سائل يلف المنتج", en: "a ribbon of liquid wraps around the product in a spiral and splashes off, slow motion" },
  { id: "splash-crown", ar: "تاج ماء", en: "the product drops or lands and a crown of crystal-clear water splashes up around it, frozen at its peak" },
  { id: "macro-glide", ar: "انزلاق ماكرو", en: "an extreme macro lens glides slowly across the product's surface, textures and details in razor focus" },
  { id: "light-sweep", ar: "مسحة ضوء", en: "a bright light streak sweeps across the product in the dark, revealing its shape and edges" },
  { id: "product-spin", ar: "لفّة المنتج", en: "the product spins once on a turntable, then stops facing the lens" },
  { id: "half-turn", ar: "نص لفّة", en: "the camera arcs half a turn around the product at its height" },
  { id: "crane-reveal", ar: "كشف من فوق", en: "the camera cranes down from above and settles on the product in a hero frame" },
  { id: "push-in", ar: "اقتراب", en: "a slow steady push-in towards the product's key detail" },
  { id: "pull-back", ar: "ابتعاد يكشف", en: "starting close on a detail, the camera pulls back to reveal the whole product in its place" },
  { id: "topdown-dive", ar: "غطسة من فوق", en: "a top-down view that dives straight down towards the product" },
  { id: "fly-through", ar: "دخول جوا المنتج", en: "the camera shrinks and flies inside the product, travelling through its parts, then exits to a full view" },
  { id: "speed-ramp", ar: "سرعة متغيرة", en: "speed ramps inside one move: fast, then slow motion at the key moment, then fast again" },
  { id: "impact", ar: "ضربة نزول", en: "the product drops into frame and lands with a punchy impact, dust or droplets bursting out" },
  { id: "floating-roll", ar: "طفو ولفّ", en: "the product floats weightless and rolls slowly in the air" },
  { id: "whip-pan", ar: "تحويلة سريعة", en: "a fast whip-pan transition into the next view of the product" },
  { id: "texture-track", ar: "تتبع الخامة", en: "the camera tracks along the product's material close up, following its lines" },
  { id: "label-trace", ar: "مرور على الكتابة", en: "the camera traces slowly along the product's label and printed details, keeping them sharp and exact" },
  { id: "sunrise-pass", ar: "من الظلمة للنور", en: "the scene passes from darkness into warm light that slowly reveals the product" },
  { id: "shadow-play", ar: "لعب الظل", en: "moving shadows (leaves, blinds) slide across the product in soft light" },
] as const;
export type AdMotion = (typeof AD_MOTIONS)[number]["id"];
export const adMotion = (v: unknown) => AD_MOTIONS.find((m) => m.id === v) ?? null;

/**
 * «🔁 نسخة من إعلانك» (a marketing studio's «ad multiplier» / «hook multiplier»): a new project copied from the ad up to
 * its approved screenplay, where the screenwriter changes ONE thing and keeps everything else (the shots, their order,
 * the rhythm, the product and the logo, the length). `note`: what the person must say (a language, an offer, a market).
 */
export const AD_VARIANTS = [
  { id: "hook", icon: "🪝", ar: "هوك جديد", how: "غيّر أول ١–٣ ثواني بس: هوك بأسلوب ثاني يشد أكثر", note: false },
  { id: "cta", icon: "👉", ar: "دعوة ثانية", how: "غيّر الدعوة في النهاية بس", note: false },
  { id: "cast", icon: "🧑", ar: "شخصية ثانية", how: "نفس الدور ونفس الكلام بشخصية شكلها مختلف (عمر أو شكل أو لبس ثاني)", note: false },
  { id: "place", icon: "🏠", ar: "مكان ثاني", how: "نفس اللقطات والحركة في مكان ثاني يناسب المنتج", note: false },
  { id: "language", icon: "🌐", ar: "لغة أو لهجة ثانية", how: "نفس الإعلان بالضبط، وكل الكلام المنطوق باللغة أو اللهجة المكتوبة تحت", note: true },
  { id: "audience", icon: "👥", ar: "جمهور أو سوق ثاني", how: "نفس المنتج والرسالة لجمهور ثاني: الشخصيات والمكان والكلام يناسبونه", note: true },
  { id: "offer", icon: "💰", ar: "عرض ثاني", how: "نفس الإعلان بالعرض أو السعر المكتوب تحت بالضبط", note: true },
  { id: "format", icon: "🎬", ar: "نوع إعلان ثاني", how: "نفس المنتج والرسالة بنوع إعلان ثاني (المكتوب تحت أو الأنسب)", note: false },
  { id: "free", icon: "✍️", ar: "تغيير حر", how: "غيّر اللي مكتوب تحت بس", note: true },
] as const;
export type AdVariant = (typeof AD_VARIANTS)[number]["id"];
export const adVariant = (v: unknown) => AD_VARIANTS.find((x) => x.id === v) ?? null;

/** The screenwriter's order in the copy (sent as a new direction on the approved screenplay). */
export function adVariantOrder(change: NonNullable<ReturnType<typeof adVariant>>, note: string, from: string): string {
  return [
    `🔁 نسخة جديدة من الإعلان المعتمد «${from}» — ${change.ar}.`,
    `المطلوب: ${change.how}.${note ? ` (${note})` : ""}`,
    "خل كل شي ثاني نفس السيناريو المعتمد بالضبط: اللقطات وترتيبها، الإيقاع، المنتج والشعار، المدة، الستايل. سلّم السيناريو المعدّل للاعتماد، وبعد «اعتمد» سلّم التسليم من جديد.",
  ].join("\n");
}

/**
 * «🔮 توقّع أداء الإعلان» (a marketing studio's «virality predictor»): Claude reads the ad's screenplay and plan and
 * scores what makes an ad work on social media — never a promise of results.
 */
export const AD_PREDICT_PARTS = [
  { id: "hook", ar: "الهوك (أول ٣ ثواني)" },
  { id: "product", ar: "وضوح المنتج" },
  { id: "message", ar: "وضوح الرسالة" },
  { id: "rhythm", ar: "الإيقاع والطول" },
  { id: "cta", ar: "الدعوة في النهاية" },
  { id: "platform", ar: "مناسب للمنصة (عمودي، بدون صوت)" },
] as const;

export const AD_PREDICT_RULES = `أنت خبير إعلانات سوشال ميديا (تيك توك، سناب، انستقرام، ريلز). اقرأ سيناريو الإعلان وخطته وقيّمه بأمانة قبل ما يتولّد:
- score من 0 إلى 100: فرصة الإعلان يوقف الإصبع ويوصل رسالته ويدفع للفعل. لا تجامل: إعلان عادي = 50–65.
- parts: لكل جزء (${AD_PREDICT_PARTS.map((p) => `${p.id}: ${p.ar}`).join("، ")}) score من 0 إلى 10 وسطر واحد ليش.
- risks: مخاطر حقيقية بس — ادعاءات صحية أو أرقام ما تنثبت، مقارنة بمنافس باسمه، كتابة على الشاشة يخربها المولّد، منتج ما يبين، بداية بطيئة، مخالفات للمنصات. فاضية إذا ما فيه.
- fixes: ٣ إلى ٥ تعديلات محددة على السيناريو نفسه (وش يتغير بالضبط وفين)، الأهم أول.
- verdict: سطر واحد بالعربي البسيط.
هذا توقّع مو ضمان: لا تعد بأرقام مشاهدات أو مبيعات.`;

/**
 * «🖼️ صور إعلانية» (a marketing studio's static ads and image recipes): still ads drawn by GPT Image with the brand's
 * own pictures as references (the product exactly as it is). Each kind's scene is written for the painter in English;
 * `text` says which of the plan's words it may carry (headline, price, call, points) when the person wants text on it.
 */
export const AD_IMAGE_TYPES = [
  { id: "hero", icon: "🌟", ar: "صورة البطل", text: ["headline", "price"], scene: "a premium hero shot of the product alone on a seamless gradient in the brand's colours, dramatic key light with crisp rim light, a soft reflection under it, three-quarter view, luxury commercial look" },
  { id: "lifestyle", icon: "🏡", ar: "في مكانه", text: ["headline"], scene: "the product in the real place it is used, beautifully styled, warm natural daylight, shallow depth of field, the product sharp and clearly the hero" },
  { id: "inhand", icon: "✋", ar: "في اليد", text: ["headline"], scene: "a close view of a hand holding or using the product naturally, clean background, soft light, the product's details sharp" },
  { id: "splash", icon: "💦", ar: "رشّة ماء", text: ["headline"], scene: "a crown of crystal-clear water splashing around the product, frozen in mid-air, backlit droplets glowing, on a gradient in the brand's colours" },
  { id: "beforeafter", icon: "🔄", ar: "قبل وبعد", text: ["headline", "before-after"], scene: "a split image: on one side the problem before the product (dull, cold, messy), on the other the same scene solved with the product (bright, clean, warm), one clear dividing line" },
  { id: "howitworks", icon: "🧭", ar: "كيف يشتغل", text: ["headline", "steps"], scene: "three clean panels in a row showing how the product is used step by step, each panel a simple clear action with the product, numbered 1, 2, 3 in round badges" },
  { id: "features", icon: "📋", ar: "بطاقة المزايا", text: ["headline", "points"], scene: "the product at the centre on a clean light background with up to four callout cards around it, each linked to the part it describes by a thin line, simple line icons" },
  { id: "specs", icon: "📐", ar: "المواصفات", text: ["headline", "points"], scene: "a clean technical spec layout: the product on one side, a neat list of its facts on the other, thin dividers, modern infographic style" },
  { id: "mythfact", icon: "❓", ar: "خرافة وحقيقة", text: ["myth-fact"], scene: "two stacked panels: the top one marked as a common myth with a cross icon, the bottom one marked as the fact with a check icon and the product beside it" },
  { id: "threereasons", icon: "3️⃣", ar: "ثلاث أسباب", text: ["headline", "points"], scene: "the product with three numbered reasons beside it, each reason a short line with a simple icon, bold and easy to read" },
  { id: "offer", icon: "💰", ar: "إعلان العرض", text: ["headline", "price", "cta"], scene: "a bold retail offer poster: the product large, the price huge and clear, a strong colour block in the brand's colours, a call-to-action banner" },
  { id: "compare", icon: "⚔️", ar: "مقارنة", text: ["headline", "compare"], scene: "a side-by-side comparison of the old way (left, with red crosses) and the product (right, with check marks), clean cards, no rival brand names or logos" },
  { id: "unboxing", icon: "📦", ar: "فتح الصندوق", text: ["headline"], scene: "an opened plain box seen from above with the product lifted out of it, protective paper around, warm daylight, the excitement of a first unboxing" },
  { id: "flatlay", icon: "🗂️", ar: "فلات لاي", text: [], scene: "a neat top-down flat lay: the product and the things it is used with arranged with even spacing on a clean surface in the brand's colours" },
  { id: "minimal", icon: "⚪", ar: "مينيمال", text: [], scene: "the product alone on a pure white background with a soft natural shadow, centred, marketplace-ready catalogue photo" },
  { id: "ugcphoto", icon: "🤳", ar: "صورة زبون", text: ["headline"], scene: "a casual smartphone photo look: the product at home in everyday use, natural light, slightly imperfect framing, real and relatable" },
] as const;
export type AdImageType = (typeof AD_IMAGE_TYPES)[number]["id"];
export const adImageType = (v: unknown) => AD_IMAGE_TYPES.find((t) => t.id === v) ?? null;

/** The sizes a still ad is drawn in (GPT Image takes these sizes as they are). */
export const AD_IMAGE_RATIOS = [
  { id: "4:5", ar: "٤:٥ انستقرام", size: "1088x1360" },
  { id: "1:1", ar: "١:١ مربع", size: "1280x1280" },
  { id: "9:16", ar: "٩:١٦ ستوري وحالة", size: "1152x2048" },
  { id: "16:9", ar: "١٦:٩ عرضي", size: "2048x1152" },
] as const;
export type AdImageRatio = (typeof AD_IMAGE_RATIOS)[number]["id"];
export const adImageRatio = (v: unknown) => AD_IMAGE_RATIOS.find((r) => r.id === v) ?? null;
/** Still ads started at once. */
export const AD_IMAGES_AT_ONCE = 8;

/**
 * One still ad's prompt: its kind's scene, the brand's references (the product first, then the logo), its colours, and —
 * when the person wants text — only the plan's own words, in quotes, spelled exactly (never a price or claim not said).
 */
export function adImagePrompt(o: {
  type: NonNullable<ReturnType<typeof adImageType>>;
  ratio: NonNullable<ReturnType<typeof adImageRatio>>;
  plan: { product?: string; message?: string; hook?: string; offer?: string; cta?: string; points?: string[]; colors?: string[]; brand?: string };
  products: number;
  logo: boolean;
  text: boolean;
}): string {
  const { type, plan } = o;
  const headline = (plan.hook || plan.message || plan.product || "").split(/[.\n]/)[0].trim().slice(0, 60);
  const points = (plan.points ?? []).slice(0, 4).map((p) => p.slice(0, 40));
  const words: string[] = [];
  if (o.text) {
    const want = new Set<string>(type.text);
    if (want.has("headline") && headline) words.push(`a big bold headline: "${headline}"`);
    if (want.has("price") && plan.offer) words.push(`the price or offer exactly as written: "${plan.offer.slice(0, 60)}"`);
    if (want.has("cta") && plan.cta) words.push(`a call-to-action button: "${plan.cta.slice(0, 40)}"`);
    if ((want.has("points") || want.has("steps")) && points.length) words.push(`these short lines, one per ${want.has("steps") ? "step" : "card"}: ${points.map((p) => `"${p}"`).join(", ")}`);
    if (want.has("before-after")) words.push(`small labels "قبل" (before side) and "بعد" (after side)`);
    if (want.has("myth-fact")) words.push(`small labels "خرافة" (myth panel) and "حقيقة" (fact panel)${points[0] ? `, and under the fact: "${points[0]}"` : ""}`);
    if (want.has("compare") && points.length) words.push(`check-mark lines on the product side: ${points.slice(0, 3).map((p) => `"${p}"`).join(", ")}`);
  }
  const refs = [
    o.products ? `Reference image${o.products > 1 ? `s 1–${o.products}` : " 1"}: the exact product — keep its shape, colours, labels and every printed detail identical; do not redesign it.` : "",
    o.logo ? `The last reference image: the brand's logo — place it small and clean in a top corner, copied exactly (same shapes, letters and colours), never redrawn.` : "",
  ].filter(Boolean).join(" ");
  return [
    `Still advertising image for social media (${o.ratio.id}). ${type.scene}.`,
    refs,
    plan.colors?.length ? `Brand colours: ${plan.colors.join(", ")} — use them for backgrounds and accents.` : "Use the colours of the brand's product and logo for backgrounds and accents.",
    words.length
      ? `TEXT (Arabic, right-to-left, correctly joined letters, bold modern Arabic sans-serif, large and easy to read on a phone, Western digits as written): ${words.join("; ")}. Write each text exactly once, spelled exactly as given inside the quotes, and no other words anywhere.`
      : "NO TEXT anywhere in the image: no words, letters, numbers or labels (the text is added later in a design tool).",
    "Keep important elements away from the edges (safe margins for app buttons). Photorealistic, high-end commercial quality. No people's faces unless the scene needs them; no women. No watermark.",
  ].filter(Boolean).join("\n");
}

/** The ad's kind, opening, goal, language, offer, selling points and product moves as lines (the approved plan). */
export function adStudioLines(plan: { format?: string; hookStyle?: string; hook?: string; cta?: string; objective?: string; language?: string; offer?: string; points?: string[]; motions?: string[]; productUrl?: string; colors?: string[]; voice?: string }): string[] {
  const f = adFormat(plan.format);
  const h = adHook(plan.hookStyle);
  const o = adObjective(plan.objective);
  const moves = (plan.motions ?? []).map(adMotion).filter((m): m is NonNullable<typeof m> => !!m);
  return [
    f && f.id !== "auto" ? `- نوع الإعلان: ${f.icon} ${f.ar} — ${f.rules}` : "",
    f && f.cast ? `- مين في الإعلان: ${f.cast}` : "",
    h || plan.hook ? `- الهوك (أول ١–٣ ثواني)${h ? ` — ${h.ar}: ${h.how}` : ""}${plan.hook ? `: «${plan.hook}»` : ""}` : "",
    plan.cta ? `- الدعوة في النهاية: ${plan.cta}` : "",
    o ? `- هدف الإعلان: ${o.ar}` : "",
    plan.language ? `- لغة الكلام في الإعلان: ${plan.language}` : "",
    plan.offer ? `- العرض أو السعر (كما قاله صاحب البراند بالضبط): ${plan.offer}` : "",
    plan.points?.length ? `- نقاط البيع (تنعرض بالصورة):\n${plan.points.map((p) => `  • ${p}`).join("\n")}` : "",
    moves.length ? `- حركات المنتج المطلوبة:\n${moves.map((m) => `  • ${m.ar} (${m.en})`).join("\n")}` : "",
    plan.colors?.length ? `- ألوان البراند (من هويته): ${plan.colors.join("، ")}` : "",
    plan.voice ? `- نبرة البراند: ${plan.voice}` : "",
    plan.productUrl ? `- صفحة المنتج: ${plan.productUrl}` : "",
  ].filter(Boolean);
}

/** What a brand picture is (chosen by the person when it is uploaded). */
export const AD_BRAND_ROLES = [
  { id: "logo", icon: "🏷️", ar: "الشعار", max: 2 },
  { id: "product", icon: "📦", ar: "المنتج", max: 4 },
  { id: "colors", icon: "🎨", ar: "الألوان", max: 2 },
  { id: "other", icon: "🖼️", ar: "مرجع ثاني", max: 4 },
] as const;
export type AdBrandRole = (typeof AD_BRAND_ROLES)[number]["id"];
export const adBrandRole = (v: unknown) => AD_BRAND_ROLES.find((r) => r.id === v) ?? null;

/** A brand picture as the robots are told about it: its role, its name, and the mark that sends the picture itself. */
export interface AdBrandPicture {
  role: AdBrandRole;
  name: string;
  /** a film asset of the project ([[image:id]]), or null where the picture is sent another way (سجاد's gate) */
  assetId: string | null;
}

/** The brand's pictures as lines (each with its picture when it has an asset), grouped by role. */
export function adBrandLines(pictures: AdBrandPicture[]): string {
  if (!pictures.length) return "";
  const lines = AD_BRAND_ROLES.flatMap((r) =>
    pictures.filter((p) => p.role === r.id).map((p, i) => `- ${r.ar}${pictures.filter((x) => x.role === r.id).length > 1 ? ` ${i + 1}` : ""}${p.name ? ` («${p.name}»)` : ""}${p.assetId ? `: [[image:${p.assetId}]]` : ""}`),
  );
  return ["## صور البراند (رفعها صاحب الإعلان — مرجع ثابت، انقلها كما هي: الشعار بشكله وألوانه بالضبط، والمنتج بشكله وعبوته وكتابته بالضبط)", ...lines].join("\n");
}

/** What سجاد is told at the gate when the work is an ad (added to his turn, never to the cached system). */
export const AD_INTAKE_RULES = `## هذا إعلان (مسار «📣 إعلان»)
صاحب البراند يبي إعلان لمنتجه. أعطاك فكرته مكتوبة، أو إعلانًا مرجعيًا (رابط يوتيوب أو فيديو من جهازه) يبي ننقل أسلوبه على برانده، ومعه صور برانده (الشعار، المنتج، الألوان) إذا رفعها. مسار الإعلان دايمًا أقصر من الفيلم:
- لا تخترع شي من عندك: اسم البراند، المنتج، العرض، السعر، الشعار اللفظي، الجمهور — كلها من كلامه وصوره بس. اللي ما ذكره خلّه فاضي، ولا تكتب سعرًا أو عرضًا ما قاله.
- صور البراند: شفها وصف المنتج والشعار كما هم بالضبط (الشكل، العبوة، الألوان، الكتابة اللي عليها). هذي ثوابت ما تتغير.
- ad.brand: اسم البراند كما كتبه أو كما في الشعار. ad.product: المنتج كما في كلامه وصوره. ad.message: الرسالة أو الإحساس اللي يبيه من الإعلان (من كلامه). ad.audience: الجمهور إذا ذكره، وإلا فاضي. ad.ending: نهاية الإعلان اللي طلبها (الشعار، جملة، دعوة) إذا ذكرها، وإلا فاضي.
- ad.imitate: إذا أعطاك إعلانًا مرجعيًا: وصف دقيق لأسلوبه عشان المخرج يقلده على هذا البراند — اللقطات بالترتيب مع وقت كل وحدة تقريبًا، نوع كل لقطة (قريبة جدًا، متوسطة، من فوق…)، حركة الكاميرا (ثابتة، دوللي، بان، تتبّع، زوم…)، طريقة القطع والانتقالات، الإيقاع والسرعة (بطيء، سريع، على الموسيقى)، الإضاءة والألوان والجو، وش يظهر (أيدي فقط، أشخاص، منتج على خلفية…). بدون إعلان مرجعي: فاضي.
- طلبه يمشي دايمًا: أي شي حدده (المدة، المولّد أو طول التوليد، عدد الشخصيات، الشكل) تنفّذه كما هو ولا تسأل عنه ولا تغيّره.
- ad.format: نوع الإعلان من القائمة: ${AD_FORMATS.filter((f) => f.id !== "auto").map((f) => `${f.id} (${f.ar}: ${f.hint})`).join("، ")}. إذا اختار نوعًا (مكتوب تحت «نوع الإعلان اللي اختاره») خلّه كما هو. غير كذا اختر الأنسب لفكرته ومنتجه (منتج بدون ناس ولا كلام = hypermotion؛ شرح طريقة الشغل من جوا = inside؛ بدون منتج ملموس = motion)، وإذا ما يبين: auto.
- ad.hookStyle وad.hook: كيف يبدأ الإعلان (أول ١–٣ ثواني): نوع الهوك من ${AD_HOOKS.map((h) => `${h.id} (${h.ar})`).join("، ")}، وad.hook جملة الهوك أو وصف لقطته (من كلامه، أو اقترح أنت جملة قصيرة صادقة بدون أرقام أو وعود ما قالها). offer وproof فقط إذا ذكر عرضًا أو شهادة.
- ad.cta: الدعوة في النهاية كما قالها (اطلب الحين، كلمنا واتساب، زور الفرع…)؛ ما قالها: فاضي.
- ad.objective: هدف الإعلان من ${AD_OBJECTIVES.map((o) => `${o.id} (${o.ar})`).join("، ")} إذا يبين من كلامه، وإلا فاضي.
- ad.language: لغة الكلام في الإعلان (العربية الفصحى، لهجة خليجية، الإنجليزية…) كما طلبها أو كما يبين من كلامه؛ إعلان بدون كلام: فاضي.
- ad.offer: العرض أو السعر أو الخصم بالضبط كما قاله (والعملة)؛ ما قاله: فاضي. لا تخترع رقمًا.
- صفحة المنتج (إذا أعطى رابطها، تحت «صفحة المنتج»): اسمها وسعرها ووصفها حقائق عن منتجه — منها ad.product وad.points، والسعر في ad.offer كما هو في الصفحة بالضبط. صورها انضافت لصور المنتج.
- هويتي (إذا جابها، تحت «هويتي»): ألوانه ونبرته ثوابت للإعلان.
- ad.points: نقاط البيع من كلامه وصوره (وصفحة المنتج إن أعطاها) — حقائق عن المنتج بس، بدون ادعاءات صحية أو أرقام ما قالها. ٢ إلى ٦ نقاط.
- ad.motions: حركات المنتج من القائمة (${AD_MOTIONS.map((m) => m.id).join("، ")}) — اللي اختارها (مكتوبة تحت «حركات المنتج اللي اختارها») كلها، وإذا النوع hypermotion أو inside وما اختار شي: اختر ٢ إلى ٤ تناسب منتجه. غير كذا فاضية.
- targetDurationSec: المدة اللي طلبها بالضبط (من 5 إلى 120 ثانية). إذا ما ذكر مدة: مدة الإعلان المرجعي إن وجد، وإلا 30.
- characters وplaces: اللي يحتاجها الإعلان فقط (المنتج نفسه ما يُكتب شخصية).
- scenePlan: عنصر واحد (الإعلان مشهد واحد متصل).
- questions: سؤال واحد بالكثير، وفقط إذا كان مانع فعلًا، وأبدًا عن شي حدده. غير كذا اختر أنت وقل اختيارك في understanding.
- understanding قصير جدًا: وش فهمت في سطرين، ووش بتنقل من الإعلان المرجعي (إن وجد) في سطر، والمدة.
- concept: خطة الإعلان للسيناريست: البراند والمنتج كما هم، والرسالة، وتسلسل الإعلان لقطة لقطة على أسلوب المرجعي (إن وجد)، والنهاية.`;

/** The screenwriter's brief for an ad (its kind's «brief», read before the ad itself). */
export const AD_BRIEF = `هذا إعلان لبراند صاحبه، وصاحبه أكّد فهم سجاد له (تحت). مسار الإعلان مختصر:
- لا تسلّم فهمًا ولا أسئلة: تخطَّ المرحلة 2 والمرحلة 3. أول رد منك هو المرحلة 5 مباشرة («# القصة المطوّرة» مختصرة ثم «# السيناريو» = نص الإعلان كامل لقطة لقطة) للاعتماد، وبعد «اعتمد» سلّم المرحلة 6.
- لا تخترع شي: لا اسم ولا سعر ولا عرض ولا شعار لفظي ما قاله صاحب البراند. معلومة ناقصة غير مانعة: اختر الأنسب واكتبه في notes «(اختيار المساعد)».
- صور البراند (إن وجدت) ثابتة: المنتج والشعار يظهرون كما هم بالضبط، ولا تكتب على الشاشة شي (مولدات الفيديو تخرب الكتابة؛ الكتابة والشعار ينضافون في المونتاج إذا طلبها).
- إذا فيه إعلان مرجعي: انقل تسلسل لقطاته وإيقاعه وحركة كاميرته وجوّه كما وصفه سجاد، على هذا البراند والمنتج.
- نوع الإعلان (في الخطة المعتمدة تحت): ابنِ الإعلان على قواعد نوعه بالضبط (مين يظهر، الكلام، الكاميرا، البنية). الهوك في أول ١–٣ ثواني، والدعوة في آخره، ونقاط البيع تنعرض بالصورة، وحركات المنتج المطلوبة تنكتب في لقطاتها، والكلام (إن وجد) بلغة الإعلان المعتمدة.
- المدة وأي طلب في المولّد أو طول التوليد: كما اعتمده صاحب البراند بالضبط، واكتبه في «قرارات الإخراج».
التسليم (المرحلة 6):
- «# قرارات التصميم»: الشخصيات والأماكن اللي يحتاجها الإعلان فقط، والمنتج والشعار من صور البراند كما هم (ما ينرسمون من جديد).
- «# قرارات الإخراج»: أسلوب الإعلان المرجعي (اللقطات والكاميرا والإيقاع) إن وجد، ومصدر الحوار أو التعليق الصوتي إن وجد.`;

/** The sheet maker's note for an ad (sent with the screenwriter's handoff), with the brand's pictures. */
export function adSheetsNote(brand: string, plan?: { format?: string } | null): string {
  const f = adFormat(plan?.format);
  return [
    `## إعلان (مسار «📣 إعلان»)
- صور البراند تحت مرفقة (رفعها صاحب الإعلان). شفها وافهمها: المنتج والشعار ينقلون كما هم بالضبط.
- في الخريطة: الشعار عنصر بالمعرّف LOG-01 (نوعه environment)، وكل منتج عنصر بالمعرّف PRD-01 ثم PRD-02… (نوعه environment، بنفس ترتيب صور المنتج). هذي العناصر تنحط عليها صور البراند نفسها «كما هي» وتروح مرجعًا مع التوليد، فلا تكتب لها برومبت ولا تحطها في دفعة البرومبتات إلا إذا طلب صاحب الإعلان.
- الماستر STY-00: إذا فيه صورة ألوان أو شعار، ألوان الماستر من ألوان البراند.
- باقي الخريطة: الشخصيات والأماكن اللي يحتاجها الإعلان فقط.${f && f.cast ? `\n- نوع الإعلان «${f.ar}»: ${f.cast}` : ""}`,
    brand,
  ].filter(Boolean).join("\n\n");
}

/**
 * The director's note for an ad: its kind's camera and rules, its opening and product moves (the approved plan), and the
 * reference ad to follow (its frames and سجاد's reading). Empty when the ad has none of these.
 */
export function adDirectorNote(o: { imitate: string; frames: string[]; source: string; plan?: Parameters<typeof adStudioLines>[0] | null }): string {
  const studio = o.plan ? adStudioLines(o.plan) : [];
  if (!o.imitate && !o.frames.length && !studio.length) return "";
  return [
    studio.length
      ? `## خطة الإعلان المعتمدة (نوعه وبدايته ونهايته وحركات المنتج)\n${studio.join("\n")}\nفي كل توليد: طبّق قواعد نوع الإعلان، والهوك في أول ثواني التوليد الأول، والدعوة في آخر توليد، واكتب حركات المنتج المطلوبة بالإنجليزي كما هي في لقطاتها. لا كتابة على الشاشة.`
      : "",
    o.imitate || o.frames.length
      ? `## إعلان على أسلوب إعلان مرجعي (${o.source || "أعطاه صاحب البراند"})
صاحب البراند يبي إعلانه يشابه هذا الإعلان المرجعي: نفس تسلسل اللقطات وأنواعها، ونفس حركة الكاميرا والقطع والانتقالات، ونفس الإيقاع والسرعة والجو والإضاءة — على برانده ومنتجه هو (صور البراند المعتمدة فوق). لا تنسخ شعار أو منتج أو كتابة الإعلان المرجعي.`
      : "",
    o.frames.length ? `لقطات من الإعلان المرجعي مرتبة بالوقت (الوقت مكتوب على كل لقطة): ${o.frames.map((id) => `[[image:${id}]]`).join(" ")}` : "",
    o.imitate ? `قراءة سجاد للإعلان المرجعي:\n${o.imitate}` : "",
    o.imitate || o.frames.length ? "في كل توليد: اكتب حركة الكاميرا ونوع اللقطة والإيقاع كما في اللقطة المقابلة من المرجعي." : "",
  ].filter(Boolean).join("\n\n");
}

/** What the screenwriter is told when a project already started is turned into an ad (joined with the person's next message). */
export const AD_CONVERT_NOTE = "تحويل: هذا المشروع صار إعلانًا (مسار «📣 إعلان»). كمّل من حيث وصلت بنفس الشغل، وخذ بقواعد الإعلان:";

/** The question on the sheet map of an ad, before anything is drawn. */
export const AD_MAP_QUESTION = "صور براندك انحطت على عناصرها «كما هي» وتروح مرجع مع التوليد. تبي تغيّر شي؟ اختر لكل وحدة تحت، أو اعتمد.";

/**
 * The reference ad's own video, sent with the generation (Wan 3.0 takes reference videos: up to 15 s in all, 16 fps or
 * more; fal charges its seconds like the video's own). The owner, 23 Nov 2026: «وبيّن ان نبي نقلد الفيديو المرجعي تماما».
 */
export const AD_REF_VIDEO_MAX_SEC = 15;

/** What the generator is told about the reference ad's video (named «Video 1» at Wan). */
export const AD_REF_VIDEO_PROMPT = `REFERENCE AD = Video 1. Recreate Video 1 EXACTLY, shot for shot: the same shots in the same order and at the same timing, the same shot sizes and angles, the same camera moves, cuts and transitions, the same speed ramps (speed-ups and slow motion) and rhythm, the same lighting, contrast, colour and mood. Change ONLY the brand: use this brand's product, logo and characters exactly as in the reference images (and as the prompt above says). Never copy Video 1's logo, text, brand or any person's face.`;
