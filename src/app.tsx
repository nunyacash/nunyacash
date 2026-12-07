import { SITE } from "./lib/site";
import { useEffect, useRef, useState } from "preact/hooks";
import { Wordmark } from "./ui/logo";
import { Socials } from "./ui/ca";
import { toasts } from "./ui/toast";
import { useSignal } from "./lib/store";
import { availableWallets, connect, disconnect, shortAddr, walletState, watchWallets } from "./chain/wallet";
import { toast, errText } from "./ui/toast";
import { Home } from "./pages/home";
import { Launch } from "./pages/launch";
import { Explore } from "./pages/explore";
import { RingPage } from "./pages/ring";
import { Docs } from "./pages/docs";
import { Coin } from "./pages/coin";

export type Route = "home" | "launch" | "explore" | "coin" | "ring" | "docs";
const ROUTES: Route[] = ["home", "launch", "explore", "coin", "ring", "docs"];

// nunya.cash/coin/<mint> (the link coins get as their website) opens that coin's page.
{
  const m = location.pathname.match(/^\/coin\/([1-9A-HJ-NP-Za-km-z]{32,44})\/?$/);
  if (m) history.replaceState(null, "", `/#coin-${m[1]}`);
}

function readRoute(): { route: Route; arg?: string } {
  const h = location.hash.replace(/^#/, "");
  const [r, arg] = h.split("-");
  return { route: (ROUTES as string[]).includes(r) ? (r as Route) : "home", arg };
}

export function go(route: Route, arg?: string): void {
  location.hash = arg ? `${route}-${arg}` : route;
}

function WalletButton() {
  const w = useSignal(walletState);
  const wallets = useSignal(availableWallets);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div class="wallet" ref={ref}>
      <button class={`btn small ${w ? "" : "primary"}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        {w ? <span class="mono">{shortAddr(w.address)}</span> : "Connect"}
      </button>
      {open && (
        <div class="pop" role="menu">
          {w ? (
            <>
              <a href="#ring" onClick={() => setOpen(false)}>Your Ring balance</a>
              <button onClick={() => { navigator.clipboard?.writeText(w.address).then(() => toast("Address copied"), () => {}); setOpen(false); }}>Copy address</button>
              <button onClick={() => { disconnect(); setOpen(false); }}>Disconnect</button>
            </>
          ) : wallets.length === 0 ? (
            <div class="note">No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, then reload.</div>
          ) : (
            wallets.map((x) => (
              <button key={x.name} onClick={async () => {
                setOpen(false);
                try { await connect(x); } catch (e) { toast(errText(e), "err"); }
              }}>
                {x.icon && <img src={x.icon} alt="" width={26} height={26} />}
                {x.name}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function Nav({ route }: { route: Route }) {
  const [solid, setSolid] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const on = () => setSolid(window.scrollY > 24 || route !== "home");
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [route]);
  useEffect(() => setMenu(false), [route]);
  const link = (r: Route, label: string) => (
    <a href={`#${r}`} aria-current={route === r || (r === "explore" && route === "coin") ? "page" : undefined}>{label}</a>
  );
  return (
    <header class={`nav ${solid || menu ? "solid" : ""}`}>
      <a class="logo" href="#home" aria-label="nunya home"><Wordmark /></a>
      <nav class={`nav-links ${menu ? "open" : ""}`} aria-label="Main">
        {link("launch", "Launch")}
        {link("explore", "Explore")}
        {link("ring", "Ring")}
        {link("docs", "Docs")}
      </nav>
      <div class="nav-end">
        <a class="nav-x" href={SITE.twitter} target="_blank" rel="noreferrer" aria-label="nunya on X (@nunya_cash)">
          <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="currentColor" d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.77L17.75 3Zm-1.08 16.2h1.7L7.4 4.72H5.57L16.67 19.2Z" /></svg>
        </a>
        <WalletButton />
        <button class="btn small ghost menu-btn" aria-expanded={menu} aria-label="Menu" onClick={() => setMenu(!menu)}>
          {menu ? "Close" : "Menu"}
        </button>
      </div>
    </header>
  );
}

function Toasts() {
  const list = useSignal(toasts);
  return (
    <div class="toasts" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} class={`toast ${t.kind}`}>
          {t.text} {t.link && <a href={t.link.href} target="_blank" rel="noreferrer">{t.link.label}</a>}
        </div>
      ))}
    </div>
  );
}

export function Footer() {
  return (
    <footer>
      <div class="wrap foot">
        <a class="logo" href="#home" aria-label="nunya home"><Wordmark size={22} /></a>
        <nav aria-label="Footer">
          <a href="#launch">Launch</a>
          <a href="#explore">Explore</a>
          <a href="#ring">Ring</a>
          <a href="#docs">Docs</a>
          <a href="https://www.helius.dev/docs/privacy" target="_blank" rel="noreferrer">Helius Privacy Rings ↗</a>
          <Socials />
        </nav>
        <p>Not affiliated with Helius or pump.fun. Beta software, use small amounts.</p>
      </div>
    </footer>
  );
}

export function App() {
  const [{ route, arg }, setR] = useState(readRoute());
  useEffect(() => {
    watchWallets();
    // Reconnect silently to the last wallet if it's still there.
    const last = (() => { try { return localStorage.getItem("nunya.wallet"); } catch { return null; } })();
    if (last) {
      let done = false;
      const tryIt = (ws: typeof availableWallets extends { get(): infer T } ? T : never) => {
        const w = ws.find((x) => x.name === last);
        if (!w || done || walletState.get()) return;
        done = true;
        const f = w.features["standard:connect"] as { connect: (i?: { silent?: boolean }) => Promise<{ accounts: readonly unknown[] }> };
        f.connect({ silent: true }).then((r) => { if (r.accounts.length || w.accounts.length) return connect(w); }).catch(() => {});
      };
      tryIt(availableWallets.get());
      const off = availableWallets.subscribe(tryIt);
      setTimeout(off, 4000);
    }
    const on = () => { setR(readRoute()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  return (
    <>
      <a class="sr" href="#main">Skip to content</a>
      <Nav route={route} />
      <main id="main">
        {route === "home" && <Home />}
        {route === "launch" && <Launch />}
        {route === "explore" && <Explore />}
        {route === "coin" && <Coin mint={arg} />}
        {route === "ring" && <RingPage initialMint={arg} />}
        {route === "docs" && <Docs />}
      </main>
      <Footer />
      <Toasts />
    </>
  );
}
