import "@fontsource/instrument-sans/500.css";
import "@fontsource/instrument-sans/600.css";
import "@fontsource/instrument-sans/700.css";
import "@fontsource/dm-mono/500.css";
import "@fontsource/caveat/600.css";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mountHero } from "../src/hero/scene";

const kind = new URLSearchParams(location.search).get("a") ?? "pfp";
const stage = document.getElementById("stage")!;
const [W, H] = kind === "banner" ? [1500, 500] : [1000, 1000];
stage.style.width = W + "px";
stage.style.height = H + "px";
const canvas = document.createElement("canvas");
stage.appendChild(canvas);
stage.insertAdjacentHTML("beforeend", '<div class="grain"></div>');

function pfp() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.62;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 16.5);

  const g = new THREE.Group();
  g.rotation.set(0.2, -0.3, 0.03);
  scene.add(g);
  const metal = new THREE.MeshPhysicalMaterial({ color: 0x9e968a, metalness: 1, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.15 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.62, 96, 256), metal);
  g.add(ring);
  const innerLine = new THREE.Mesh(new THREE.TorusGeometry(2.08, 0.035, 16, 256), new THREE.MeshBasicMaterial({ color: 0xff5b23, toneMapped: false }));
  g.add(innerLine);
  // The redaction bar, struck through the ring.
  const bar = new THREE.Mesh(new RoundedBoxGeometry(7.9, 1.3, 0.55, 6, 0.22), new THREE.MeshPhysicalMaterial({ color: 0xff5b23, emissive: 0xff4a12, emissiveIntensity: 0.9, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.2 }));
  bar.rotation.z = -0.02;
  g.add(bar);
  // Particles inside.
  const N = 1800, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const r = Math.sqrt(Math.random()) * 2.0, a = Math.random() * Math.PI * 2;
    pos.set([Math.cos(a) * r, Math.sin(a) * r, (Math.random() - 0.5) * 0.3], i * 3);
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xff8a5c, size: 0.035, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })));
  const key = new THREE.DirectionalLight(0xfff3e6, 0.9); key.position.set(4, 6, 8);
  const rim = new THREE.PointLight(0xff5b23, 30, 30, 2); rim.position.set(-5, -3, 3);
  scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.12));

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.38, 0.5, 0.93));
  composer.addPass(new OutputPass());
  composer.render();
  (window as any).__ready = true;
}

function banner() {
  stage.insertAdjacentHTML("beforeend", `<div class="cshade"></div><div class="ccopy">
    <p class="cword">nunya<span>.</span></p>
    <p class="ctag">launch on Montra Markets. move it through the Ring. <b>the rest is nobody's business.</b></p>
  </div>`);
  const hero = mountHero(canvas, { reducedMotion: false, manual: true, pixelRatio: 2 });
  hero.advance(6.4);
  hero.advance(0.25);
  (window as any).__ready = true;
}

/** Profile picture v2: the hero's dial Ring, with one encrypted coin caught in the middle. */
function pfp2() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.72;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 15.2);

  const R = 2.85;
  const g = new THREE.Group();
  g.rotation.set(0.24, -0.5, 0.08);
  scene.add(g);
  const metal = new THREE.MeshPhysicalMaterial({ color: 0xa89f92, metalness: 1, roughness: 0.27, clearcoat: 0.6, clearcoatRoughness: 0.12 });
  const dark = new THREE.MeshPhysicalMaterial({ color: 0x2a2520, metalness: 1, roughness: 0.35, clearcoat: 0.6 });
  const ember = new THREE.MeshBasicMaterial({ color: 0xff5b23, toneMapped: false });
  g.add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.36, 96, 256), metal));
  g.add(new THREE.Mesh(new THREE.TorusGeometry(R - 0.38, 0.04, 16, 256), ember));
  const notches = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, 0.1, 0.54), dark, 72);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    m4.makeRotationZ(a + Math.PI / 2);
    m4.setPosition(Math.cos(a) * (R + 0.38), Math.sin(a) * (R + 0.38), 0);
    notches.setMatrixAt(i, m4);
  }
  g.add(notches);
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(R + 1.0, 0.05, 24, 256), dark);
  orbit.rotation.set(1.25, 0.5, 0);
  scene.add(orbit);

  // particles inside
  const N = 2200, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const r = Math.sqrt(Math.random()) * (R - 0.5), a = Math.random() * Math.PI * 2;
    pos.set([Math.cos(a) * r, Math.sin(a) * r, (Math.random() - 0.5) * 0.2], i * 3);
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xff8a5c, size: 0.03, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })));

  // the encrypted coin
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const x = c.getContext("2d")!;
  x.fillStyle = "#16130f"; x.beginPath(); x.arc(256, 256, 256, 0, Math.PI * 2); x.fill();
  x.strokeStyle = "#ff5b23"; x.lineWidth = 14; x.beginPath(); x.arc(256, 256, 226, 0, Math.PI * 2); x.stroke();
  x.fillStyle = "#ff5b23";
  for (const [bx, by, bw] of [[118, 178, 276], [148, 244, 216], [190, 310, 132]] as const) { x.beginPath(); x.roundRect(bx, by, bw, 40, 6); x.fill(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.center.set(0.5, 0.5); tex.rotation = Math.PI / 2;
  const face = new THREE.MeshPhysicalMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.45, metalness: 0.3, roughness: 0.35, clearcoat: 1 });
  const edge = new THREE.MeshPhysicalMaterial({ color: 0x1b1714, metalness: 0.9, roughness: 0.25, emissive: 0xff5b23, emissiveIntensity: 0.3 });
  const coinGeo = new THREE.CylinderGeometry(1.35, 1.35, 0.26, 96); coinGeo.rotateX(Math.PI / 2);
  const coin = new THREE.Mesh(coinGeo, [edge, face, face]);
  coin.rotation.set(-0.12, 0.38, -0.05);
  coin.position.set(0, -0.05, 0.6);
  scene.add(coin);
  // shock ring
  const shock = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.03, 8, 160), new THREE.MeshBasicMaterial({ color: 0xff5b23, transparent: true, opacity: 0.55, toneMapped: false }));
  shock.rotation.copy(g.rotation); shock.position.z = 0.1;
  scene.add(shock);

  const key = new THREE.DirectionalLight(0xfff3e6, 1.0); key.position.set(4, 6, 8);
  const rim = new THREE.PointLight(0xff5b23, 40, 30, 2); rim.position.set(-5, -3, 3);
  scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.12));
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), 0.5, 0.5, 0.9));
  composer.addPass(new OutputPass());
  composer.render();
  (window as any).__ready = true;
}

document.fonts.ready.then(() => (kind === "banner" ? banner() : kind === "pfp2" ? pfp2() : pfp()));
