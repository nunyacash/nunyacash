import "@fontsource/instrument-sans/500.css";
import "@fontsource/instrument-sans/600.css";
import "@fontsource/instrument-sans/700.css";
import "@fontsource/dm-mono/500.css";
import "@fontsource/caveat/600.css";
import { mountHero } from "../src/hero/scene";

// Timeline (seconds)
export const T = { s1: [0, 5], s2: [5, 8.6], s3: [8.6, 17], s4: [17, 24.2], s5: [24.2, 29.6], s6: [29.6, 36], s7: [36, 41] } as const;
export const DURATION = 41;

const $ = (id: string) => document.getElementById(id)!;
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lin = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const eo = (x: number) => 1 - Math.pow(1 - x, 3);
const eio = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const GL = "█▓▒░";
function rnd(seed: number) { const x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); }
function scr(text: string, settled: number, seed: number, keep = (_: number) => false) {
  return text.split("").map((ch, i) => (ch === " " || keep(i) || i < settled ? ch : GL[Math.floor(rnd(seed + i) * 4)])).join("");
}
const vis = (id: string, o: number, extra = "") => { const el = $(id); el.style.opacity = String(o); el.style.transform = extra; };

const canvas = $("gl") as HTMLCanvasElement;
const hero = mountHero(canvas, { reducedMotion: false, manual: true, pixelRatio: 1 });
let glT = 0; // seconds of 3D time already simulated

const ROWS: [string, string, boolean, number][] = [["From", "7xKp…q2Wd", false, 0], ["To", "9fQ2…mR8a", false, 0], ["Coin", "$HUSH", true, 130], ["Amount", "4,200,000", true, 240], ["Fee", "0.000015 SOL", false, 0]];
const FACTS = ["0.02 SOL to launch.", "One wallet approval.", "Ring vault from block one."];
const STEPS = [["step one", "launch on pump.fun."], ["built in", "a Ring vault."], ["then", "holders go private."]];

