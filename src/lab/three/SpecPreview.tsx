"use client";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { ComponentSpecT } from "../specSchema";
import { buildSpecObject, disposeObject, setExplode } from "./builders";

interface Props {
  spec: ComponentSpecT;
  exploded?: number;
  height?: number;
  autoRotate?: boolean;
  showPins?: boolean;
  onLayerTap?: (layer: { name: string; description?: string }) => void;
}

/** One spec on a dark stage. Orbit by dragging, tap a layer to name it. Cleans up all GL resources. */
export default function SpecPreview({ spec, exploded = 0, height = 220, autoRotate = true, showPins = false, onLayerTap }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ setExplode: (t: number) => void } | null>(null);
  const tap = useRef(onLayerTap);
  tap.current = onLayerTap;
  const explodedRef = useRef(exploded);
  explodedRef.current = exploded;

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x20242c);
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2f3a, 1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(3, 6, 4);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 1000);
    const obj = buildSpecObject(spec, { showPins });
    scene.add(obj);
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z, 8) * 1.6;
    camera.position.set(centre.x + radius, centre.y + radius * 0.7, centre.z + radius);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(centre);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 1.6;
    controls.minDistance = radius * 0.4;
    controls.maxDistance = radius * 4;
    let raf = 0, disposed = false, down: { x: number; y: number } | null = null;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; controls.autoRotate = false; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down = null; return; }
      down = null;
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(obj.children, false).find((h) => h.object.userData.partName);
      if (hit && tap.current) tap.current({ name: hit.object.userData.partName, description: hit.object.userData.description });
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);
    const resize = () => {
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    api.current = { setExplode: (t) => setExplode(obj, t) };
    setExplode(obj, explodedRef.current);
    const loop = () => {
      if (disposed) return;
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      disposeObject(obj);
      renderer.dispose();
      renderer.domElement.remove();
      api.current = null;
    };
  }, [spec, autoRotate, showPins]);

  useEffect(() => { api.current?.setExplode(exploded); }, [exploded]);

  return <div ref={host} style={{ height, width: "100%", borderRadius: 16, overflow: "hidden", background: "#20242c" }} role="img" aria-label={`3D preview of ${spec.name}`} />;
}
