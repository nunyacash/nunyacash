// Endpoints. The browser never sees the Helius key: every call goes to our own
// /api routes, which add the key server-side (see server/proxy.ts).

export const RPC_URL = `${location.origin}/api/rpc`;

// The Ring SDK insists on HTTPS service URLs, so it is configured with the
// real Helius hosts and installRingFetchRewrite() reroutes those requests
// through /api/ring/<service>.
export const RING_HOSTS: Record<string, string> = {
  "dgcj4pjarvo65.cloudfront.net": "indexer",
  "d3ky2kt0ntqxt1.cloudfront.net": "prover",
  "d3gbdb0egjwcw9.cloudfront.net": "policy",
};
// Helius's current mainnet Ring endpoint: indexer and prover share one base
// (https://www.helius.dev/docs/privacy/endpoints). Calls go through /api/ring/spr.
export const RING_SPR_URL = "https://mainnet.helius-rpc.com/v1/spr";
export const RING_INDEXER_URL = RING_SPR_URL;
export const RING_PROVER_URL = RING_SPR_URL;

export const RING_PROGRAM_ID = "ring1GaLCuJnkUMVkX2JeZLTTX17wKsV4fZmPVzXANW";
// Launch fee. Every nunya launch pays LAUNCH_FEE_SOL to FEE_WALLET in the same
// transaction that opens the coin's Ring vault. Explore also uses that payment
// to find nunya launches, so set VITE_NUNYA_FEE_WALLET to a wallet you control
// BEFORE your first launch and don't change it (earlier launches would drop off Explore).
const B58_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const rawFeeWallet = ((import.meta.env.VITE_NUNYA_FEE_WALLET as string | undefined) ?? "").trim();
export const FEE_WALLET: string = B58_ADDR.test(rawFeeWallet) ? rawFeeWallet : "";
export const NUNYA_TAG = FEE_WALLET;
const rawFee = Number(import.meta.env.VITE_LAUNCH_FEE_SOL ?? "0.02");
export const LAUNCH_FEE_SOL: number = Number.isFinite(rawFee) && rawFee >= 0 ? rawFee : 0.02;
export const LAUNCH_FEE_LAMPORTS = Math.round(LAUNCH_FEE_SOL * 1e9);
export const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const TOKEN_LEGACY = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

let installed = false;
export function installRingFetchRewrite(): void {
  if (installed) return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(raw, location.href);
      if (url.host === "mainnet.helius-rpc.com" && url.pathname.startsWith("/v1/spr")) {
        const rewritten = `${location.origin}/api/ring/spr${url.pathname.slice("/v1/spr".length)}${url.search}`;
        if (input instanceof Request) return original(new Request(rewritten, input), init);
        return original(rewritten, init);
      }
      const service = RING_HOSTS[url.host];
      if (service) {
        const rewritten = `${location.origin}/api/ring/${service}${url.pathname}${url.search}`;
        if (input instanceof Request) return original(new Request(rewritten, input), init);
        return original(rewritten, init);
      }
    } catch {
      /* fall through to the normal fetch */
    }
    return original(input as RequestInfo, init);
  };
}
