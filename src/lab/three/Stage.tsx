"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { useLab } from "../store";
import type { Connection, Part, Snapshot } from "../types";
import type { ComponentSpecT } from "../specSchema";
import { buildSpecObject, disposeObject, GRID, pinWorldPosition, placeObject, snapValue, WORLD_SCALE } from "./builders";
import { wireCurrents } from "./flow";

const STAGE_BG = 0x20242c;
const GOLD = 0xffd54f;
const ACCENT = 0xd9622b;
const TENSION = 0xd64545;
const COMPRESSION = 0x2878aa;
const OK_GREY = 0x9aa3b2;

interface Props { reduceMotion?: boolean; dataSaver?: boolean }

interface WirePath { id: string; pts: THREE.Vector3[]; len: number; cum: number[] }

function pathLength(pts: THREE.Vector3[]) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  return { len: cum[cum.length - 1], cum };
}
function pointAt(p: WirePath, d: number, out: THREE.Vector3) {
  const t = Math.max(0, Math.min(p.len, d));
  let i = 1;
  while (i < p.cum.length - 1 && p.cum[i] < t) i++;
  const seg = p.cum[i] - p.cum[i - 1] || 1;
  return out.lerpVectors(p.pts[i - 1], p.pts[i], (t - p.cum[i - 1]) / seg);
}

