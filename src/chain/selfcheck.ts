// A quick, read-only check of the three things the Ring depends on. Nothing here
// signs, spends or needs a wallet. The prover itself is only exercised by a real
// transfer or withdrawal, where the SDK verifies its enclave against the policy.
import { RING_PROGRAM_ID, RING_SPR_URL, RPC_URL, installRingFetchRewrite } from "./config";
import { loadProverPolicy } from "./tee-policy";

export interface Check { name: string; state: "ok" | "fail" | "warn"; detail: string }

const short = (s: unknown) => String(s ?? "").slice(0, 160);

async function policy(): Promise<Check> {
  const name = "Prover policy";
  try {
    const p = await loadProverPolicy();
    const until = Number.isFinite(p.expiresAt) ? new Date(p.expiresAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : null;
    return { name, state: "ok", detail: `Helius's signed policy file verified against the pinned key${until ? `. Helius re-signs it every few days; this copy is good until ${until}` : ""}.` };
  } catch (e) {
    return { name, state: "fail", detail: `The policy file didn't verify (${short((e as Error).message)}). Transfers and withdrawals will be refused until it does.` };
  }
}

async function rpc(): Promise<Check> {
  const name = "Solana RPC";
  try {
    const r = await fetch(RPC_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [RING_PROGRAM_ID, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }] }) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) return { name, state: "fail", detail: `This site's RPC proxy answered ${r.status}${j?.error ? `: ${short(typeof j.error === "string" ? j.error : j.error.message)}` : ""}.` };
    if (j.result?.value?.executable) return { name, state: "ok", detail: "The Ring program is live on mainnet and readable through this site's proxy." };
    return { name, state: "fail", detail: j.error ? short(j.error.message) : "The Ring program account wasn't found." };
  } catch (e) {
    return { name, state: "fail", detail: `Couldn't reach this site's RPC proxy (${short((e as Error).message)}).` };
  }
}

async function indexer(): Promise<Check> {
  const name = "Ring indexer";
  try {
    installRingFetchRewrite();
    const r = await fetch(RING_SPR_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getUserRecords", params: { owners: [RING_PROGRAM_ID] } }) });
    const j = await r.json().catch(() => null);
    if (r.status === 401 || r.status === 403) return { name, state: "fail", detail: `Helius refused the request (${r.status}). The API key on the server is missing, wrong, or doesn't have Privacy Rings access.` };
    if (j && "result" in j) return { name, state: "ok", detail: "Helius's Ring gateway answered a read through this site's proxy." };
    if (j?.error) return { name, state: "warn", detail: `The gateway is reachable but answered with an error: ${short(j.error.message ?? j.error)}` };
    return { name, state: "fail", detail: `The gateway answered ${r.status} with nothing readable.` };
  } catch (e) {
    return { name, state: "fail", detail: `Couldn't reach the Ring gateway (${short((e as Error).message)}).` };
  }
}

export function ringSelfCheck(): Promise<Check[]> {
  return Promise.all([policy(), rpc(), indexer()]);
}
