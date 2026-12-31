// Small pure helpers of the course player.

/**
 * How far along a line (0 at its left end, 1 at its right) the finger or the mouse is. `turned`: the player fills a phone's screen on
 * its side (a quarter turn clockwise), so its left end is at the top of the screen.
 */
export function fraction(p: { clientX: number; clientY: number }, r: { left: number; top: number; width: number; height: number }, turned = false): number {
  const [from, size, x] = turned ? [r.top, r.height, p.clientY] : [r.left, r.width, p.clientX];
  return size > 0 ? Math.min(1, Math.max(0, (x - from) / size)) : 0;
}

export interface PlayerPrefs {
  volume: number;
  muted: boolean;
  rate: number;
}
const KEY = "jw-player";

export function cleanPrefs(raw: unknown): PlayerPrefs {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const n = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : d);
  return { volume: n(o.volume, 0, 1, 1), muted: o.muted === true, rate: n(o.rate, 0.5, 2, 1) };
}
/** the sound and the speed he chose last, on this device */
export function readPrefs(): PlayerPrefs {
  try {
    return cleanPrefs(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
  } catch {
    return cleanPrefs(null);
  }
}
export function savePrefs(p: Partial<PlayerPrefs>) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...readPrefs(), ...p }));
  } catch {}
}