function fmt(v: number, unit: string) {
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toPrecision(3)} M${unit}`;
  if (a >= 1e3) return `${(v / 1e3).toPrecision(3)} k${unit}`;
  if (a >= 1 || a === 0) return `${+v.toPrecision(3)} ${unit}`;
  if (a >= 1e-3) return `${+(v * 1e3).toPrecision(3)} m${unit}`;
  return `${+(v * 1e6).toPrecision(3)} µ${unit}`;
}

export default function Stage({ reduceMotion = false, dataSaver = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current!;
    const lab = useLab;
    /* ---------- renderer / scene / camera ---------- */
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dataSaver ? 1.5 : 2));
    renderer.setClearColor(STAGE_BG);
    el.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.style.display = "block";
    const scene3 = new THREE.Scene();
    scene3.add(new THREE.HemisphereLight(0xffffff, 0x2a2f3a, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(4, 8, 5);
    scene3.add(sun);
    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.minDistance = 0.8;
    controls.maxDistance = 40;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };

    const bench = new THREE.Group();
    const partsGroup = new THREE.Group();
    const connGroup = new THREE.Group();
    const fxGroup = new THREE.Group();
    const overlayGroup = new THREE.Group();
    scene3.add(bench, partsGroup, connGroup, fxGroup, overlayGroup);

    /* ---------- state ---------- */
    const partObjs = new Map<string, THREE.Object3D>();
    const partSig = new Map<string, string>();
    let wirePaths: WirePath[] = [];
    let flowCurrents: Record<string, number> = {};
    let dots: THREE.InstancedMesh | null = null;
    const markers = new Map<string, THREE.Object3D>();
    let selRing: THREE.Mesh | null = null;
    let ghost: THREE.Object3D | null = null;
    let ghostSpec: string | null = null;
    let dragLine: THREE.Line | null = null;
    let raf = 0, last = 0, slowFrames = 0, frameCap = 0, lastDraw = 0;
    let visible = true, disposed = false, camTween: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t: number } | null = null;
    let lastView = "";
    const clock = new THREE.Clock();
    const tmp = new THREE.Vector3();
    const dummy = new THREE.Object3D();

    const invalidate = () => { if (!raf && !disposed) raf = requestAnimationFrame(frame); };

    /* ---------- bench per lab type ---------- */
    let benchType = "";
    function buildBench(labType: string) {
      if (benchType === labType) return;
      benchType = labType;
      while (bench.children.length) { const c = bench.children.pop()!; (c as THREE.Mesh).geometry?.dispose?.(); }
      if (labType === "structural") {
        const grid = new THREE.GridHelper(40, 80, 0x3a4150, 0x2b303a);
        grid.rotation.x = Math.PI / 2;
        bench.add(grid);
      } else {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(24, 0.2, 16), new THREE.MeshStandardMaterial({ color: labType === "electronics" ? 0x2e3542 : 0x333a47, roughness: 0.9 }));
        plate.position.y = -0.11;
        bench.add(plate);
        if (labType === "electronics") {
          const n = 48 * 32;
          const holes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.045, 8), new THREE.MeshBasicMaterial({ color: 0x151820 }), n);
          let k = 0;
          for (let x = -11.75; x < 12; x += 0.5) for (let z = -7.75; z < 8; z += 0.5) {
            dummy.position.set(x, 0.001, z);
            dummy.rotation.set(-Math.PI / 2, 0, 0);
            dummy.updateMatrix();
            if (k < n) holes.setMatrixAt(k++, dummy.matrix);
          }
          holes.count = k;
          bench.add(holes);
        } else {
          bench.add(new THREE.GridHelper(24, 48, 0x3a4150, 0x2b303a));
        }
      }
    }

    /* ---------- reconcile scene -> 3D ---------- */
    function partRoot(o: THREE.Object3D | null): THREE.Object3D | null {
      while (o && !o.userData.partId) o = o.parent;
      return o;
    }

    function specOf(p: Part): ComponentSpecT | undefined { return lab.getState().specs[p.spec]; }

    function placeholder(): THREE.Object3D {
      return new THREE.Mesh(new THREE.BoxGeometry(6, 6, 6), new THREE.MeshStandardMaterial({ color: 0x7a8394, wireframe: true }));
    }

    function syncParts() {
      const s = lab.getState();
      buildBench(s.labType);
      const alive = new Set<string>();
      for (const p of s.scene.parts) {
        alive.add(p.id);
        const spec = specOf(p);
        const sig = `${p.spec}|${spec ? "1" : "0"}|${s.tool === "wire" || s.tool === "probe" ? "pins" : ""}`;
        let obj = partObjs.get(p.id);
        if (!obj || partSig.get(p.id) !== sig) {
          if (obj) { partsGroup.remove(obj); disposeObject(obj); }
          const inner = spec ? buildSpecObject(spec, { showPins: s.tool === "wire" || s.tool === "probe" }) : placeholder();
          obj = new THREE.Group();
          obj.add(inner);
          obj.userData.partId = p.id;
          obj.userData.inner = inner;
          partsGroup.add(obj);
          partObjs.set(p.id, obj);
          partSig.set(p.id, sig);
        }
        if (!obj.userData.dragging) placeObject(obj, p, s.labType);
      }
      for (const [id, obj] of partObjs) if (!alive.has(id)) { partsGroup.remove(obj); disposeObject(obj); partObjs.delete(id); partSig.delete(id); }
    }

    function pinPos(partId: string, pin: string): THREE.Vector3 | null {
      const s = lab.getState();
      const part = s.scene.parts.find((p) => p.id === partId);
      if (!part) return null;
      const spec = specOf(part);
      if (!spec) return null;
      const obj = partObjs.get(partId);
      const pos: [number, number, number] = obj?.userData.dragging ? [obj.position.x / WORLD_SCALE, obj.position.y / WORLD_SCALE, obj.position.z / WORLD_SCALE] : part.pos;
      return pinWorldPosition({ pos, rot: part.rot }, spec, pin, s.labType);
    }

    function clearGroup(g: THREE.Group) {
      while (g.children.length) {
        const c = g.children.pop()! as THREE.Mesh;
        c.geometry?.dispose?.();
        const m = c.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(m)) m.forEach((x) => x.dispose()); else m?.dispose?.();
      }
    }

    function syncConnections() {
      const s = lab.getState();
      clearGroup(connGroup);
      wirePaths = [];
      const snap = s.snapshot;
      const maxForce = snap ? Math.max(1, ...s.scene.connections.map((c) => Math.abs(snap.connections[c.id]?.values.force ?? 0))) : 1;
      for (const c of s.scene.connections) {
        const a = pinPos(c.a.part, c.a.pin), b = pinPos(c.b.part, c.b.pin);
        if (!a || !b) continue;
        const selected = s.selectedConn === c.id;
        if (s.labType === "electronics" && c.kind === "wire") {
          const mid = a.clone().add(b).multiplyScalar(0.5);
          const dist = a.distanceTo(b);
          mid.y += 0.08 + Math.min(0.5, dist * 0.12);
          const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
          const pts = curve.getPoints(18);
          const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, selected ? 0.05 : 0.035, 6, false), new THREE.MeshStandardMaterial({ color: selected ? ACCENT : 0xc9ced8, roughness: 0.5 }));
          tube.userData.connId = c.id;
          connGroup.add(tube);
          const { len, cum } = pathLength(pts);
          wirePaths.push({ id: c.id, pts, len, cum });
        } else if (s.labType === "structural" && c.kind === "member") {
          const f = snap?.connections[c.id];
          const force = f?.values.force ?? 0;
          const util = Math.min(1, f?.values.utilization ?? 0);
          const col = !snap || !s.overlays.stress ? OK_GREY : force > 0 ? new THREE.Color(OK_GREY).lerp(new THREE.Color(TENSION), Math.max(0.25, util)) : new THREE.Color(OK_GREY).lerp(new THREE.Color(COMPRESSION), Math.max(0.25, util));
          const mesh = cylinderBetween(a, b, (selected ? 0.07 : 0.05) * (1 + Math.min(1, Math.abs(force) / maxForce) * 0.8), new THREE.MeshStandardMaterial({ color: col as THREE.ColorRepresentation, roughness: 0.6 }));
          mesh.userData.connId = c.id;
          connGroup.add(mesh);
          if (snap && s.overlays.stress && Math.abs(force) > 1e-6) {
            // arrows at both ends: tension pulls outward, compression pushes inward (never colour alone)
            const dir = b.clone().sub(a).normalize();
            for (const [p, sgn] of [[a, -1], [b, 1]] as const) {
              const cone = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 10), new THREE.MeshBasicMaterial({ color: force > 0 ? TENSION : COMPRESSION }));
              const out = force > 0 ? sgn : -sgn;
              cone.position.copy(p).addScaledVector(dir, out * 0.15);
              cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().multiplyScalar(out));
              connGroup.add(cone);
            }
          }
        } else {
          const line = c.kind === "belt" || c.kind === "shaft" ? cylinderBetween(a, b, c.kind === "belt" ? 0.02 : 0.05, new THREE.MeshStandardMaterial({ color: c.kind === "belt" ? 0x111111 : 0xb8bec9, metalness: 0.6, roughness: 0.4 })) : cylinderBetween(a, b, 0.015, new THREE.MeshBasicMaterial({ color: 0xffd54f }));
          line.userData.connId = c.id;
          connGroup.add(line);
        }
      }
      rebuildDots();
    }

    function cylinderBetween(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) {
      const len = a.distanceTo(b) || 0.001;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      return m;
    }

    function rebuildDots() {
      if (dots) { fxGroup.remove(dots); dots.geometry.dispose(); (dots.material as THREE.Material).dispose(); dots = null; }
      if (lab.getState().labType !== "electronics" || !wirePaths.length) return;
      const total = Math.min(900, Math.ceil(wirePaths.reduce((n, p) => n + Math.max(2, Math.ceil(p.len / 0.28)), 0)));
      dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: GOLD }), total);
      dots.count = 0;
      dots.frustumCulled = false;
      fxGroup.add(dots);
    }

    function updateDots(time: number) {
      const s = lab.getState();
      if (!dots) return;
      const on = s.overlays.flow && s.snapshot && s.labType === "electronics";
      if (!on) { dots.count = 0; dots.instanceMatrix.needsUpdate = true; return; }
      let k = 0;
      const cap = dots.instanceMatrix.count;
      for (const p of wirePaths) {
        const i = flowCurrents[p.id] ?? 0;
        const mag = Math.abs(i);
        if (mag < 1e-6) continue;
        const n = Math.max(2, Math.ceil(p.len / 0.28));
        const speed = (s.run === "running" ? 1 : 0.35) * (0.35 + Math.min(1, mag / 0.05) * 1.2) * s.speed;
        const shift = reduceMotion ? 0 : (time * speed * Math.sign(i)) % 0.28;
        for (let j = 0; j < n && k < cap; j++) {
          const d = (((j * 0.28 + shift) % p.len) + p.len) % p.len;
          pointAt(p, d, tmp);
          dummy.position.copy(tmp);
          dummy.scale.setScalar(reduceMotion ? 0.8 : 1);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          dots.setMatrixAt(k++, dummy.matrix);
        }
      }
      dots.count = k;
      dots.instanceMatrix.needsUpdate = true;
    }

    /* ---------- status, glow, motion ---------- */
    function syncStatus() {
      const s = lab.getState();
      const snap = s.snapshot;
      for (const [id, obj] of partObjs) {
        const st = snap?.parts[id];
        const status = st?.status ?? "ok";
        let m = markers.get(id);
        if (status === "ok") { if (m) { overlayGroup.remove(m); markers.delete(id); } }
        else {
          if (!m) {
            m = new THREE.Group();
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 8, 36), new THREE.MeshBasicMaterial({ color: status === "fault" ? TENSION : 0xd9a02b }));
            ring.rotation.x = Math.PI / 2;
            m.add(ring);
            // triangle warning mark above the part so the state never relies on colour alone
            const tri = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.2, 3), new THREE.MeshBasicMaterial({ color: status === "fault" ? TENSION : 0xd9a02b }));
            tri.position.y = 0.55;
            m.add(tri);
            m.userData.status = status;
            overlayGroup.add(m);
            markers.set(id, m);
          } else if (m.userData.status !== status) { overlayGroup.remove(m); markers.delete(id); continue; }
          m.position.copy(obj.position).setY(obj.position.y + 0.05);
        }
        const inner = obj.userData.inner as THREE.Object3D | undefined;
        const p = s.scene.parts.find((x) => x.id === id);
        if (inner && p) {
          // glow for lit LEDs/bulbs: scale a faint additive halo
          let halo = obj.userData.halo as THREE.Mesh | undefined;
          const lit = st?.values.lit ?? 0;
          if (lit > 0.02 && !halo) {
            halo = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), new THREE.MeshBasicMaterial({ color: ledColor(p), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
            halo.position.y = 0.3;
            obj.add(halo); obj.userData.halo = halo;
          }
          if (halo) { halo.visible = lit > 0.02; (halo.material as THREE.MeshBasicMaterial).opacity = Math.min(0.75, 0.15 + lit * 0.4); halo.scale.setScalar(1 / WORLD_SCALE * 0.0 + 1); }
          // faulted parts look scorched
          const burned = status === "fault" && (p.type === "led" || p.type === "bulb" || p.type === "resistor" || p.type === "electrolytic");
          let scorch = obj.userData.scorch as THREE.Mesh | undefined;
          if (burned && !scorch) {
            scorch = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), new THREE.MeshBasicMaterial({ color: 0x0b0b0b, transparent: true, opacity: 0.55 }));
            scorch.position.y = 0.2;
            obj.add(scorch); obj.userData.scorch = scorch;
          }
          if (scorch) scorch.visible = burned;
          // mechanical: rotate by integrated angle
          if (s.labType === "mechanical" && st?.values.angle !== undefined && ["gear", "pulley", "motor", "flywheel", "shaft"].includes(p.type)) {
            obj.rotation.y = (p.rot * Math.PI) / 180 - st.values.angle;
          }
        }
      }
      for (const [id, m] of markers) if (!partObjs.has(id)) { overlayGroup.remove(m); markers.delete(id); }
    }

    function ledColor(p: Part): number {
      const c = String(p.params.color ?? "red");
      return ({ red: 0xff3b30, green: 0x34c759, blue: 0x3b82f6, yellow: 0xffd54f, white: 0xffffff, amber: 0xffa000 } as Record<string, number>)[c] ?? 0xff3b30;
    }

    /* ---------- structural deflection ---------- */
    function applyDeflection() {
      const s = lab.getState();
      if (s.labType !== "structural" || !s.snapshot) return;
      let maxU = 0;
      for (const p of s.scene.parts) maxU = Math.max(maxU, s.snapshot.parts[p.id]?.values.u ?? 0);
      if (maxU <= 0) return;
      const exag = Math.min(500, Math.max(1, 0.5 / (maxU * 1000 * WORLD_SCALE)));
      for (const p of s.scene.parts) {
        const v = s.snapshot.parts[p.id]?.values;
        const obj = partObjs.get(p.id);
        if (!obj || obj.userData.dragging || !v || v.ux === undefined) continue;
        obj.position.set((p.pos[0] + v.ux * 1000 * exag) * WORLD_SCALE, (p.pos[1] + (v.uy ?? 0) * 1000 * exag) * WORLD_SCALE, p.pos[2] * WORLD_SCALE);
      }
    }

    /* ---------- labels overlay ---------- */
    function updateLabels() {
      const box = labels.current;
      if (!box) return;
      const s = lab.getState();
      if (!s.overlays.labels) { if (box.childElementCount) box.replaceChildren(); return; }
      const w = el.clientWidth, h = el.clientHeight;
      const items: { x: number; y: number; text: string; warn: boolean }[] = [];
      const proj = (v: THREE.Vector3) => { const q = v.clone().project(camera); return { x: (q.x * 0.5 + 0.5) * w, y: (-q.y * 0.5 + 0.5) * h, vis: q.z < 1 }; };
      for (const p of s.scene.parts) {
        const obj = partObjs.get(p.id);
        if (!obj) continue;
        const spec = s.specs[p.spec];
        const st = s.snapshot?.parts[p.id];
        let val = "";
        if (s.labType === "electronics") {
          const r = p.params.resistance, c = p.params.capacitance, v = p.params.voltage, l = p.params.inductance;
          val = typeof r === "number" && p.type !== "ground" ? fmt(r, "Ω") : typeof c === "number" ? fmt(c, "F") : typeof v === "number" ? fmt(v, "V") : typeof l === "number" ? fmt(l, "H") : "";
        } else if (s.labType === "mechanical") {
          const rpm = st?.values.rpm;
          val = rpm !== undefined ? `${Math.round(rpm)} rpm` : typeof p.params.teeth === "number" ? `${p.params.teeth}T` : "";
        }
        if (spec?.kind === "instrument") continue;
        const q = proj(obj.position.clone().setY(obj.position.y + 0.5));
        if (q.vis) items.push({ x: q.x, y: q.y, text: `${p.label ?? p.id}${val ? " · " + val : ""}`, warn: st?.status === "fault" || st?.status === "warn" });
      }
      if (s.labType === "structural" && s.snapshot) {
        for (const c of s.scene.connections) {
          const f = s.snapshot.connections[c.id]?.values.force;
          const a = pinPos(c.a.part, c.a.pin), b = pinPos(c.b.part, c.b.pin);
          if (f === undefined || !a || !b) continue;
          const q = proj(a.clone().add(b).multiplyScalar(0.5));
          if (q.vis) items.push({ x: q.x, y: q.y, text: `${f > 0 ? "T" : "C"} ${fmt(Math.abs(f), "N")}`, warn: s.snapshot.connections[c.id].status !== "ok" });
        }
      }
      while (box.childElementCount > items.length) box.lastElementChild!.remove();
      items.forEach((it, i) => {
        let d = box.children[i] as HTMLDivElement | undefined;
        if (!d) { d = document.createElement("div"); d.className = "stage-label"; box.appendChild(d); }
        d.textContent = it.text;
        d.dataset.warn = it.warn ? "1" : "0";
        d.style.transform = `translate(${it.x}px, ${it.y}px) translate(-50%, -100%)`;
      });
    }

    /* ---------- selection, highlight ---------- */
    function syncSelection(time: number) {
      const s = lab.getState();
      const sel = s.selection[0];
      if (sel && partObjs.get(sel)) {
        if (!selRing) { selRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.02, 8, 40), new THREE.MeshBasicMaterial({ color: ACCENT })); selRing.rotation.x = Math.PI / 2; overlayGroup.add(selRing); }
        selRing.visible = true;
        selRing.position.copy(partObjs.get(sel)!.position).setY(0.02);
      } else if (selRing) selRing.visible = false;
      const hl = s.highlights;
      for (const o of [...overlayGroup.children]) if (o.userData.hl) { overlayGroup.remove(o); (o as THREE.Mesh).geometry.dispose(); }
      if (hl && hl.until > Date.now()) {
        for (const id of hl.partIds) {
          const obj = partObjs.get(id);
          if (!obj) continue;
          const pulse = 1 + Math.sin(time * 6) * 0.12;
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5 * pulse, 0.035, 8, 40), new THREE.MeshBasicMaterial({ color: ACCENT }));
          ring.rotation.x = s.labType === "structural" ? 0 : Math.PI / 2;
          ring.position.copy(obj.position);
          ring.userData.hl = true;
          overlayGroup.add(ring);
        }
      }
    }

    /* ---------- camera presets ---------- */
    function sceneCentre(): THREE.Vector3 {
      const s = lab.getState();
      if (!s.scene.parts.length) return new THREE.Vector3(0, 0, 0);
      const c = new THREE.Vector3();
      s.scene.parts.forEach((p) => c.add(new THREE.Vector3(...p.pos)));
      return c.multiplyScalar(WORLD_SCALE / s.scene.parts.length);
    }
    function goView(view: string, instant = false) {
      const s = lab.getState();
      const c = sceneCentre();
      let to: THREE.Vector3;
      if (s.labType === "structural") to = view === "top" ? c.clone().add(new THREE.Vector3(0, 9, 0.01)) : c.clone().add(new THREE.Vector3(0, 0.5, 9));
      else to = view === "top" ? c.clone().add(new THREE.Vector3(0, 5.5, 0.01)) : view === "exploded" ? c.clone().add(new THREE.Vector3(1.8, 2.7, 3)) : c.clone().add(new THREE.Vector3(2.1, 2.5, 3.5));
      if (instant) { camera.position.copy(to); controls.target.copy(c); controls.update(); }
      else camTween = { from: camera.position.clone(), to, tFrom: controls.target.clone(), tTo: c, t: 0 };
      invalidate();
    }

    /* ---------- pointer interaction ---------- */
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const plane = new THREE.Plane();
    function setRay(e: PointerEvent) {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
    }
    function groundPoint(): THREE.Vector3 | null {
      const s = lab.getState();
      plane.set(s.labType === "structural" ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), 0);
      const out = new THREE.Vector3();
      return ray.ray.intersectPlane(plane, out) ? out : null;
    }
    function pickPin(): { part: string; pin: string; pos: THREE.Vector3 } | null {
      const hits = ray.intersectObjects(partsGroup.children, true);
      for (const h of hits) {
        if (h.object.userData.pin) { const root = partRoot(h.object); if (root) return { part: root.userData.partId, pin: h.object.userData.pin, pos: h.object.getWorldPosition(new THREE.Vector3()) }; }
      }
      // generous pin picking: nearest pin within a screen-space radius
      let best: { part: string; pin: string; pos: THREE.Vector3 } | null = null, bd = 0.32;
      for (const [id, obj] of partObjs) obj.traverse((o) => {
        if (!o.userData.pin) return;
        const wp = o.getWorldPosition(new THREE.Vector3());
        const d = ray.ray.distanceToPoint(wp);
        if (d < bd) { bd = d; best = { part: id, pin: o.userData.pin, pos: wp }; }
      });
      return best;
    }
    function pickPart(): string | null {
      const hits = ray.intersectObjects(partsGroup.children, true);
      for (const h of hits) { if (h.object.userData.pin && ((h.object as THREE.Mesh).material as THREE.Material).opacity < 0.01) continue; const r = partRoot(h.object); if (r) return r.userData.partId; }
      return null;
    }
    function pickConn(): string | null {
      const hits = ray.intersectObjects(connGroup.children, false);
      return hits[0]?.object.userData.connId ?? null;
    }
    function connKind(aPart: string, aPin: string, bPart: string, bPin: string): Connection["kind"] | undefined {
      const s = lab.getState();
      const pa = s.scene.parts.find((p) => p.id === aPart)!, pb = s.scene.parts.find((p) => p.id === bPart)!;
      if (s.labType === "structural") return ["support", "load"].includes(pa.type) || ["support", "load"].includes(pb.type) ? "mate" : "member";
      if (s.labType === "mechanical") {
        if (aPin === "mesh" && bPin === "mesh") return "mate";
        if (aPin === "belt" && bPin === "belt") return "belt";
        return "shaft";
      }
      return "wire";
    }

    let drag: { id: string; start: [number, number, number]; moved: boolean; offset: THREE.Vector3; downAt: number } | null = null;
    let wireFrom: { part: string; pin: string; pos: THREE.Vector3 } | null = null;
    let tapStart: { x: number; y: number; t: number; hit: string | null } | null = null;
    let lastTap = { id: "", t: 0 };

    function onDown(e: PointerEvent) {
      if (e.pointerType === "touch" && !e.isPrimary) return;
      setRay(e);
      const s = lab.getState();
      tapStart = { x: e.clientX, y: e.clientY, t: performance.now(), hit: null };
      if (s.placing) return;
      if (s.tool === "wire") {
        const pin = pickPin();
        if (pin) { wireFrom = pin; controls.enabled = false; renderer.domElement.setPointerCapture(e.pointerId); }
        return;
      }
      if (s.tool === "probe") {
        const pin = pickPin();
        if (pin) { lab.getState().setProbePick({ part: pin.part, pin: pin.pin }); ping(pin.pos); return; }
        const id = pickPart();
        if (id) { lab.getState().setProbePick({ part: id }); ping(partObjs.get(id)!.position); return; }
        const c = pickConn();
        if (c) { const conn = s.scene.connections.find((x) => x.id === c)!; lab.getState().setProbePick({ part: conn.a.part, conn: c }); }
        return;
      }
      const id = pickPart();
      tapStart.hit = id;
      if (id) {
        const obj = partObjs.get(id)!;
        const g = groundPoint();
        const part = s.scene.parts.find((p) => p.id === id)!;
        if (!s.selection.includes(id)) lab.getState().select([id]);
        drag = { id, start: [...part.pos], moved: false, offset: g ? obj.position.clone().sub(g) : new THREE.Vector3(), downAt: performance.now() };
      } else {
        const c = pickConn();
        if (c) { useLab.setState({ selectedConn: c, selection: [] }); invalidate(); tapStart.hit = c; }
      }
    }

    function ping(pos: THREE.Vector3) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 8, 24), new THREE.MeshBasicMaterial({ color: ACCENT }));
      ring.position.copy(pos);
      ring.rotation.x = Math.PI / 2;
      ring.userData.hl = true;
      overlayGroup.add(ring);
      setTimeout(() => { overlayGroup.remove(ring); ring.geometry.dispose(); invalidate(); }, 900);
      invalidate();
    }

    function onMove(e: PointerEvent) {
      const s = lab.getState();
      if (s.placing || ghost) {
        setRay(e);
        const g = groundPoint();
        if (g && ghost) { const grid = GRID[s.labType] ?? 5; ghost.position.set(snapValue(g.x / WORLD_SCALE, grid) * WORLD_SCALE, g.y, snapValue(g.z / WORLD_SCALE, grid) * WORLD_SCALE); if (s.labType === "structural") ghost.position.z = 0; invalidate(); }
      }
      if (wireFrom) {
        setRay(e);
        const pin = pickPin();
        const g = groundPoint();
        const end = pin?.pos ?? g ?? wireFrom.pos;
        if (!dragLine) { dragLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: ACCENT })); overlayGroup.add(dragLine); }
        dragLine.geometry.setFromPoints([wireFrom.pos, end]);
        (dragLine.material as THREE.LineBasicMaterial).color.setHex(pin && pin.part === wireFrom.part ? TENSION : ACCENT);
        invalidate();
        return;
      }
      if (drag) {
        setRay(e);
        const g = groundPoint();
        if (!g) return;
        const part = s.scene.parts.find((p) => p.id === drag!.id);
        if (!part) return;
        const moved = Math.hypot(e.clientX - tapStart!.x, e.clientY - tapStart!.y) > 6;
        if (!drag.moved && !moved) return;
        if (!drag.moved) { drag.moved = true; controls.enabled = false; partObjs.get(drag.id)!.userData.dragging = true; }
        const grid = GRID[s.labType] ?? 5;
        const x = snapValue((g.x + drag.offset.x) / WORLD_SCALE, grid);
        const z = snapValue((g.z + drag.offset.z) / WORLD_SCALE, grid);
        const y = snapValue((g.y + drag.offset.y) / WORLD_SCALE, grid);
        const obj = partObjs.get(drag.id)!;
        if (s.labType === "structural") obj.position.set(x * WORLD_SCALE, y * WORLD_SCALE, part.pos[2] * WORLD_SCALE);
        else obj.position.set(x * WORLD_SCALE, part.pos[1] * WORLD_SCALE, z * WORLD_SCALE);
        syncConnections();
        invalidate();
      }
    }

    function onUp(e: PointerEvent) {
      const s = lab.getState();
      controls.enabled = true;
      if (wireFrom) {
        setRay(e);
        const to = pickPin();
        const from = wireFrom;
        wireFrom = null;
        if (dragLine) { overlayGroup.remove(dragLine); dragLine.geometry.dispose(); dragLine = null; }
        if (to) {
          if (to.part === from.part) s.setStageMessage("Can't connect two pins of the same part.");
          else if (s.scene.connections.some((c) => (c.a.part === from.part && c.a.pin === from.pin && c.b.part === to.part && c.b.pin === to.pin) || (c.b.part === from.part && c.b.pin === from.pin && c.a.part === to.part && c.a.pin === to.pin))) s.setStageMessage("Those pins are already connected.");
          else s.connect({ part: from.part, pin: from.pin }, { part: to.part, pin: to.pin }, connKind(from.part, from.pin, to.part, to.pin));
        }
        invalidate();
        return;
      }
      if (drag) {
        const d = drag;
        drag = null;
        const obj = partObjs.get(d.id);
        if (obj) obj.userData.dragging = false;
        const part = s.scene.parts.find((p) => p.id === d.id);
        if (d.moved && obj && part) {
          const to: [number, number, number] = s.labType === "structural" ? [Math.round(obj.position.x / WORLD_SCALE), Math.round(obj.position.y / WORLD_SCALE), part.pos[2]] : [Math.round(obj.position.x / WORLD_SCALE), part.pos[1], Math.round(obj.position.z / WORLD_SCALE)];
          if (to[0] !== d.start[0] || to[1] !== d.start[1] || to[2] !== d.start[2]) lab.getState().commit({ t: "move_part", id: d.id, from: d.start, to });
          else { placeObject(obj, part, s.labType); syncConnections(); }
        } else if (!d.moved) {
          const now = performance.now();
          if (lastTap.id === d.id && now - lastTap.t < 320) { lab.getState().setPanel("inspector"); lastTap = { id: "", t: 0 }; }
          else lastTap = { id: d.id, t: now };
        }
        invalidate();
        return;
      }
      // taps on empty space: place a part, or clear the selection
      if (tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 6 && performance.now() - tapStart.t < 450) {
        if (s.placing) {
          setRay(e);
          const g = groundPoint();
          const spec = s.specs[s.placing];
          if (g && spec) {
            const grid = GRID[s.labType] ?? 5;
            const pos: [number, number, number] = s.labType === "structural" ? [snapValue(g.x / WORLD_SCALE, grid), snapValue(g.y / WORLD_SCALE, grid), 0] : [snapValue(g.x / WORLD_SCALE, grid), 0, snapValue(g.z / WORLD_SCALE, grid)];
            s.placePart(spec, pos);
            s.setPlacing(null);
          }
        } else if (!tapStart.hit && s.tool === "select") {
          lab.getState().select([]);
        }
      }
      tapStart = null;
      invalidate();
    }

    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    controls.addEventListener("change", invalidate);

    function syncGhost() {
      const s = lab.getState();
      if (ghostSpec !== s.placing) {
        if (ghost) { overlayGroup.remove(ghost); disposeObject(ghost); ghost = null; }
        ghostSpec = s.placing;
        const spec = s.placing ? s.specs[s.placing] : null;
        if (spec) {
          ghost = new THREE.Group();
          const inner = buildSpecObject(spec, { showPins: true });
          ghost.add(inner);
          ghost.scale.setScalar(WORLD_SCALE);
          ghost.position.set(0, 0, 0);
          overlayGroup.add(ghost);
        }
      }
    }

    /* ---------- store subscriptions ---------- */
    let prev = lab.getState();
    const unsub = lab.subscribe((s) => {
      const o = prev;
      prev = s;
      if (s.scene !== o.scene || s.specs !== o.specs || s.tool !== o.tool) { syncParts(); syncConnections(); }
      if (s.snapshot !== o.snapshot) { flowCurrents = s.labType === "electronics" ? wireCurrents(s.scene, s.snapshot) : {}; if (s.labType !== "electronics") syncConnections(); }
      if (s.scene !== o.scene) flowCurrents = s.labType === "electronics" ? wireCurrents(s.scene, s.snapshot) : {};
      if (s.selectedConn !== o.selectedConn || s.overlays.stress !== o.overlays.stress) syncConnections();
      if (s.placing !== o.placing) syncGhost();
      const viewKey = `${s.view}|${s.sceneId}`;
      if (viewKey !== lastView) { lastView = viewKey; goView(s.view, o.sceneId !== s.sceneId && !o.scene.parts.length); }
      invalidate();
    });
    syncParts(); syncConnections(); syncGhost();
    lastView = `${lab.getState().view}|${lab.getState().sceneId}`;
    goView(lab.getState().view, true);

    /* ---------- resize / visibility ---------- */
    const resize = () => {
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      invalidate();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    const vis = () => { visible = document.visibilityState === "visible"; if (visible) invalidate(); };
    document.addEventListener("visibilitychange", vis);

    /* ---------- loop (on demand) ---------- */
    function frame(now: number) {
      raf = 0;
      if (disposed || !visible) return;
      const s = lab.getState();
      const dt = Math.min(0.1, clock.getDelta());
      const time = clock.elapsedTime;
      // adaptive cap: if frames run long on weak devices fall back to 30 fps
      if (last) { const ft = now - last; slowFrames = ft > 36 ? Math.min(30, slowFrames + 1) : Math.max(0, slowFrames - 1); frameCap = slowFrames > 12 ? 33 : 0; }
      last = now;
      if (frameCap && now - lastDraw < frameCap) { raf = requestAnimationFrame(frame); return; }
      lastDraw = now;
      if (camTween) {
        camTween.t = Math.min(1, camTween.t + dt / 0.35);
        const k = 1 - Math.pow(1 - camTween.t, 3);
        camera.position.lerpVectors(camTween.from, camTween.to, k);
        controls.target.lerpVectors(camTween.tFrom, camTween.tTo, k);
        if (camTween.t >= 1) camTween = null;
      }
      controls.update();
      if (ghost && !ghost.userData.placed) { /* ghost position updated on pointer move */ }
      syncStatus();
      if (s.labType === "structural") applyDeflection();
      syncSelection(time);
      updateDots(time);
      // exploded view of the whole scene
      if (s.view === "exploded") for (const [, obj] of partObjs) { const inner = obj.userData.inner as THREE.Object3D; if (inner) explodeTo(inner, s.explode); }
      renderer.render(scene3, camera);
      updateLabels();
      const animating = (s.run === "running" && (s.overlays.flow || s.labType === "mechanical" || s.labType === "electronics")) || !!camTween || !!(s.highlights && s.highlights.until > Date.now()) || controls.enabled === false || (s.snapshot && s.labType === "electronics" && s.overlays.flow && wirePaths.length > 0 && !reduceMotion);
      if (animating) raf = requestAnimationFrame(frame);
    }
    function explodeTo(inner: THREE.Object3D, t: number) {
      inner.traverse((o) => { const base = o.userData.base as THREE.Vector3 | undefined; if (base && typeof o.userData.layer === "number") o.position.set(base.x, base.y + o.userData.layer * 14 * t, base.z); });
    }
    invalidate();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      unsub();
      ro.disconnect();
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointermove", onMove);
      controls.dispose();
      for (const [, o] of partObjs) disposeObject(o);
      clearGroup(connGroup);
      if (dots) { dots.geometry.dispose(); (dots.material as THREE.Material).dispose(); }
      renderer.dispose();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduceMotion, dataSaver]);

  return (
    <div ref={host} className="stage-host" style={{ position: "absolute", inset: 0, background: "#20242c", overflow: "hidden" }}>
      <div ref={labels} className="stage-labels" style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }} />
    </div>
  );
}

export type { Snapshot };
