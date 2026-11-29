import { useEffect, useState } from "preact/hooks";
import { Wordmark } from "./ui/logo";
import { ContractAddress, Socials } from "./ui/ca";
import { toasts } from "./ui/toast";
import { useSignal } from "./lib/store";
import { toast } from "./ui/toast";
import { MONTRA_URL } from "./lib/elysium";
import { Home } from "./pages/home";
import { Launch } from "./pages/launch";
import { Explore } from "./pages/explore";
import { RingPage } from "./pages/ring";
import { Docs } from "./pages/docs";
import { Coin } from "./pages/coin";

export type Route = "home" | "launch" | "explore" | "coin" | "ring" | "docs";
const ROUTES: Route[] = ["home", "launch", "explore", "coin", "ring", "docs"];

function readRoute(): { route: Route; arg?: string } {
  const h = location.hash.replace(/^#/, "");
  const [r, arg] = h.split("-");
  return { route: (ROUTES as string[]).includes(r) ? (r as Route) : "home", arg };
}

export function go(route: Route, arg?: string): void {
  location.hash = arg ? `${route}-${arg}` : route;
}

/** Wallet connect is coming with Elysium support. */
function WalletButton() {
  return (
    <div class="wallet">
      <button class="btn small primary" onClick={() => toast("Wallet loading..")}>Connect</button>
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
        <Socials size="sm" />
        <ContractAddress variant="nav" />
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
      <div class="foot-token">
        <ContractAddress variant="footer" />
        <Socials />
      </div>
      <div class="giant" aria-hidden="true">nunya<span>.</span></div>
      <div class="wrap">
        <a class="logo" href="#home"><Wordmark size={24} /></a>
        <nav aria-label="Footer">
          <a href="#launch">Launch</a>
          <a href="#explore">Explore</a>
          <a href="#ring">Ring</a>
          <a href="#docs">Docs</a>
          <a href={MONTRA_URL} target="_blank" rel="noreferrer">Montra</a>
        </nav>
        <span>Built for Elysium. Not affiliated with Kinetiq, Elysium, Hyperliquid or Montra.</span>
      </div>
    </footer>
  );
}

export function App() {
  const [{ route, arg }, setR] = useState(readRoute());
  useEffect(() => {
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
