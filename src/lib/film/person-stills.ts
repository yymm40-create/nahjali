// «🎥 فيديو الشخص»: which moments of the video become his pictures. Pure (src/app/jawad-ai/anime/[id]/person-cut.ts reads
// the frames in the browser): the front first — the first picture is the main one his face is drawn from — then his two
// sides, then his whole build; every one sharp, with his eyes open where they can be seen.

export interface StillFrame {
  /** the moment, in seconds */
  t: number;
  /** how sharp it is (any scale, the same for every frame) */
  sharp: number;
  /** the face found in it: its height (a fraction of the picture's), how far it is turned (degrees, 0 = to the camera, minus = one side), how closed the eyes are (0–1) */
  face?: { size: number; yaw: number; blink: number };
}
export type StillView = "front" | "side" | "body" | "other";
export const STILL_LABEL: Record<StillView, string> = { front: "من الأمام", side: "من الجنب", body: "جسمه كامل", other: "لقطة ثانية" };

const FRONT = 14;
const SIDE = [22, 80] as const;
const SHUT = 0.45;

export function pickStills(frames: StillFrame[], max: number): { t: number; view: StillView }[] {
  if (max < 1 || !frames.length) return [];
  // a blurred frame is worse than none, but a video that is soft all through still gives its best ones (a face is measured
  // on itself and a frame with none on its whole middle, so each kind is held to its own best)
  const clearOf = (from: StillFrame[], least: number) => {
    const top = Math.max(...from.map((f) => f.sharp), 0) || 1;
    return { top, clear: from.filter((f) => f.sharp >= top * least) };
  };
  const { top, clear: seen } = clearOf(frames.filter((f) => f.face), 0.35);
  const { clear: rest } = clearOf(frames.filter((f) => !f.face), 0.2);
  const out: { t: number; view: StillView }[] = [];
  const free = (f: StillFrame) => out.every((o) => Math.abs(o.t - f.t) > 0.05);
  const add = (view: StillView, from: StillFrame[], score: (f: StillFrame) => number) => {
    if (out.length >= max) return;
    const best = from.filter(free).sort((a, b) => score(b) - score(a))[0];
    if (best) out.push({ t: best.t, view });
  };
  const open = seen.filter((f) => f.face!.blink < SHUT);
  const near = (f: StillFrame) => Math.min(1, f.face!.size / 0.35);
  if (seen.length) {
    const facing = (open.length ? open : seen).filter((f) => Math.abs(f.face!.yaw) <= FRONT);
    // (never quite to the camera: the closest to it)
    if (facing.length) add("front", facing, (f) => (f.sharp / top) * 0.6 + near(f) - Math.abs(f.face!.yaw) / 60 - f.face!.blink * 0.5);
    else add("front", open.length ? open : seen, (f) => -Math.abs(f.face!.yaw));
    for (const way of [1, -1]) add("side", seen.filter((f) => f.face!.yaw * way >= SIDE[0] && f.face!.yaw * way <= SIDE[1]), (f) => (f.sharp / top) * 0.5 + near(f) * 0.6 + (f.face!.yaw * way) / 90 - f.face!.blink * 0.3);
    // farther from the camera than in the front one: his build and height
    const front = seen.find((f) => f.t === out[0]?.t)?.face?.size ?? 1;
    add("body", seen.filter((f) => f.face!.size < front * 0.6), (f) => f.sharp / top - f.face!.size * 2);
    // a head turned all the way, or a person far from the camera, is a frame where no face is found: they fill what is left,
    // each a second or more from the others
    const far = (f: StillFrame) => Math.min(...out.map((o) => Math.abs(o.t - f.t)));
    while (out.length < max) {
      const next = rest.filter((f) => far(f) >= 1).sort((a, b) => far(b) - far(a))[0];
      if (!next) break;
      out.push({ t: next.t, view: "other" });
    }
    return out;
  }
  // no face was found (or the finder could not be loaded): the sharpest of each part of the video
  const [a, b] = [frames[0].t, frames[frames.length - 1].t];
  const part = (b - a) / max || 1;
  for (let i = 0; i < max; i++) add("other", rest.filter((f) => f.t >= a + part * i && (i === max - 1 || f.t < a + part * (i + 1))), (f) => f.sharp);
  return out;
}
