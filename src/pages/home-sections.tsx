import { useEffect, useRef, useState } from "preact/hooks";
import { Scramble, reduced } from "../ui/scramble";

/** Runs `on(progress 0..1)` while the element scrolls through the viewport. */
function useScrollProgress(ref: { current: HTMLElement | null }, on: (p: number) => void, start = 0.9, span = 0.6) {
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const vh = window.innerHeight;
        on(Math.min(1, Math.max(0, (vh * start - r.top) / (r.height + vh * span))));
      });
    };
    tick();
    window.addEventListener("scroll", tick, { passive: true });
    window.addEventListener("resize", tick);
    return () => { window.removeEventListener("scroll", tick); window.removeEventListener("resize", tick); cancelAnimationFrame(raf); };
  }, []);
}

/** True once the element has been on screen (and stays true). */
function useSeen(ref: { current: HTMLElement | null }, margin = "0px 0px -15% 0px") {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return seen;
}

// ---------------------------------------------------------------------------
// The Ring machine: real tickers stream in on the left, come out redacted.
// Illustration only; tickers are real tokens that already have Ring vaults.

type Chip = [ticker: string, amount: string, w: number];
const LANES: { chips: Chip[]; dur: number; dir: 1 | -1 }[] = [
  { chips: [["USDC", "12,500.00", 214], ["BONK", "48,000,000", 236], ["YOURCOIN", "1,000,000", 262], ["JUP", "9,800", 170]], dur: 30, dir: 1 },
  { chips: [["WIF", "3,140", 162], ["USDT", "700.00", 176], ["nunya launch", "250,000", 272], ["BONK", "6,900,000", 226]], dur: 38, dir: 1 },
  { chips: [["JUP", "41,250", 176], ["any mint", "88,888", 226], ["USDC", "300.00", 180], ["WIF", "777", 150]], dur: 34, dir: 1 },
];

function ChipView({ c, dark }: { c: Chip; dark: boolean }) {
  const [t, amt, w] = c;
  const ticker = t.includes(" ") ? t : `$${t}`;
  return (
    <span class={`mchip ${dark ? "dark" : ""}`} style={{ width: `${w}px` }}>
      <i aria-hidden="true">{dark ? "" : t.replace(/^\$/, "")[0].toUpperCase()}</i>
      {dark ? (
        <>
          <b class="bar" style={{ width: `${Math.round(w * 0.3)}px` }} />
          <b class="bar thin" style={{ width: `${Math.round(w * 0.24)}px` }} />
        </>
      ) : (
        <>
          <strong>{ticker}</strong>
          <span class="mono">{amt}</span>
        </>
      )}
    </span>
  );
}

function Lane({ chips, dur, dark }: { chips: Chip[]; dur: number; dark: boolean }) {
  const row = [...chips, ...chips, ...chips];
  return (
    <div class="mlane" style={{ "--dur": `${dur}s` } as any}>
      <div class="mlane-track">
        {row.map((c, i) => <ChipView key={i} c={c} dark={dark} />)}
        {row.map((c, i) => <ChipView key={"b" + i} c={c} dark={dark} />)}
      </div>
    </div>
  );
}

