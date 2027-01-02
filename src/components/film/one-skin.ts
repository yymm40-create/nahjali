// The plan's figures with only one pair of limbs off (the owner, 2 January 2027: «حط خيار: بدون يدين بروحه، وبدون رجول
// بروحه»): one smooth skin that bends with the mannequin's bones and has no ball joints — a plan that shows joints had its
// stiff joints copied. What is left on is there to say WHERE and WHEN (a footfall, a catch), never how a limb looks.

import * as THREE from "three";
import type { PlanPart } from "@config/film-plan";
import { bodyShapes, PARENT, type Puppet, REST, type Shape, shapeDistance } from "./mannequin";

type V3 = [number, number, number];
/** A joint while the skin is made: its place and turn then, the flesh of its bone (in the bone's own frame), flesh that only fills the gap of the bend, how far the bend spreads and how softly it joins. */
interface Joint { name: string; up: number; at: THREE.Vector3; q: THREE.Quaternion; flesh: Shape[]; fill: Shape[]; wide: number; k: number }
interface Hide { geo: THREE.BufferGeometry; joints: Joint[] }

const OFF: Record<PlanPart, RegExp> = { noarms: /^(arm|fore|hand)/, nolegs: /^(thigh|shin|foot|toe)/ };
const WIDE: Record<string, number> = { pelvis: 0.026, spine: 0.034, chest: 0.026, neck: 0.016, head: 0.012, arm: 0.02, fore: 0.013, hand: 0.009, thigh: 0.026, shin: 0.016, foot: 0.011, toe: 0.009 };
const SOFT: Record<string, number> = { pelvis: 0.05, spine: 0.07, chest: 0.07, neck: 0.05, head: 0.02, arm: 0.05, fore: 0.03, hand: 0.02, thigh: 0.05, shin: 0.035, foot: 0.03, toe: 0.025 };
const melt = (d: number, e: number, k: number) => { const h = Math.max(k - Math.abs(d - e), 0) / k; return Math.min(d, e) - h * h * k * 0.25; };
const ends = (s: Shape): [V3, number][] => ("c" in s ? [[s.c, Math.max(...s.r)]] : [[s.a, s.r1], [s.b, s.r2]]);

