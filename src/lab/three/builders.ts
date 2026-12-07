import * as THREE from "three";
import type { ComponentSpecT, ShapePartT } from "../specSchema";
import type { Part } from "../types";

/** Data units are millimetres. One render unit = 100 mm. */
export const WORLD_SCALE = 0.01;

const geoCache = new Map<string, THREE.BufferGeometry>();
const matCache = new Map<string, THREE.MeshStandardMaterial>();

function material(color: string, metal = 0, opacity = 1): THREE.MeshStandardMaterial {
  const key = `${color}|${metal}|${opacity}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color, metalness: metal, roughness: metal > 0.5 ? 0.35 : 0.7,
      transparent: opacity < 1, opacity, side: opacity < 1 ? THREE.DoubleSide : THREE.FrontSide,
    });
    matCache.set(key, m);
  }
  return m;
}

/** Spur gear outline extruded to `height`. Teeth are trapezoids around the pitch circle. */
export function gearGeometry(radius: number, teeth: number, height: number, toothDepth?: number): THREE.BufferGeometry {
  const depth = toothDepth ?? Math.max(radius * 0.18, 0.5);
  const outer = radius, root = radius - depth;
  const shape = new THREE.Shape();
  const pitch = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * pitch;
    const pts: [number, number][] = [
      [root, a], [outer, a + pitch * 0.18], [outer, a + pitch * 0.42], [root, a + pitch * 0.6],
    ];
    pts.forEach(([r, ang], k) => {
      const x = Math.cos(ang) * r, y = Math.sin(ang) * r;
      if (i === 0 && k === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    });
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, Math.max(root * 0.22, 0.4), 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -height / 2);
  g.rotateX(-Math.PI / 2); // axis along +y like the other cylindrical shapes
  return g;
}

export function shapeGeometry(p: ShapePartT, specKey: string): THREE.BufferGeometry {
  const key = `${specKey}|${p.name}|${p.shape}|${p.size ?? ""}|${p.radius ?? ""}|${p.height ?? ""}|${p.tube ?? ""}|${p.teeth ?? ""}|${JSON.stringify(p.profile ?? "")}`;
  const cached = geoCache.get(key);
  if (cached) return cached;
  let g: THREE.BufferGeometry;
  const r = p.radius ?? 1, h = p.height ?? 1;
  switch (p.shape) {
    case "box": case "plate": { const [w, hh, d] = p.size ?? [1, 1, 1]; g = new THREE.BoxGeometry(w, hh, d); break; }
    case "cylinder": g = new THREE.CylinderGeometry(r, r, h, 28); break;
    case "sphere": g = new THREE.SphereGeometry(r, 24, 16); break;
    case "cone": g = new THREE.ConeGeometry(r, h, 28); break;
    case "torus": g = new THREE.TorusGeometry(r, p.tube ?? r * 0.25, 12, 28); g.rotateX(Math.PI / 2); break;
    case "lathe": g = new THREE.LatheGeometry((p.profile ?? [[1, 0], [1, 1]]).map(([x, y]) => new THREE.Vector2(x, y)), 28); break;
    case "gear": g = gearGeometry(r, p.teeth ?? 20, h, p.tube); break;
  }
  geoCache.set(key, g);
  return g;
}

export const EXPLODE_STEP = 14; // mm of separation per layer at explode = 1

/** Build one spec into a group of meshes (mm units; the caller applies WORLD_SCALE). */
export function buildSpecObject(spec: ComponentSpecT, opts: { showPins?: boolean } = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = spec.id;
  const specKey = `${spec.id}@${spec.name}`;
  spec.parts.forEach((p, i) => {
    const mesh = new THREE.Mesh(shapeGeometry(p, specKey), material(p.color, p.metal ?? 0, p.opacity ?? 1));
    mesh.position.set(...p.at);
    if (p.rotate) mesh.rotation.set(...(p.rotate.map((d) => (d * Math.PI) / 180) as [number, number, number]));
    mesh.name = p.name;
    mesh.userData = { partName: p.name, description: p.description, layer: p.layer, base: mesh.position.clone(), index: i };
    root.add(mesh);
  });
  spec.pins.forEach((pin) => {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(3, 10, 8),
      new THREE.MeshBasicMaterial({ color: pin.polarity === "+" ? "#d64545" : pin.polarity === "-" ? "#2878aa" : "#ffd54f", transparent: true, opacity: opts.showPins ? 0.95 : 0.0001, depthTest: !opts.showPins }),
    );
    s.position.set(...pin.at);
    s.name = `pin:${pin.name}`;
    s.userData = { pin: pin.name, polarity: pin.polarity };
    root.add(s);
  });
  root.userData.specId = spec.id;
  return root;
}

/** Separate layers along +y by `t` in 0..1. t = 0 restores the base positions exactly. */
export function setExplode(root: THREE.Object3D, t: number): void {
  root.traverse((o) => {
    const base = o.userData.base as THREE.Vector3 | undefined;
    if (!base || typeof o.userData.layer !== "number") return;
    if (t <= 0) o.position.copy(base);
    else o.position.set(base.x, base.y + o.userData.layer * EXPLODE_STEP * t, base.z);
  });
}

export function disposeObject(o: THREE.Object3D): void {
  // Geometries and materials are shared via caches; only dispose pin materials created per instance.
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh && m.name.startsWith("pin:")) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });
}

export function clearCaches(): void {
  geoCache.forEach((g) => g.dispose());
  geoCache.clear();
  matCache.forEach((m) => m.dispose());
  matCache.clear();
}

/** Rotation convention: electronics/mechanical rotate about vertical y, structural about z. Scene y is up for structural. */
export function placeObject(obj: THREE.Object3D, part: Pick<Part, "pos" | "rot">, labType: string): void {
  const [x, y, z] = part.pos;
  const rad = (part.rot * Math.PI) / 180;
  if (labType === "structural") {
    obj.position.set(x * WORLD_SCALE, y * WORLD_SCALE, z * WORLD_SCALE);
    obj.rotation.set(0, 0, rad);
  } else {
    obj.position.set(x * WORLD_SCALE, y * WORLD_SCALE, z * WORLD_SCALE);
    obj.rotation.set(0, rad, 0);
  }
  obj.scale.setScalar(WORLD_SCALE);
}

/** Pin position in WORLD (render) units for a placed part. */
export function pinWorldPosition(part: Pick<Part, "pos" | "rot">, spec: ComponentSpecT, pinName: string, labType = "electronics"): THREE.Vector3 | null {
  const pin = spec.pins.find((p) => p.name === pinName);
  if (!pin) return null;
  const v = new THREE.Vector3(...pin.at);
  const rad = (part.rot * Math.PI) / 180;
  if (labType === "structural") v.applyAxisAngle(new THREE.Vector3(0, 0, 1), rad);
  else v.applyAxisAngle(new THREE.Vector3(0, 1, 0), rad);
  v.add(new THREE.Vector3(...part.pos)).multiplyScalar(WORLD_SCALE);
  return v;
}

export function snapValue(v: number, grid: number): number { return Math.round(v / grid) * grid; }
export const GRID: Record<string, number> = { electronics: 5, mechanical: 10, structural: 50 };
export function snapPos(pos: [number, number, number], labType: string): [number, number, number] {
  const g = GRID[labType] ?? 5;
  return [snapValue(pos[0], g), pos[1], snapValue(pos[2], g)];
}
