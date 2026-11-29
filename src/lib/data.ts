// Launch list. Empty until nunya's Elysium launches go live.
import { signal } from "./store";
import type { NunyaToken } from "./elysium";

export type Load<T> = { state: "idle" | "loading" | "ok" | "err"; data: T; error?: string; at?: number };

export const tokensSig = signal<Load<NunyaToken[]>>({ state: "ok", data: [], at: Date.now() });

export async function loadTokens(_force = false): Promise<void> {}

export function fmt(n: number, max = 2): string {
  if (!isFinite(n)) return "—";
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e4) return (n / 1e3).toFixed(1) + "K";
  return n.toLocaleString("en-US", { maximumFractionDigits: max });
}

export function ago(sec: number | null | undefined): string {
  if (!sec) return "";
  const d = Math.max(0, Date.now() / 1000 - sec);
  if (d < 60) return `${Math.floor(d)}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
  return `${Math.floor(d / 86400)}d ago`;
}

export function pctText(p: number): string {
  if (p <= 0) return "0%";
  if (p < 0.01) return "<0.01%";
  if (p < 10) return p.toFixed(2) + "%";
  return p.toFixed(1) + "%";
}

/** $4.2K, $31K, $1.2M. Falls back to HYPE. */
export function mcapText(t: { marketCapUsd: number | null; marketCapHype: number | null }): string {
  const u = t.marketCapUsd;
  if (u !== null && u !== undefined && Number.isFinite(u)) {
    if (u >= 1e9) return `$${(u / 1e9).toFixed(2)}B`;
    if (u >= 1e6) return `$${(u / 1e6).toFixed(u >= 1e7 ? 1 : 2)}M`;
    if (u >= 1e3) return `$${(u / 1e3).toFixed(u >= 1e4 ? 0 : 1)}K`;
    return `$${Math.round(u)}`;
  }
  return t.marketCapHype === null ? "—" : `${fmt(t.marketCapHype)} HYPE`;
}