/** The one smooth surface round all the joints' flesh (surface nets), each of its points tied to the bones it is made of. */
function hide(J: Joint[], h: number): Hide {
  const M = J.map((j) => {
    const all = [...j.flesh, ...j.fill];
    return { m: new THREE.Matrix4().makeRotationFromQuaternion(j.q).elements, r: Math.max(0, ...all.flatMap((s) => ends(s).map(([p, r]) => Math.hypot(...p) + r))), p: j.at, all };
  });
  const O: V3 = [0, 0, 0];
  const local = (i: number, x: number, y: number, z: number) => { const { m, p } = M[i], a = x - p.x, b = y - p.y, c = z - p.z; O[0] = m[0] * a + m[1] * b + m[2] * c; O[1] = m[4] * a + m[5] * b + m[6] * c; O[2] = m[8] * a + m[9] * b + m[10] * c; };
  const one = (list: Shape[]) => { let d = 1e3; for (const s of list) d = melt(d, shapeDistance(s, O[0], O[1], O[2]), s.k ?? 0.03); return d; };
  const f = (x: number, y: number, z: number) => {
    let d = 1e3;
    for (let i = 0; i < J.length; i++) {
      const g = M[i];
      if (!g.all.length || Math.hypot(x - g.p.x, y - g.p.y, z - g.p.z) - g.r > Math.min(d, 0.5) + J[i].k) continue;
      local(i, x, y, z);
      d = melt(d, one(g.all), J[i].k);
    }
    return d;
  };
  const lo = [1e3, 1e3, 1e3], hi = [-1e3, -1e3, -1e3], c = new THREE.Vector3();
  J.forEach((j, i) => { for (const s of M[i].all) for (const [p, r] of ends(s)) { c.set(...p).applyQuaternion(j.q).add(j.at); [c.x, c.y, c.z].forEach((v, a) => { lo[a] = Math.min(lo[a], v - r - 3 * h); hi[a] = Math.max(hi[a], v + r + 3 * h); }); } });
  const [nx, ny, nz] = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / h) + 1), id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const F = new Float32Array(nx * ny * nz).fill(9), Q = 4;
  // first in big steps: only the blocks the surface goes through are looked at closely (a phone draws this too)
  for (let k = 0; k < nz; k += Q) for (let j = 0; j < ny; j += Q) for (let i = 0; i < nx; i += Q) {
    const d = f(lo[0] + (i + Q / 2) * h, lo[1] + (j + Q / 2) * h, lo[2] + (k + Q / 2) * h), far = Math.abs(d) > h * Q * 1.35 + 0.03;
    for (let w = k; w < Math.min(nz, k + Q); w++) for (let v = j; v < Math.min(ny, j + Q); v++) for (let u = i; u < Math.min(nx, i + Q); u++) F[id(u, v, w)] = far ? d : f(lo[0] + u * h, lo[1] + v * h, lo[2] + w * h);
  }
  const at = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], nor: number[] = [], idx: number[] = [], sI: number[] = [], sW: number[] = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], g = h * 0.25, n = new THREE.Vector3(), near = new Float64Array(J.length), W = new Float64Array(2 * J.length);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v: number[] = [];
    let inside = 0;
    for (let q = 0; q < 8; q++) { const d = F[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; v.push(d); if (d < 0) inside++; }
    if (!inside || inside === 8) continue;
    let X = 0, Y = 0, Z = 0, m = 0;
    for (const [a, b] of E) {
      if (v[a] < 0 === v[b] < 0) continue;
      const u = v[a] / (v[a] - v[b]);
      X += (a & 1) + ((b & 1) - (a & 1)) * u; Y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * u; Z += (a >> 2) + ((b >> 2) - (a >> 2)) * u; m++;
    }
    const x = lo[0] + (i + X / m) * h, y = lo[1] + (j + Y / m) * h, z = lo[2] + (k + Z / m) * h;
    n.set(f(x + g, y, z) - f(x - g, y, z), f(x, y + g, z) - f(x, y - g, z), f(x, y, z + g) - f(x, y, z - g)).normalize();
    at[id(i, j, k)] = pos.length / 3;
    pos.push(x, y, z);
    nor.push(n.x, n.y, n.z);
    // whose skin it is: the nearest bone's, shared with the one above it and those below; half of a bend belongs to a bone
    // that turns half as far, so a bent knee or elbow is not pinched
    let best = -1;
    for (let b = 0; b < J.length; b++) { near[b] = 1e3; if (!J[b].flesh.length) continue; local(b, x, y, z); near[b] = one(J[b].flesh); if (best < 0 || near[b] < near[best]) best = b; }
    W.fill(0);
    let sum = 0;
    for (let b = 0; b < J.length; b++) if (b === best || J[b].up === best || J[best].up === b) { W[b] = Math.exp(-(near[b] - near[best]) / ((J[b].wide + J[best].wide) / 2)); sum += W[b]; }
    for (let b = 0; b < J.length; b++) W[b] /= sum;
    for (let b = 0; b < J.length; b++) { const p = J[b].up; if (p < 0 || !W[b] || !W[p]) continue; const q = Math.min(W[b], W[p]); W[J.length + b] += 2 * q; W[b] -= q; W[p] -= q; }
    const top = Array.from(W.keys()).sort((a, b) => W[b] - W[a]).slice(0, 4), t = top.reduce((a, b) => a + W[b], 0);
    for (const b of top) { sI.push(b); sW.push(W[b] / t); }
  }
  const S = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = id(i, j, k);
    for (let a = 0; a < 3; a++) {
      const in0 = F[o] < 0;
      if (in0 === F[o + S[a]] < 0) continue;
      const u = S[(a + 1) % 3], w = S[(a + 2) % 3], q = [at[o - u - w], at[o - w], at[o], at[o - u]];
      if (q.includes(-1)) continue;
      if (in0) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(sI, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sW, 4));
  geo.setIndex(idx);
  return { geo, joints: J };
}

