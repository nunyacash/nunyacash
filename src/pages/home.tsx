import { useEffect, useRef, useState } from "preact/hooks";
import { useSignal } from "../lib/store";
import { tokensSig, feedSig, loadTokens, loadFeed, ago } from "../lib/data";
import { shortAddr } from "../chain/wallet";
import { LAUNCH_FEE_SOL } from "../chain/config";
import { TokenCard } from "../ui/token-card";
import type { HeroScene } from "../hero/scene";
import { ContractAddress } from "../ui/ca";
import { AnyToken, Receipt, Steps } from "./home-sections";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Hero() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<HeroScene | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    let io: IntersectionObserver | null = null;
    import("../hero/scene").then(({ mountHero }) => {
      if (disposed || !canvas.current) return;
      try {
        sceneRef.current = mountHero(canvas.current, { reducedMotion: reduced(), quiet: true });
        setReady(true);
        io = new IntersectionObserver(([e]) => sceneRef.current?.setPaused(!e.isIntersecting || document.hidden));
        io.observe(canvas.current);
      } catch {
        /* no WebGL: the drawn ring stays */
      }
    });
    const vis = () => sceneRef.current?.setPaused(document.hidden);
    document.addEventListener("visibilitychange", vis);
    return () => { disposed = true; io?.disconnect(); sceneRef.current?.dispose(); sceneRef.current = null; document.removeEventListener("visibilitychange", vis); };
  }, []);

  // Clicking the scene sends one more coin through the Ring.
  function fire(e: PointerEvent) {
    if ((e.target as HTMLElement).closest("a,button")) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    sceneRef.current?.fire(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
  }

  return (
    <section class="hero" aria-labelledby="hero-title" onPointerDown={fire}>
      <div class="hero-fallback" hidden={ready} aria-hidden="true" />
      <canvas class="gl" ref={canvas} aria-hidden="true" />
      <div class="wrap hero-copy">
        <h1 id="hero-title">nunya<span class="ember">.</span></h1>
        <div class="hero-row">
          <p class="hero-lede">
            Launch a coin on pump.fun. Move it, or any Solana token, through a Helius Privacy Ring,
            where the coin and the amount are encrypted onchain.
          </p>
          <div class="hero-actions">
            <a class="btn primary" href="#launch">Launch a coin</a>
            <a class="link" href="#ring">Hide a token you hold →</a>
          </div>
        </div>
        <ContractAddress />
      </div>
    </section>
  );
}

/** The newest transactions on the Ring program, read from mainnet. */
function Feed() {
  const feed = useSignal(feedSig);
  useEffect(() => { loadFeed(); const t = setInterval(loadFeed, 30_000); return () => clearInterval(t); }, []);
  const rows = feed.data.filter((f) => f.ok).slice(0, 6);
  if (!rows.length) return null;
  return (
    <div class="feed">
      <h3>Latest Ring transactions on mainnet</h3>
      <table>
        <thead><tr><th>Wallet</th><th>Transaction</th><th class="r">When</th></tr></thead>
        <tbody>
          {rows.map((f) => (
            <tr key={f.signature}>
              <td class="mono">{f.signer ? shortAddr(f.signer) : "unknown"}</td>
              <td><a class="mono" href={`https://solscan.io/tx/${f.signature}`} target="_blank" rel="noreferrer">{shortAddr(f.signature, 6)} ↗</a></td>
              <td class="r faint">{ago(f.time)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="hint">Read from the Ring program every 30 seconds. Open a transfer on Solscan and you'll find the wallets and the fee, but no coin and no amount.</p>
    </div>
  );
}

function Board() {
  const coins = useSignal(tokensSig);
  useEffect(() => { loadTokens(); }, []);
  const top = [...coins.data].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).slice(0, 6);
  return (
    <section class="band board" aria-labelledby="board-title">
      <div class="wrap">
        <div class="board-head">
          <h2 class="h2" id="board-title">Launched on nunya</h2>
          <a class="link" href="#explore">All coins →</a>
        </div>
        {coins.state === "loading" && !top.length ? (
          <div class="tgrid">{[0, 1, 2].map((i) => <div class="skeleton" key={i} style={{ minHeight: 230 }} />)}</div>
        ) : coins.state === "err" && !top.length ? (
          <p class="empty">Couldn't read the chain just now. <button class="link" onClick={() => loadTokens(true)}>Try again</button></p>
        ) : top.length === 0 ? (
          <p class="empty">Nothing has launched yet. <a class="link" href="#launch">Launch the first coin</a></p>
        ) : (
          <div class="tgrid">{top.map((t) => <TokenCard key={t.mint} t={t} />)}</div>
        )}
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section class="closing">
      <div class="wrap closing-grid">
        <div>
          <h2 class="h2">Launching costs {LAUNCH_FEE_SOL} SOL.</h2>
          <p>That's on top of pump.fun's own costs. One wallet approval creates the coin, opens its Ring vault and lists it here.</p>
          <a class="btn primary" href="#launch">Launch a coin</a>
        </div>
        <div class="closing-side">
          <h3>Holding something already?</h3>
          <p>The Ring takes any SPL or Token-2022 token. Unlocking it is one free signature.</p>
          <a class="link" href="#ring">Open the Ring →</a>
        </div>
      </div>
    </section>
  );
}

export function Home() {
  return (
    <>
      <Hero />
      <Receipt />
      <AnyToken />
      <Steps><Feed /></Steps>
      <Board />
      <Closing />
    </>
  );
}
