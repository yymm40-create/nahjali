// «📐 تخطيط الفيديو»: the plain 3D stage that draws a generation's plan (config/film-plan.ts) at any moment, in the
// browser. Deterministic — `seek(t)` always draws the same frame for the same t — so the page can play it and record it
// frame by frame. Its look is deliberately plain: the generator takes the camera, the cuts, the places and what the jointed
// figures do and how fast (every new plan since 30 December 2026), never the look itself. The GENERAL look, a choice on the
// plan, gives it nothing but the paths: light grey, each person one smooth piece on the mannequin's hidden bones, no
// shadows, and a slight blur. «بدون يدين بس» and «بدون رجول بس» are the same grey, with one pair of limbs left on him.

import * as THREE from "three";
import { actorPath, cameraAt, isGeneralPlan, isNamedActor, isPlainActor, lensToFov, PLACE_LAYER, planPart, propAt, type PlanActor, type PlanFeature, type PlanPart, type VideoPlan } from "@config/film-plan";
import { buildModel } from "./model-mesh";
import { dressPuppet, holdOnly, isShared, Puppet } from "./mannequin";
import { isSharedSkin, onePiece } from "./one-skin";

export interface PlanStage {
  seek(t: number): void;
  resize(w: number, h: number): void;
  dispose(): void;
  /** the layer drawn at a point of the picture (−1…1, y up), as the last `seek` drew it */
  pick(x: number, y: number): string | null;
  /** a frame around a layer, on the page only (never in a recording); drawn at the next `seek` */
  mark(uid: string | null): void;
}

const mat = (color: string | number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });

// ─────────────── the general look ───────────────

/** Its greys (the ones of the approved HappyWan video): the set light, the people dark, what they follow darkest. */
const GREY = { air: "#d2d2d2", set: "#b9b9b9", crowd: "#8f8f8f", body: "#5a5a5a", held: "#6f6f6f", prop: "#3c3c3c" } as const;
type GreyPart = "crowd" | "body" | "held" | "prop";
/** Marks an object (and all under it) as something other than the set, for the greys. */
const part = <T extends THREE.Object3D>(o: T, p: GreyPart) => { o.userData.grey = p; return o; };

/** Everything of the scene in flat grey: the set keeps only how light or dark each piece is (lines, a road, a trench). */
function paintGrey(scene: THREE.Scene) {
  const made = new Map<string, THREE.MeshLambertMaterial>();
  const paint = (o: THREE.Object3D, from: GreyPart | undefined) => {
    const p = (o.userData.grey as GreyPart | undefined) ?? from;
    if (o instanceof THREE.Mesh) {
      const old = o.material as THREE.MeshStandardMaterial;
      const lum = old.vertexColors ? 0.5 : new THREE.Color().copy(old.color).convertLinearToSRGB().toArray().reduce((n, v) => n + v / 3, 0);
      const g = Math.round((0.6 + 0.28 * lum) * 255);
      const color = p ? GREY[p] : old.vertexColors ? GREY.set : `rgb(${g},${g},${g})`;
      const key = `${color}|${old.side}|${old.wireframe}`;
      if (!made.has(key)) made.set(key, new THREE.MeshLambertMaterial({ color, side: old.side, wireframe: old.wireframe, transparent: old.transparent, opacity: old.opacity }));
      old.dispose();
      o.material = made.get(key)!;
    }
    o.children.forEach((c) => paint(c, p));
  };
  paint(scene, undefined);
}

