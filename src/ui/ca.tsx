import { useEffect, useRef, useState } from "preact/hooks";
import { SITE, tokenLinks } from "../lib/site";

const GLYPHS = "█▓▒░";
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The contract address arrives encrypted and decrypts itself. Click to copy (it re-encrypts for a beat). */
export function ContractAddress({ variant = "hero" }: { variant?: "hero" | "nav" | "footer" }) {
  const real = SITE.ca ?? "";
  const [shown, setShown] = useState(() => (real && !reduced() ? real.replace(/./g, "█") : real));
  const [copied, setCopied] = useState(false);
  const raf = useRef(0);

  const decrypt = (delay = 0, speed = 28) => {
    if (!real || reduced()) { setShown(real); return; }
    cancelAnimationFrame(raf.current);
    let start = 0;
    const run = (t: number) => {
      if (!start) start = t + delay;
      const settled = Math.max(0, Math.floor((t - start) / speed));
      setShown(real.split("").map((c, i) => (i < settled ? c : GLYPHS[(Math.random() * 4) | 0])).join(""));
      if (settled < real.length) raf.current = requestAnimationFrame(run);
    };
    raf.current = requestAnimationFrame(run);
  };
  useEffect(() => { decrypt(variant === "hero" ? 1400 : 300); return () => cancelAnimationFrame(raf.current); }, []);

  if (!real) {
    if (variant === "nav") return null;
    return (
      <div class={`ca-box ca-${variant} pending`}>
        <span class="ca-label">${SITE.ticker} CA</span>
        <span class="ca-addr"><span class="redact" style={{ width: "min(46vw, 300px)" }} /></span>
        <span class="ca-hint">nunya, for now</span>
      </div>
    );
  }

  const copy = () => {
    navigator.clipboard?.writeText(real).then(() => {
      setCopied(true);
      decrypt(0, 12);
      setTimeout(() => setCopied(false), 1600);
    }, () => {});
  };

  if (variant === "nav") {
    return (
      <button class="ca-chip" onClick={copy} title="Copy contract address">
        <b>${SITE.ticker}</b><span class="mono">{copied ? "copied" : `${real.slice(0, 4)}…${real.slice(-4)}`}</span>
      </button>
    );
  }

  return (
    <div class={`ca-box ca-${variant}`}>
      <span class="ca-label">${SITE.ticker} CA</span>
      <button class="ca-addr mono" onClick={copy} aria-label={`Copy contract address ${real}`}>{shown}</button>
      <span class="ca-actions">
        <button class="ca-copy" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
        {tokenLinks && <a href={tokenLinks.pump} target="_blank" rel="noreferrer">pump.fun</a>}
        {tokenLinks && <a href={tokenLinks.dex} target="_blank" rel="noreferrer">Chart</a>}
      </span>
    </div>
  );
}

export function Socials({ size = "md" }: { size?: "sm" | "md" }) {
  const items = [
    SITE.twitter && { href: SITE.twitter, label: "X" },
    SITE.telegram && { href: SITE.telegram, label: "Telegram" },
    SITE.discord && { href: SITE.discord, label: "Discord" },
  ].filter(Boolean) as { href: string; label: string }[];
  if (!items.length) return null;
  return (
    <div class={`socials ${size}`}>
      {items.map((s) => <a key={s.label} href={s.href} target="_blank" rel="noreferrer">{s.label} <span aria-hidden="true">↗</span></a>)}
    </div>
  );
}
