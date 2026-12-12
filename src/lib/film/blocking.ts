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
}

/** A letter for each character of the map, in the map's order. */
export const blockingLegend = (characters: { id: string; name: string }[]): BlockingMark[] =>
  characters.slice(0, 26).map((c, i) => ({ mark: String.fromCharCode(65 + i), id: c.id, name: c.name }));

/** The legend in words (what the director is told the letters mean). */
export const legendLine = (legend: BlockingMark[]) => legend.map((l) => `${l.mark} = ${l.id} (${l.name})`).join(" · ");

const SCREENPLAY_MAX = 7000;

/** The picture's prompt: the place's sheet (the one attached image) simplified, the characters as shapes, the cameras. */
export function blockingPrompt(place: { id: string; name: string }, legend: BlockingMark[], screenplay: string): string {
  const story = screenplay.trim().slice(0, SCREENPLAY_MAX);
  return [
    `BLOCKING BOARD (a staging and camera diagram for an animated film — NOT a scene illustration) for the place ${place.id} «${place.name}».`,
    `The attached image is the approved sheet of this place: keep its layout, its main structures, paths and openings in the same positions, but redraw it as a clean three-quarter overhead view (about 60° from above) in plain light-grey and white untextured geometry, so the staging reads at a glance.`,
    `Characters: draw every character who is in this place as a simple solid matte 3D shape — a capsule for a person, a larger rounded block for an animal or a carried object (a bier, a cart, a mount) — each in its own strong flat colour, standing exactly where the screenplay below puts them, with a short arrow on the ground showing which way they face or move. Write only its capital letter on top of each shape: ${legend.length ? legend.map((l) => `${l.mark} = ${l.id}`).join(", ") : "A, B, C…"}. A crowd is a cluster of small same-coloured capsules with one letter for the cluster.`,
    `Cameras: put a small dark camera icon at each main camera position the scene needs, with a translucent view cone showing its angle (wide or narrow lens), height and direction, labelled CAM 1, CAM 2…; a dashed line with an arrow where the camera moves. Use as few cameras as tell the scene well (one to three).`,
    `In one corner, a small plain legend: each letter with its ID (${legend.map((l) => l.id).join(", ") || "the character IDs"}), and the cameras. Latin letters and IDs only: no other words, no Arabic, no title.`,
    `No faces, no people, no costumes, no textures, no style rendering: only the simplified place, the coloured shapes, arrows and cameras, flat and clear like an architect's staging plan in 3D.`,
    ...(story ? [`SCREENPLAY (who stands where, who moves where, and how it should be seen):\n${story}`] : []),
  ].join("\n\n");
}

/** What the director is told about a board in the reference list. */
export const blockingRefNote = (legend: BlockingMark[]) =>
  `صورة تموضع: أماكن الشخصيات وزوايا الكاميرا لهذا المكان (${legendLine(legend)}؛ CAM = موقع الكاميرا واتجاهها). أرفقها مع توليدات هذا المكان مرجعًا للتموضع والكاميرا فقط — لا للستايل ولا للهوية ولا للشكل.`;
