// Prover attestation policy.
//
// The Ring prover runs inside an AWS Nitro enclave, and the SDK checks the
// enclave's attestation against a policy file that Helius signs. Helius moved
// that file to a two-part format ({ release, freshness }) that
// @heliuslabs/zolana 0.8.0-alpha can't parse ("policy_malformed"). This module
// does the same checks the SDK would, using the same pinned Helius key:
//   1. release payload is signed by the pinned key (domain ".../v2/release"),
//      is for mainnet and isn't expired;
//   2. freshness payload is signed by a key the release names
//      (domain ".../v2/freshness"), points at this release by sha256 and isn't expired.
// Then it hands the inner policy to the SDK, which verifies the enclave against it.
// If Helius ever goes back to the old single-file format, we use the SDK's own loader.
import { ed25519 } from "@noble/curves/ed25519.js";
import { SignedTeePolicy, teePolicyFromJson } from "@heliuslabs/zolana/client";

const POLICY_URL = "https://d3gbdb0egjwcw9.cloudfront.net/tee-policy/mainnet.json";
// The same key the SDK pins for mainnet (dist/client/prover/tee/signed.js).
const PINNED = ["1fe5d29c79064ea17a16308452040b799df8aeaaae588d44a527a8da9ffa924a"];
const enc = new TextEncoder();

type Signed = { payload: string; signatures: { public_key: string; signature: string }[] };

const isHex = (v: unknown, bytes?: number): v is string =>
  typeof v === "string" && /^(?:[0-9a-f]{2})*$/.test(v) && (bytes === undefined || v.length === bytes * 2);
const hex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

function verified(part: Signed | undefined, domain: string, keys: string[], threshold: number): any {
  if (!part || !isHex(part.payload) || !Array.isArray(part.signatures)) throw new Error("policy_malformed");
  const bytes = hex(part.payload);
  const msg = new Uint8Array([...enc.encode(domain), ...bytes]);
  const ok = new Set<string>();
  for (const s of part.signatures) {
    if (!isHex(s?.public_key, 32) || !isHex(s?.signature, 64) || !keys.includes(s.public_key)) continue;
    try { if (ed25519.verify(hex(s.signature), msg, hex(s.public_key))) ok.add(s.public_key); } catch { /* bad sig */ }
  }
  if (ok.size < threshold) throw new Error("policy_signature");
  return { json: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)), bytes };
}

export interface LoadedPolicy { tee: any; expiresAt: number }

export async function loadProverPolicy(): Promise<LoadedPolicy> {
  const file = await fetch(POLICY_URL, { cache: "no-store" }).then((r) => {
    if (!r.ok) throw new Error("policy_unavailable");
    return r.json();
  });
  // Old single-file format: the SDK handles it itself.
  if (file && typeof file.payload === "string") {
    return { tee: SignedTeePolicy.forNetwork("mainnet"), expiresAt: Infinity };
  }
  const now = Math.floor(Date.now() / 1000);
  const release = verified(file?.release, "zolana/prover-tee/v2/release", PINNED, 1);
  const r = release.json;
  if (r?.network !== "mainnet") throw new Error("policy_network");
  if (!(Number.isSafeInteger(r.expires_at) && now < r.expires_at)) throw new Error("policy_expired");
  const fk: string[] = r?.freshness?.public_keys ?? [];
  const fresh = verified(file?.freshness, "zolana/prover-tee/v2/freshness", fk, Math.max(1, Number(r?.freshness?.threshold) || 1));
  const f = fresh.json;
  const sha = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", release.bytes)));
  if (f?.network !== "mainnet" || f?.release_version !== r.version || f?.release_sha256 !== sha) throw new Error("policy_freshness");
  if (!(Number.isSafeInteger(f.expires_at) && now < f.expires_at)) throw new Error("policy_expired");
  return { tee: teePolicyFromJson(r.policy), expiresAt: Math.min(r.expires_at, f.expires_at) * 1000 };
}
