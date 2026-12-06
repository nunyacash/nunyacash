// Shared proxy used by the Vite dev server (vite.config.ts) and the Vercel
// edge functions in /api. It keeps the Helius API key on the server and gets
// around CORS for pump.fun's metadata upload and the Ring indexer / prover.

import { translateRequest, translateResponse } from "./spr";

export interface ProxyEnv {
  HELIUS_API_KEY?: string;
  HELIUS_RPC_URL?: string;
  RING_INDEXER_URL?: string;
  RING_PROVER_URL?: string;
  RING_POLICY_URL?: string;
  RING_SPR_URL?: string;
  RPC_ALLOW_ALL?: string;
  PINATA_JWT?: string;
  IPFS_GATEWAY?: string;
  SITE_URL?: string;
}

// The RPC methods the site actually uses. Anything else is refused so the
// public /api/rpc route can't be used as a free Helius endpoint.
const RPC_METHODS = new Set([
  "getAccountInfo", "getMultipleAccounts", "getProgramAccounts", "getBalance",
  "getTokenAccountBalance", "getTokenSupply", "getTokenAccountsByOwner",
  "getLatestBlockhash", "isBlockhashValid", "getSlot", "getBlockHeight", "getEpochInfo",
  "getSignatureStatuses", "getSignaturesForAddress", "getTransaction",
  "sendTransaction", "simulateTransaction", "getFeeForMessage",
  "getMinimumBalanceForRentExemption", "getRecentPrioritizationFees",
  "getGenesisHash", "getVersion", "getHealth",
  "getAsset", "getAssetBatch", "getPriorityFeeEstimate",
]);

const HOP_HEADERS = ["host", "connection", "content-length", "accept-encoding", "cookie", "origin", "referer"];

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function withKey(base: string, key: string | undefined): URL {
  const url = new URL(base);
  if (key && !url.searchParams.has("api-key")) url.searchParams.set("api-key", key);
  return url;
}

function forwardHeaders(req: Request): Headers {
  const h = new Headers(req.headers);
  for (const name of HOP_HEADERS) h.delete(name);
  return h;
}

async function passthrough(upstream: Response): Promise<Response> {
  const headers = new Headers(upstream.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  headers.delete("transfer-encoding");
  headers.set("cache-control", "no-store");
  return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers });
}

// Per-instance cache for the reads Explore repeats. Confirmed transactions never
// change, so they're kept; list-style reads expire after a few seconds.
const TTL: Record<string, number> = {
  getTransaction: Infinity,
  getSignaturesForAddress: 8_000,
  getAssetBatch: 60_000,
  getAsset: 60_000,
  getTokenSupply: 15_000,
  getTokenAccountBalance: 8_000,
};
const cache = new Map<string, { at: number; result: unknown }>();
function cacheKey(c: { method: string; params?: unknown }) { return c.method + ":" + JSON.stringify(c.params ?? []); }
function cached(c: { method: string; params?: unknown }): { result: unknown } | null {
  const ttl = TTL[c.method];
  if (!ttl) return null;
  const hit = cache.get(cacheKey(c));
  return hit && Date.now() - hit.at < ttl ? { result: hit.result } : null;
}
function remember(c: { method: string; params?: unknown }, result: unknown) {
  if (!TTL[c.method] || result === null || result === undefined) return;
  if (cache.size > 5000) cache.delete(cache.keys().next().value as string);
  cache.set(cacheKey(c), { at: Date.now(), result });
}

