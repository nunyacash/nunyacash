// Launch a coin on pump.fun from nunya. Every launch also creates the coin's
// Helius Ring vault and tags the launch for Explore, signed in one wallet prompt.
import { Buffer } from "buffer";
import BN from "bn.js";
import {
  ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, TransactionInstruction,
  TransactionMessage, VersionedTransaction,
} from "@solana/web3.js";
import { NATIVE_MINT } from "@solana/spl-token";
import {
  OnlinePumpSdk, PUMP_SDK, getBuyTokenAmountFromSolAmount, getSellSolAmountFromTokenAmount, bondingCurvePda, bondingCurveMarketCap,
  type Global, type FeeConfig,
} from "@pump-fun/pump-sdk";
import { address } from "@solana/kit";
import { getCreateSplInterfaceInstructionAsync } from "@heliuslabs/zolana/instructions";
import { FEE_WALLET, LAUNCH_FEE_LAMPORTS, MEMO_PROGRAM, RPC_URL, TOKEN_2022 } from "./config";
import { confirm, sendRawBase64, toBase64 } from "./rpc";
import { requireWallet, signTransactionBytes, signTransactionsBytes } from "./wallet";

(globalThis as any).Buffer ??= Buffer;

export interface LaunchInput {
  name: string;
  symbol: string;
  description: string;
  image: File;
  twitter?: string;
  telegram?: string;
  website?: string;
  devBuySol: number;
}

export interface LaunchResult {
  mint: string;
  signatures: string[];
  metadataUri: string;
  ringReady: boolean;
  ringError?: string;
  devBuyError?: string;
}

export const LAUNCH_STEPS = {
  upload: "Uploading image and metadata to IPFS",
  build: "Building your launch",
  sign: "Approve in your wallet",
  create: "Creating the coin on pump.fun",
  ring: "Opening its Ring vault",
  buy: "Placing your dev buy",
} as const;

let connection: Connection | null = null;
export function getConnection(): Connection {
  connection ??= new Connection(RPC_URL, { commitment: "confirmed" });
  return connection;
}

let pumpState: Promise<{ global: Global; feeConfig: FeeConfig | null }> | null = null;
export function getPumpState() {
  pumpState ??= (async () => {
    const online = new OnlinePumpSdk(getConnection());
    const [global, feeConfig] = await Promise.all([online.fetchGlobal(), online.fetchFeeConfig().catch(() => null)]);
    return { global, feeConfig };
  })();
  pumpState.catch(() => { pumpState = null; });
  return pumpState;
}

/** Tokens a dev buy of `sol` gets on a fresh curve, and its share of total supply. */
export async function quoteDevBuy(sol: number): Promise<{ tokens: number; pct: number }> {
  if (!(sol > 0)) return { tokens: 0, pct: 0 };
  const { global, feeConfig } = await getPumpState();
  const amount = getBuyTokenAmountFromSolAmount({
    global, feeConfig, mintSupply: null, bondingCurve: null, amount: new BN(Math.round(sol * 1e9)), quoteMint: NATIVE_MINT,
  });
  const tokens = Number(amount.toString()) / 1e6;
  const supply = Number(global.tokenTotalSupply.toString()) / 1e6;
  return { tokens, pct: supply > 0 ? (tokens / supply) * 100 : 0 };
}

export async function uploadMetadata(input: LaunchInput, mint?: string): Promise<string> {
  const form = new FormData();
  // With no website of its own, the coin links to its page on nunya (the server fills it in).
  if (mint) form.append("mint", mint);
  form.append("file", input.image, input.image.name);
  form.append("name", input.name);
  form.append("symbol", input.symbol);
  form.append("description", input.description);
  if (input.twitter) form.append("twitter", input.twitter);
  if (input.telegram) form.append("telegram", input.telegram);
  if (input.website) form.append("website", input.website);
  const res = await fetch("/api/ipfs", { method: "POST", body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.metadataUri) throw new Error(body.error ?? `Metadata upload failed (HTTP ${res.status}).`);
  return body.metadataUri as string;
}

/** The Ring vault + launch fee instructions for a mint. */
async function ringAndTag(user: PublicKey, mint: PublicKey): Promise<TransactionInstruction[]> {
  const ix = await getCreateSplInterfaceInstructionAsync({
    authority: address(user.toBase58()), mint: address(mint.toBase58()), tokenProgram: address(TOKEN_2022),
  });
  const ring = new TransactionInstruction({
    programId: new PublicKey(ix.programAddress),
    keys: (ix.accounts ?? []).map((a) => ({ pubkey: new PublicKey(a.address), isSigner: a.role >= 2, isWritable: a.role === 1 || a.role === 3 })),
    data: Buffer.from(ix.data ?? new Uint8Array()),
  });
  const fee = SystemProgram.transfer({ fromPubkey: user, toPubkey: new PublicKey(FEE_WALLET), lamports: LAUNCH_FEE_LAMPORTS });
  return [ring, fee];
}

const budget = () => [
  ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
  ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 150_000 }),
];

