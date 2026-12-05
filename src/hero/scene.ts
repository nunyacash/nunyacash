// The hero: three gimballed Rings. Coins stream through the big one; the
// moment a coin crosses the Ring's plane its face turns from a readable
// ticker/amount into redaction bars and a shock ring ripples out.
// Scroll progress swings the Ring face-on and flies the camera through it.
// Clicking fires an extra coin through.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

const EMBER = 0xff5b23;
const INK = "#0c0b0a";

// Invented tickers for the animation only.
const TICKERS = ["GLOOP", "MOTH", "HUSH", "BRRR", "NOODL", "PEBL", "ZORP", "LUMA", "KIWI", "SNEK", "OWL", "FOMO", "WOMP", "YAP"];

export function faceTexture(kind: "plain" | "secret", ticker: string, amount?: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const r = 128;
  g.fillStyle = kind === "plain" ? "#d6cec0" : "#16130f";
  g.beginPath(); g.arc(r, r, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = kind === "plain" ? "#c9bfae" : "#ff5b23";
  g.lineWidth = 6;
  g.beginPath(); g.arc(r, r, r - 14, 0, Math.PI * 2); g.stroke();
  if (kind === "plain") {
    g.fillStyle = INK;
    g.textAlign = "center";
    g.font = "700 46px 'Instrument Sans', system-ui, sans-serif";
    g.fillText("$" + ticker, r, r - 4, 200);
    g.font = "500 28px 'DM Mono', ui-monospace, monospace";
    const amt = amount ?? (Math.floor(Math.random() * 9e6) + 1e5).toLocaleString("en-US");
    g.fillText(amt, r, r + 40, 190);
  } else {
    g.fillStyle = "#ff5b23";
    for (const [x, y, w] of [[54, 92, 148], [70, 132, 116], [92, 168, 72]] as const) g.fillRect(x, y, w, 22);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

interface Coin {
  mesh: THREE.Mesh;
  plain: THREE.Material[];
  secret: THREE.Material[];
  speed: number;
  offset: THREE.Vector2;
  spin: number;
  crossed: boolean;
  x: number;
  burst: boolean; // fired by a click; hides itself after one pass
}

export interface HeroScene {
  dispose(): void;
  setPaused(p: boolean): void;
  setProgress(p: number): void;
  fire(nx: number, ny: number): void;
  /** Manual mode only: step the scene by dt seconds and render one frame. */
  advance(dt: number): void;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);

export function mountHero(canvas: HTMLCanvasElement, opts: { reducedMotion: boolean; onCross?: () => void; manual?: boolean; pixelRatio?: number; /** Site hero: no glow, light bloom, Ring set to the right. */ quiet?: boolean }): HeroScene {
  const small = window.innerWidth < 700;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(opts.pixelRatio ?? Math.min(window.devicePixelRatio, small ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.78;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 100);
  camera.position.set(0, 0.4, 14);

  const world = new THREE.Group();
  scene.add(world);

  // --- The Rings ------------------------------------------------------------
  const R = 3.1;
  const BASE = new THREE.Euler(0.22, -0.7, 0.1);
  const gimbal = new THREE.Group();
  gimbal.rotation.copy(BASE);
  world.add(gimbal);

  const metal = new THREE.MeshPhysicalMaterial({ color: 0xb8afa2, metalness: 1, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.12 });
  const darkMetal = new THREE.MeshPhysicalMaterial({ color: 0x2a2520, metalness: 1, roughness: 0.35, clearcoat: 0.6 });
  const emberMat = new THREE.MeshBasicMaterial({ color: EMBER, toneMapped: false });

  const main = new THREE.Mesh(new THREE.TorusGeometry(R, 0.34, 64, 220), metal);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(R - 0.36, 0.035, 16, 220), emberMat);
  gimbal.add(main, inner);

  // Dial notches around the main ring.
  const notches = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.09, 0.5), darkMetal, 72);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    m4.makeRotationZ(a + Math.PI / 2);
    m4.setPosition(Math.cos(a) * (R + 0.36), Math.sin(a) * (R + 0.36), 0);
    notches.setMatrixAt(i, m4);
  }
  gimbal.add(notches);

  const ringB = new THREE.Mesh(new THREE.TorusGeometry(R + 1.05, 0.06, 24, 220), darkMetal);
  const ringC = new THREE.Mesh(new THREE.TorusGeometry(R + 1.45, 0.025, 16, 220), metal);
  world.add(ringB, ringC);
  ringB.rotation.set(1.2, 0.4, 0);
  ringC.rotation.set(-0.5, 1.4, 0.3);

  // Soft ember glow behind the ring.
  const glowTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "rgba(255,91,35,0.55)"); grd.addColorStop(0.4, "rgba(255,91,35,0.12)"); grd.addColorStop(1, "rgba(255,91,35,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.setScalar(14);
  glow.position.z = -2;
  glow.visible = !opts.quiet;
  world.add(glow);

  // Event horizon: a swirl of particles inside the main ring.
  const N = small ? 900 : 2400;
  const pos = new Float32Array(N * 3);
  const seeds = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const rr = Math.sqrt(Math.random()) * (R - 0.45);
    const a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * rr;
    pos[i * 3 + 1] = Math.sin(a) * rr;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 0.12;
    seeds[i] = Math.random();
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  pGeo.setAttribute("seed", new THREE.BufferAttribute(seeds, 1));
  const pMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPulse: { value: 0 }, uDepth: { value: 0 } },
    vertexShader: `
      attribute float seed; uniform float uTime; uniform float uPulse; uniform float uDepth; varying float vA;
      void main(){
        vec3 p = position; float r = length(p.xy);
        float a = atan(p.y, p.x) + uTime * (0.08 + 0.25 / (r + 0.6)) * (seed > 0.5 ? 1.0 : 0.85);
        p.xy = vec2(cos(a), sin(a)) * r;
        p.z += sin(uTime * 1.3 + seed * 30.0) * 0.06 + (seed - 0.5) * uDepth * 9.0;
        vA = (0.25 + 0.75 * smoothstep(0.0, 3.0, r)) * (0.55 + uPulse * 0.8);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((1.4 + seed * 2.2) * (14.0 / -mv.z), 0.0, 24.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA;
      void main(){ vec2 d = gl_PointCoord - 0.5; float f = smoothstep(0.5, 0.0, length(d));
        gl_FragColor = vec4(1.0, 0.45, 0.2, f * vA * 0.7); }`,
  });
  gimbal.add(new THREE.Points(pGeo, pMat));

  // --- Coins ----------------------------------------------------------------
  const coinGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.12, 64);
  coinGeo.rotateX(Math.PI / 2);
  const edgePlain = new THREE.MeshPhysicalMaterial({ color: 0xcfc4b0, metalness: 1, roughness: 0.3 });
  const edgeSecret = new THREE.MeshPhysicalMaterial({ color: 0x1b1714, metalness: 0.9, roughness: 0.25, emissive: EMBER, emissiveIntensity: 0.25 });

  const lane = new THREE.Group();
  lane.rotation.copy(gimbal.rotation);
  world.add(lane);

  const SPAN = 11;
  const coins: Coin[] = [];
  function makeCoin(i: number, burst: boolean): Coin {
    const t = TICKERS[i % TICKERS.length];
    const pf = new THREE.MeshPhysicalMaterial({ map: faceTexture("plain", t), metalness: 0.1, roughness: 0.55, clearcoat: 0.3 });
    const st = faceTexture("secret", t);
    const sf = new THREE.MeshPhysicalMaterial({ map: st, metalness: 0.4, roughness: 0.3, clearcoat: 1, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.35 });
    const plain = [edgePlain, pf, pf];
    const secret = [edgeSecret, sf, sf];
    const mesh = new THREE.Mesh(coinGeo, plain);
    const ang = Math.random() * Math.PI * 2;
    const rad = 0.4 + Math.random() * (R - 1.4);
    const c: Coin = { mesh, plain, secret, speed: 0.9 + Math.random() * 0.6, offset: new THREE.Vector2(Math.cos(ang) * rad, Math.sin(ang) * rad), spin: (Math.random() - 0.5) * 1.6, crossed: false, x: -SPAN, burst };
    mesh.visible = !burst;
    lane.add(mesh);
    coins.push(c);
    return c;
  }
  const COUNT = small ? 7 : 11;
  for (let i = 0; i < COUNT; i++) {
    const c = makeCoin(i, false);
    c.x = -SPAN + (i / COUNT) * SPAN * 2;
    c.crossed = c.x > 0;
    if (c.crossed) c.mesh.material = c.secret;
  }
  const pool = Array.from({ length: 8 }, (_, i) => makeCoin(i + COUNT, true));

  // Shock rings spawned on each crossing.
  const shocks: { mesh: THREE.Mesh; life: number }[] = [];
  const shockGeo = new THREE.TorusGeometry(0.7, 0.025, 8, 80);
  function spawnShock(at: THREE.Vector2) {
    const m = new THREE.Mesh(shockGeo, new THREE.MeshBasicMaterial({ color: EMBER, transparent: true, opacity: 1, toneMapped: false }));
    m.position.set(at.x, at.y, 0);
    gimbal.add(m);
    shocks.push({ mesh: m, life: 0 });
  }

  const key = new THREE.DirectionalLight(0xfff3e6, 1.3);
  key.position.set(4, 6, 8);
  const rim = new THREE.PointLight(EMBER, 60, 30, 2);
  rim.position.set(-6, -2, 2);
  scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.15));

  // --- Post -----------------------------------------------------------------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.45, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // Lens: radial colour fringing + vignette. Kicks on every crossing and while flying through.
  const lens = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uAmount: { value: 0.0012 }, uVig: { value: 0.35 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uAmount; uniform float uVig; varying vec2 vUv;
      void main(){
        vec2 d = vUv - 0.5; float r2 = dot(d, d);
        vec2 off = d * uAmount * (0.6 + r2 * 4.0);
        vec4 c = texture2D(tDiffuse, vUv);
        c.r = texture2D(tDiffuse, vUv + off).r;
        c.b = texture2D(tDiffuse, vUv - off).b;
        c.rgb *= 1.0 - uVig * smoothstep(0.12, 0.7, r2 * 1.6);
        gl_FragColor = c;
      }`,
  });
  composer.addPass(lens);

  // --- Interaction ----------------------------------------------------------
  const pointer = new THREE.Vector2(0, 0);
  const target = new THREE.Vector2(0, 0);
  const onMove = (e: PointerEvent) => {
    target.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  };
  window.addEventListener("pointermove", onMove, { passive: true });

  let baseX = 0, baseY = 0, baseZ = 14;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    const wide = w / h > 1.25;
    // Centered: the Ring frames the wordmark.
    baseX = opts.quiet && wide ? 4.6 : 0;
    baseY = opts.quiet && wide ? 0.5 : wide ? -0.1 : w / h < 0.7 ? -0.2 : 0;
    baseZ = opts.quiet ? (wide ? 21 : 19) : wide ? 15 : w / h < 0.7 ? 23 : 18;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let paused = false;
  let raf = 0;
  let pulse = 0;
  let progress = 0;
  let smooth = 0;
  const clock = new THREE.Clock();

  function frame() {
    raf = requestAnimationFrame(frame);
    if (paused) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    step(dt, clock.elapsedTime);
    composer.render();
  }

  function step(dt: number, t: number) {
    smooth += (progress - smooth) * Math.min(1, dt * 6 || 1);
    const face = ease(Math.min(1, smooth / 0.55)); // swing face-on first
    const fly = ease(Math.max(0, (smooth - 0.3) / 0.7)); // then fly through

    pointer.lerp(target, 0.05);
    world.rotation.y = pointer.x * 0.18 * (1 - face);
    world.rotation.x = pointer.y * 0.1 * (1 - face);
    world.position.x = lerp(baseX, 0, face);
    world.position.y = lerp(baseY, 0, face);
    gimbal.rotation.set(lerp(BASE.x, 0, face), lerp(BASE.y, 0, face), lerp(BASE.z, 0, face));
    lane.rotation.copy(gimbal.rotation);
    camera.position.set(0, lerp(0.4, 0, face), lerp(baseZ, -6, fly));
    camera.lookAt(0, 0, camera.position.z - 10);
    bloom.strength = (opts.quiet ? 0.06 : 0.42) + fly * 0.3;

    main.rotation.z = t * 0.05 + fly * 2;
    notches.rotation.z = -t * 0.08 - fly * 3;
    ringB.rotation.z = t * 0.12;
    ringB.rotation.x = 1.2 + Math.sin(t * 0.3) * 0.08;
    ringC.rotation.y = 1.4 + t * 0.07;
    pMat.uniforms.uTime.value = t;
    pMat.uniforms.uDepth.value = fly;
    pulse = Math.max(0, pulse - dt * 1.6);
    pMat.uniforms.uPulse.value = pulse + fly;
    inner.scale.setScalar(1 + pulse * 0.015);
    glow.material.opacity = 0.7 + pulse * 0.6;
    lens.uniforms.uAmount.value = 0.0012 + pulse * 0.006 + fly * 0.02;
    lens.uniforms.uVig.value = (opts.quiet ? 0 : 0.35) + fly * 0.25;

    for (const c of coins) {
      if (c.burst && !c.mesh.visible) continue;
      c.x += dt * c.speed * 1.6;
      if (c.x > SPAN) {
        c.x = -SPAN;
        c.crossed = false;
        c.mesh.material = c.plain;
        if (c.burst) { c.mesh.visible = false; continue; }
      }
      if (!c.crossed && c.x >= 0) {
        c.crossed = true;
        c.mesh.material = c.secret;
        spawnShock(c.offset.clone().multiplyScalar(0.65));
        pulse = Math.min(1, pulse + 0.6);
        opts.onCross?.();
      }
      const squeeze = 1 - 0.35 * Math.exp(-(c.x * c.x) / 10);
      c.mesh.position.set(c.offset.x * squeeze, c.offset.y * squeeze + Math.sin(t * 0.8 + c.x) * 0.08, c.x);
      c.mesh.rotation.set(0.25 * Math.sin(t + c.x), c.spin * t * 0.6 + c.x * 0.15, 0);
      const fade = Math.min(1, (SPAN - Math.abs(c.x)) / 3.5) * (c.x > 0 ? (opts.quiet ? Math.max(0, 1 - c.x / (SPAN * 0.42)) : 1 - Math.min(0.35, c.x / 30)) : 1);
      c.mesh.scale.setScalar(Math.max(0.001, fade * (1 - fly * 0.85)));
    }
    for (let i = shocks.length - 1; i >= 0; i--) {
      const s = shocks[i];
      s.life += dt;
      const k = s.life / 1.1;
      s.mesh.scale.setScalar(1 + k * 3.2);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k);
      if (k >= 1) {
        gimbal.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        shocks.splice(i, 1);
      }
    }
  }

  let manualT = 0;
  if (opts.manual) {
    step(0, 0);
  } else if (opts.reducedMotion) {
    step(0, 2.0);
    composer.render();
  } else {
    frame();
  }

  return {
    setPaused(p) { paused = p; if (!p) clock.getDelta(); },
    advance(dt) { manualT += dt; step(dt, manualT); composer.render(); },
    setProgress(p) {
      progress = Math.max(0, Math.min(1, p));
      if (opts.reducedMotion) { smooth = progress; step(0, 2.0); composer.render(); }
    },
    fire(nx, ny) {
      const c = pool.find((x) => !x.mesh.visible) ?? pool[0];
      const rad = Math.min(R - 1.1, Math.hypot(nx, ny) * (R - 1));
      const ang = Math.atan2(-ny, nx);
      c.offset.set(Math.cos(ang) * rad, Math.sin(ang) * rad);
      c.x = -SPAN * 0.55;
      c.speed = 3.2;
      c.crossed = false;
      c.mesh.material = c.plain;
      c.mesh.visible = true;
      pulse = Math.min(1, pulse + 0.35);
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      composer.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