async function rpc(req: Request, env: ProxyEnv): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  const key = env.HELIUS_API_KEY;
  const target = env.HELIUS_RPC_URL ?? "https://mainnet.helius-rpc.com/";
  if (!key && !env.HELIUS_RPC_URL) return json(500, { error: "HELIUS_API_KEY is not set on the server" });
  let body: unknown;
  try { body = JSON.parse(await req.text()); } catch { return json(400, { error: "invalid JSON" }); }
  const isBatch = Array.isArray(body);
  const calls = (isBatch ? body : [body]) as { jsonrpc: string; id: unknown; method: string; params?: unknown }[];
  if (calls.length > 100) return json(413, { error: "batch too large" });
  if (env.RPC_ALLOW_ALL !== "1") {
    for (const c of calls) {
      if (typeof c?.method !== "string" || !RPC_METHODS.has(c.method)) return json(403, { error: `method not allowed: ${String(c?.method)}` });
    }
  }
  const answers: unknown[] = new Array(calls.length);
  const todo: number[] = [];
  calls.forEach((c, i) => {
    const hit = cached(c);
    if (hit) answers[i] = { jsonrpc: "2.0", id: c.id, result: hit.result };
    else todo.push(i);
  });
  if (todo.length) {
    const send = todo.map((i) => calls[i]);
    const upstream = await fetch(withKey(target, key), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(isBatch ? send : send[0]),
    });
    if (upstream.status === 429) return json(429, { error: "rate limited by Helius, slow down" });
    const out = await upstream.json().catch(() => null);
    if (out === null) return json(502, { error: `upstream HTTP ${upstream.status}` });
    const list = (Array.isArray(out) ? out : [out]) as { id: unknown; result?: unknown }[];
    todo.forEach((i, j) => {
      const r = list.find((x) => x.id === calls[i].id) ?? list[j];
      answers[i] = r;
      if (r && "result" in r) remember(calls[i], r.result);
    });
  }
  return new Response(JSON.stringify(isBatch ? answers : answers[0]), {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

// pump.fun's old /api/ipfs upload is gone, so coin images and metadata go to
// IPFS through Pinata (PINATA_JWT stays on the server).
async function pinata(env: ProxyEnv, file: Blob, name: string): Promise<string> {
  const form = new FormData();
  form.append("network", "public");
  form.append("file", file, name);
  const res = await fetch("https://uploads.pinata.cloud/v3/files", {
    method: "POST",
    headers: { authorization: `Bearer ${env.PINATA_JWT}` },
    body: form,
  });
  const body = (await res.json().catch(() => ({}))) as { data?: { cid?: string }; error?: unknown };
  if (!res.ok || !body.data?.cid) throw new Error(`IPFS upload failed (${res.status})`);
  return body.data.cid;
}

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

async function ipfs(req: Request, env: ProxyEnv): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  if (!env.PINATA_JWT) return json(500, { error: "Image uploads aren't set up on this server (PINATA_JWT)." });
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof Blob)) return json(400, { error: "an image file is required" });
  if (!IMAGE_TYPES.has(file.type)) return json(415, { error: "image must be PNG, JPG, GIF or WebP" });
  if (file.size > 4 * 1024 * 1024) return json(413, { error: "image must be under 4 MB" });
  const text = (k: string, max: number) => {
    const v = form.get(k);
    return typeof v === "string" ? v.trim().slice(0, max) : "";
  };
  const url = (k: string) => { const v = text(k, 200); return /^https:\/\/\S+$/.test(v) ? v : undefined; };
  const name = text("name", 32), symbol = text("symbol", 10);
  if (!name || !symbol) return json(400, { error: "name and symbol are required" });
  const gateway = (env.IPFS_GATEWAY ?? "https://gateway.pinata.cloud/ipfs/").replace(/\/?$/, "/");
  const ext = file.type.split("/")[1].replace("jpeg", "jpg");
  const imageCid = await pinata(env, file, `${symbol}.${ext}`);
  // No website given: link the coin's own page on nunya.
  const base = (() => {
    const raw = (env.SITE_URL ?? "https://nunya.cash").trim();
    try { return new URL(/^https?:\/\//.test(raw) ? raw : `https://${raw}`).origin; } catch { return "https://nunya.cash"; }
  })();
  const mint = text("mint", 44);
  const website = url("website") ?? (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) ? `${base}/coin/${mint}` : undefined);
  const metadata = {
    name, symbol,
    description: text("description", 500),
    image: gateway + imageCid,
    showName: true,
    createdOn: base,
    ...(url("twitter") ? { twitter: url("twitter") } : {}),
    ...(url("telegram") ? { telegram: url("telegram") } : {}),
    ...(website ? { website } : {}),
  };
  const metaCid = await pinata(env, new Blob([JSON.stringify(metadata)], { type: "application/json" }), `${symbol}.json`);
  return json(200, { metadataUri: gateway + metaCid, metadata });
}

const META_HOSTS = [/^ipfs\.io$/, /\.mypinata\.cloud$/, /^gateway\.pinata\.cloud$/, /^cloudflare-ipfs\.com$/, /^dweb\.link$/, /\.ipfs\.w3s\.link$/, /\.ipfs\.dweb\.link$/, /^arweave\.net$/];

