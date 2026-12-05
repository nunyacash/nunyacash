// A single coin you can grab and spin. Front: a readable ticker and amount.
// Back: what a Ring transfer shows. Two thin rings orbit it and tilt with the pointer.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { faceTexture } from "./scene";

export interface CoinView {
  setTicker(t: string): void;
  setPaused(p: boolean): void;
  /** Fraction of the back face turned toward the viewer, 0..1. */
  onFace(cb: (back: boolean) => void): void;
  dispose(): void;
}

export function mountCoin(canvas: HTMLCanvasElement, opts: { reducedMotion: boolean; ticker: string }): CoinView {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 9.4);
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 4, 5);
  scene.add(key, new THREE.AmbientLight(0xffffff, 0.25));

  const geo = new THREE.CylinderGeometry(1.5, 1.5, 0.2, 96);
  geo.rotateX(Math.PI / 2);
  const edge = new THREE.MeshPhysicalMaterial({ color: 0xb8afa2, metalness: 1, roughness: 0.3, clearcoat: 0.5 });
  const front = new THREE.MeshPhysicalMaterial({ map: faceTexture("plain", opts.ticker, "1,000,000"), metalness: 0.1, roughness: 0.55, clearcoat: 0.3 });
  const backTex = faceTexture("secret", opts.ticker);
  const back = new THREE.MeshPhysicalMaterial({ map: backTex, metalness: 0.4, roughness: 0.3, clearcoat: 1, emissive: 0xffffff, emissiveMap: backTex, emissiveIntensity: 0.3 });
  // After rotateX the cylinder's caps face +z and -z: material order is [side, top(+z... ), bottom].
  const upright = (t: THREE.Texture | null, r: number) => { if (t) { t.center.set(0.5, 0.5); t.rotation = r; } };
  upright(front.map, Math.PI / 2);
  upright(backTex, -Math.PI / 2);
  const coin = new THREE.Mesh(geo, [edge, front, back]);
  const pivot = new THREE.Group();
  pivot.add(coin);
  scene.add(pivot);

  const thin = new THREE.MeshPhysicalMaterial({ color: 0x8a8275, metalness: 1, roughness: 0.4 });
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.018, 12, 200), thin);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.012, 12, 200), new THREE.MeshBasicMaterial({ color: 0xff5b23 }));
  ringA.rotation.set(1.15, 0.3, 0);
  ringB.rotation.set(-0.6, 1.2, 0.2);
  scene.add(ringA, ringB);

  // Drag to spin, with a little momentum; left alone it turns slowly.
  let rotY = -0.5, rotX = 0.18, vy = 0, vx = 0, dragging = false, lx = 0, ly = 0, idle = 0;
  const down = (e: PointerEvent) => { dragging = true; lx = e.clientX; ly = e.clientY; vy = vx = 0; canvas.setPointerCapture(e.pointerId); canvas.classList.add("grabbing"); };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lx, dy = e.clientY - ly;
    lx = e.clientX; ly = e.clientY;
    vy = dx * 0.012; vx = dy * 0.006;
    rotY += vy; rotX = Math.max(-0.7, Math.min(0.7, rotX + vx));
    idle = 0;
  };
  const up = () => { dragging = false; canvas.classList.remove("grabbing"); };
  const keydown = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") { vy = -0.12; idle = 0; }
    else if (e.key === "ArrowRight") { vy = 0.12; idle = 0; }
    else if (e.key === " " || e.key === "Enter") { e.preventDefault(); vy = 0.33; idle = 0; }
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("keydown", keydown);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = w / h < 0.9 ? 11 : 9.4;
    camera.updateProjectionMatrix();
    draw();
  }
  let faceCb: ((back: boolean) => void) | null = null;
  let lastBack: boolean | null = null;
  function draw() {
    pivot.rotation.set(rotX, rotY, 0);
    const backNow = Math.cos(rotY) < 0;
    if (backNow !== lastBack) { lastBack = backNow; faceCb?.(backNow); }
    renderer.render(scene, camera);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  let paused = false, raf = 0, last = performance.now();
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (paused) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!dragging) {
      rotY += vy; rotX += vx;
      vy *= 0.94; vx *= 0.9;
      rotX += (0.18 - rotX) * 0.03;
      idle += dt;
      if (idle > 1.2 && !opts.reducedMotion) rotY += dt * 0.45;
    }
    ringA.rotation.z += dt * 0.18;
    ringB.rotation.z -= dt * 0.11;
    draw();
  }
  resize();
  if (opts.reducedMotion) {
    // No free-running motion; redraw only while the user is turning it.
    const once = () => { if (!dragging) { rotY += vy; vy *= 0.9; } draw(); if (dragging || Math.abs(vy) > 0.001) requestAnimationFrame(once); };
    canvas.addEventListener("pointermove", () => draw());
    canvas.addEventListener("keydown", () => requestAnimationFrame(once));
    canvas.addEventListener("pointerup", () => requestAnimationFrame(once));
  } else raf = requestAnimationFrame(frame);

  return {
    setTicker(t) {
      const clean = t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) || "YOURS";
      front.map?.dispose();
      front.map = faceTexture("plain", clean, "1,000,000");
      upright(front.map, Math.PI / 2);
      front.needsUpdate = true;
      draw();
    },
    setPaused(p) { paused = p; },
    onFace(cb) { faceCb = cb; if (lastBack !== null) cb(lastBack); },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("keydown", keydown);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
