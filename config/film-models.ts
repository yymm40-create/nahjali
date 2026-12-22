// The set of «📐 تخطيط الفيديو» in its own 3D models (the owner, 22 December 2026: «لازم عناصر المشهد … يصنع لهم مجسم ٣دي
// جديد ويستخدمه، يستوحيه من الشيتات»; the characters are not remade: they are the mannequins, only coloured). The scene
// artist names every element with its real size and places it; the model maker looks at the approved sheets and builds each
// one out of simple solids. A model is only words and numbers — never code — so it is checked here and drawn by the page.
// Pure (server and page alike).

export const MODEL_SHAPES = ["box", "cyl", "cone", "sphere", "dome", "pyramid", "prism", "wedge", "arch", "ogive", "gate", "portal", "niche", "ring"] as const;
export type ModelShape = (typeof MODEL_SHAPES)[number];
/** One solid of a model: its centre, size, turn (degrees), colour, and how many copies stand in a row. */
export interface ModelPart { shape: ModelShape; /** cyl: the top's width · gate and portal: the opening's width, both as a share of the solid's own */ top: number; x: number; y: number; z: number; w: number; h: number; d: number; rx: number; ry: number; rz: number; color: string; n: number; dx: number; dy: number; dz: number }
/** A model of the plan: its real size (metres), the sheet it was built from, and its solids as lines of text. */
export interface PlanModel { id: string; name: string; /** the sheet's picture it follows (an asset id), "" = from the story */ from: string; width: number; height: number; depth: number; note: string; parts: string[] }

export const MAX_MODELS = 24;
export const MAX_PARTS = 70;
const MAX_COPIES = 60;
/** Solids of one model after its copies are counted. */
const MAX_SOLIDS = 400;

const lim = (v: unknown, lo: number, hi: number, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

/** «box 0 1 0 2 2 0.3 0 90 0 #998877 *4 1.2 0 0» → a solid; null when the line is not one. */
export function parsePart(line: string): ModelPart | null {
  const m = String(line).trim().toLowerCase().match(/^([a-z]+)(?::([\d.]+))?\s+([-\d.\s]+?)\s*(#[0-9a-f]{6})(?:\s*\*\s*(\d+)\s+([-\d.\s]+))?$/);
  if (!m || !(MODEL_SHAPES as readonly string[]).includes(m[1])) return null;
  const v = m[3].split(/\s+/).map(Number);
  if (v.length < 6 || v.some((n) => !Number.isFinite(n))) return null;
  const s = (m[6] ?? "").trim().split(/\s+/).map(Number);
  const p = (i: number) => lim(v[i], -200, 200), size = (i: number) => lim(Math.abs(v[i]), 0.004, 300, 0.1), turn = (i: number) => lim(v[i], -360, 360);
  return {
    shape: m[1] as ModelShape, top: m[1] === "gate" || m[1] === "portal" ? lim(m[2] ?? 0.7, 0.1, 0.95, 0.7) : lim(m[2] ?? 1, 0, 3, 1),
    x: p(0), y: p(1), z: p(2), w: size(3), h: size(4), d: size(5), rx: turn(6), ry: turn(7), rz: turn(8), color: m[4],
    n: m[5] ? Math.round(lim(m[5], 1, MAX_COPIES, 1)) : 1, dx: lim(s[0], -100, 100), dy: lim(s[1], -100, 100), dz: lim(s[2], -100, 100),
  };
}

/** A model's solids, checked (bad lines left out, never more than the page can draw). */
export function modelParts(m: Pick<PlanModel, "parts">): ModelPart[] {
  const out: ModelPart[] = [];
  let solids = 0;
  for (const line of (m.parts ?? []).slice(0, MAX_PARTS)) {
    const p = parsePart(line);
    if (!p || solids + p.n > MAX_SOLIDS) continue;
    solids += p.n;
    out.push(p);
  }
  return out;
}

/** The plan's models made safe: ids M1…, sizes held, only lines that are solids kept. */
export function cleanModels(raw: unknown): PlanModel[] {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_MODELS).flatMap((r: Partial<PlanModel>) => {
    const id = String(r?.id ?? "").trim().toUpperCase();
    if (!/^M\d{1,3}$/.test(id) || seen.has(id)) return [];
    seen.add(id);
    return [{
      id, name: String(r.name ?? "").slice(0, 60), from: String(r.from ?? "").slice(0, 60), note: String(r.note ?? "").slice(0, 300),
      width: lim(r.width, 0.02, 200, 1), height: lim(r.height, 0.02, 100, 1), depth: lim(r.depth, 0.02, 200, 1),
      parts: (Array.isArray(r.parts) ? r.parts : []).map((l) => String(l).slice(0, 160)).filter((l) => parsePart(l)).slice(0, MAX_PARTS),
    }];
  });
}

const str = { type: "string" };
export const MODELS_SCHEMA = {
  type: "object", additionalProperties: false, required: ["models"],
  properties: { models: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "parts"], properties: { id: str, parts: { type: "array", items: str } } } } },
};