export function render(t: number) {
  // grain jitter
  $("grain").style.transform = `translate(${(rnd(Math.floor(t * 12)) - 0.5) * 30}px, ${(rnd(Math.floor(t * 12) + 7) - 0.5) * 30}px)`;

  // S1: public transfer, then it encrypts
  {
    const [a, b] = T.s1; const on = t >= a && t < b;
    const o = on ? Math.min(lin(t, a, a + 0.4), 1 - lin(t, b - 0.35, b)) : 0;
    vis("s1", o);
    if (on) {
      const amt = "4,200,000 $HUSH";
      const typed = Math.floor(lin(t, 0.3, 1.4) * amt.length);
      const enc = lin(t, 2.4, 3.3);
      let shown = amt.slice(0, typed);
      if (enc > 0) shown = amt.split("").map((ch, i) => (ch === " " || i / amt.length > enc ? ch : (t > 3.3 ? "█" : GL[Math.floor(rnd(i + Math.floor(t * 20)) * 4)]))).join("");
      $("s1tx").innerHTML = `<span class="${enc > 0 ? "g" : ""}">${shown}</span><span class="to" style="opacity:${lin(t, 1.3, 1.7)}">→ 9fQ2…mR8a</span>`;
      vis("s1a", 1 - lin(t, 3.4, 3.7));
      vis("s1b", lin(t, 3.6, 3.95), `translateY(${(1 - eo(lin(t, 3.6, 4))) * 20}px)`);
    }
  }
  // S2: nunya slam
  {
    const [a, b] = T.s2; const on = t >= a && t < b;
    vis("s2", on ? 1 - lin(t, b - 0.3, b) : 0);
    if (on) {
      const k = eo(lin(t, a, a + 0.35));
      $("s2w").style.transform = `scale(${1.5 - 0.5 * k})`;
      $("s2w").style.opacity = String(k);
      const settled = Math.floor(lin(t, a + 0.1, a + 0.7) * 5);
      $("s2w").innerHTML = `${scr("nunya", settled, Math.floor(t * 18))}<span>.</span>`;
      vis("s2h", lin(t, a + 1.1, a + 1.5), `rotate(-3deg) translateY(${(1 - eo(lin(t, a + 1.1, a + 1.6))) * 16}px)`);
    }
  }
  // 3D: visible in S3 and S5
  const in3 = t >= T.s3[0] && t < T.s3[1];
  const in5 = t >= T.s5[0] && t < T.s5[1];
  if (in3 || in5) {
    const target = in3 ? t - T.s3[0] : (T.s3[1] - T.s3[0]) + (t - T.s5[0]);
    if (in5) hero.setProgress(0.74 * eio(lin(t, T.s5[0] + 0.4, T.s5[1] - 0.2)));
    else hero.setProgress(0);
    if (target < glT) { glT = target; }
    while (glT + 1 / 30 <= target + 1e-6) { hero.advance(1 / 30); glT += 1 / 30; }
    const o3 = in3 ? Math.min(lin(t, T.s3[0], T.s3[0] + 0.5), 1 - lin(t, T.s3[1] - 0.3, T.s3[1])) : Math.min(lin(t, T.s5[0], T.s5[0] + 0.4), 1);
    canvas.style.opacity = String(o3);
  } else canvas.style.opacity = "0";
  // S3 copy
  {
    const [a, b] = T.s3; const on = t >= a && t < b;
    vis("s3shade", on ? Math.min(lin(t, a, a + 0.5), 1 - lin(t, b - 0.3, b)) : 0);
    vis("s3", on ? 1 : 0);
    if (on) {
      const seg = (b - a) / 3;
      $("s3steps").innerHTML = STEPS.map(([s, big], i) => {
        const st = a + i * seg;
        const o = t < st ? 0.12 : Math.min(1, 0.12 + 0.88 * eo(lin(t, st, st + 0.5)));
        const dim = i < Math.floor((t - a) / seg) ? 0.32 : o;
        return `<div class="step" style="opacity:${dim};transform:translateX(${(1 - eo(lin(t, st, st + 0.6))) * -40}px)"><small>${s}</small>${big}</div>`;
      }).join("");
    }
  }
  // S4 receipt
  {
    const [a, b] = T.s4; const on = t >= a && t < b;
    vis("s4", on ? Math.min(lin(t, a, a + 0.4), 1 - lin(t, b - 0.35, b)) : 0);
    if (on) {
      const flip = t > a + 2.4;
      $("t1").className = flip ? "" : "on"; $("t2").className = flip ? "on" : "";
      $("rc").style.transform = `rotate(${flip ? 1.6 : -1.6}deg) translateY(${(1 - eo(lin(t, a, a + 0.6))) * 60}px)`;
      $("s4h").innerHTML = flip ? "everyone else gets<br><span class='g'>“nunya.”</span>" : "same transfer.";
      $("rows").innerHTML = ROWS.map(([k, v, secret, w], i) => {
        const r = a + 2.7 + (i - 2) * 0.55;
        const red = secret && flip && t > r;
        const val = red ? `<span class="bar" style="width:${w * eo(lin(t, r, r + 0.25))}px"></span> <span class="hand" style="font-size:46px;opacity:${lin(t, r + 0.25, r + 0.5)}">nunya</span>` : `<span>${secret && flip && t > r - 0.25 ? scr(v, 0, Math.floor(t * 20)) : v}</span>`;
        return `<div class="row"><dt>${k}</dt><dd>${val}</dd></div>`;
      }).join("");
    }
  }
  // S5: fly-through
  {
    const [a, b] = T.s5;
    vis("s5t", t >= a && t < b ? Math.min(lin(t, a + 0.2, a + 0.6), 1 - lin(t, a + 1.6, a + 2.1)) : 0);
    const f = t >= a && t < b + 0.6 ? eo(clamp((t - (b - 1.1)) / 0.9)) * (1 - lin(t, b + 0.05, b + 0.6)) : 0;
    $("flash").style.opacity = String(f);
  }
  // S6 facts
  {
    const [a, b] = T.s6; const on = t >= a && t < b;
    vis("s6", on ? Math.min(lin(t, a, a + 0.3), 1 - lin(t, b - 0.35, b)) : 0);
    if (on) {
      $("facts").innerHTML = FACTS.map((f, i) => {
        const st = a + 0.4 + i * 1.1;
        return `<div class="fact" style="opacity:${eo(lin(t, st, st + 0.45))};transform:translateY(${(1 - eo(lin(t, st, st + 0.5))) * 40}px)"><i></i>${f}</div>`;
      }).join("");
      vis("foot", lin(t, a + 3.9, a + 4.4));
    }
  }
  // S7 end
  {
    const [a, b] = T.s7; const on = t >= a && t <= b;
    const o = on ? Math.min(eo(lin(t, a, a + 0.6)), 1 - lin(t, b - 0.8, b)) : 0;
    vis("s7", o, `scale(${1.04 - 0.04 * eo(lin(t, a, a + 1.2))})`);
  }
}

(window as any).__render = render;
(window as any).__duration = DURATION;
document.fonts.ready.then(() => { render(0); (window as any).__ready = true; });
