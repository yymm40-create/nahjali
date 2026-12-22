// «📐 تخطيط الفيديو»: the plain grey 3D stage that draws a generation's plan (config/film-plan.ts) at any moment, in the
// browser. Deterministic — `seek(t)` always draws the same frame for the same t — so the page can play it and record it
// frame by frame. Its look is deliberately plain: the generator takes only the camera, the cuts and the blocking from it.

import * as THREE from "three";
import { actorPath, cameraAt, isNamedActor, isPlainActor, lensToFov, propAt, type PlanActor, type PlanFeature, type VideoPlan } from "@config/film-plan";
import { modelParts, type ModelPart, type PlanModel } from "@config/film-models";
import { dressPuppet, isShared, Puppet } from "./mannequin";

export interface PlanStage {
  seek(t: number): void;
  resize(w: number, h: number): void;
  dispose(): void;
}

const mat = (color: string | number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });

/** The place: ground, its lines, a goal and stands for a pitch; walls for a room or hall; two rows of buildings for a street. */
function buildPlace(scene: THREE.Scene, plan: VideoPlan) {
  const { kind, width: W, depth: D, goal } = plan.place;
  const pad = kind === "pitch" ? 12 : kind === "street" ? 4 : 2;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(W + pad * 2, D + pad * 2), mat(kind === "pitch" ? "#3f6e46" : kind === "street" ? "#55585e" : "#8a8d93"));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const white = mat("#e8e8e8");
  const line = (w: number, d: number, x: number, z: number) => {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(w, d), white);
    l.rotation.x = -Math.PI / 2;
    l.position.set(x, 0.01, z);
    scene.add(l);
  };
  if (kind === "pitch") {
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(W, D / 12), mat(i % 2 ? "#44784c" : "#3c6a43"));
      s.rotation.x = -Math.PI / 2;
      s.position.set(0, 0.005, -D / 2 + (i + 0.5) * (D / 12));
      scene.add(s);
    }
    line(W, 0.12, 0, -D / 2); line(W, 0.12, 0, D / 2); line(0.12, D, -W / 2, 0); line(0.12, D, W / 2, 0); line(W, 0.12, 0, 0);
    for (const s of [-1, 1]) {
      const z = (s * D) / 2;
      line(40.3, 0.12, 0, z - s * 16.5); line(0.12, 16.5, -20.15, z - s * 8.25); line(0.12, 16.5, 20.15, z - s * 8.25);
      line(18.3, 0.12, 0, z - s * 5.5); line(0.12, 5.5, -9.15, z - s * 2.75); line(0.12, 5.5, 9.15, z - s * 2.75);
    }
    const stand = mat("#3b4050");
    for (const [x, z, w, rot] of [[-W / 2 - 16, 0, D + 20, Math.PI / 2], [W / 2 + 16, 0, D + 20, -Math.PI / 2], [0, -D / 2 - 18, W + 20, 0], [0, D / 2 + 18, W + 20, Math.PI]] as const) {
      for (let r = 0; r < 5; r++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, 2.2), stand);
        b.rotation.y = rot;
        const out = r * 2.4 - 3;
        b.position.set(x + Math.sin(rot) * -out, 0.6 + r * 1.4, z + Math.cos(rot) * -out);
        scene.add(b);
      }
    }
  } else if (kind === "room" || kind === "hall") {
    const wall = mat("#b9bcc2", { side: THREE.DoubleSide });
    const h = kind === "hall" ? 8 : 3;
    for (const [w, x, z, ry] of [[W, 0, -D / 2, 0], [D, -W / 2, 0, Math.PI / 2], [D, W / 2, 0, -Math.PI / 2]] as const) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wall);
      m.position.set(x, h / 2, z);
      m.rotation.y = ry;
      scene.add(m);
    }
  } else if (kind === "street") {
    const block = mat("#7d828b");
    for (const s of [-1, 1]) for (let i = 0; i < Math.ceil(D / 10); i++) {
      const h = 6 + ((i * 7) % 9);
      const b = new THREE.Mesh(new THREE.BoxGeometry(6, h, 9), block);
      b.position.set(s * (W / 2 + 3), h / 2, -D / 2 + 5 + i * 10);
      scene.add(b);
    }
  }
  // no helper grid on open ground: the generator copies guide lines from the recording into the video (Higgsfield's
  // workshop: «امسح الخطوط المساعدة من المرجع قبل التوليد»)
  if (goal) {
    const post = mat("#ffffff");
    const netM = new THREE.MeshBasicMaterial({ color: "#f0f0f0", wireframe: true, transparent: true, opacity: 0.55 });
    for (const s of [-1, 1]) {
      const z = (s * D) / 2;
      for (const x of [-3.66, 3.66]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.44, 10), post);
        p.position.set(x, 1.22, z);
        scene.add(p);
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.32, 10), post);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 2.44, z);
      scene.add(bar);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(7.32, 2.44, 30, 10), netM);
      back.position.set(0, 1.22, z + s * 1.6);
      scene.add(back);
      for (const x of [-3.66, 3.66]) {
        const side = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.44, 7, 10), netM);
        side.rotation.y = Math.PI / 2;
        side.position.set(x, 1.22, z + s * 0.8);
        scene.add(side);
      }
      const top = new THREE.Mesh(new THREE.PlaneGeometry(7.32, 1.6, 30, 7), netM);
      top.rotation.x = Math.PI / 2;
      top.position.set(0, 2.44, z + s * 0.8);
      scene.add(top);
    }
  }
}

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
function buildModel(m: PlanModel): THREE.BufferGeometry {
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
type ModelMaker = (id: string | undefined) => THREE.Mesh | null;
/** The plan's models, each built once however many times it stands in the set. */
function modelMaker(plan: VideoPlan): ModelMaker {
  const built = new Map<string, THREE.BufferGeometry>();
  const material = mat("#ffffff", { vertexColors: true, side: THREE.DoubleSide });
  return (id) => {
    const m = id ? plan.models?.find((x) => x.id === id) : undefined;
    if (!m) return null;
    if (!built.has(m.id)) built.set(m.id, buildModel(m));
    const mesh = new THREE.Mesh(built.get(m.id)!, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
}

/** One piece of the set (config/film-plan.ts PLAN_FEATURES), at its real size, turned about its centre. */
function buildFeature(scene: THREE.Scene, f: PlanFeature, model: ModelMaker, keepClear: { x: number; z: number; r: number }[] = []) {
  const g = new THREE.Group();
  g.position.set(f.x, f.y ?? 0, f.z);
  g.rotation.y = (f.rot * Math.PI) / 180;
  const W = f.width, D = f.depth, H = f.height;
  const add = (m: THREE.Object3D, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); g.add(m); return m; };
  const box = (w: number, h: number, d: number, c: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o));
  switch (f.kind) {
    case "model": { const m = model(f.model); if (m) add(m); break; }
    case "trench": {
      // dug into the ground: a dark floor, its two inner walls, and the dug earth heaped along both rims
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat("#2b2520"));
      floor.rotation.x = -Math.PI / 2;
      add(floor, 0, 0.012, 0);
      for (const s of [-1, 1]) {
        const wall = new THREE.Mesh(new THREE.PlaneGeometry(D, Math.max(0.4, H)), mat("#4a3c30", { side: THREE.DoubleSide }));
        wall.rotation.y = Math.PI / 2;
        add(wall, (s * W) / 2, 0.02, 0);
        add(box(Math.min(1.6, W * 0.35), 0.55, D, "#6e5a45"), s * (W / 2 + Math.min(0.8, W * 0.18)), 0.27, 0);
      }
      break;
    }
    case "wall": add(box(W, H, Math.max(0.3, D), "#9a948a"), 0, H / 2, 0); break;
    case "building": add(box(W, H, D, "#a7a39b"), 0, H / 2, 0); break;
    case "box": add(box(W, H, D, "#8d8478"), 0, H / 2, 0); break;
    case "tent": {
      const t = new THREE.Mesh(new THREE.ConeGeometry(Math.max(W, D) / 2, H, 4), mat("#c9b89a"));
      t.rotation.y = Math.PI / 4;
      add(t, 0, H / 2, 0);
      break;
    }
    case "tree": {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, H * 0.5, 8), mat("#5c4632")), 0, H * 0.25, 0);
      add(new THREE.Mesh(new THREE.SphereGeometry(Math.max(W, D) / 2, 12, 10), mat("#4f6b45")), 0, H * 0.7, 0);
      break;
    }
    case "palm": {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, H, 8), mat("#6b5640")), 0, H / 2, 0);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(Math.max(W, D) / 2, 0.8, 9), mat("#55703f"));
      crown.rotation.x = Math.PI;
      add(crown, 0, H, 0);
      break;
    }
    case "rock": {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5), mat("#857d72"));
      r.scale.set(W, H, D);
      add(r, 0, H * 0.35, 0);
      break;
    }
    case "hill": {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat("#8a8068"));
      h.scale.set(W, H * 2, D);
      add(h);
      break;
    }
    case "water":
    case "road": {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(f.kind === "water" ? "#3d6f8f" : "#a59f92"));
      pl.rotation.x = -Math.PI / 2;
      add(pl, 0, 0.015, 0);
      break;
    }
    case "fire": add(new THREE.Mesh(new THREE.ConeGeometry(Math.max(W, D) / 2, H, 8), mat("#e8743a", { emissive: "#c2410c", emissiveIntensity: 0.8 })), 0, H / 2, 0); break;
    case "army":
    case "crowd": {
      // the owner: «الجيش تحطه مكعبات» — one small cube per man, in ranks, across its footprint (at most 1500)
      // the cube's height is the people's (seated ≈ 1, standing ≈ 1.7); a cube never stands where a character or the camera is
      const gap = f.kind === "army" ? 1.1 : 1.3;
      const ch = Math.min(2.2, Math.max(0.5, H || 1.6));
      const cols = Math.max(1, Math.floor(W / gap)), rows = Math.max(1, Math.floor(D / gap));
      const n = Math.min(1500, cols * rows);
      const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, ch, 0.55), mat(f.kind === "army" ? "#6f6a63" : "#8c8780"), n);
      const o = new THREE.Object3D();
      const cos = Math.cos(g.rotation.y), sin = Math.sin(g.rotation.y);
      let i = 0;
      for (let r = 0; r < rows && i < n; r++) for (let c = 0; c < cols && i < n; c++) {
        const lx = -W / 2 + gap / 2 + c * gap + ((r % 2) * gap) / 3, lz = -D / 2 + gap / 2 + r * gap;
        const wx = f.x + lx * cos + lz * sin, wz = f.z - lx * sin + lz * cos;
        if (keepClear.some((k) => Math.hypot(wx - k.x, wz - k.z) < k.r)) continue;
        o.position.set(lx, ch / 2, lz);
        o.updateMatrix();
        m.setMatrixAt(i++, o.matrix);
      }
      m.count = i;
      g.add(m);
      break;
    }
  }
  scene.add(g);
}

