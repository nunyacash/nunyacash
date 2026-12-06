// A coin's trades, read straight from Solana: every buy and sell on its pump.fun
// bonding curve emits a TradeEvent in the transaction logs ("Program data: …").
// The event carries the curve's virtual reserves right after the trade, so the
// market cap at that moment is exact, not estimated.
import { PublicKey } from "@solana/web3.js";
import { bondingCurvePda } from "@pump-fun/pump-sdk";
import { rpc } from "./rpc";
import { RPC_URL } from "./config";

export interface Trade {
  sig: string;
  ts: number; // unix seconds
  buy: boolean;
  sol: number; // SOL in (buy) or out (sell)
  tokens: number;
  user: string;
  mcapSol: number; // market cap right after this trade
}

const TRADE_EVENT = "bddb7fd34ee661ee"; // sha256("event:TradeEvent")[0..8]
const SUPPLY = 1_000_000_000; // pump.fun coins: 1B tokens, 6 decimals

const ALPHA = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let s = "";
  while (n > 0n) { s = ALPHA[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b) break; s = "1" + s; }
  return s;
}
const hex8 = (u: Uint8Array) => Array.from(u.subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");

export function curveOf(mint: string): string {
  return bondingCurvePda(new PublicKey(mint)).toBase58();
}

/** The TradeEvents for `mint` in one transaction (usually one). */
export function tradesIn(tx: any, mint: string, sig: string): Trade[] {
  const out: Trade[] = [];
  for (const line of tx?.meta?.logMessages ?? []) {
    if (!line.startsWith("Program data: ")) continue;
    let raw: Uint8Array;
    try { raw = Uint8Array.from(atob(line.slice(14)), (c) => c.charCodeAt(0)); } catch { continue; }
    if (raw.length < 113 || hex8(raw) !== TRADE_EVENT) continue;
    if (b58(raw.subarray(8, 40)) !== mint) continue;
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const u64 = (o: number) => Number(dv.getBigUint64(o, true));
    const vsol = u64(97) / 1e9, vtok = u64(105) / 1e6;
    out.push({
      sig,
      sol: u64(40) / 1e9,
      tokens: u64(48) / 1e6,
      buy: raw[56] === 1,
      user: b58(raw.subarray(57, 89)),
      ts: Number(dv.getBigInt64(89, true)),
      mcapSol: vtok > 0 ? (vsol / vtok) * SUPPLY : 0,
    });
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function txBatch(sigs: string[]): Promise<any[]> {
  const body = sigs.map((s, i) => ({ jsonrpc: "2.0", id: i, method: "getTransaction", params: [s, { encoding: "json", maxSupportedTransactionVersion: 1, commitment: "confirmed" }] }));
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(RPC_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.status === 429 && attempt < 4) { await sleep(400 * 2 ** attempt); continue; }
    const j = await res.json().catch(() => []);
    if (!Array.isArray(j)) return [];
    const byId = new Map<number, any>(j.map((r: any) => [r.id, r.result]));
    return sigs.map((_, i) => byId.get(i));
  }
}

interface Book { trades: Trade[]; newest?: string; depth: number; at: number }
const books = new Map<string, Book>();

/**
 * Trades for a coin, newest first. The first call reads the last `limit`
 * transactions on its curve; later calls only read what's new since.
 * `onPart` fires as each chunk lands so a page can draw before it's finished.
 */
export async function loadTrades(mint: string, opts: { limit?: number; onPart?: (t: Trade[]) => void } = {}): Promise<Trade[]> {
  const limit = opts.limit ?? 120;
  const curve = curveOf(mint);
  const prev = books.get(mint);
  // A shallower history (from an Explore card) isn't enough for the coin page: read it again.
  const book = prev && prev.depth >= limit ? prev : undefined;
  const sigs = await rpc<{ signature: string; err: unknown }[]>("getSignaturesForAddress", [curve, { limit: book ? 100 : limit, ...(book?.newest ? { until: book.newest } : {}) }]);
  const fresh = sigs.filter((s) => !s.err).map((s) => s.signature);
  const have = book?.trades ?? [];
  const got: Trade[] = [];
  const merge = () => {
    const seen = new Set<string>();
    return [...got, ...have].filter((t) => { const k = t.sig + t.ts + t.sol; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => b.ts - a.ts);
  };
  for (let i = 0; i < fresh.length; i += 12) {
    if (i > 0) await sleep(220);
    const part = fresh.slice(i, i + 12);
    const txs = await txBatch(part);
    txs.forEach((tx, j) => { if (tx && !tx.meta?.err) got.push(...tradesIn(tx, mint, part[j])); });
    opts.onPart?.(merge());
  }
  const all = merge();
  books.set(mint, { trades: all, newest: sigs[0]?.signature ?? book?.newest, depth: Math.max(limit, book?.depth ?? 0), at: Date.now() });
  return all;
}

export function cachedTrades(mint: string): Trade[] | null {
  return books.get(mint)?.trades ?? null;
}

// Explore asks for many small histories at once; run them one at a time so
// the RPC's per-second limit isn't hit by a page full of cards.
let queue: Promise<unknown> = Promise.resolve();
const sparkCache = new Map<string, { at: number; v: Promise<Trade[]> }>();
export function sparkTrades(mint: string): Promise<Trade[]> {
  const hit = sparkCache.get(mint);
  if (hit && Date.now() - hit.at < 90_000) return hit.v;
  const v = queue.then(() => loadTrades(mint, { limit: 36 })).catch(() => [] as Trade[]);
  queue = v;
  sparkCache.set(mint, { at: Date.now(), v });
  return v;
}
