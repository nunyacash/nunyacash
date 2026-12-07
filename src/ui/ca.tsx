import { useState } from "preact/hooks";
import { SITE, tokenLinks } from "../lib/site";

const short = (a: string, n = 6) => `${a.slice(0, n)}…${a.slice(-n)}`;

/** $NUNYA contract address: shown short, copies in full. `nav` is the small chip, `line` the row in the hero. */
export function ContractAddress({ variant = "line" }: { variant?: "line" | "nav" }) {
  const real = SITE.ca ?? "";
  const [copied, setCopied] = useState(false);
  if (!real) return null;
  const copy = () => {
    navigator.clipboard?.writeText(real).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }, () => {});
  };
  if (variant === "nav") {
    return (
      <button class="ca-chip" onClick={copy} title={`Copy the $${SITE.ticker} contract address`}>
        <b>${SITE.ticker}</b><span class="mono">{copied ? "copied" : short(real, 4)}</span>
      </button>
    );
  }
  return (
    <p class="ca-line">
      <span class="ca-label">${SITE.ticker}</span>
      <span class="mono" title={real}>{short(real)}</span>
      <button class="link" onClick={copy}>{copied ? "Copied" : "Copy address"}</button>
      <a class="link" href={tokenLinks!.pump} target="_blank" rel="noreferrer">pump.fun ↗</a>
    </p>
  );
}

export function Socials() {
  const items = [
    SITE.twitter && { href: SITE.twitter, label: "X @nunya_cash" },
    SITE.telegram && { href: SITE.telegram, label: "Telegram" },
    SITE.discord && { href: SITE.discord, label: "Discord" },
  ].filter(Boolean) as { href: string; label: string }[];
  if (!items.length) return null;
  return <>{items.map((s) => <a key={s.label} href={s.href} target="_blank" rel="noreferrer">{s.label} ↗</a>)}</>;
}