/** Compiles a v0 transaction, or returns null when it's over Solana's 1232-byte limit. */
function tryBuild(payer: PublicKey, blockhash: string, ixs: TransactionInstruction[], signers: Keypair[] = []): VersionedTransaction | null {
  try {
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
    if (signers.length) tx.sign(signers);
    if (tx.serialize().length > 1232) return null;
    return tx;
  } catch {
    return null;
  }
}

export async function launchCoin(input: LaunchInput, onStep: (s: string) => void): Promise<LaunchResult> {
  const { address: owner } = requireWallet();
  if (!FEE_WALLET) throw new Error("Launching is off: this site's fee wallet isn't set (VITE_NUNYA_FEE_WALLET).");
  const user = new PublicKey(owner);
  const conn = getConnection();

  const mint = Keypair.generate();
  onStep(LAUNCH_STEPS.upload);
  const uri = await uploadMetadata(input, mint.publicKey.toBase58());

  onStep(LAUNCH_STEPS.build);
  const meta = { mint: mint.publicKey, name: input.name, symbol: input.symbol, uri, creator: user, user, mayhemMode: false };
  const ringIxs = await ringAndTag(user, mint.publicKey);
  const { blockhash } = await conn.getLatestBlockhash("confirmed");

  // Plan: each entry is a transaction and what it does.
  const plan: { tx: VersionedTransaction; does: ("create" | "ring" | "buy")[] }[] = [];
  let buyLater = false;
  if (input.devBuySol > 0) {
    const { global, feeConfig } = await getPumpState();
    const solAmount = new BN(Math.round(input.devBuySol * 1e9));
    const amount = getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: null, bondingCurve: null, amount: solAmount, quoteMint: NATIVE_MINT });
    const createBuy = await PUMP_SDK.createV2AndBuyInstructions({ global, ...meta, amount, solAmount });
    const all = tryBuild(user, blockhash, [...budget(), ...createBuy, ...ringIxs], [mint]);
    if (all) plan.push({ tx: all, does: ["create", "buy", "ring"] });
    else {
      // Too big for one transaction: create + dev buy first (keeps the buy atomic with the launch), Ring second.
      const first = tryBuild(user, blockhash, [...budget(), ...createBuy], [mint]) ?? tryBuild(user, blockhash, createBuy, [mint]);
      if (first) {
        plan.push({ tx: first, does: ["create", "buy"] });
        plan.push({ tx: tryBuild(user, blockhash, [...budget(), ...ringIxs])!, does: ["ring"] });
      } else {
        plan.push({ tx: tryBuild(user, blockhash, [...budget(), await PUMP_SDK.createV2Instruction(meta), ...ringIxs], [mint])!, does: ["create", "ring"] });
        buyLater = true;
      }
    }
  } else {
    plan.push({ tx: tryBuild(user, blockhash, [...budget(), await PUMP_SDK.createV2Instruction(meta), ...ringIxs], [mint])!, does: ["create", "ring"] });
  }
  if (plan.some((p) => !p.tx)) throw new Error("Couldn't fit the launch into a transaction. Try a shorter name or ticker.");

  onStep(LAUNCH_STEPS.sign);
  const signed = await signTransactionsBytes(plan.map((p) => p.tx.serialize()));

  const signatures: string[] = [];
  let ringReady = false;
  let ringError: string | undefined;
  for (let i = 0; i < plan.length; i++) {
    const { does } = plan[i];
    onStep(does.includes("create") ? LAUNCH_STEPS.create : LAUNCH_STEPS.ring);
    try {
      const sig = await sendRawBase64(toBase64(signed[i]));
      if (does.includes("create") && does.includes("ring")) onStep(LAUNCH_STEPS.ring);
      await confirm(sig);
      signatures.push(sig);
      if (does.includes("ring")) ringReady = true;
    } catch (e) {
      if (does.includes("create")) throw e; // nothing launched
      ringError = (e as Error).message;
    }
  }

  let devBuyError: string | undefined;
  if (buyLater) {
    onStep(LAUNCH_STEPS.buy);
    try {
      signatures.push(await devBuy(mint.publicKey.toBase58(), input.devBuySol));
    } catch (e) {
      devBuyError = (e as Error).message;
    }
  }
  return { mint: mint.publicKey.toBase58(), signatures, metadataUri: uri, ringReady, ringError, devBuyError };
}

