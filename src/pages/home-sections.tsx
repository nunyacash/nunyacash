import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------------------------------------------------------------------------
// One transfer, two views, split by a line you can drag.

const RECEIPT: [string, string, boolean][] = [
  ["From", "7xKp…q2Wd", false],
  ["To", "9fQ2…mR8a", false],
  ["Coin", "$BONK", true],
  ["Amount", "48,000,000", true],
  ["Fee", "0.000015 SOL", false],
];

function ReceiptCard({ them }: { them: boolean }) {
  return (
    <div class={`receipt ${them ? "them" : "you"}`}>
      <div class="receipt-head">
        <span>Ring transfer</span>
        <span class="receipt-view">{them ? "what the chain shows" : "what you see"}</span>
      </div>
      <dl>
        {RECEIPT.map(([k, v, secret]) => (
          <div key={k}>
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

export function Receipt() {
  const box = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(52);
  const touched = useRef(false);

  // The first time the receipt is on screen, the line sweeps across once to show it moves.
  useEffect(() => {
    const el = box.current;
    if (!el || reduced()) return;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      let t0 = 0;
      const run = (t: number) => {
        if (touched.current) return;
        if (!t0) t0 = t;
        const k = Math.min(1, (t - t0) / 1600);
        const eased = 1 - Math.pow(1 - k, 3);
        setX(88 - eased * 36);
        if (k < 1) raf = requestAnimationFrame(run);
      };
      raf = requestAnimationFrame(run);
    }, { threshold: 0.5 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, []);

  return (
    <section class="band receipt-band" id="see" aria-labelledby="see-title">
      <div class="wrap receipt-grid">
        <div class="receipt-copy">
          <h2 class="h2" id="see-title">You know what you sent. Everyone else gets <span class="ember">“nunya.”</span></h2>
          <p class="lede">
            Inside the Ring, a transfer shows two wallets and a fee. The coin and the amount are encrypted,
            so nobody reading the chain can tell what moved or how much.
          </p>
          <p class="lede">Drag the line across the receipt. Left of it is your view. Right of it is everyone else's.</p>
        </div>
        <div class="scan-box" ref={box} style={{ "--x": `${x}%` } as any}>
          <div class="scan-layer"><ReceiptCard them={false} /></div>
          <div class="scan-layer top"><ReceiptCard them /></div>
          <div class="scan-line" aria-hidden="true"><span class="scan-knob" /></div>
          <input
            class="scan-range" type="range" min={4} max={96} step={0.5} value={x}
            aria-label="Move the line between your view and the public view"
            onInput={(e) => { touched.current = true; setX(Number((e.currentTarget as HTMLInputElement).value)); }}
            onPointerDown={() => { touched.current = true; }}
          />
          <p class="receipt-note">Sample transfer, not a real one.</p>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Any token: ledger lines go into the Ring readable and come out as bars.
// Illustration only. The tickers are real tokens; the amounts are made up.

type Entry = [ticker: string, amount: string, w: number];
const LANES: { rows: Entry[]; dur: number }[] = [
  { rows: [["USDC", "12,500.00", 214], ["BONK", "48,000,000", 236], ["YOURCOIN", "1,000,000", 262], ["JUP", "9,800", 170]], dur: 46 },
  { rows: [["WIF", "3,140", 162], ["USDT", "700.00", 176], ["a nunya launch", "250,000", 284], ["BONK", "6,900,000", 226]], dur: 58 },
  { rows: [["JUP", "41,250", 176], ["any mint", "88,888", 226], ["USDC", "300.00", 180], ["WIF", "777", 150]], dur: 52 },
];

function EntryView({ e, dark }: { e: Entry; dark: boolean }) {
  const [t, amt, w] = e;
  return (
    <span class={`entry ${dark ? "dark" : ""}`} style={{ width: `${w}px` }}>
      {dark ? (
        <>
          <b class="bar" style={{ width: `${Math.round(w * 0.34)}px` }} />
          <b class="bar" style={{ width: `${Math.round(w * 0.26)}px` }} />
        </>
      ) : (
        <>
          <strong>{t.includes(" ") ? t : `$${t}`}</strong>
          <span class="mono">{amt}</span>
        </>
      )}
    </span>
  );
}

function Lane({ rows, dur, dark }: { rows: Entry[]; dur: number; dark: boolean }) {
  const row = [...rows, ...rows, ...rows];
  return (
    <div class="lane" style={{ "--dur": `${dur}s` } as any}>
      <div class="lane-track">
        {row.map((e, i) => <EntryView key={i} e={e} dark={dark} />)}
        {row.map((e, i) => <EntryView key={"b" + i} e={e} dark={dark} />)}
      </div>
    </div>
  );
}

export function AnyToken() {
  const stage = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(false);
  // The lanes only move while they're on screen.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setRun(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <section class="band anytoken" aria-labelledby="any-title">
      <div class="wrap anytoken-head">
        <h2 class="h2" id="any-title">It works with tokens you already hold.</h2>
        <p class="lede">
          USDC, BONK, WIF, JUP, or a coin you launched an hour ago. Any SPL or Token-2022 token can go
          in the Ring, not only coins launched here.
        </p>
      </div>

      <div class={`stage ${run ? "run" : ""}`} ref={stage} aria-hidden="true">
        <div class="layer plain">{LANES.map((l, i) => <Lane key={i} rows={l.rows} dur={l.dur} dark={false} />)}</div>
        <div class="layer dark">{LANES.map((l, i) => <Lane key={i} rows={l.rows} dur={l.dur} dark />)}</div>
        <div class="stage-ring">
          <svg viewBox="0 0 200 200">
            <circle cx="100" cy="100" r="80" fill="var(--ink)" />
            <circle cx="100" cy="100" r="80" fill="none" stroke="#cfc6b6" stroke-width="13" />
            <circle cx="100" cy="100" r="66" fill="none" stroke="var(--ember)" stroke-width="2.5" />
            <rect x="52" y="90" width="96" height="20" rx="3" fill="var(--ember)" />
          </svg>
        </div>
      </div>
      <div class="wrap stage-labels" aria-hidden="true">
        <span>Goes in</span>
        <span>What anyone can read afterwards</span>
      </div>

      <div class="wrap">
        <dl class="notes">
          <div>
            <dt>The first deposit of a token</dt>
            <dd>If nobody has put that token in the Ring before, your deposit also creates its vault. It's one extra approval, and after that the vault is there for everyone.</dd>
          </div>
          <div>
            <dt>Already set up</dt>
            <dd>USDC, USDT, BONK, WIF and JUP have Ring vaults on mainnet.</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// The three steps, and which of them are public.

export function Steps({ children }: { children?: ComponentChildren }) {
  return (
    <section class="band steps-band" aria-labelledby="steps-title">
      <div class="wrap">
        <h2 class="h2" id="steps-title">What each step shows onchain</h2>
        <div class="steps-table" role="table" aria-labelledby="steps-title">
          <div role="row" class="steps-row">
            <h3 role="cell">Deposit</h3>
            <p role="cell">Your wallet puts tokens into the Ring.</p>
            <span role="cell" class="vis">Public</span>
            <code role="cell"><span>7xKp…q2Wd → Ring</span><span>48,000,000 $BONK</span></code>
          </div>
          <div role="row" class="steps-row enc">
            <h3 role="cell">Transfer</h3>
            <p role="cell">Send to any Ring address, as many times as you like.</p>
            <span role="cell" class="vis">Coin and amount encrypted</span>
            <code role="cell"><span>7xKp → 9fQ2</span><span class="redact" style={{ width: "96px" }} /></code>
          </div>
          <div role="row" class="steps-row">
            <h3 role="cell">Withdraw</h3>
            <p role="cell">Take tokens back out to any wallet.</p>
            <span role="cell" class="vis">Public</span>
            <code role="cell"><span>Ring → 4ecx…Lg8T</span><span>31,250,000 $BONK</span></code>
          </div>
        </div>
        <p class="steps-tip">
          Deposits and withdrawals can be matched by size and timing. Wait before you withdraw, and
          don't take out the exact amount you put in. <a class="link" href="#docs">More in the docs →</a>
        </p>
        {children}
      </div>
    </section>
  );
}
