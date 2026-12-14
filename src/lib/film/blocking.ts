// «📐 صورة التموضع» (the owner, 12 December 2026: «فوق الانف شيت يصنع صورة زيادة فيها الshapes المختلفة اللي تبين اماكن
// الشخصيات + زاوية او زوايا الكاميرا، بحيث تصير ملحقة بالانف شيت وتكون مخيرة»): an optional extra picture on top of a place's
// approved sheet — the same place simplified, every character a plain coloured shape where the screenplay puts him, and the
// camera positions with their view cones. It is kept beside the place's sheet (ref_key «ENV-01:B») and goes to the director
// as a layout and camera reference only, never for style or identity. Pure (the server and the sheets page alike).

/** The blocking board's key beside its place's sheet. */
export const blockingKey = (envId: string) => `${envId}:B`;
export const isBlockingKey = (ref: string) => ref.endsWith(":B");
/** The place a board belongs to. */
export const blockingPlace = (ref: string) => (isBlockingKey(ref) ? ref.slice(0, -2) : null);

export interface BlockingMark {
  /** the letter on the character's shape (A, B, C…) */
  mark: string;
  /** the character's sheet ID (CHR-01…) */
  id: string;
  name: string;
  /** the shape's flat colour, so the letter, the shape and the legend can't be mixed up */
  color?: string;
}

/** One fixed colour per letter (named in words the picture model reads, never the same twice). */
export const BLOCKING_COLORS = ["red", "blue", "yellow", "purple", "orange", "teal", "pink", "brown"] as const;

/** A letter and a colour for each character of the map, in the map's order. */
export const blockingLegend = (characters: { id: string; name: string }[]): BlockingMark[] =>
  characters.slice(0, BLOCKING_COLORS.length).map((c, i) => ({ mark: String.fromCharCode(65 + i), id: c.id, name: c.name, color: BLOCKING_COLORS[i] }));

/** The legend in words (what the director is told the letters mean). */
export const legendLine = (legend: BlockingMark[]) => legend.map((l) => `${l.mark} = ${l.id} (${l.name})`).join(" · ");

const SCREENPLAY_MAX = 9000;

/**
 * The picture's prompt. Attached images, in order: the place's sheet first, then one sheet per character of the legend
 * whose picture is attached (`withSheets`: the legend marks that have their sheet attached, in the legend's order) — so
 * every letter is tied to the character it stands for by his own picture, not only by a name (the first board put A on
 * the wrong man, 12 December 2026).
 */
export function blockingPrompt(place: { id: string; name: string }, legend: BlockingMark[], screenplay: string, withSheets: readonly string[] = [], note = "", fromShots = false): string {
  const story = screenplay.trim().slice(0, SCREENPLAY_MAX);
  const imageOf = (mark: string) => {
    const i = withSheets.indexOf(mark);
    return i < 0 ? null : i + 2;
  };
  const who = legend.map((l) => {
    const img = imageOf(l.mark);
    return `- ${l.mark}: a ${l.color ?? "coloured"} capsule = ${l.id} «${l.name}»${img ? ` — the character shown in attached image ${img}; find him in the screenplay by what he wears and does there, and put THIS letter only on HIM` : ""}.`;
  });
  return [
    `BLOCKING BOARD (a staging and camera diagram for an animated film — NOT a scene illustration) for the place ${place.id} «${place.name}».`,
    `Attached image 1 is the approved sheet of this place: keep its layout, its main structures, paths and openings in the same positions, but redraw it as a clean three-quarter overhead view (about 60° from above) in plain light-grey and white untextured geometry, so the staging reads at a glance.`,
    `THE CHARACTERS AND THEIR LETTERS (exact — check each one twice before drawing):\n${who.join("\n")}`,
    `Every person is ONLY a plain smooth matte capsule (a pill shape) with no face, no limbs, no clothing and no hair — never a human figure or a mannequin. Each lettered character is one capsule in his own flat colour above, standing exactly where the screenplay puts him, with a short white arrow on the ground for where he faces or moves, and his capital letter in large black type on top of the capsule. Any other person (bearers, a crowd) is a small plain light-grey capsule with no letter, a crowd a cluster of them. A mount is a plain low rounded grey block under its rider's capsule; a carried object (a bier, a cart) a plain dark block. Nothing else.`,
    fromShots
      ? `Cameras: EXACTLY the director's shots in the analysis below, in their order — one small dark camera icon per shot, labelled CAM 1, CAM 2… (CAM n = the n-th shot), placed at that shot's position, height and side, with a translucent view cone for its lens (wide or narrow) and direction, and a dashed arrow for its move (tracking, crane, push-in). Do not add, drop or merge shots.`
      : `Cameras: put a small dark camera icon at each main camera position the scene needs, with a translucent view cone showing its angle (wide or narrow lens), height and direction, labelled CAM 1, CAM 2…; a dashed line with an arrow where the camera moves. Use as few cameras as tell the scene well (one to three).`,
    `In one corner, a small plain legend: for each letter a swatch in its exact capsule colour, the letter and its ID (${legend.map((l) => `${l.mark} ${l.color ?? ""} ${l.id}`.replace(/\s+/g, " ")).join(", ") || "the character IDs"}), and the cameras. Latin letters and IDs only: no other words, no Arabic, no title.`,
    `No faces, no people drawn as people, no costumes, no textures, no style rendering: only the simplified place, the capsules and blocks, arrows and cameras, flat and clear like an architect's staging plan in 3D. The other attached images only say WHO each letter is — draw nothing of their look.`,
    `ORDER AND DIRECTION (the commonest mistake — get it exactly right): first decide from the screenplay which way a moving group travels; its FRONT is the end it moves toward, and every arrow points that way. Then place everyone in the screenplay's order along that line: whoever "leads" or "goes ahead of" something is further toward the front; whoever walks "behind" or "after" something is on the far side of it from the front, never level with its front end or ahead of it. Check each lettered capsule against this before drawing.`,
    ...(story ? [`${fromShots ? "THE DIRECTOR'S VISUAL ANALYSIS OF THIS GENERATION (who stands and moves where, and every shot with its camera)" : "SCREENPLAY (who stands where, who moves where, and how it should be seen)"}:\n${story}`] : []),
    // the person's own correction of the board, last and above everything else
    ...(note.trim() ? [`CLIENT'S CORRECTION (follow it exactly, above everything above):\n${note.trim()}`] : []),
  ].join("\n\n");
}

/** What the director is told about a board in the reference list. */
export const blockingRefNote = (legend: BlockingMark[]) =>
  `صورة تموضع: أماكن الشخصيات وزوايا الكاميرا لهذا المكان (${legendLine(legend)}؛ CAM = موقع الكاميرا واتجاهها). أرفقها مع توليدات هذا المكان مرجعًا للتموضع والكاميرا فقط — لا للستايل ولا للهوية ولا للشكل.`;

/** The note a generation's prompt gets when its board goes with it (the board is reference image `n`). */
export const boardPromptNote = (n: number) =>
  `\n\nReference image <<<image_${n}>>> is a staging (blocking) board of this generation: use it ONLY for where each character stands, faces and moves and for where each shot's camera is placed and looks. Never draw its capsules, letters, labels, cones, arrows or grey look.`;

/** A generation's own board key (the director's GEN-01 → «GEN-01:B»). */
export const isGenBoard = (ref: string) => /^GEN-\d+:B$/.test(ref);
