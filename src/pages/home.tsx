import { useEffect, useRef, useState } from "preact/hooks";
import { useSignal } from "../lib/store";
import { tokensSig, feedSig, loadTokens, loadFeed, ago } from "../lib/data";
import { shortAddr } from "../chain/wallet";
import { TokenCard } from "../ui/token-card";
import type { HeroScene } from "../hero/scene";
import { ContractAddress } from "../ui/ca";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const GLYPHS = "█▓▒░";
/** Settles letters out of block glyphs, then re-encrypts every few seconds. */
function Scramble({ text, delay = 0, every = 5200 }: { text: string; delay?: number; every?: number }) {
  const [out, setOut] = useState(text.split("").map((ch) => ({ ch, g: false })));
  useEffect(() => {
    if (reduced()) return;
    let raf = 0, start = 0, timer = 0;
    const run = (t: number) => {
      if (!start) start = t + delay;
      const e = t - start;
      if (e < 0) { raf = requestAnimationFrame(run); return; }
      const settled = Math.floor(e / 85);
      setOut(text.split("").map((ch, i) => (i < settled || ch === " " ? { ch, g: false } : { ch: GLYPHS[(Math.random() * GLYPHS.length) | 0], g: true })));
      if (settled <= text.length) raf = requestAnimationFrame(run);
      else timer = window.setTimeout(() => { start = 0; raf = requestAnimationFrame(run); }, every);
    };
    raf = requestAnimationFrame(run);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
  }, [text]);
  // Hovering a letter encrypts it for a moment.
  const [hot, setHot] = useState<Record<number, string>>({});
  const poke = (i: number) => {
    if (reduced() || text[i] === " ") return;
    let n = 0;
    const tick = () => {
      n++;
      setHot((h) => ({ ...h, [i]: GLYPHS[(Math.random() * GLYPHS.length) | 0] }));
      if (n < 7) setTimeout(tick, 45);
      else setHot((h) => { const c = { ...h }; delete c[i]; return c; });
    };
    tick();
  };
  return (
    <span class="scr" aria-label={text}>
      {out.map((c, i) => (
        <span key={i} aria-hidden="true" class={c.g || hot[i] ? "g" : ""} onPointerEnter={() => poke(i)}>{hot[i] ?? c.ch}</span>
      ))}
    </span>
  );
}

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
        io = new IntersectionObserver(([e]) => sceneRef.current?.setPaused(!e.isIntersecting));
        io.observe(canvas.current);
      } catch {
        /* no WebGL: the CSS ring stays */
      }
    });
    const vis = () => sceneRef.current?.setPaused(document.hidden);
    document.addEventListener("visibilitychange", vis);
    return () => { disposed = true; io?.disconnect(); sceneRef.current?.dispose(); sceneRef.current = null; document.removeEventListener("visibilitychange", vis); };
  }, []);

  // Scroll progress through the tall wrapper drives the fly-through.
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

  function fire(e: PointerEvent) {
    if ((e.target as HTMLElement).closest("a,button,.ca-box")) return;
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
          <h1 id="hero-title"><span class="mask"><span class="inner"><Scramble text="nunya" delay={1000} /><span class="dot-ember">.</span></span></span></h1>
          <p class="tag fade">launch on pump.fun. move it through the Ring.<br />the rest is nobody's business.</p>
          <div class="cta-row fade">
            <a class="btn primary" href="#launch">Launch a coin</a>
            <a class="btn" href="#explore">Explore</a>
          </div>
          <div class="fade"><ContractAddress variant="hero" /></div>
        </div>
        <span class="scroll-line" aria-hidden="true" />
      </section>
    </div>
  );
}

/** Words light up as the section scrolls past. */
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
    <section class="band statement">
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

function Feed() {
  const feed = useSignal(feedSig);
  useEffect(() => { loadFeed(); const t = setInterval(loadFeed, 30_000); return () => clearInterval(t); }, []);
  if (feed.state === "err" && !feed.data.length) return null;
  const row = feed.data.length
    ? feed.data.map((f) => (
        <a class="feed-item" key={f.signature} href={`https://solscan.io/tx/${f.signature}`} target="_blank" rel="noreferrer">
          <span class="mono">{f.signer ? shortAddr(f.signer, 4) : shortAddr(f.signature, 5)}</span>
          <span>moved</span>
          <span class="redact" style={{ width: "46px" }} />
          <span class="redact" style={{ width: "70px" }} />
          <span class="faint">{ago(f.time)}</span>
        </a>
      ))
    : Array.from({ length: 8 }, (_, i) => <span class="feed-item faint" key={i}>Reading the Ring…</span>);
  return (
    <div class="feed" aria-label="Latest Ring transactions">
      <div class="feed-label"><span class="live-dot" /> Live Ring txs</div>
      <div class="feed-track" style={{ paddingLeft: "180px" }}>{row}{row}</div>
    </div>
  );
}

/** One transfer, two views: what you see vs what the chain shows everyone. */
function Receipt() {
  const [them, setThem] = useState(true);
  const rows: [string, string, boolean][] = [
    ["From", "7xKp…q2Wd", false],
    ["To", "9fQ2…mR8a", false],
    ["Coin", "$HUSH", true],
    ["Amount", "4,200,000", true],
    ["Fee", "0.000015 SOL", false],
  ];
  return (
    <section class="band" id="see">
      <div class="wrap receipt-wrap">
        <div class="center-head">
          <h2 class="h2">You know what you sent.<br />Everyone else gets <span class="dot-ember">“nunya.”</span></h2>
          <div class="tabs" role="tablist" aria-label="Whose view">
            <button role="tab" aria-selected={!them} onClick={() => setThem(false)}>What you see</button>
            <button role="tab" aria-selected={them} onClick={() => setThem(true)}>What everyone sees</button>
          </div>
        </div>
        <div class={`receipt ${them ? "them" : "you"}`} aria-live="polite">
          <div class="receipt-head">
            <span>Ring transfer</span>
            <span class="pill pub">confirmed</span>
          </div>
          <dl>
            {rows.map(([k, v, secret]) => (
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
          <span class="receipt-note">sample transfer</span>
        </div>
      </div>
    </section>
  );
}

function Board() {
  const coins = useSignal(tokensSig);
  useEffect(() => { loadTokens(); }, []);
  const top = [...coins.data].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).slice(0, 6);
  return (
    <section class="band" style={{ paddingTop: 0 }}>
      <div class="wrap">
        <div class="center-head">
          <h2 class="h2">Fresh nunya tokens.</h2>
          <a class="btn small" href="#explore">See all</a>
        </div>
        {coins.state === "loading" && !top.length ? (
          <div class="tgrid">{[0, 1, 2].map((i) => <div class="skeleton" key={i} style={{ minHeight: 250 }} />)}</div>
        ) : coins.state === "err" && !top.length ? (
          <div class="empty" style={{ marginTop: 36 }}>Couldn't read the Ring right now. <button class="btn small" onClick={() => loadTokens(true)}>Try again</button></div>
        ) : top.length === 0 ? (
          <div class="empty" style={{ marginTop: 36 }}>No nunya tokens yet. <a href="#launch">Launch the first one.</a></div>
        ) : (
          <div class="tgrid">{top.map((t) => <TokenCard key={t.mint} t={t} />)}</div>
        )}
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

export function Home() {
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
      <Feed />
      <Receipt />
      <Marquee />
      <Board />
    </>
  );
}
