import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { Scramble, reduced } from "../ui/scramble";

function useSeen(ref: { current: HTMLElement | null }, margin = "0px 0px -18% 0px") {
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

function useOnScreen(ref: { current: HTMLElement | null }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return on;
}

/** A heading that decodes out of block glyphs the first time it's on screen. The text is always in the page. */
function Decode({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useSeen(ref);
  if (!seen || reduced()) return <span ref={ref}>{text}</span>;
  // One word at a time, so a line never breaks in the middle of a word.
  let at = 0;
  return (
    <span ref={ref} aria-label={text}>
      {text.split(" ").map((w, i) => {
        const delay = at * 28;
        at += w.length;
        return <span key={i} aria-hidden="true"><span class="nowrap"><Scramble text={w} delay={delay} every={1e9} /></span>{" "}</span>;
      })}
    </span>
  );
}

/** Fine engraved rings, like the pattern on a banknote, turning slowly behind a section. */
function Guilloche({ petals = 48 }: { petals?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const S = 1400;
    c.width = c.height = S;
    const g = c.getContext("2d")!;
    g.translate(S / 2, S / 2);
    g.strokeStyle = "rgba(236,230,218,0.11)";
    g.lineWidth = 1.1;
    for (let i = 0; i < petals; i++) {
      g.save();
      g.rotate((i / petals) * Math.PI);
      g.beginPath();
      g.ellipse(0, 0, S * 0.47, S * 0.3, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
  }, []);
  return <canvas class="guilloche" ref={ref} aria-hidden="true" />;
}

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
  // The lanes only move while they're on screen.
  const run = useOnScreen(stage);
  const seen = useSeen(stage);
  return (
    <section class="band anytoken" aria-labelledby="any-title">
      <div class="wrap anytoken-head">
        <h2 class="h2" id="any-title"><Decode text="It works with tokens you already hold." /></h2>
        <p class="lede">
          USDC, BONK, WIF, JUP, or a coin you launched an hour ago. Any SPL or Token-2022 token can go
          in the Ring, not only coins launched here.
        </p>
      </div>

      <div class={`stage ${run ? "run" : ""} ${seen ? "in" : ""}`} ref={stage} aria-hidden="true">
        <div class="layer plain">{LANES.map((l, i) => <Lane key={i} rows={l.rows} dur={l.dur} dark={false} />)}</div>
        <div class="layer dark">{LANES.map((l, i) => <Lane key={i} rows={l.rows} dur={l.dur} dark />)}</div>
        <div class="stage-ring">
          <svg viewBox="0 0 200 200">
            <circle cx="100" cy="100" r="80" fill="var(--ink)" />
            <circle class="r1" cx="100" cy="100" r="80" fill="none" stroke="#cfc6b6" stroke-width="13" stroke-dasharray="3 3.98" />
            <circle cx="100" cy="100" r="80" fill="none" stroke="#cfc6b6" stroke-width="9" />
            <circle class="r2" cx="100" cy="100" r="66" fill="none" stroke="var(--ember)" stroke-width="2.5" stroke-dasharray="120 295" stroke-linecap="round" />
            <circle class="r3" cx="100" cy="100" r="92" fill="none" stroke="#5c554b" stroke-width="1" stroke-dasharray="2 10" />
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
// The life of one transfer: three steps that play on their own, or on click.

const LIFE = [
  { id: "deposit", tab: "Deposit", vis: "Public", from: "7xKp…q2Wd", to: "Ring", holds: "holds 48,000,000 $BONK",
    text: "Your wallet puts tokens into the Ring. Anyone can read this one: the wallet, the coin and the amount." },
  { id: "transfer", tab: "Transfer", vis: "Coin and amount encrypted", from: "7xKp", to: "9fQ2", holds: "holds nunya",
    text: "You send to another Ring address. The chain records that two wallets used the Ring and what the fee was, and nothing else." },
  { id: "withdraw", tab: "Withdraw", vis: "Public", from: "Ring", to: "4ecx…Lg8T", holds: "holds what's left",
    text: "Whoever holds tokens in the Ring can take them out to any wallet. This one is public again." },
] as const;
const STEP_MS = 5200;

export function Life({ children }: { children?: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  const on = useOnScreen(box);
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  const auto = on && !hold && !reduced();
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => setI((n) => (n + 1) % LIFE.length), STEP_MS);
    return () => clearTimeout(t);
  }, [auto, i]);
  const s = LIFE[i];
  return (
    <section class="band life" aria-labelledby="life-title">
      <Guilloche />
      <div class="wrap">
        <h2 class="h2" id="life-title"><Decode text="The life of one transfer" /></h2>
        <div class={`life-box step-${s.id} ${auto ? "auto" : ""}`} ref={box}
          onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} onFocusIn={() => setHold(true)} onFocusOut={() => setHold(false)}>
          <div class="life-tabs" role="tablist" aria-label="Steps of a transfer">
            {LIFE.map((x, n) => (
              <button key={x.id} role="tab" aria-selected={n === i} class={n < i ? "done" : ""} onClick={() => setI(n)}>
                <span class="life-bar"><i key={`${n}-${i}-${auto}`} style={{ animationDuration: `${STEP_MS}ms` }} /></span>
                {x.tab}
              </button>
            ))}
          </div>

          <div class="life-diagram" aria-hidden="true">
            <div class="life-track"><span class="life-chip">{s.id === "transfer" ? <><b /><b /></> : <>$BONK</>}</span></div>
            <div class="life-node a"><strong>Your wallet</strong><span class="mono">7xKp…q2Wd</span></div>
            <div class="life-node ring">
              <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="var(--ink)" stroke="#cfc6b6" stroke-width="8" /><circle class="spin" cx="60" cy="60" r="40" fill="none" stroke="var(--ember)" stroke-width="2" stroke-dasharray="70 182" stroke-linecap="round" /></svg>
              <strong>The Ring</strong>
            </div>
            <div class="life-node b"><strong>Their wallet</strong><span class="mono">4ecx…Lg8T</span></div>
          </div>

          <div class="life-read" role="tabpanel" aria-live="polite">
            <p>{s.text}</p>
            <div class="life-line">
              <span class={`vis ${s.id === "transfer" ? "enc" : ""}`}>{s.vis}</span>
              <code>
                <span>{s.from} → {s.to}</span>
                {s.id === "transfer" ? <span class="redact" style={{ width: "96px" }} /> : <span>{s.id === "deposit" ? "48,000,000" : "31,250,000"} $BONK</span>}
              </code>
            </div>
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

// ---------------------------------------------------------------------------
// A coin you can pick up. Type a ticker to put it on the front.

export function CoinLab() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<import("../hero/coin").CoinView | null>(null);
  const near = useSeen(wrap, "300px 0px 300px 0px");
  const on = useOnScreen(wrap);
  const [ticker, setTicker] = useState("");
  const [back, setBack] = useState(false);
  const [ok, setOk] = useState(true);

  useEffect(() => {
    if (!near || !canvas.current) return;
    let dead = false;
    import("../hero/coin").then(({ mountCoin }) => {
      if (dead || !canvas.current) return;
      try {
        view.current = mountCoin(canvas.current, { reducedMotion: reduced(), ticker: "YOURS" });
        view.current.onFace(setBack);
      } catch { setOk(false); }
    });
    return () => { dead = true; view.current?.dispose(); view.current = null; };
  }, [near]);
  useEffect(() => { view.current?.setPaused(!on); }, [on]);

  return (
    <section class="band coinlab" aria-labelledby="coin-title">
      <div class="wrap coinlab-grid" ref={wrap}>
        <div class="coinlab-stage">
          <Guilloche petals={36} />
          {ok ? (
            <canvas ref={canvas} tabIndex={0} role="img" aria-label="A coin you can spin. Drag it, or use the left and right arrow keys." />
          ) : (
            <div class="coinlab-flat" aria-hidden="true">${ticker || "YOURS"}</div>
          )}
        </div>
        <div class="coinlab-copy">
          <h2 class="h2" id="coin-title"><Decode text="Two sides of the same coin" /></h2>
          <p class="lede">Grab it and turn it over. The front is what pump.fun shows the world. The back is what a transfer inside the Ring shows.</p>
          <label class="field coinlab-field">Put your ticker on it
            <div class="prefixed"><span>$</span>
              <input class="input" maxLength={10} value={ticker} placeholder="YOURS" autoComplete="off" spellcheck={false}
                onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value.toUpperCase().replace(/[^A-Z0-9]/g, ""); setTicker(v); view.current?.setTicker(v); }} />
            </div>
          </label>
          <p class="coinlab-side" aria-live="polite">You're looking at <strong>{back ? "the Ring side: bars, no ticker, no amount" : "the public side: ticker and amount"}</strong>.</p>
          <a class="btn primary" href="#launch">Launch {ticker ? `$${ticker}` : "a coin"}</a>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// The encryption, piece by piece. The two demos run real code in the browser:
// SHA-256 through WebCrypto, and the same policy check the Ring page uses.

const toHex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

function HashDemo() {
  const [text, setText] = useState("my wallet's signature");
  const [hash, setHash] = useState("");
  useEffect(() => {
    let live = true;
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then((d) => { if (live) setHash(toHex(d)); }, () => {});
    return () => { live = false; };
  }, [text]);
  return (
    <div class="demo">
      <label class="field">Type anything
        <input class="input" value={text} maxLength={80} spellcheck={false} autoComplete="off" onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)} />
      </label>
      <div class="demo-out">
        <span class="faint">SHA-256, computed in this tab</span>
        <code class="mono hashline" aria-live="off">{hash.match(/.{1,8}/g)?.map((c, i) => <span key={`${i}${c}`}>{c}</span>)}</code>
      </div>
      <p class="hint">Change one letter and the whole hash changes. Your real Ring key is made this way from your wallet's signature, not from typed text.</p>
    </div>
  );
}