/** A horse (or camel) under a mounted character: a body, a neck and head forward, four legs. */
function buildMount(color = "#6d5a48") {
  const g = new THREE.Group();
  const m = mat(color);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.65, 1.9), m);
  body.position.y = 1.25;
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.9, 0.35), m);
  neck.position.set(0, 1.75, 0.95);
  neck.rotation.x = 0.5;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.6), m);
  head.position.set(0, 2.15, 1.3);
  g.add(body, neck, head);
  for (const [x, z] of [[-0.2, 0.75], [0.2, 0.75], [-0.2, -0.75], [0.2, -0.75]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, 0.14), m);
    leg.position.set(x, 0.47, z);
    g.add(leg);
  }
  return g;
}

interface ActorMesh { a: PlanActor; pose(t: number, look: THREE.Vector3 | null): void }

/** A character: a jointed mannequin in his colour that really moves (mannequin.ts); a holy figure stays a plain capsule. */
function buildActor(scene: THREE.Scene, a: PlanActor, duration: number, model: ModelMaker): ActorMesh {
  // a named character stands out in his own bright colour, lit a little from within; a nameless extra stays grey
  const named = isNamedActor(a);
  const mount = a.mounted ? buildMount() : null;
  if (mount) scene.add(mount);
  const place = (o: THREE.Object3D, k: { x: number; y: number; z: number; face: number }) => { o.position.set(k.x, k.y, k.z); o.rotation.y = (k.face * Math.PI) / 180; };
  if (isPlainActor(a)) {
    const h = a.height, r = Math.max(0.12, h * 0.13);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, h - 2 * r, 8, 20), named ? mat(a.color, { emissive: a.color, emissiveIntensity: 0.35 }) : mat("#cfd2d8"));
    m.castShadow = true;
    const g = new THREE.Group();
    m.position.y = h / 2 + (a.mounted ? 1.15 : 0);
    g.add(m);
    scene.add(g);
    return { a, pose(t) { const k = actorPath(a, t); place(g, k); if (mount) place(mount, k); } };
  }
  const p = new Puppet(a, duration);
  dressPuppet(p, named ? a.color : "#a9adb5", named ? 0.18 : 0);
  const held = model(a.carry);
  if (held) {
    // held by its middle, upright when the forearm is level
    held.geometry.computeBoundingBox();
    const mid = held.geometry.boundingBox!.getCenter(new THREE.Vector3());
    held.rotation.x = Math.PI / 2;
    held.position.set(0, -0.095, 0.012).sub(mid.applyEuler(held.rotation));
    p.bones.handR.add(held);
  }
  scene.add(p.root);
  return { a, pose(t, look) { p.pose(t, look); if (mount) place(mount, actorPath(a, t)); } };
}

