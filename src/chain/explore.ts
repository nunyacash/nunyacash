// Everything here is read straight from Solana, no database:
// - nunya tokens: launch transactions that paid the launch fee to FEE_WALLET and opened a Ring vault
// - Ring share: the coin's Ring vault balance vs total supply
// - metadata via Helius DAS, bonding curve via pump.fun's program
import { FEE_WALLET, RING_PROGRAM_ID } from "./config";
import { rpc, rpcBatch } from "./rpc";

export interface NunyaToken {
  mint: string;
  creator: string;
  createdAt: number | null;
  launchSig: string;
  name: string;
  symbol: string;
  image?: string;
  description?: string;
  jsonUri?: string;
  supply: number;
  inRing: number;
  pct: number; // 0..100 of supply held in the Ring vault
  marketCapSol: number | null;
  marketCapUsd: number | null;
  curveProgress: number | null; // 0..1
  graduated: boolean;
}

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58decodeFirst(s: string): number {
  let n = 0n;
  for (const ch of s) n = n * 58n + BigInt(B58.indexOf(ch));
  const hex = n.toString(16);
  const bytes = hex.length % 2 ? "0" + hex : hex;
  const lead = s.match(/^1*/)![0].length;
  return lead > 0 ? 0 : parseInt(bytes.slice(0, 2) || "0", 16);
}

const CREATE_SPL_INTERFACE = 7;

interface Launch { mint: string; creator: string; createdAt: number | null; sig: string }

