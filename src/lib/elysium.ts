// Everything chain-related in one place. nunya is moving to Elysium (the Hyperliquid L2),
// so nothing here talks to a chain yet: launches and Ring actions show "loading" for now.
export const LAUNCH_FEE_HYPE = 0.05;
export const MONTRA_URL = "https://montramarkets.xyz";

export interface NunyaToken {
  mint: string; creator: string; createdAt: number | null;
  name: string; symbol: string; image?: string; description?: string;
  supply: number; inRing: number; pct: number;
  marketCapHype: number | null; marketCapUsd: number | null;
  curveProgress: number | null; graduated: boolean;
}

export const shortAddr = (a: string, n = 4) => (a.length > n * 2 + 3 ? `${a.slice(0, n + (a.startsWith("0x") ? 2 : 0))}…${a.slice(-n)}` : a);
