// «📐 تخطيط الفيديو»: the plain grey 3D stage that draws a generation's plan (config/film-plan.ts) at any moment, in the
// browser. Deterministic — `seek(t)` always draws the same frame for the same t — so the page can play it and record it
// frame by frame. Its look is deliberately plain: the generator takes only the camera, the cuts and the blocking from it.

import * as THREE from "three";
import { actorAt, cameraAt, lensToFov, propAt, type PlanActor, type VideoPlan } from "@config/film-plan";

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
  } else {
    const grid = new THREE.GridHelper(Math.max(W, D) + pad * 2, Math.round((Math.max(W, D) + pad * 2) / 2), 0x6b6e75, 0x6b6e75);
    grid.position.y = 0.01;
    scene.add(grid);
  }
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

interface ActorMesh { root: THREE.Group; body: THREE.Group; a: PlanActor }

/** A character: a capsule in his colour, a head, and a small nose so his facing reads. */
function buildActor(scene: THREE.Scene, a: PlanActor): ActorMesh {
  const h = a.height;
  const root = new THREE.Group();
  const body = new THREE.Group();
  const r = Math.max(0.12, h * 0.12);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(r, h * 0.62 - 2 * r, 6, 14), mat(a.color));
  torso.position.y = h * 0.31 + 0.02;
  const head = new THREE.Mesh(new THREE.SphereGeometry(h * 0.085, 16, 12), mat("#cfcfcf"));
  head.position.y = h * 0.62 + h * 0.1;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(h * 0.03, h * 0.07, 8), mat("#cfcfcf"));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, h * 0.72, h * 0.1);
  body.add(torso, head, nose);
  root.add(body);
  scene.add(root);
  return { root, body, a };
}

function poseActor(m: ActorMesh, t: number) {
  const k = actorAt(m.a, t);
  m.root.position.set(k.x, k.y, k.z);
  m.root.rotation.y = (k.face * Math.PI) / 180;
  const b = m.body;
  b.rotation.set(0, 0, 0);
  b.scale.set(1, 1, 1);
  b.position.set(0, 0, 0);
  if (k.pose === "walk") b.rotation.x = 0.06;
  else if (k.pose === "run") b.rotation.x = 0.22;
  else if (k.pose === "kick") b.rotation.x = -0.25;
  else if (k.pose === "crouch") b.scale.y = 0.68;
  else if (k.pose === "sit") b.scale.y = 0.58;
  else if (k.pose === "jump") b.rotation.x = 0.12;
  else if (k.pose === "fall" || k.pose === "lie") {
    b.rotation.x = Math.PI / 2;
    b.position.y = m.a.height * 0.12;
  }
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
  const actors = plan.actors.map((a) => buildActor(scene, a));
  const props = plan.props.map((p) => {
    const g = p.kind === "box" ? new THREE.BoxGeometry(p.size, p.size, p.size) : p.kind === "pole" ? new THREE.CylinderGeometry(p.size * 0.08, p.size * 0.08, p.size, 10) : new THREE.SphereGeometry(p.size / 2, 18, 12);
    const m = new THREE.Mesh(g, mat(p.kind === "ball" ? "#f4f4f4" : "#5a4632"));
    scene.add(m);
    return { m, p };
  });
  const camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 1200);
  const look = new THREE.Vector3();
  let aspect = w / h;
  return {
    seek(t: number) {
      const T = Math.max(0, Math.min(plan.duration, t));
      for (const a of actors) poseActor(a, T);
      for (const { m, p } of props) {
        const k = propAt(p, T);
        m.position.set(k.x, p.kind === "pole" ? k.y + p.size / 2 : k.y, k.z);
      }
      const c = cameraAt(plan, T);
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
        m.geometry?.dispose?.();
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