function PolicyDemo() {
  const [st, setSt] = useState<{ state: "idle" | "run" | "ok" | "fail"; text?: string }>({ state: "idle" });
  async function run() {
    setSt({ state: "run" });
    try {
      const { loadProverPolicy } = await import("../chain/tee-policy");
      const p = await loadProverPolicy();
      const until = Number.isFinite(p.expiresAt) ? new Date(p.expiresAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : null;
      setSt({ state: "ok", text: `Signature valid against Helius's pinned key${until ? `. This copy is good until ${until}` : ""}.` });
    } catch (e) {
      setSt({ state: "fail", text: `It didn't verify (${String((e as Error).message).slice(0, 80)}). The site would refuse to build a transfer in this state.` });
    }
  }
  return (
    <div class="demo">
      <button class="btn small" onClick={run} disabled={st.state === "run"}>{st.state === "run" ? "Checking…" : st.state === "idle" ? "Verify Helius's policy now" : "Check again"}</button>
      <p class={`demo-result ${st.state}`} aria-live="polite">
        {st.state === "idle" ? "Fetches the live policy file and checks its Ed25519 signature in your browser." : st.state === "run" ? "Fetching the policy file…" : st.text}
      </p>
    </div>
  );
}

const PARTS = [
  { id: "key", tab: "Your Ring key", title: "A key only your wallet can make",
    body: "Unlocking the Ring asks your wallet to sign one plain message. That signature is hashed with SHA-256 and becomes the seed of an Ed25519 key. It's free, it isn't a transaction, and the key stays in this browser tab. The same wallet always gets the same key back." },
  { id: "notes", tab: "Encrypted notes", title: "Balances are encrypted notes, not token accounts",
    body: "Inside the Ring your tokens are held as encrypted notes that only your Ring key can read. A transfer spends your notes and writes new ones for the receiver. The chain stores the encrypted data, so the coin and the amount are never written in the clear." },
  { id: "proof", tab: "Zero-knowledge proof", title: "Proof that it adds up, without showing the numbers",
    body: "Every transfer and withdrawal carries a zero-knowledge proof. The Ring program checks the proof to confirm that the notes exist, belong to the sender and aren't being spent twice. It learns nothing about which coin moved or how much." },
  { id: "prover", tab: "Attested prover", title: "The prover runs in a sealed enclave",
    body: "Proofs are built by Helius's prover inside an AWS Nitro enclave. Before trusting it, nunya checks a policy file that Helius signs, then the SDK verifies the enclave's attestation against that policy. If either check fails, nothing is sent." },
] as const;

export function Encryption() {
  const [i, setI] = useState(0);
  const p = PARTS[i];
  return (
    <section class="band enc" aria-labelledby="enc-title">
      <div class="wrap">
        <div class="enc-head">
          <h2 class="h2" id="enc-title"><Decode text="How the encryption works" /></h2>
          <p class="lede">nunya is built on Helius Solana Privacy Rings. These are the four pieces doing the work, and two of them you can try right here.</p>
        </div>
        <div class="enc-grid">
          <div class="enc-tabs" role="tablist" aria-label="Parts of the encryption" aria-orientation="vertical">
            {PARTS.map((x, n) => (
              <button key={x.id} role="tab" aria-selected={n === i} onClick={() => setI(n)}>
                <span class="mono">{String(n + 1).padStart(2, "0")}</span>{x.tab}
              </button>
            ))}
          </div>
          <div class="enc-panel" role="tabpanel" key={p.id}>
            <h3>{p.title}</h3>
            <p>{p.body}</p>
            {p.id === "key" && <HashDemo />}
            {p.id === "prover" && <PolicyDemo />}
            {p.id === "notes" && (
              <div class="demo note-demo" aria-hidden="true">
                <code class="mono"><span>owner</span><span class="redact" style={{ width: "42%" }} /></code>
                <code class="mono"><span>mint</span><span class="redact" style={{ width: "58%" }} /></code>
                <code class="mono"><span>amount</span><span class="redact" style={{ width: "30%" }} /></code>
                <code class="mono"><span>fee payer</span><span>7xKp…q2Wd</span></code>
              </div>
            )}
            {p.id === "proof" && (
              <div class="demo note-demo" aria-hidden="true">
                <code class="mono"><span>notes exist</span><span class="okmark">proved</span></code>
                <code class="mono"><span>sender owns them</span><span class="okmark">proved</span></code>
                <code class="mono"><span>not spent before</span><span class="okmark">proved</span></code>
                <code class="mono"><span>coin, amount</span><span class="faint">not revealed</span></code>
              </div>
            )}
          </div>
        </div>
        <p class="enc-foot">Ed25519 keys · SHA-256 · zero-knowledge proofs · AWS Nitro enclave attestation. nunya isn't affiliated with Helius. Privacy Rings are still in beta.</p>
      </div>
    </section>
  );
}
