// The solids of a plan's 3D models (config/film-models.ts) as one coloured shape. Used by the stage (plan-stage.ts).

import * as THREE from "three";
import { modelParts, type ModelPart, type PlanModel } from "@config/film-models";

/** A pointed arch's outline: half its width, its base and its top. */
const pointed = (r: number, y0: number, y1: number) => new THREE.Shape().moveTo(-r, y0).quadraticCurveTo(-r, y0 + (y1 - y0) * 0.6, 0, y1).quadraticCurveTo(r, y0 + (y1 - y0) * 0.6, r, y0);
/** One solid of a model at unit size: centred, or standing on its base (dome, arch). */
function solid(p: ModelPart): THREE.BufferGeometry {
  switch (p.shape) {
    case "cyl": return new THREE.CylinderGeometry(0.5 * p.top, 0.5, 1, 20);
    case "cone": return new THREE.ConeGeometry(0.5, 1, 20);
    case "sphere": return new THREE.SphereGeometry(0.5, 18, 12);
    case "dome": return new THREE.SphereGeometry(0.5, 22, 9, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1);
    case "pyramid": return new THREE.CylinderGeometry(0, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4);
    case "prism":
    case "wedge": {
      const s = new THREE.Shape();
      if (p.shape === "prism") s.moveTo(-0.5, -0.5).lineTo(0.5, -0.5).lineTo(0, 0.5);
      else s.moveTo(-0.5, -0.5).lineTo(0.5, -0.5).lineTo(-0.5, 0.5);
      const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
      return p.shape === "wedge" ? g.rotateY(Math.PI / 2) : g; // the ramp is high at +z
    }
    case "arch": {
      const s = new THREE.Shape(), t = 0.13;
      s.absellipse(0, 0, 0.5, 1, 0, Math.PI, false, 0);
      s.absellipse(0, 0, 0.5 - t, 1 - t * 1.6, Math.PI, 0, true, 0);
      return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -0.5);
    }
    case "ogive": {
      // one outline: up the outside, back along the inside
      const s = pointed(0.5, 0, 1), r = 0.37, top = 0.79;
      s.lineTo(r, 0).quadraticCurveTo(r, top * 0.6, 0, top).quadraticCurveTo(-r, top * 0.6, -r, 0);
      return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -0.5);
    }
    case "gate":
    case "portal": {
      // the doorway: straight sides to the middle, then its arch
      const s = new THREE.Shape(), r = p.top / 2, up = 0.02, top = 0.4;
      s.moveTo(-0.5, -0.5).lineTo(-r, -0.5).lineTo(-r, up);
      if (p.shape === "gate") s.absellipse(0, up, r, top - up, Math.PI, 0, true, 0);
      else s.quadraticCurveTo(-r, up + (top - up) * 0.6, 0, top).quadraticCurveTo(r, up + (top - up) * 0.6, r, up);
      s.lineTo(r, -0.5).lineTo(0.5, -0.5).lineTo(0.5, 0.5).lineTo(-0.5, 0.5);
      return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -0.5);
    }
    case "niche": {
      const wall = new THREE.CylinderGeometry(0.5, 0.5, 0.75, 20, 1, true, Math.PI / 2, Math.PI).translate(0, -0.125, 0).toNonIndexed();
      const top = new THREE.SphereGeometry(0.5, 20, 8, 0, Math.PI, 0, Math.PI / 2).rotateY(Math.PI).scale(1, 0.5, 1).translate(0, 0.25, 0).toNonIndexed();
      // the back half only, moved so its mouth is the front face, its curved side turned inwards
      const g = new THREE.BufferGeometry();
      for (const k of ["position", "normal"] as const) g.setAttribute(k, new THREE.Float32BufferAttribute([...wall.getAttribute(k).array, ...top.getAttribute(k).array].map((v) => (k === "normal" ? -v : v)), 3));
      wall.dispose();
      top.dispose();
      return g.scale(1, 1, 2).translate(0, 0, 0.5);
    }
    case "ring": return new THREE.TorusGeometry(0.44, 0.06, 8, 30).rotateX(Math.PI / 2).scale(1, 1 / 0.12, 1);
    default: return new THREE.BoxGeometry(1, 1, 1);
  }
}

/** A model of the plan as one shape with its colours, greyed a little so the coloured characters stand out. */
export function buildModel(m: PlanModel): THREE.BufferGeometry {
  const parts = modelParts(m);
  // one that could not be built stands as a plain block of its size
  if (!parts.length) parts.push({ shape: "box", top: 1, x: 0, y: m.height / 2, z: 0, w: m.width, h: m.height, d: m.depth, rx: 0, ry: 0, rz: 0, color: "#8d8478", n: 1, dx: 0, dy: 0, dz: 0 });
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), c = new THREE.Color(), grey = new THREE.Color("#8f9299"), D = Math.PI / 180;
  for (const p of parts) {
    const flat = solid(p), base = flat.index ? flat.toNonIndexed() : flat;
    c.set(p.color).lerp(grey, 0.25);
    Q.setFromEuler(new THREE.Euler(p.rx * D, p.ry * D, p.rz * D, "YXZ"));
    for (let i = 0; i < p.n; i++) {
      const g = base.clone().applyMatrix4(M4.compose(new THREE.Vector3(p.x + p.dx * i, p.y + p.dy * i, p.z + p.dz * i), Q, new THREE.Vector3(p.w, p.h, p.d)));
      const P = g.getAttribute("position").array, N = g.getAttribute("normal").array;
      for (let k = 0; k < P.length; k++) { pos.push(P[k]); nor.push(N[k]); }
      for (let k = 0; k < P.length; k += 3) col.push(c.r, c.g, c.b);
      g.dispose();
    }
    if (base !== flat) base.dispose();
    flat.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}