const made: Partial<Record<PlanPart, Hide>> = {};
const moved = (s: Shape, o: V3): Shape => { const m = (p: V3): V3 => [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; return "c" in s ? { ...s, c: m(s.c) } : { ...s, a: m(s.a), b: m(s.b) }; };
/** The body without one pair, made once with its limbs held away from it. */
function body(part: PlanPart): Hide {
  const ready = made[part];
  if (ready) return ready;
  const P = bodyShapes(), names = ["pelvis", "spine", "chest", "neck", "head", ...["L", "R"].flatMap((s) => ["arm", "fore", "hand", "thigh", "shin", "foot", "toe"].map((k) => k + s))].filter((n) => !OFF[part].test(n)), J: Joint[] = [];
  for (const n of names) {
    const limb = /[LR]$/.test(n), kind = limb ? n.slice(0, -1) : n, s = n.endsWith("R") ? -1 : 1, r = REST[n], up = PARENT[n] ? names.indexOf(PARENT[n]) : -1;
    const turn = ["arm", "fore", "hand"].includes(kind) ? 55 * s : limb ? 9 * s : 0, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (turn * Math.PI) / 180);
    const from = REST[PARENT[n]], at = up < 0 ? new THREE.Vector3(...r) : new THREE.Vector3(r[0] - from[0], r[1] - from[1], r[2] - from[2]).applyQuaternion(J[up].q).add(J[up].at);
    let flesh = (P[n]?.list ?? []).map((x) => moved(x, r)), fill: Shape[] = [];
    if (kind === "pelvis") { flesh = [{ c: [0, 0.01, 0], r: [0.134, 0.1, 0.094] }, { c: [0, -0.04, -0.008], r: [0.13, 0.085, 0.088], k: 0.07 }]; fill = [{ c: [0, 0.07, 0], r: [0.136, 0.11, 0.094], k: 0.06 }, { c: [0, -0.095, 0], r: [0.1, 0.08, 0.078], k: 0.07 }]; }
    else if (kind === "spine") flesh = [{ c: [0, 0.02, 0.001], r: [0.138, 0.155, 0.095] }];
    else if (kind === "chest") { flesh = [{ c: [0, 0.13, -0.004], r: [0.156, 0.175, 0.106] }, { a: [-0.112, 0.252, -0.012], b: [0.112, 0.252, -0.012], r1: 0.056, r2: 0.056, k: 0.06 }]; fill = [1, -1].map((v): Shape => ({ a: [0.025 * v, 0.335, -0.022], b: [0.13 * v, 0.272, -0.018], r1: 0.04, r2: 0.036, k: 0.05 })); }
    else if (kind === "neck") flesh = [{ a: [0, -0.035, -0.006], b: [0, 0.085, 0.008], r1: 0.054, r2: 0.047 }];
    else if (kind === "arm") { flesh.push({ a: [0, -0.012, 0], b: [0, -0.06, 0], r1: 0.05, r2: 0.047, k: 0.03 }); fill = [{ c: [-0.012 * s, 0.002, 0], r: [0.058, 0.055, 0.054], k: 0.04 }]; }
    else if (kind === "fore") fill = [{ c: [0, 0, 0], r: [0.0365, 0.045, 0.037], k: 0.03 }];
    else if (kind === "hand") fill = [{ c: [0, -0.002, 0], r: [0.0245, 0.034, 0.0265], k: 0.022 }];
    else if (kind === "thigh") { flesh = [{ a: [-0.012 * s, -0.02, 0], b: [0, -0.35, 0], r1: 0.071, r2: 0.05 }, { c: [-0.002 * s, -0.165, 0.01], r: [0.061, 0.12, 0.065], k: 0.05 }]; fill = [{ c: [-0.014 * s, -0.005, -0.002], r: [0.068, 0.082, 0.08], k: 0.045 }]; }
    else if (kind === "shin") fill = [{ c: [0, 0.002, 0.004], r: [0.049, 0.06, 0.05], k: 0.035 }];
    else if (kind === "foot") fill = [{ c: [0, 0.012, 0], r: [0.0335, 0.05, 0.036], k: 0.03 }];
    else if (kind === "toe") fill = [{ a: [-0.008, -0.001, 0], b: [0.01, -0.002, 0], r1: 0.028, r2: 0.026, k: 0.02 }];
    J.push({ name: n, up, at, q, flesh, fill, wide: WIDE[kind], k: SOFT[kind] });
  }
  return (made[part] = hide(J, 0.012));
}

