// The drawing arithmetic of «نظام اليوم»'s two clocks (a 400×400 box, its centre at 200,200; angles in degrees clockwise from the top).

export const C = 200;
const f = (n: number) => Math.round(n * 100) / 100;
export const at = (r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [f(C + r * Math.sin(a)), f(C - r * Math.cos(a))];
};

/** The day's clock: noon at the top and midnight at the bottom, so the sun goes over the top. */
export const dayDeg = (minute: number) => (minute - 720) / 4;
/** An hour's clock: minute 0 at the top. */
export const hourDeg = (minute: number) => minute * 6;

/** The angle and distance of a point of the box. */
export function polar(x: number, y: number) {
  const dx = x - C;
  const dy = y - C;
  return { r: Math.hypot(dx, dy), deg: ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360 };
}

/** A piece of a ring from r0 to r1 and from a0 to a1 (a1 > a0), its corners rounded by `c`. */
export function sector(r0: number, r1: number, a0: number, a1: number, c = 6): string {
  const span = a1 - a0;
  if (span >= 359.99) {
    const [x0, y0] = at(r1, 0);
    const [x1, y1] = at(r1, 180);
    const [x2, y2] = at(r0, 0);
    const [x3, y3] = at(r0, 180);
    return `M${x0} ${y0}A${r1} ${r1} 0 1 1 ${x1} ${y1}A${r1} ${r1} 0 1 1 ${x0} ${y0}ZM${x2} ${y2}A${r0} ${r0} 0 1 0 ${x3} ${y3}A${r0} ${r0} 0 1 0 ${x2} ${y2}Z`;
  }
  const deg = (r: number) => (c / r) * (180 / Math.PI);
  // a thin slice has smaller corners
  const k = Math.min(1, span / 2 / deg(r0), (r1 - r0) / 2 / c);
  const cc = c * k;
  const o = deg(r1) * k;
  const i = deg(r0) * k;
  const p = (r: number, a: number) => at(r, a).join(" ");
  const bigO = span - 2 * o > 180 ? 1 : 0;
  const bigI = span - 2 * i > 180 ? 1 : 0;
  return [
    `M${p(r0 + cc, a0)}L${p(r1 - cc, a0)}Q${p(r1, a0)} ${p(r1, a0 + o)}`,
    `A${r1} ${r1} 0 ${bigO} 1 ${p(r1, a1 - o)}Q${p(r1, a1)} ${p(r1 - cc, a1)}`,
    `L${p(r0 + cc, a1)}Q${p(r0, a1)} ${p(r0, a1 - i)}`,
    `A${r0} ${r0} 0 ${bigI} 0 ${p(r0, a0 + i)}Q${p(r0, a0)} ${p(r0 + cc, a0)}Z`,
  ].join("");
}

const mix = (a: number[], b: number[], t: number) => a.map((v, k) => Math.round(v + (b[k] - v) * t));
/** The sky's colour at a minute of the day: night, dawn, noon, dusk (from the day's own Fajr and Maghrib). */
export function sky(minute: number, fajr: number, maghrib: number): string {
  const NIGHT = [28, 44, 92];
  const DAWN = [255, 140, 66];
  const NOON = [255, 214, 92];
  const rise = fajr + 85;
  const stops: [number, number[]][] = [
    [0, NIGHT],
    [fajr - 10, NIGHT],
    [rise - 15, DAWN],
    [rise + 110, NOON],
    [maghrib - 130, NOON],
    [maghrib - 15, DAWN],
    [maghrib + 60, NIGHT],
    [1440, NIGHT],
  ];
  const k = stops.findIndex((s) => s[0] >= minute);
  if (k <= 0) return `rgb(${NIGHT.join(",")})`;
  const [m0, c0] = stops[k - 1];
  const [m1, c1] = stops[k];
  return `rgb(${mix(c0, c1, (minute - m0) / Math.max(1, m1 - m0)).join(",")})`;
}
