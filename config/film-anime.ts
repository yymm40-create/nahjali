// «ستوديو الأنمي» — the film maker's anime branch (the owner, 20 December 2026: «سو فرع كامل ستوديو الانمي / وحط بس
// ستايلات الانمي الاساسية / وخل كل المولدات مب بس كلنق»). An anime project is a scene or a film like any other — the same
// سجاد, screenwriter, sheet maker, director and editor — marked by its intake («anime»), so it needs no migration:
// - its own entry at /jawad-ai/anime (its projects, and a new anime scene or film);
// - its style is chosen ONLY from the basic anime styles below (the style test and the lock both refuse any other);
// - every video generator stays open (Seedance, Wan, HappyWan, PixVerse, Kling 4.0, Kling 4.5…), the director only
//   writes the shots as 2D anime animation (limited animation, smears, impact frames, speed lines).

/** The basic anime styles, in this order (config/film-styles.ts ids). */
// + the football styles and the team's own (the owner, 20 December 2026: «اضف ستايل كورة بيكسار وستايل كورة ٢.٥ وستايل نهج علي»)
// + «كتاب القصص السينمائي» (the owner, 28 December 2026: «ضف الستايل واعتمده في استوديو الانمي»)
// + «البلوكبستر» (the owner, 31 December 2026: «اي ضيفه»): the one REAL style here — people filmed, nothing drawn
export const ANIME_STYLE_IDS = ["ghibli", "shinkai", "modern-shonen", "seinen", "shoujo", "retro-cel", "3dcg-anime", "chibi", "football-drift", "football-anime", "nahj-ali", "storybook-cinema", "blockbuster"] as const;
export const isAnimeStyle = (id: unknown) => typeof id === "string" && (ANIME_STYLE_IDS as readonly string[]).includes(id);

/** The anime branch's entry. */
export const ANIME_PATH = "/jawad-ai/anime";

/** True when the project was started in «ستوديو الأنمي». */
export const isAnimeProject = (p: { intake?: unknown } | null | undefined) => {
  const intake = p?.intake && typeof p.intake === "object" ? (p.intake as { anime?: unknown }) : null;
  return !!intake?.anime;
};

/** The anime plan kept in the intake (it marks the project as anime). */
export interface AnimePlan {
  on: true;
}
export const normalizeAnimePlan = (v: unknown): AnimePlan | null => (v && typeof v === "object" && (v as { on?: unknown }).on === true ? { on: true } : null);

/** What سجاد is told at the gate when the work is anime (added to his turn, never to the cached system). */
export const ANIME_INTAKE_RULES = `## هذا عمل أنمي (فرع «ستوديو الأنمي»)
- العمل أنمي أو كورة بروح الأنمي: أنمي ياباني ثنائي الأبعاد، أو ثلاثي الأبعاد لو اختار 3DCG أنمي أو كورة بيكسار حديث أو ستايل نهج علي. الشخصيات تنوصف بملامح معبّرة وعيون واضحة وشعر بخصل واضحة، إلا «كتاب القصص السينمائي»: شخصية بسيطة بعيون نقطتين وخدود وردية.
- الستايل ينختار بعدين من ستايلات الأنمي الأساسية فقط (جيبلي، شينكاي، شونين حديث، ساينن، شوجو، ريترو سِل، 3DCG أنمي، موي/تشيبي، كورة بيكسار حديث، أنمي كورة 2.5D، ستايل نهج علي، كتاب القصص السينمائي)، ومعها «البلوكبستر» وهو تصوير واقعي مثل السينما بدون أي رسم. لا تقترح ستايل غيرها.
- لغة الأنمي في الحركة: لقطات تأسيسية للمكان، لحظات صمت وتأمل، تعابير مبالغ فيها وقت الكوميديا، خطوط سرعة ولقطات ضربة (impact frames) وقت الأكشن.
- طلب الشخص يمشي كما هو: المدة والشكل وعدد الشخصيات والمولّد.`;

/** What the director is told for an anime project (added to his turn). */
export const ANIME_DIRECTOR_RULES = `ANIME PROJECT («ستوديو الأنمي»): every shot follows the approved style exactly — never live action, with ONE exception: when the approved style is «البلوكبستر» (Modern blockbuster cinema) the film IS live action, real people filmed with a real camera, with natural motion and nothing of the animation rules below. With a 2D anime style it is Japanese 2D anime animation; with a 3D style (3DCG anime, «كورة بيكسار حديث», «ستايل نهج علي») it keeps that 3D look but moves with anime energy; «كتاب القصص السينمائي» keeps its painted storybook look (no outlines, no cel shading, dot eyes) and moves gently. Write the motion as anime is animated: held poses with limited animation, smear frames and speed lines on fast moves, impact frames on hits, hair and cloth secondary motion, sakuga bursts only on the climax, clean cel shading. Any video generator may be used.`;