/** Below the hips of a figure without legs: one smooth tail from between his feet up into the body. */
class Tail {
  private static readonly N = 18; private static readonly R = 20;
  readonly mesh: THREE.Mesh;
  private readonly p = new Float32Array((Tail.R * Tail.N + 2) * 3);
  constructor(m: THREE.Material) {
    const { N, R } = Tail, ix: number[] = [], end = R * N;
    for (let r = 0; r < R - 1; r++) for (let k = 0; k < N; k++) { const a = r * N + k, b = r * N + ((k + 1) % N); ix.push(a, b, a + N, b, b + N, a + N); }
    for (let k = 0; k < N; k++) ix.push(end, (k + 1) % N, k, end + 1, end - N + k, end - N + ((k + 1) % N));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.p, 3));
    g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
  }
  put(p: Puppet) {
    const { N, R } = Tail, k = p.root.scale.x, q = new THREE.Quaternion();
    const at = (n: string, y = 0, z = 0) => p.bones[n].localToWorld(new THREE.Vector3(0, y, z)), axis = (x: number, z: number) => new THREE.Vector3(x, 0, z).applyQuaternion(p.bones.pelvis.getWorldQuaternion(q)).normalize();
    const px = axis(1, 0), pz = axis(0, 1);
    const two = (n: string, y = 0, z = 0) => { const a = at(`${n}L`, y, z), b = at(`${n}R`, y, z), d = a.clone().sub(b); return { c: a.add(b).multiplyScalar(0.5), w: Math.min(0.26 * k, Math.abs(d.dot(px)) / 2 + 0.075 * k), b: Math.min(0.3 * k, Math.abs(d.dot(pz)) / 2 + 0.075 * k) }; };
    const f = two("foot", -0.05, 0.03), s = two("shin"), path = new THREE.CatmullRomCurve3([f.c, s.c, at("pelvis", -0.02), at("spine", 0.05, 0.005)], false, "centripetal");
    const W = [f.w, s.w, 0.142 * k, 0.09 * k], B = [f.b, s.b, 0.1 * k, 0.06 * k], t = new THREE.Vector3(), v = new THREE.Vector3();
    const mix = (l: number[], u: number) => { const x = u * (l.length - 1), i = Math.min(l.length - 2, Math.floor(x)), e = x - i; return l[i] + (l[i + 1] - l[i]) * e * e * (3 - 2 * e); };
    for (let i = 0; i < R; i++) {
      const u = i / (R - 1), c = path.getPoint(u), close = i === 0 ? 0.55 : i === 1 ? 0.88 : 1;
      path.getTangent(Math.min(0.999, Math.max(0.001, u)), t);
      const z = new THREE.Vector3().crossVectors(t, px).normalize(), x = new THREE.Vector3().crossVectors(z, t).normalize();
      for (let n = 0; n < N; n++) { const w = (n / N) * Math.PI * 2; v.copy(c).addScaledVector(x, Math.cos(w) * mix(W, u) * close).addScaledVector(z, Math.sin(w) * mix(B, u) * close).toArray(this.p, (i * N + n) * 3); }
      if (i === 0) c.toArray(this.p, R * N * 3);
      if (i === R - 1) c.toArray(this.p, (R * N + 1) * 3);
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
    g.boundingBox = g.boundingSphere = null;
  }
}

/** One smooth figure without one pair of limbs, on a puppet's bones: call the returned `put` after every pose. */
export function onePiece(p: Puppet, part: PlanPart, color: string): { meshes: THREE.Mesh[]; put(): void } {
  const { geo, joints } = body(part), n = joints.length, m = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  const bones = Array.from({ length: 2 * n }, () => new THREE.Bone()), rest = joints.map((j) => new THREE.Matrix4().makeTranslation(-j.at.x, -j.at.y, -j.at.z)), turn = joints.map((j) => j.q.clone().invert());
  const mesh = new THREE.SkinnedMesh(geo, m);
  mesh.frustumCulled = false;
  mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  // (a rider's legs are the sides of his horse: no tail through it)
  const tail = part === "nolegs" && !p.a.mounted ? new Tail(m) : null;
  const at = joints.map(() => new THREE.Vector3()), q = joints.map(() => new THREE.Quaternion()), s = new THREE.Vector3(), half = new THREE.Quaternion(), M = new THREE.Matrix4();
  return {
    meshes: tail ? [mesh, tail.mesh] : [mesh],
    put() {
      joints.forEach((j, i) => {
        p.bones[j.name].matrixWorld.decompose(at[i], q[i], s);
        q[i].multiply(turn[i]);
        bones[i].matrixWorld.copy(M.compose(at[i], q[i], s)).multiply(rest[i]);
        if (j.up < 0) bones[n + i].matrixWorld.copy(bones[i].matrixWorld);
        else bones[n + i].matrixWorld.copy(M.compose(at[i], half.copy(q[j.up]).slerp(q[i], 0.5), s)).multiply(rest[i]);
      });
      // (picking and the frame round him ask the mesh where it is now; the sphere is asked for at every drawing, so it is not
      // measured from the skin: no part of him is farther than this from his hips)
      Object.assign(mesh, { boundingBox: null, boundingSphere: new THREE.Sphere(at[0].clone(), 1.5 * s.x) });
      tail?.put(p);
    },
  };
}
/** The figure's skin is shared by every person and stays for the next stage. */
export const isSharedSkin = (g: THREE.BufferGeometry | undefined) => Boolean(g && Object.values(made).some((x) => x.geo === g));