export const MODEL_MAKER_SYSTEM = `You are a master 3D model maker for film previs. You build each requested element of a set as a small 3D model made of simple solids, so that a director recognises it at a glance from any side. The approved design sheets are attached: when an element comes from a sheet, study that picture and copy ITS real design — silhouette, proportions, openings, number of columns / windows / steps / legs / shelves, ornaments big enough to read, and its main colours. When it comes from no sheet, design it from the story, right for its time and place.

Each model is a list of lines, one solid per line:
shape x y z width height depth rx ry rz #colour
and, for a row of equal solids, at the end: *count dx dy dz (count includes the first; each next one is moved by dx dy dz).

- Metres. y is up, y = 0 is the ground the model stands on. The model is centred on x = 0, z = 0 and its FRONT faces +z. x y z is the solid's CENTRE (for dome, arch and ogive: the middle of its flat base). rx ry rz are degrees; write 0 0 0 when it is not turned.
- Shapes: box; cyl (upright cylinder; cyl:0.6 = the top is 0.6 of the bottom, cyl:0 a point, cyl:1.4 widens upward); cone; sphere (any ellipsoid); dome (half ellipsoid, flat side down); pyramid (four-sided, square base); prism (gable roof: triangle across the width, ridge along the depth); wedge (ramp: low at -z, high at +z); arch (a half-round band standing up: width and height are its OUTSIDE, open below); ogive (the same with a pointed top); gate (a block w × h × d with a round-arched doorway cut right through it; gate:0.7 = the doorway is 0.7 of its width, and it rises to 0.9 of its height); portal (the same with a pointed arch: mihrabs, iwans, mosque doors); niche (a hollow half-round recess with a half-dome top, seen from inside, open to +z: put it behind a portal for a mihrab); ring (a flat hoop lying down; height = its thickness).
- Example, a wooden bench: ["box 0 0.45 0 1.6 0.06 0.4 0 0 0 #8a6a48", "box -0.7 0.21 0 0.08 0.42 0.36 0 0 0 #6d5238 *2 1.4 0 0"]
- Example, a wall with a real door opening: use gate / portal for an arched one, or build it from the pieces round the opening (left pier, right pier, lintel above), never a box over the hole; the same for windows people see or shoot through.
- The finished model fits the requested width × height × depth exactly. Nothing floats or is left unattached (except what the design hangs), nothing goes under y = 0 except a pit.
- Detail: 4–12 lines for a small object, 10–35 for furniture or a vehicle, 20–60 for a building or a long wall. Use rows for repeats. Spend the lines on silhouette first; skip what is smaller than 3 cm, unless the whole object is small.
- Colours: the element's real main colours, a little muted. Two parts that touch and differ in material differ in colour.
- No people, animals only when asked, no text, letters, numbers or logos. Holy names or shrines: architecture only.

Reply with JSON only: {"models":[{"id":"M1","parts":["…"]}]} — every requested id, once.`;

/** The words that ask for models: each with its size and the sheet it follows. */
export const modelsAsk = (need: PlanModel[], sheets: { id: string; name: string }[], place: string) =>
  [
    sheets.length ? `ATTACHED SHEETS, in order:\n${sheets.map((s, i) => `- SHEET ${i + 1}: «${s.name}»`).join("\n")}` : "No sheets are attached: design from the story.",
    `THE PLACE: ${place || "—"}`,
    `BUILD THESE:\n${need.map((m) => { const i = sheets.findIndex((s) => s.id === m.from); return `- ${m.id} «${m.name}» — ${m.width} wide × ${m.height} high × ${m.depth} deep (m)${i >= 0 ? `, from SHEET ${i + 1}` : ""}${m.note ? `: ${m.note}` : ""}`; }).join("\n")}`,
  ].join("\n\n");
