// Your own token + socials. Socials come from .env / Vercel; anything left empty is hidden.
// TOKEN_CA is empty until $NUNYA is live on Elysium; the CA box shows "nunya, for now" until then.
import { MONTRA_URL } from "./elysium";
const TOKEN_CA = "";
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const env = import.meta.env as Record<string, string | undefined>;
const url = (v?: string) => (v && /^https:\/\/\S+$/.test(v.trim()) ? v.trim() : undefined);

export const SITE = {
  ca: ADDR.test(TOKEN_CA) ? TOKEN_CA : undefined,
  ticker: (env.VITE_TOKEN_TICKER ?? "NUNYA").trim().replace(/^\$/, "").toUpperCase() || "NUNYA",
  twitter: url(env.VITE_TWITTER_URL),
  telegram: url(env.VITE_TELEGRAM_URL),
  discord: url(env.VITE_DISCORD_URL),
};

export const tokenLinks = SITE.ca ? { montra: MONTRA_URL } : null;