/** Retry the Ring vault (+ launch fee, which only lands with it) for a coin this wallet just launched. */
export async function finishRingSetup(mint: string): Promise<string> {
  const { address: owner } = requireWallet();
  const user = new PublicKey(owner);
  const { blockhash } = await getConnection().getLatestBlockhash("confirmed");
  const tx = tryBuild(user, blockhash, [...budget(), ...(await ringAndTag(user, new PublicKey(mint)))])!;
  const sig = await sendRawBase64(toBase64(await signTransactionBytes(tx.serialize())));
  await confirm(sig);
  return sig;
}

async function devBuy(mintStr: string, sol: number): Promise<string> {
  const { address: owner } = requireWallet();
  const user = new PublicKey(owner);
  const mint = new PublicKey(mintStr);
  const conn = getConnection();
  const online = new OnlinePumpSdk(conn);
  const { global, feeConfig } = await getPumpState();
  const state = await online.fetchBuyState(mint, user, new PublicKey(TOKEN_2022));
  const solAmount = new BN(Math.round(sol * 1e9));
  const amount = getBuyTokenAmountFromSolAmount({
    global, feeConfig, mintSupply: global.tokenTotalSupply, bondingCurve: state.bondingCurve, amount: solAmount, quoteMint: NATIVE_MINT,
  });
  const ixs = await PUMP_SDK.buyInstructions({
    global, bondingCurveAccountInfo: state.bondingCurveAccountInfo, bondingCurve: state.bondingCurve,
    associatedUserAccountInfo: state.associatedUserAccountInfo, mint, user, amount, solAmount, slippage: 5,
    tokenProgram: new PublicKey(TOKEN_2022),
  });
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  const tx = tryBuild(user, blockhash, [...budget(), ...ixs]);
  if (!tx) throw new Error("Dev buy transaction too large.");
  const sig = await sendRawBase64(toBase64(await signTransactionBytes(tx.serialize())));
  await confirm(sig);
  return sig;
}

export interface CurveInfo {
  complete: boolean;
  progress: number; // 0..1 toward graduation
  marketCapSol: number;
}

/** Bonding-curve state for pump.fun mints, keyed by mint. */
export async function fetchCurves(mints: string[]): Promise<Map<string, CurveInfo>> {
  const out = new Map<string, CurveInfo>();
  if (mints.length === 0) return out;
  const conn = getConnection();
  const pdas = mints.map((m) => bondingCurvePda(new PublicKey(m)));
  const initialReal = 793_100_000_000_000; // tokens sold on a full curve (6 decimals)
  for (let i = 0; i < pdas.length; i += 100) {
    const infos = await conn.getMultipleAccountsInfo(pdas.slice(i, i + 100));
    infos.forEach((info, j) => {
      if (!info) return;
      try {
        const c = PUMP_SDK.decodeBondingCurve(info as any);
        const sold = initialReal - Number(c.realTokenReserves.toString());
        const progress = c.complete ? 1 : Math.max(0, Math.min(1, sold / initialReal));
        const mc = bondingCurveMarketCap({ mintSupply: c.tokenTotalSupply, virtualQuoteReserves: c.virtualQuoteReserves, virtualTokenReserves: c.virtualTokenReserves });
        out.set(mints[i + j], { complete: c.complete, progress, marketCapSol: Number(mc.toString()) / 1e9 });
      } catch {
        /* not a decodable curve */
      }
    });
  }
  return out;
}

// ---------- trading on the bonding curve, from the coin page ----------

const T22 = () => new PublicKey(TOKEN_2022);

/** What a wallet holds of a coin outside the Ring (the Ring balance is private and can't be sold directly), plus SOL. */
export async function balancesFor(owner: string, mint: string): Promise<{ sol: number; tokens: number }> {
  const conn = getConnection();
  const [lamports, accts] = await Promise.all([
    conn.getBalance(new PublicKey(owner)),
    conn.getParsedTokenAccountsByOwner(new PublicKey(owner), { mint: new PublicKey(mint) }).catch(() => ({ value: [] as any[] })),
  ]);
  const tokens = accts.value.reduce((n: number, a: any) => n + (Number(a.account.data.parsed?.info?.tokenAmount?.uiAmount) || 0), 0);
  return { sol: lamports / 1e9, tokens };
}