export function RingMachine() {
  const ref = useRef<HTMLElement>(null);
  const seen = useSeen(ref);
  return (
    <section class={`band machine ${seen ? "in" : ""}`} ref={ref} aria-labelledby="machine-title">
      <div class="wrap center-head machine-head">
        <p class="eyebrow"><span class="live-dot" /> New: the Ring takes any token</p>
        <h2 class="h2" id="machine-title">Bring any bag.<br /><span class="dot-ember">Leave with nunya.</span></h2>
        <p class="lede">USDC, BONK, WIF, JUP, or the coin you launched an hour ago. If it's a Solana token, it can go in the Ring. What you move inside it stays nobody's business.</p>
      </div>

      <div class="mstage" aria-hidden="true">
        <div class="mlayer plain">{LANES.map((l, i) => <Lane key={i} chips={l.chips} dur={l.dur} dark={false} />)}</div>
        <div class="mlayer dark">{LANES.map((l, i) => <Lane key={i} chips={l.chips} dur={l.dur} dark />)}</div>
        <div class="mring">
          <svg viewBox="0 0 200 200">
            <defs>
              <radialGradient id="mglow" cx="50%" cy="50%" r="50%">
                <stop offset="55%" stop-color="#ff5b23" stop-opacity="0" />
                <stop offset="78%" stop-color="#ff5b23" stop-opacity="0.28" />
                <stop offset="100%" stop-color="#ff5b23" stop-opacity="0" />
              </radialGradient>
              <linearGradient id="mchrome" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#f6efe3" />
                <stop offset="0.45" stop-color="#6d655b" />
                <stop offset="0.55" stop-color="#2a2622" />
                <stop offset="1" stop-color="#d7cdbd" />
              </linearGradient>
            </defs>
            <circle cx="100" cy="100" r="98" fill="url(#mglow)" />
            <circle class="r1" cx="100" cy="100" r="78" fill="none" stroke="url(#mchrome)" stroke-width="14" />
            <circle class="r2" cx="100" cy="100" r="78" fill="none" stroke="#ff5b23" stroke-width="3" stroke-dasharray="40 450" stroke-linecap="round" />
            <circle class="r3" cx="100" cy="100" r="60" fill="none" stroke="#3a342e" stroke-width="1.5" stroke-dasharray="2 6" />
            <circle cx="100" cy="100" r="52" fill="#0c0b0a" />
          </svg>
          <span class="mring-label mono"><Scramble text="ring" every={2600} /></span>
        </div>
        <span class="mside l">what goes in</span>
        <span class="mside r">what anyone can read</span>
      </div>

      <div class="wrap">
        <ul class="mfacts">
          <li><strong>Any SPL or Token-2022 token</strong><span>Not just coins launched here. Pick it from your wallet or paste its mint.</span></li>
          <li><strong>First deposit opens the door</strong><span>Never been in the Ring? The first deposit sets up its vault for everyone. One extra approval.</span></li>
          <li><strong>Big ones are already in</strong><span>USDC, USDT, BONK, WIF and JUP already have Ring vaults on mainnet.</span></li>
        </ul>
        <div class="cta-row" style={{ justifyContent: "center", marginTop: 36 }}>
          <a class="btn primary" href="#ring">Hide a bag</a>
          <a class="btn" href="#docs">How it works</a>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// One transfer, two views, split by a draggable decrypt line.

const RECEIPT: [string, string, boolean][] = [
  ["From", "7xKp…q2Wd", false],
  ["To", "9fQ2…mR8a", false],
  ["Coin", "$BONK", true],
  ["Amount", "48,000,000", true],
  ["Fee", "0.000015 SOL", false],
];

function ReceiptCard({ them }: { them: boolean }) {
  return (
    <div class={`receipt flat ${them ? "them" : "you"}`}>
      <div class="receipt-head">
        <span>Ring transfer</span>
        <span class="pill pub">{them ? "what the chain shows" : "what you see"}</span>
      </div>
      <dl>
        {RECEIPT.map(([k, v, secret]) => (
          <div key={k} class={secret ? "secret" : ""}>
            <dt>{k}</dt>
            <dd>
              {secret && them ? (
                <span class="redact-word"><span class="redact" style={{ width: k === "Coin" ? "64px" : "120px" }} /><em>nunya</em></span>
              ) : (
                <span class="mono">{v}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <div class="receipt-foot mono">sig 3Hq9…v2Lk · slot 381,204,917</div>
    </div>
  );
}

export function Scanner() {
  const ref = useRef<HTMLElement>(null);
  const [x, setX] = useState(52);
  const touched = useRef(false);
  const visible = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { visible.current = e.isIntersecting; });
    io.observe(el);
    if (reduced()) return () => io.disconnect();
    let raf = 0, t0 = 0;
    const run = (t: number) => {
      if (!t0) t0 = t;
      if (!touched.current && visible.current) setX(50 + Math.sin((t - t0) / 1400) * 32);
      if (!touched.current) raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, []);

  return (
    <section class="band scanner" id="see" ref={ref}>
      <div class="wrap receipt-wrap">
        <div class="scanner-copy">
          <p class="eyebrow">Same transfer, two views</p>
          <h2 class="h2">You know what you sent.<br />Everyone else gets <span class="dot-ember">“nunya.”</span></h2>
          <p class="lede">Drag the line. Left of it is your view. Right of it is what the chain shows everyone else: two wallets and a fee. No coin, no amount.</p>
          <div class="scan-legend">
            <span><i class="sw you" /> your view</span>
            <span><i class="sw them" /> public view</span>
          </div>
        </div>
        <div class="scan-box" style={{ "--x": `${x}%` } as any}>
          <div class="scan-layer"><ReceiptCard them={false} /></div>
          <div class="scan-layer top"><ReceiptCard them /></div>
          <div class="scan-line" aria-hidden="true"><span class="scan-knob">⟷</span></div>
          <input
            class="scan-range" type="range" min={4} max={96} step={0.5} value={x}
            aria-label="Move the line between your view and the public view"
            onInput={(e) => { touched.current = true; setX(Number((e.currentTarget as HTMLInputElement).value)); }}
            onPointerDown={() => { touched.current = true; }}
          />
          <span class="receipt-note">sample transfer</span>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Public door in, dark room, public door out.

export function Door() {
  const ref = useRef<HTMLElement>(null);
  const line = useRef<HTMLDivElement>(null);
  useScrollProgress(ref, (p) => line.current?.style.setProperty("--p", String(Math.min(1, p * 1.5))), 0.85, 0.2);
  return (
    <section class="band door" ref={ref} aria-labelledby="door-title">
      <div class="wrap">
        <div class="center-head">
          <p class="eyebrow">How it actually works</p>
          <h2 class="h2" id="door-title">A public door in.<br />A dark room.<br />A public door out.</h2>
        </div>
        <div class="door-grid">
          <div class="door-line" ref={line} aria-hidden="true" />
          <article class="door-card">
            <span class="door-n mono">01</span>
            <span class="pill pub">public</span>
            <h3>Deposit</h3>
            <p>Your wallet puts tokens into the Ring. Anyone can see that part.</p>
            <div class="door-tx mono"><span>7xKp…q2Wd</span><span class="arrow">→</span><span>Ring</span><span class="amt">48,000,000 $BONK</span></div>
          </article>
          <article class="door-card dark">
            <span class="door-n mono">02</span>
            <span class="pill dark-pill">encrypted</span>
            <h3>Move inside</h3>
            <p>Send to any Ring address as many times as you want. The coin and the amount are encrypted onchain.</p>
            <div class="door-tx mono"><span><Scramble text="7xKp" every={3000} /></span><span class="arrow">→</span><span><Scramble text="9fQ2" delay={300} every={3000} /></span><span class="amt"><span class="redact" style={{ width: "86px" }} /></span></div>
          </article>
          <article class="door-card">
            <span class="door-n mono">03</span>
            <span class="pill pub">public</span>
            <h3>Withdraw</h3>
            <p>Out to any wallet. Wait a bit and don't take out the exact amount you put in, so it's harder to match.</p>
            <div class="door-tx mono"><span>Ring</span><span class="arrow">→</span><span>4ecx…Lg8T</span><span class="amt">31,250,000 $BONK</span></div>
          </article>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------

export function Outro() {
  return (
    <section class="outro" aria-labelledby="outro-title">
      <div class="outro-glow" aria-hidden="true" />
      <div class="wrap outro-inner">
        <p class="eyebrow">Launchpad + privacy layer</p>
        <h2 id="outro-title" class="outro-word">
          Launch it.<br />
          <span class="dot-ember"><Scramble text="Hide it." every={3800} /></span><br />
          <span class="outro-dim">Or both.</span>
        </h2>
        <div class="cta-row" style={{ justifyContent: "center" }}>
          <a class="btn primary" href="#launch">Launch a coin</a>
          <a class="btn" href="#ring">Hide a bag</a>
        </div>
      </div>
    </section>
  );
}