/** Every launch that paid the nunya fee and opened a Ring vault, newest first. */
export async function nunyaLaunches(max = 1000): Promise<Launch[]> {
  if (!FEE_WALLET) return [];
  const sigs: { signature: string; blockTime: number | null; err: unknown }[] = [];
  let before: string | undefined;
  while (sigs.length < max) {
    const page = await rpc<typeof sigs>("getSignaturesForAddress", [FEE_WALLET, { limit: 1000, ...(before ? { before } : {}) }]);
    sigs.push(...page);
    if (page.length < 1000) break;
    before = page[page.length - 1].signature;
  }
  const ok = sigs.filter((s) => !s.err);
  const txs = await rpcBatch<any>(ok.map((s) => ["getTransaction", [s.signature, { encoding: "json", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]]));
  const seen = new Set<string>();
  const out: Launch[] = [];
  txs.forEach((tx, i) => {
    const msg = tx?.transaction?.message;
    if (!msg || tx.meta?.err) return;
    const keys: string[] = [...msg.accountKeys, ...(tx.meta?.loadedAddresses?.writable ?? []), ...(tx.meta?.loadedAddresses?.readonly ?? [])];
    // The fee wallet must actually have been paid in this transaction.
    const fi = keys.indexOf(FEE_WALLET);
    if (fi < 0 || (tx.meta?.postBalances?.[fi] ?? 0) - (tx.meta?.preBalances?.[fi] ?? 0) <= 0) return;
    for (const ix of msg.instructions ?? []) {
      if (keys[ix.programIdIndex] !== RING_PROGRAM_ID) continue;
      if (b58decodeFirst(ix.data) !== CREATE_SPL_INTERFACE) continue;
      const mint = keys[ix.accounts[4]];
      if (!mint || seen.has(mint)) continue;
      seen.add(mint);
      out.push({ mint, creator: keys[0], createdAt: ok[i].blockTime, sig: ok[i].signature });
    }
  });
  return out;
}

async function vaultAddresses(mints: string[]): Promise<string[]> {
  const { getSplAssetVaultAddress } = await import("@heliuslabs/zolana/addresses");
  const { address } = await import("@solana/kit");
  return Promise.all(mints.map(async (m) => String(await getSplAssetVaultAddress(address(m)))));
}

export async function assets(mints: string[]): Promise<Map<string, any>> {
  const out = new Map<string, any>();
  for (let i = 0; i < mints.length; i += 100) {
    const chunk = await rpc<any[]>("getAssetBatch", { ids: mints.slice(i, i + 100) }).catch(() => []);
    for (const a of chunk) if (a?.id) out.set(a.id, a);
  }
  return out;
}

// ipfs.io often won't serve freshly pinned files, so any IPFS link is shown
// through Pinata's gateway (where nunya pins them in the first place).
const IPFS_VIEW = "https://gateway.pinata.cloud/ipfs/";
export function viewableImage(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const m = url.match(/\/ipfs\/([A-Za-z0-9]+(?:\/[^?#]*)?)/) || url.match(/^ipfs:\/\/(.+)$/);
  return m ? IPFS_VIEW + m[1] : url;
}

export function imageOf(a: any): string | undefined {
  return viewableImage(a?.content?.links?.image || a?.content?.files?.[0]?.uri);
}

/** SOL price in USD (Helius DAS price for wrapped SOL), cached for a minute. */
let solPx: { at: number; v: Promise<number | null> } | null = null;
export function solUsd(): Promise<number | null> {
  if (!solPx || Date.now() - solPx.at > 60_000) {
    solPx = {
      at: Date.now(),
      v: rpc<any>("getAsset", { id: "So11111111111111111111111111111111111111112" })
        .then((a) => Number(a?.token_info?.price_info?.price_per_token) || null)
        .catch(() => null),
    };
  }
  return solPx.v;
}

export async function loadNunyaTokens(): Promise<NunyaToken[]> {
  const launches = await nunyaLaunches();
  if (launches.length === 0) return [];
  const mints = launches.map((l) => l.mint);
  const vaults = await vaultAddresses(mints);
  const { fetchCurves } = await import("./pump");
  const [balances, supplies, meta, curves] = await Promise.all([
    rpcBatch<{ value: { uiAmount: number | null } }>(vaults.map((v) => ["getTokenAccountBalance", [v]])),
    rpcBatch<{ value: { uiAmount: number | null } }>(mints.map((m) => ["getTokenSupply", [m]])),
    assets(mints),
    fetchCurves(mints).catch(() => new Map()),
  ]);
  const px = await solUsd();
  return launches.map((l, i) => {
    const a = meta.get(l.mint);
    const inRing = balances[i]?.value.uiAmount ?? 0;
    const supply = supplies[i]?.value.uiAmount ?? 0;
    const c = curves.get(l.mint);
    return {
      mint: l.mint,
      creator: l.creator,
      createdAt: l.createdAt,
      launchSig: l.sig,
      name: a?.content?.metadata?.name || "Unnamed coin",
      symbol: a?.content?.metadata?.symbol || l.mint.slice(0, 4).toUpperCase(),
      image: imageOf(a),
      description: a?.content?.metadata?.description || undefined,
      jsonUri: a?.content?.json_uri || undefined,
      supply,
      inRing,
      pct: supply > 0 ? (inRing / supply) * 100 : 0,
      marketCapSol: c ? c.marketCapSol : null,
      marketCapUsd: c && px ? c.marketCapSol * px : null,
      curveProgress: c ? c.progress : null,
      graduated: c ? c.complete : false,
    };
  });
}

export interface Socials { twitter?: string; telegram?: string; website?: string; description?: string }

/** Socials from the coin's pump.fun metadata JSON (via our proxy). */
export async function loadSocials(jsonUri: string | undefined): Promise<Socials> {
  if (!jsonUri) return {};
  const res = await fetch(`/api/meta?uri=${encodeURIComponent(jsonUri)}`);
  if (!res.ok) return {};
  const j = await res.json().catch(() => ({}));
  const clean = (u: unknown) => (typeof u === "string" && /^https:\/\//.test(u) ? u : undefined);
  return { twitter: clean(j.twitter), telegram: clean(j.telegram), website: clean(j.website), description: typeof j.description === "string" ? j.description : undefined };
}

export interface VaultMove { signature: string; time: number | null; who: string; kind: "in" | "out"; amount: number }

/** Public deposits into and withdrawals from a coin's Ring vault. Transfers inside the Ring never show here. */
export async function vaultActivity(mint: string, limit = 25): Promise<VaultMove[]> {
  const [vault] = await vaultAddresses([mint]);
  const sigs = await rpc<{ signature: string; blockTime: number | null; err: unknown }[]>("getSignaturesForAddress", [vault, { limit }]);
  const good = sigs.filter((s) => !s.err);
  const txs = await rpcBatch<any>(good.map((s) => ["getTransaction", [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]]));
  const out: VaultMove[] = [];
  txs.forEach((tx, i) => {
    if (!tx) return;
    const keys: string[] = tx.transaction.message.accountKeys.map((k: any) => (typeof k === "string" ? k : k.pubkey));
    const idx = keys.indexOf(vault);
    if (idx < 0) return;
    const pre = tx.meta?.preTokenBalances?.find((b: any) => b.accountIndex === idx)?.uiTokenAmount?.uiAmount ?? 0;
    const post = tx.meta?.postTokenBalances?.find((b: any) => b.accountIndex === idx)?.uiTokenAmount?.uiAmount ?? 0;
    const d = post - pre;
    if (d === 0) return;
    out.push({ signature: good[i].signature, time: good[i].blockTime, who: keys[0], kind: d > 0 ? "in" : "out", amount: Math.abs(d) });
  });
  return out;
}

export interface FeedItem { signature: string; signer: string; time: number | null; ok: boolean }

/** Latest Ring program transactions. Signers are public; asset and amount are not. */
export async function ringFeed(limit = 12): Promise<FeedItem[]> {
  const sigs = await rpc<{ signature: string; blockTime: number | null; err: unknown }[]>("getSignaturesForAddress", [RING_PROGRAM_ID, { limit }]);
  const txs = await rpcBatch<any>(sigs.map((s) => ["getTransaction", [s.signature, { encoding: "json", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]]));
  return sigs.map((s, i) => ({
    signature: s.signature,
    signer: txs[i]?.transaction?.message?.accountKeys?.[0] ?? "",
    time: s.blockTime,
    ok: !s.err,
  }));
}
