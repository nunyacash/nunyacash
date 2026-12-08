import { useEffect, useRef, useState } from "preact/hooks";
import { useSignal } from "../lib/store";
import { tokensSig, feedSig, loadTokens, loadFeed, ago } from "../lib/data";
import { shortAddr } from "../chain/wallet";
import { LAUNCH_FEE_SOL } from "../chain/config";
import { TokenCard } from "../ui/token-card";
import type { HeroScene } from "../hero/scene";
import { ContractAddress } from "../ui/ca";
import { Scramble, reduced } from "../ui/scramble";
import { AnyToken, CoinLab, Encryption, Life, Receipt } from "./home-sections";


function Hero() {
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<HeroScene | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    let io: IntersectionObserver | null = null;
    import("../hero/scene").then(({ mountHero }) => {
      if (disposed || !canvas.current) return;
      try {
        sceneRef.current = mountHero(canvas.current, { reducedMotion: reduced() });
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

  // Scroll progress through the tall wrapper swings the Ring face-on, then flies the camera through it.
  useEffect(() => {
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = wrap.current, st = stage.current;
        if (!el || !st) return;
        const total = el.offsetHeight - window.innerHeight;
        const p = total > 0 ? Math.min(1, Math.max(0, -el.getBoundingClientRect().top / total)) : 0;
        st.style.setProperty("--p", p.toFixed(4));
        sceneRef.current?.setProgress(p);
      });
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    if (reduced()) return;
    let ctx: { revert(): void } | null = null;
    import("gsap").then(({ gsap }) => {
      ctx = gsap.context(() => {
        gsap.from(".hero h1 .inner", { yPercent: 105, duration: 1.4, ease: "expo.out", delay: 0.2, clearProps: "all" });
        gsap.from(".hero .fade", { y: 16, opacity: 0, duration: 1, ease: "expo.out", stagger: 0.1, delay: 0.7, clearProps: "all" });
      });
    });
    return () => ctx?.revert();
  }, []);

  // Clicking the scene fires one more coin through the Ring.
  function fire(e: PointerEvent) {
    if ((e.target as HTMLElement).closest("a,button")) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    sceneRef.current?.fire(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
  }

  return (
    <div class="hero-scroll" ref={wrap}>
      <section class="hero" ref={stage} aria-labelledby="hero-title" onPointerDown={fire}>
        <div class="hero-fallback" style={{ opacity: ready ? 0 : 1 }} aria-hidden="true" />
        <canvas class="gl" ref={canvas} aria-hidden="true" />
        <div class="grain" aria-hidden="true" />
        <div class="flash" aria-hidden="true" />
        <div class="hero-center">
          <h1 id="hero-title"><span class="mask"><span class="inner"><Scramble text="nunya" delay={1000} /><span class="ember">.</span></span></span></h1>
          <p class="tag fade">launch on pump.fun. encrypt any token with a Helius Privacy Ring.<br />the rest is nobody's business.</p>
          <div class="hero-actions fade">
            <a class="btn primary" href="#launch">Launch a coin</a>
            <a class="link" href="#ring">Hide a token you hold →</a>
          </div>
          <div class="fade"><ContractAddress /></div>
        </div>
        <p class="scroll-cue" aria-hidden="true"><span />Scroll to go through the Ring. Click to send a coin.</p>
      </section>
    </div>
  );
}

/** Words light up as the section scrolls past. Every word is in the page from the start; only the brightness changes. */
function Statement() {
  const ref = useRef<HTMLDivElement>(null);
  const words = "Inside the Ring, nobody can see what you sent. Not the amount. Not even which coin. They see a wallet talked to a wallet, and that's it.".split(" ");
  const [lit, setLit] = useState(reduced() ? words.length : 0);
  useEffect(() => {
    if (reduced()) return;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (window.innerHeight * 0.85 - r.top) / (r.height + window.innerHeight * 0.35)));
        setLit(Math.round(p * words.length));
      });
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => { window.removeEventListener("scroll", on); cancelAnimationFrame(raf); };
  }, []);
  const hot = new Set(["amount.", "coin.", "nobody"]);
  return (
    <section class="statement">
      <div class="wrap" ref={ref}>
        <p class="big-statement">
          {words.map((w, i) => (
            <span key={i} class={`${i < lit ? "on" : ""} ${hot.has(w) ? "hot" : ""}`}>{w} </span>
          ))}
        </p>
      </div>
    </section>
  );
}

function Marquee() {
  const items = ["nunya amount", "nunya coin", "nunya business"];
  const row = items.flatMap((t, i) => [<span key={t}>{t}</span>, <i key={i} aria-hidden="true" />]);
  return (
    <div class="marquee" aria-hidden="true">
      <div class="marquee-track">{row}{row}{row}{row}</div>
    </div>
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
          <h2 class="outro-word">
            Launch it.<br />
            <span class="ember"><Scramble text="Hide it." every={3800} /></span><br />
            <span class="faint">Or both.</span>
          </h2>
          <p>Launching costs {LAUNCH_FEE_SOL} SOL on top of pump.fun's own costs. One wallet approval creates the coin, opens its Ring vault and lists it here.</p>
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
  // Smooth scrolling, on the same clock as the hero.
  useEffect(() => {
    if (reduced()) return;
    let lenis: { destroy(): void; raf(t: number): void } | null = null;
    let tick: ((t: number) => void) | null = null;
    let gs: typeof import("gsap").gsap | null = null;
    let alive = true;
    Promise.all([import("lenis"), import("gsap")]).then(([{ default: Lenis }, { gsap }]) => {
      if (!alive) return;
      gs = gsap;
      lenis = new Lenis({ lerp: 0.1 });
      tick = (t: number) => lenis?.raf(t * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    });
    return () => { alive = false; if (tick && gs) gs.ticker.remove(tick); lenis?.destroy(); };
  }, []);
  return (
    <>
      <Hero />
      <Statement />
      <Receipt />
      <AnyToken />
      <Life><Feed /></Life>
      <Encryption />
      <CoinLab />
      <Marquee />
      <Board />
      <Closing />
    </>
  );
}
