// Your own token + socials. X is set here; Telegram and Discord come from .env / Vercel (empty = hidden).
// No contract address is shown on the site. To show one again, put it here and re-add <ContractAddress />.
const TOKEN_CA = "";
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const env = import.meta.env as Record<string, string | undefined>;
const url = (v?: string) => (v && /^https:\/\/\S+$/.test(v.trim()) ? v.trim() : undefined);
const ca = TOKEN_CA;

export const SITE = {
  ca: B58.test(ca) ? ca : undefined,
  ticker: (env.VITE_TOKEN_TICKER ?? "NUNYA").trim().replace(/^\$/, "").toUpperCase() || "NUNYA",
  twitter: "https://x.com/nunya_cash",
  telegram: url(env.VITE_TELEGRAM_URL),
  discord: url(env.VITE_DISCORD_URL),
};

export const tokenLinks = SITE.ca
  ? { pump: `https://pump.fun/coin/${SITE.ca}`, dex: `https://dexscreener.com/solana/${SITE.ca}`, solscan: `https://solscan.io/token/${SITE.ca}` }
  : null;