/** Fetches a coin's metadata JSON from an IPFS/Arweave gateway (allowlisted hosts only). */
async function meta(url: URL): Promise<Response> {
  const raw = url.searchParams.get("uri") ?? "";
  let target: URL;
  try { target = new URL(raw); } catch { return json(400, { error: "bad uri" }); }
  if (target.protocol !== "https:" || !META_HOSTS.some((r) => r.test(target.hostname))) return json(403, { error: "host not allowed" });
  const upstream = await fetch(target, { headers: { accept: "application/json" } });
  const buf = await upstream.arrayBuffer();
  if (buf.byteLength > 64 * 1024) return json(413, { error: "metadata too large" });
  return new Response(buf, { status: upstream.status, headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" } });
}

const RING_TARGETS: Record<string, keyof ProxyEnv> = {
  spr: "RING_SPR_URL",
  indexer: "RING_INDEXER_URL",
  prover: "RING_PROVER_URL",
  policy: "RING_POLICY_URL",
};
export const RING_DEFAULTS: Record<string, string> = {
  spr: "https://mainnet.helius-rpc.com/v1/spr",
  indexer: "https://dgcj4pjarvo65.cloudfront.net",
  prover: "https://d3ky2kt0ntqxt1.cloudfront.net",
  policy: "https://d3gbdb0egjwcw9.cloudfront.net",
};

async function ring(req: Request, env: ProxyEnv, target: string, rest: string, search: string): Promise<Response> {
  const envKey = RING_TARGETS[target];
  if (!envKey) return json(404, { error: "unknown ring service" });
  const base = (env[envKey] as string | undefined) ?? RING_DEFAULTS[target];
  const url = new URL(rest.replace(/^\/+/, ""), base.endsWith("/") ? base : base + "/");
  url.search = search;
  if (target === "spr") {
    // The prover binds the exact query string into its encryption check, so
    // anything a host adds on the way (Vercel's rewrite does) must not reach it.
    // The SDK only ever sends these two.
    const keep = new URLSearchParams();
    for (const k of ["jobId", "nonce"]) { const v = url.searchParams.get(k); if (v !== null) keep.set(k, v); }
    url.search = keep.toString();
  }
  if (target !== "policy" && env.HELIUS_API_KEY && !url.searchParams.has("api-key")) {
    url.searchParams.set("api-key", env.HELIUS_API_KEY);
  }
  const init: RequestInit = { method: req.method, headers: forwardHeaders(req) };
  if (req.method !== "GET" && req.method !== "HEAD") init.body = await req.arrayBuffer();
  if (target === "spr" && req.method === "POST") {
    // Indexer JSON-RPC calls get translated between the SDK's shapes and the
    // gateway's. Anything else (encrypted prover requests) passes through untouched.
    let reqBody: any = null;
    try {
      const parsed = JSON.parse(new TextDecoder().decode(init.body as ArrayBuffer));
      const calls = Array.isArray(parsed) ? parsed : [parsed];
      if (calls.length && calls.every((c) => c && c.jsonrpc === "2.0" && typeof c.method === "string")) reqBody = parsed;
    } catch { /* not JSON */ }
    if (reqBody) {
      init.body = JSON.stringify(translateRequest(reqBody));
      const upstream = await fetch(url, init);
      const text = await upstream.text();
      let out = text;
      try { out = JSON.stringify(translateResponse(reqBody, JSON.parse(text))); } catch { /* not JSON: pass as-is */ }
      return new Response(out, { status: upstream.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }
  }
  const upstream = await fetch(url, init);
  return passthrough(upstream);
}

/** Routes /api/rpc, /api/ipfs and /api/ring/<service>/<path>. */
export async function handle(req: Request, env: ProxyEnv): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api/, "");
  try {
    if (path === "/rpc") return await rpc(req, env);
    if (path === "/ipfs") return await ipfs(req, env);
    if (path === "/meta") return await meta(url);
    const m = path.match(/^\/ring\/([a-z]+)(\/.*)?$/);
    if (m) return await ring(req, env, m[1], m[2] ?? "/", url.search);
    return json(404, { error: "not found" });
  } catch (err) {
    return json(502, { error: "upstream request failed", detail: String((err as Error)?.message ?? err) });
  }
}