/** Tokens you get for `sol` right now (after pump.fun's fees). */
export async function quoteBuy(mint: string, sol: number): Promise<number> {
  if (!(sol > 0)) return 0;
  const { global, feeConfig } = await getPumpState();
  const state = await new OnlinePumpSdk(getConnection()).fetchSellState(new PublicKey(mint), PublicKey.default, T22());
  const out = getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: state.bondingCurve.tokenTotalSupply, bondingCurve: state.bondingCurve, amount: new BN(Math.round(sol * 1e9)), quoteMint: NATIVE_MINT });
  return Number(out.toString()) / 1e6;
}

/** SOL you get for selling `tokens` right now (after fees). */
export async function quoteSell(mint: string, tokens: number): Promise<number> {
  if (!(tokens > 0)) return 0;
  const { global, feeConfig } = await getPumpState();
  const state = await new OnlinePumpSdk(getConnection()).fetchSellState(new PublicKey(mint), PublicKey.default, T22());
  const out = getSellSolAmountFromTokenAmount({ global, feeConfig, mintSupply: state.bondingCurve.tokenTotalSupply, bondingCurve: state.bondingCurve, amount: new BN(Math.round(tokens * 1e6)) });
  return Number(out.toString()) / 1e9;
}

async function sendOne(user: PublicKey, ixs: TransactionInstruction[]): Promise<string> {
  const { blockhash } = await getConnection().getLatestBlockhash("confirmed");
  const tx = tryBuild(user, blockhash, [...budget(), ...ixs]);
  if (!tx) throw new Error("That trade didn't fit in one transaction.");
  const sig = await sendRawBase64(toBase64(await signTransactionBytes(tx.serialize())));
  await confirm(sig);
  return sig;
}

/** Buy with `sol` SOL. `slippage` is a percentage (10 = 10%). */
export async function buyCoin(mintStr: string, sol: number, slippage: number): Promise<string> {
  const { address: owner } = requireWallet();
  const user = new PublicKey(owner), mint = new PublicKey(mintStr);
  const { global, feeConfig } = await getPumpState();
  const state = await new OnlinePumpSdk(getConnection()).fetchBuyState(mint, user, T22());
  if (state.bondingCurve.complete) throw new Error("This coin has graduated to PumpSwap. Trade it on pump.fun.");
  const solAmount = new BN(Math.round(sol * 1e9));
  const amount = getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: state.bondingCurve.tokenTotalSupply, bondingCurve: state.bondingCurve, amount: solAmount, quoteMint: NATIVE_MINT });
  const ixs = await PUMP_SDK.buyInstructions({
    global, bondingCurveAccountInfo: state.bondingCurveAccountInfo, bondingCurve: state.bondingCurve,
    associatedUserAccountInfo: state.associatedUserAccountInfo, mint, user, amount, solAmount, slippage, tokenProgram: T22(),
  });
  return sendOne(user, ixs);
}

/** Sell `tokens` tokens. `slippage` is a percentage. */
export async function sellCoin(mintStr: string, tokens: number, slippage: number): Promise<string> {
  const { address: owner } = requireWallet();
  const user = new PublicKey(owner), mint = new PublicKey(mintStr);
  const { global, feeConfig } = await getPumpState();
  const state = await new OnlinePumpSdk(getConnection()).fetchSellState(mint, user, T22());
  if (state.bondingCurve.complete) throw new Error("This coin has graduated to PumpSwap. Trade it on pump.fun.");
  const amount = new BN(Math.floor(tokens * 1e6));
  const solAmount = getSellSolAmountFromTokenAmount({ global, feeConfig, mintSupply: state.bondingCurve.tokenTotalSupply, bondingCurve: state.bondingCurve, amount });
  const ixs = await PUMP_SDK.sellInstructions({
    global, bondingCurveAccountInfo: state.bondingCurveAccountInfo, bondingCurve: state.bondingCurve,
    mint, user, amount, solAmount, slippage, tokenProgram: T22(), mayhemMode: state.bondingCurve.isMayhemMode,
  });
  return sendOne(user, ixs);
}

void MEMO_PROGRAM;