/** Builds the stage on a canvas; the returned stage draws any moment of the plan. */
export function createPlanStage(canvas: HTMLCanvasElement, plan: VideoPlan, w: number, h: number): PlanStage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#1d2230");
  const span = Math.max(plan.place.width, plan.place.depth);
  scene.fog = new THREE.Fog("#1d2230", span * 1.2 + 40, span * 3 + 160);
  scene.add(new THREE.HemisphereLight("#dfe6ff", "#3a3f33", 1.6));
  const sun = new THREE.DirectionalLight("#ffffff", 1.6);
  sun.position.set(span * 0.4 + 10, span * 0.8 + 20, span * 0.3 + 10);
  scene.add(sun);
  buildPlace(scene, plan);
  // the shadow of whoever the camera looks at: it shows the generator which foot is on the ground
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 90 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun.target);
  const sunFrom = new THREE.Vector3(0.45, 0.8, 0.35).normalize().multiplyScalar(45);
  // the places a crowd's cubes leave empty: every spot a character passes, and every camera position near the ground
  const keepClear = [
    ...plan.actors.flatMap((a) => a.keys.map((k) => ({ x: k.x, z: k.z, r: a.mounted ? 2.2 : 1.3 }))),
    ...plan.shots.flatMap((s) => s.keys.filter((k) => k.y < 3).map((k) => ({ x: k.x, z: k.z, r: 1.4 }))),
  ];
  const model = modelMaker(plan);
  for (const f of plan.features ?? []) buildFeature(scene, f, model, keepClear);
  const actors = plan.actors.map((a) => buildActor(scene, a, plan.duration, model));
  const props = plan.props.map((p) => {
    const own = model(p.model);
    if (own) {
      scene.add(own);
      return { m: own, p };
    }
    const g = p.kind === "box" ? new THREE.BoxGeometry(p.size, p.size, p.size) : p.kind === "pole" ? new THREE.CylinderGeometry(p.size * 0.08, p.size * 0.08, p.size, 10) : new THREE.SphereGeometry(p.size / 2, 18, 12);
    const m = new THREE.Mesh(g, mat(p.kind === "ball" ? "#f4f4f4" : "#5a4632"));
    m.castShadow = true;
    scene.add(m);
    return { m, p };
  });
  const ball = props.find((q) => q.p.kind === "ball");
  scene.traverse((o) => { if (o instanceof THREE.Mesh) o.receiveShadow = true; });
  const camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 1200);
  const look = new THREE.Vector3();
  let aspect = w / h;
  return {
    seek(t: number) {
      const T = Math.max(0, Math.min(plan.duration, t));
      for (const { m, p } of props) {
        const k = propAt(p, T);
        m.position.set(k.x, p.kind === "pole" ? k.y + p.size / 2 : k.y, k.z);
      }
      // whoever has nothing else to look at follows the ball
      for (const a of actors) a.pose(T, ball ? ball.m.position : null);
      const c = cameraAt(plan, T);
      sun.target.position.set(c.lx, 0, c.lz);
      sun.position.copy(sun.target.position).add(sunFrom);
      camera.fov = lensToFov(c.lens, aspect);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      camera.position.set(c.x, c.y, c.z);
      camera.lookAt(look.set(c.lx, c.ly, c.lz));
      renderer.render(scene, camera);
    },
    resize(nw: number, nh: number) {
      aspect = nw / nh;
      renderer.setSize(nw, nh, false);
    },
    dispose() {
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!isShared(m.geometry)) m.geometry?.dispose?.();
        const mm = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mm) ? mm : mm ? [mm] : []).forEach((x) => x.dispose());
      });
      renderer.dispose();
    },
  };
}

/** The recording's size for a ratio: the long side 1024 (above every generator's minimum even at 21:9, small to upload). */
export function planVideoSize(ratio: string): { w: number; h: number } {
  const [a, b] = String(ratio || "16:9").split(":").map(Number);
  const r = a > 0 && b > 0 ? a / b : 16 / 9;
  const even = (n: number) => Math.round(n / 2) * 2;
  return r >= 1 ? { w: 1024, h: even(1024 / r) } : { w: even(1024 * r), h: 1024 };
}
