// Your own token + socials. Socials come from .env / Vercel; anything left empty is hidden.
// The $NUNYA contract address is set right here so it never depends on a Vercel env var.
const TOKEN_CA = "AVn35DPPzZjmDrZzqrewqywReKzqNV7SMrQhAifapump";
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const env = import.meta.env as Record<string, string | undefined>;
const url = (v?: string) => (v && /^https:\/\/\S+$/.test(v.trim()) ? v.trim() : undefined);
const ca = TOKEN_CA;

export const SITE = {
  ca: B58.test(ca) ? ca : undefined,
  ticker: (env.VITE_TOKEN_TICKER ?? "NUNYA").trim().replace(/^\$/, "").toUpperCase() || "NUNYA",
  twitter: url(env.VITE_TWITTER_URL),
  telegram: url(env.VITE_TELEGRAM_URL),
  discord: url(env.VITE_DISCORD_URL),
};

export const tokenLinks = SITE.ca
  ? { pump: `https://pump.fun/coin/${SITE.ca}`, dex: `https://dexscreener.com/solana/${SITE.ca}`, solscan: `https://solscan.io/token/${SITE.ca}` }
  : null;
