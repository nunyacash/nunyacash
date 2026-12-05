import { RPC_URL } from "./config";

let nextId = 1;

export class RpcError extends Error {
  constructor(message: string, readonly code?: number) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** POST with backoff on 429 (Helius free tier is 10 req/s). */
async function post(body: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(RPC_URL, { method: "POST", headers: { "content-type": "application/json" }, body });
    if (res.status !== 429 || attempt >= 4) return res;
    await sleep(400 * 2 ** attempt + Math.random() * 200);
  }
}

export async function rpc<T = any>(method: string, params: unknown[] | Record<string, unknown> = []): Promise<T> {
  const res = await post(JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }));
  const body = await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }));
  if (body.error) throw new RpcError(body.error.message ?? String(body.error), body.error.code);
  return body.result as T;
}

/** One HTTP round trip for many calls. Failed calls come back as undefined. */
export async function rpcBatch<T = any>(calls: [string, unknown[]][]): Promise<(T | undefined)[]> {
  if (calls.length === 0) return [];
  const out: (T | undefined)[] = [];
  // Small chunks: Helius counts every call in a batch against the per-second limit.
  const size = 8;
  for (let i = 0; i < calls.length; i += size) {
    if (i > 0) await sleep(250);
    const chunk = calls.slice(i, i + size);
    const res = await post(JSON.stringify(chunk.map(([method, params], j) => ({ jsonrpc: "2.0", id: i + j, method, params }))));
    const body = await res.json();
    if (!Array.isArray(body)) throw new RpcError(body?.error?.message ?? "batch failed");
    const byId = new Map<number, any>(body.map((r: any) => [r.id, r]));
    chunk.forEach((_, j) => out.push(byId.get(i + j)?.result));
  }
  return out;
}

export async function sendRawBase64(tx: string): Promise<string> {
  return rpc<string>("sendTransaction", [tx, { encoding: "base64", skipPreflight: false, preflightCommitment: "confirmed", maxRetries: 5 }]);
}

export async function confirm(signature: string, timeoutMs = 90_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await rpc<{ value: ({ err: unknown; confirmationStatus?: string } | null)[] }>("getSignatureStatuses", [[signature], { searchTransactionHistory: false }]);
    const s = res.value[0];
    if (s?.err) throw new RpcError(`Transaction failed: ${JSON.stringify(s.err)}`);
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return;
    await new Promise((r) => setTimeout(r, 1200));
  }
  throw new RpcError("Timed out waiting for confirmation. Check the signature on an explorer.");
}

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
