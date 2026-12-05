import { signal } from "../lib/store";

export interface Toast { id: number; text: string; kind: "info" | "err" | "ok"; link?: { href: string; label: string } }
export const toasts = signal<Toast[]>([]);
let id = 0;
export function toast(text: string, kind: Toast["kind"] = "info", link?: Toast["link"], ms = 6000): void {
  const t = { id: ++id, text, kind, link };
  toasts.set([...toasts.get(), t]);
  setTimeout(() => toasts.set(toasts.get().filter((x) => x.id !== t.id)), ms);
}
export function errText(e: unknown): string {
  const any = e as { message?: string; code?: string; name?: string };
  const msg = any?.message || String(e);
  if (any?.code === "4001" || /reject|denied|cancel/i.test(msg)) return "You cancelled it in your wallet.";
  if (/^[A-Z][A-Z0-9_]+$/.test(msg.trim())) {
    const code = msg.trim();
    if (code.startsWith("WALLET_SYNC") || code.startsWith("CLIENT_")) return `Couldn't reach Helius's Ring servers (${code}). Try again in a minute.`;
    return `The Ring returned an error: ${code}${ringCause(e)}. Try again, and send this to support if it keeps happening.`;
  }
  if (/version|unsupported transaction|cannot deserialize|failed to deserialize/i.test(msg)) return `Your wallet couldn't read this Ring transaction (${msg}). Update your wallet app, or try a different wallet.`;
  return msg;
}

/** The SDK wraps the real reason in .cause / .details; surface it. */
function ringCause(e: unknown): string {
  const bits: string[] = [];
  let cur: any = (e as any)?.cause;
  for (let i = 0; cur && i < 5; i++, cur = cur.cause) {
    const c = cur.code || (typeof cur.message === "string" && /^[A-Z_]+$/.test(cur.message) ? cur.message : "");
    if (c && !bits.includes(c)) bits.push(c);
    const d = cur.details;
    if (d && typeof d === "object") {
      if (typeof d.status === "number") bits.push(`HTTP ${d.status}`);
      for (const k of ["check", "reason", "field"]) if (typeof d[k] === "string") bits.push(`${k}: ${String(d[k]).slice(0, 120)}`);
    }
  }
  const top = (e as any)?.details;
  if (top && typeof top === "object" && typeof top.check === "string") bits.push(`check: ${top.check}`);
  return bits.length ? ` (${bits.slice(0, 5).join(", ")})` : "";
}