/** A slight blur over the finished frame: no edge or shape of the plan is sharp enough to be copied. */
function softFrame(renderer: THREE.WebGLRenderer, w: number, h: number) {
  const rt = () => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
  const [a, b] = [rt(), rt()];
  const pass = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, dir: { value: new THREE.Vector2() }, sigma: { value: 1 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `uniform sampler2D map; uniform vec2 dir; uniform float sigma; varying vec2 vUv;
      void main() {
        vec3 sum = vec3(0.0); float total = 0.0;
        for (int i = -8; i <= 8; i++) { float x = float(i), k = exp(-0.5 * x * x / (sigma * sigma)); sum += texture2D(map, vUv + dir * x).rgb * k; total += k; }
        gl_FragColor = vec4(sum / total, 1.0);
        #include <colorspace_fragment>
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const screen = new THREE.Scene(), eye = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pass);
  quad.frustumCulled = false;
  screen.add(quad);
  let W = w, H = h;
  const run = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget | null, x: number, y: number) => {
    pass.uniforms.map.value = from.texture;
    pass.uniforms.dir.value.set(x, y);
    renderer.setRenderTarget(to);
    renderer.render(screen, eye);
  };
  return {
    render(scene: THREE.Scene, camera: THREE.Camera) {
      pass.uniforms.sigma.value = Math.max(0.6, (1.6 * Math.min(W, H)) / 720);
      renderer.setRenderTarget(a);
      renderer.render(scene, camera);
      run(a, b, 1 / W, 0);
      run(b, null, 0, 1 / H);
    },
    resize(nw: number, nh: number) { [W, H] = [nw, nh]; a.setSize(nw, nh); b.setSize(nw, nh); },
    dispose() { a.dispose(); b.dispose(); pass.dispose(); quad.geometry.dispose(); },
  };
}

/** One smooth body: a peg from the feet to the neck, an egg head, and a small nose that only tells where he looks. */
function buildPeg(scene: THREE.Scene, p: Puppet, mounted: boolean) {
  const k = p.a.height / 1.75, r = 0.105 * k, m = mat(GREY.body);
  const line = [[0.001, 0], [0.13, 0.01], [0.155, 0.12], [0.15, 0.4], [0.18, 0.62], [0.225, 0.84], [0.17, 0.95], [0.06, 1], [0.001, 1.01]].map(([x, y]) => new THREE.Vector2(x * k * 1.05, y));
  const body = part(new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(line).getPoints(40), 28), m), "body");
  const head = part(new THREE.Group(), "body");
  const egg = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 28, 20), m);
  egg.scale.set(0.95, 1.1, 1);
  egg.position.y = r * 0.9;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(r * 0.2, r * 0.5, 14), m);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, r * 0.85, r * 1.25);
  head.add(egg, nose);
  scene.add(body, head);
  const up = new THREE.Vector3(0, 1, 0), low = new THREE.Vector3(), q = new THREE.Vector3(), way = new THREE.Vector3();
  const at = (b: string, v: THREE.Vector3) => v.setFromMatrixPosition(p.bones[b].matrixWorld);
  return () => {
    // a rider's body starts at the saddle: his legs are the horse's sides
    if (mounted) at("pelvis", low);
    else at("footL", low).add(at("footR", q)).multiplyScalar(0.5);
    at("neck", way).sub(low);
    const len = Math.max(0.2, way.length());
    // the bones stand on their ankles: the peg goes down to the ground
    const foot = mounted ? 0.12 * k : 0.08 * k;
    way.normalize();
    body.position.copy(low).addScaledVector(way, -foot);
    body.position.y = Math.max(0.01, body.position.y);
    body.quaternion.setFromUnitVectors(up, way);
    body.scale.set(1, len + foot, 1);
    at("head", head.position);
    p.bones.head.getWorldQuaternion(head.quaternion);
  };
}

/** The place: ground, its lines, a goal and stands for a pitch; walls for a room or hall; two rows of buildings for a street. */
function buildPlace(scene: THREE.Scene, plan: VideoPlan) {
  const { kind, width: W, depth: D, goal } = plan.place;
  const pad = kind === "pitch" ? 12 : kind === "street" ? 4 : 2;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(W + pad * 2, D + pad * 2), mat(kind === "pitch" ? "#3f6e46" : kind === "street" ? "#55585e" : "#8a8d93"));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  // (all but the ground is the place's own layer)
  const root = scene;
  scene = new THREE.Group() as unknown as THREE.Scene;
  scene.userData.place = true;
  root.add(scene);
  const white = mat("#e8e8e8");
  const line = (w: number, d: number, x: number, z: number) => {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(w, d), white);
    l.rotation.x = -Math.PI / 2;
    l.position.set(x, 0.01, z);
    scene.add(l);
  };
  if (kind === "pitch") {
    // (the general look has no mowing stripes: they read as a pattern to copy)
    for (let i = 0; i < (isGeneralPlan(plan) || planPart(plan) ? 0 : 12); i++) {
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
      // the owner: «الجيش تحطه مكعبات» — one small cube per man, in ranks, across its footprint
      // the cube's height is the people's (seated ≈ 1, standing ≈ 1.7); a cube never stands where a character or the camera is
      const gap = f.kind === "army" ? 1.1 : 1.3;
      const ch = Math.min(2.2, Math.max(0.5, H || 1.6));
      const cols = Math.max(1, Math.floor(W / gap)), rows = Math.max(1, Math.floor(D / gap));
      const n = Math.min(50000, cols * rows);
      const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, ch, 0.55), mat(f.kind === "army" ? "#6f6a63" : "#8c8780"), n);
      part(m, "crowd");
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
function buildActor(scene: THREE.Scene, a: PlanActor, duration: number, model: ModelMaker, general = false, limbs?: PlanPart): ActorMesh {
  // a named character stands out in his own bright colour, lit a little from within; a nameless extra stays grey
  const named = isNamedActor(a);
  const mount = a.mounted ? part(buildMount(), "held") : null;
  if (mount) scene.add(mount);
  const place = (o: THREE.Object3D, k: { x: number; y: number; z: number; face: number }) => { o.position.set(k.x, k.y, k.z); o.rotation.y = (k.face * Math.PI) / 180; };
  if (isPlainActor(a)) {
    const h = a.height, r = Math.max(0.12, h * 0.13);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, h - 2 * r, 8, 20), named ? mat(a.color, { emissive: a.color, emissiveIntensity: 0.35 }) : mat("#cfd2d8"));
    m.castShadow = true;
    const g = part(new THREE.Group(), "body");
    m.position.y = h / 2 + (a.mounted ? 1.15 : 0);
    g.add(m);
    scene.add(g);
    return { a, pose(t) { const k = actorPath(a, t); place(g, k); if (mount) place(mount, k); } };
  }
  const p = new Puppet(a, duration);
  // the general look: the same bones, but only one smooth piece on them (and what he holds)
  // (with one pair of limbs off: one skin with the other pair; with no hands, what they hold would float, so it stays out)
  const figure = limbs ? onePiece(p, limbs, GREY.body) : null;
  if (figure) scene.add(...figure.meshes.map((m) => part(m, "body")));
  const peg = figure ? figure.put : general ? buildPeg(scene, p, a.mounted) : null;
  const empty = limbs === "noarms";
  if (!peg) dressPuppet(p, named ? a.color : "#8b919d", named ? 0.18 : 0);
  else if (!empty) holdOnly(p);
  part(p.root, "held");
  const held = empty ? null : model(a.carry);
  if (held) {
    // held by its middle, upright when the forearm is level
    held.geometry.computeBoundingBox();
    const mid = held.geometry.boundingBox!.getCenter(new THREE.Vector3());
    held.rotation.x = Math.PI / 2;
    held.position.set(0, -0.095, 0.012).sub(mid.applyEuler(held.rotation));
    p.bones.handR.add(held);
  }
  scene.add(p.root);
  return { a, pose(t, look) { p.pose(t, look); peg?.(); if (mount) place(mount, actorPath(a, t)); } };
}

/** Builds the stage on a canvas; the returned stage draws any moment of the plan. */
export function createPlanStage(canvas: HTMLCanvasElement, plan: VideoPlan, w: number, h: number): PlanStage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const limbs = planPart(plan), general = isGeneralPlan(plan) || Boolean(limbs), air = general ? GREY.air : "#1d2230";
  scene.background = new THREE.Color(air);
  const span = Math.max(plan.place.width, plan.place.depth);
  scene.fog = general ? new THREE.Fog(air, 12, span * 1.5 + 150) : new THREE.Fog(air, span * 1.2 + 40, span * 3 + 160);
  if (!general) scene.add(new THREE.HemisphereLight("#dfe6ff", "#3a3f33", 1.6));
  const sun = new THREE.DirectionalLight("#ffffff", 1.6);
  sun.position.set(span * 0.4 + 10, span * 0.8 + 20, span * 0.3 + 10);
  if (general) {
    const side = new THREE.DirectionalLight("#ffffff", 1.5);
    side.position.set(4, 7, 5);
    scene.add(new THREE.HemisphereLight("#ffffff", "#6b6b6b", 2.1), side);
  } else scene.add(sun);
  // each layer's own objects: what `build` adds to the scene
  const layers = new Map<string, THREE.Object3D[]>();
  const layer = <T,>(uid: string | undefined, build: () => T): T => { const n = scene.children.length, made = build(); if (uid) layers.set(uid, scene.children.slice(n)); return made; };
  buildPlace(scene, plan);
  layers.set(PLACE_LAYER, scene.children.filter((o) => o.userData.place));
  // the shadow of whoever the camera looks at: it shows the generator which foot is on the ground
  renderer.shadowMap.enabled = !general;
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
  // (a plant or a fire drawn from balls and cones comes out of the generator as balls and cones: only a plan saved before
  // the looks still has them)
  // (a tree, a palm or a fire in the plan was left out here in silence, so one the person asked for never appeared: the
  // planner leaves them out by himself unless they are asked for)
  for (const f of plan.features ?? []) layer(f.uid, () => buildFeature(scene, f, model, keepClear));
  const actors = plan.actors.map((a) => layer(a.uid, () => buildActor(scene, a, plan.duration, model, general, limbs)));
  const props = plan.props.map((p) => layer(p.uid, () => {
    const own = model(p.model);
    if (own) {
      scene.add(part(own, "prop"));
      return { m: own, p };
    }
    const g = p.kind === "box" ? new THREE.BoxGeometry(p.size, p.size, p.size) : p.kind === "pole" ? new THREE.CylinderGeometry(p.size * 0.08, p.size * 0.08, p.size, 10) : new THREE.SphereGeometry(p.size / 2, 18, 12);
    const m = new THREE.Mesh(g, mat(p.kind === "ball" ? "#f4f4f4" : "#5a4632"));
    m.castShadow = true;
    scene.add(part(m, "prop"));
    return { m, p };
  }));
  const ball = props.find((q) => q.p.kind === "ball");
  scene.traverse((o) => { if (o instanceof THREE.Mesh) o.receiveShadow = true; });
  if (general) paintGrey(scene);
  const soft = general ? softFrame(renderer, w, h) : null;
  const camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 1200);
  const look = new THREE.Vector3();
  let aspect = w / h;
  let marked: string | null = null;
  const box = new THREE.Box3(), frame = new THREE.Box3Helper(box, new THREE.Color("#ffb300"));
  frame.visible = false;
  (frame.material as THREE.LineBasicMaterial).depthTest = false;
  frame.renderOrder = 10;
  const ray = new THREE.Raycaster();
  return {
    pick(x: number, y: number) {
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      let best: { uid: string; d: number } | null = null;
      for (const [uid, objects] of layers) {
        const hit = ray.intersectObjects(objects.filter((o) => o.visible), true)[0];
        if (hit && (!best || hit.distance < best.d)) best = { uid, d: hit.distance };
      }
      return best?.uid ?? null;
    },
    mark(uid: string | null) {
      marked = uid && layers.has(uid) ? uid : null;
      if (marked && !frame.parent) scene.add(frame);
    },
    seek(t: number) {
      const T = Math.max(0, Math.min(plan.duration, t));
      for (const { m, p } of props) {
        const k = propAt(p, T);
        m.position.set(k.x, p.kind === "pole" ? k.y + p.size / 2 : k.y, k.z);
      }
      // whoever has nothing else to look at follows the ball
      for (const a of actors) a.pose(T, ball ? ball.m.position : null);
      const hide = (plan.shots.find((s) => T < s.to) ?? plan.shots[plan.shots.length - 1])?.hide;
      for (const [uid, objects] of layers) { const on = !hide?.includes(uid); for (const o of objects) o.visible = on; }
      frame.visible = Boolean(marked) && !hide?.includes(marked!);
      if (frame.visible) { box.makeEmpty(); for (const o of layers.get(marked!)!) box.expandByObject(o); box.expandByScalar(0.04); }
      const c = cameraAt(plan, T);
      sun.target.position.set(c.lx, 0, c.lz);
      sun.position.copy(sun.target.position).add(sunFrom);
      camera.fov = lensToFov(c.lens, aspect);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      camera.position.set(c.x, c.y, c.z);
      camera.lookAt(look.set(c.lx, c.ly, c.lz));
      if (soft) soft.render(scene, camera);
      else renderer.render(scene, camera);
    },
    resize(nw: number, nh: number) {
      aspect = nw / nh;
      renderer.setSize(nw, nh, false);
      soft?.resize(nw, nh);
    },
    dispose() {
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!isShared(m.geometry) && !isSharedSkin(m.geometry)) m.geometry?.dispose?.();
        const mm = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mm) ? mm : mm ? [mm] : []).forEach((x) => x.dispose());
      });
      soft?.dispose();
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
