// Your own token + socials. Set these in .env / Vercel; anything left empty is hidden.
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const env = import.meta.env as Record<string, string | undefined>;
const url = (v?: string) => (v && /^https:\/\/\S+$/.test(v.trim()) ? v.trim() : undefined);
const ca = (env.VITE_TOKEN_CA ?? "").trim();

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
