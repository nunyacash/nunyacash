// Helius Solana Privacy Rings: register a coin (create its SPL interface),
// unlock a private wallet from the connected wallet's signature, then
// deposit / transfer / withdraw. Loaded lazily.
import {
  address, appendTransactionMessageInstructions, compileTransaction, createTransactionMessage,
  getAddressEncoder, getBase64EncodedWireTransaction, getTransactionEncoder, pipe,
  setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash,
  type Address, type Instruction, type Transaction,
} from "@solana/kit";
import {
  LocalKeys, ShieldedKeypair, SigningKey, Wallet, buildDepositTransaction, buildRegistrationTransaction, buildTransferTransaction,
  buildWithdrawalTransaction, getPrivateTokenBalances, initializePoseidon, syncWallet,
} from "@heliuslabs/zolana";
import { ZolanaClient } from "@heliuslabs/zolana/client";
import { loadProverPolicy } from "./tee-policy";
import { getCreateSplInterfaceInstructionAsync } from "@heliuslabs/zolana/instructions";
import { getSplAssetRegistryAddress, getSplAssetVaultAddress, getAssociatedTokenAddress } from "@heliuslabs/zolana/addresses";
import { RING_INDEXER_URL, RING_PROVER_URL, RPC_URL, TOKEN_2022, TOKEN_LEGACY, installRingFetchRewrite } from "./config";
import { confirm, rpc, sendRawBase64, toBase64 } from "./rpc";
import { requireWallet, signMessageBytes, signTransactionBytes } from "./wallet";
import { isSol } from "./popular";

let clientPromise: Promise<ZolanaClient> | null = null;
let clientExpires = Infinity;
export function getRingClient(): Promise<ZolanaClient> {
  if (Date.now() >= clientExpires) clientPromise = null;
  clientPromise ??= (async () => {
    installRingFetchRewrite();
    const [, policy] = await Promise.all([initializePoseidon(), loadProverPolicy()]);
    clientExpires = policy.expiresAt;
    return new ZolanaClient({
      solanaRpcUrl: RPC_URL,
      indexerUrl: RING_INDEXER_URL,
      proverUrl: RING_PROVER_URL,
      proverTee: policy.tee,
      commitment: "confirmed",
    });
  })();
  clientPromise.catch(() => { clientPromise = null; });
  return clientPromise;
}

/** Which token program owns a mint (pump.fun's create_v2 mints are Token-2022). */
export async function tokenProgramOf(mint: string): Promise<string> {
  if (isSol(mint)) return "native";
  const info = await rpc<{ value: { owner: string } | null }>("getAccountInfo", [mint, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]);
  if (!info.value) throw new Error("That mint doesn't exist on mainnet.");
  if (info.value.owner !== TOKEN_2022 && info.value.owner !== TOKEN_LEGACY) throw new Error("That address isn't an SPL token mint.");
  return info.value.owner;
}

export async function isRegistered(mint: string): Promise<boolean> {
  if (isSol(mint)) return true; // native SOL needs no vault setup
  const reg = await getSplAssetRegistryAddress(address(mint));
  const info = await rpc<{ value: unknown | null }>("getAccountInfo", [reg, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]);
  return info.value !== null;
}

export interface VaultStat {
  inRing: number; // ui amount held by the Ring vault
  supply: number; // ui total supply
  decimals: number;
}

export async function vaultStat(mint: string): Promise<VaultStat> {
  const vault = await getSplAssetVaultAddress(address(mint));
  const [bal, sup] = await Promise.all([
    rpc<{ value: { uiAmount: number | null; decimals: number } }>("getTokenAccountBalance", [vault]).catch(() => null),
    rpc<{ value: { uiAmount: number | null; decimals: number } }>("getTokenSupply", [mint]),
  ]);
  return { inRing: bal?.value.uiAmount ?? 0, supply: sup.value.uiAmount ?? 0, decimals: sup.value.decimals };
}

async function sendKitTransaction(tx: Transaction): Promise<string> {
  const wire = new Uint8Array(getTransactionEncoder().encode(tx));
  const signed = await signTransactionBytes(wire);
  const sig = await sendRawBase64(toBase64(signed));
  await confirm(sig);
  return sig;
}

async function sendInstructions(feePayer: Address, ixs: Instruction[]): Promise<string> {
  const { value } = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: value.blockhash as any, lastValidBlockHeight: BigInt(value.lastValidBlockHeight) }, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  );
  const tx = compileTransaction(msg);
  const signed = await signTransactionBytes(new Uint8Array(getTransactionEncoder().encode(tx)));
  const sig = await sendRawBase64(toBase64(signed));
  await confirm(sig);
  void getBase64EncodedWireTransaction;
  return sig;
}

/** Registers a coin with the Ring by creating its per-mint vault (permissionless). */
export async function registerCoin(mint: string): Promise<string | null> {
  const { address: owner } = requireWallet();
  if (await isRegistered(mint)) return null;
  const tokenProgram = await tokenProgramOf(mint);
  const ix = await getCreateSplInterfaceInstructionAsync({
    authority: address(owner), mint: address(mint), tokenProgram: address(tokenProgram),
  });
  return sendInstructions(address(owner), [ix]);
}

// ---- Private wallet session -------------------------------------------------
//
// Browser wallets like Phantom refuse to sign the Solana off-chain-message
// envelope the SDK's wallet-signed derivation needs. So, as Helius's docs allow
// ("a dedicated Private Wallet public key"), each user gets a dedicated Ring key:
// their wallet signs a plain-text message, its signature is hashed into an
// Ed25519 seed, and that seed is the Ring identity. Ed25519 signatures are
// deterministic, so the same wallet always gets the same Ring key back.
// The connected wallet still pays every fee, holds the public tokens, and
// receives withdrawals. The Ring key never leaves this tab.

export interface RingSession {
  payer: Address;      // the connected wallet (fees, deposits, withdrawals)
  owner: Address;      // the dedicated Ring address (shares this to receive privately)
  keypair: ShieldedKeypair;
  keys: LocalKeys;
  wallet: Wallet;
  client: ZolanaClient;
}

export function unlockMessage(wallet: string): Uint8Array {
  return new TextEncoder().encode(
    "nunya.cash wants to unlock your private Ring balance.\n\n" +
    "Signing this creates your Ring key. It costs nothing and sends no transaction.\n" +
    "Only sign this on nunya.cash.\n\n" +
    `Wallet: ${wallet}\nVersion: 1`,
  );
}

let session: RingSession | null = null;
export function currentSession(): RingSession | null {
  const w = requireWalletSafe();
  if (session && (!w || session.payer !== w)) {
    session.keys.destroy();
    session = null;
  }
  return session;
}
function requireWalletSafe(): string | null {
  try { return requireWallet().address; } catch { return null; }
}

/** Adds the Ring key's signature where the transaction needs it, then the wallet signs and sends. */
async function sendWithRingKey(tx: Transaction, keypair: ShieldedKeypair): Promise<string> {
  const signer = keypair.toSolanaSigner();
  const [sigs] = await signer.signTransactions([tx as any]);
  const partly = { ...tx, signatures: { ...tx.signatures, ...sigs } } as Transaction;
  return sendKitTransaction(partly);
}

/** Signs the unlock message, derives the Ring key, registers it if needed, syncs. */
export async function unlockRing(onStep: (s: string) => void): Promise<RingSession> {
  const { address: payerStr } = requireWallet();
  const payer = address(payerStr);
  const existing = currentSession();
  if (existing) return existing;
  onStep("Connecting to the Ring prover");
  const client = await getRingClient();
  onStep("Sign the message in your wallet to unlock");
  const sig = await signMessageBytes(unlockMessage(payerStr));
  const seed = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(sig)));
  sig.fill(0);
  const keypair = ShieldedKeypair.fromKeypair(SigningKey.fromEd25519Bytes(seed as any));
  seed.fill(0);
  const keys = LocalKeys.fromKeypair(keypair, client.proofService);
  const owner = keypair.toSolanaSigner().address;
  const wallet = new Wallet({ identity: keypair.shieldedAddress() });

  onStep("Checking your Ring registration");
  const reg = await buildRegistrationTransaction({ client, owner, address: keypair.shieldedAddress(), payer });
  if (reg !== undefined) {
    onStep("Approve the one-time Ring setup in your wallet");
    await sendWithRingKey(reg, keypair);
  }
  onStep("Syncing your private balance");
  await syncWallet({ client, wallet, keys });
  session = { payer, owner, keypair, keys, wallet, client };
  return session;
}

export function lockRing(): void {
  session?.keys.destroy();
  session = null;
}

export async function resync(): Promise<void> {
  const s = currentSession();
  if (!s) return;
  await syncWallet({ client: s.client, wallet: s.wallet, keys: s.keys });
}

export interface PrivateBalance { mint: string; amount: bigint }
export function privateBalances(): PrivateBalance[] {
  const s = currentSession();
  if (!s) return [];
  return getPrivateTokenBalances(s.wallet).filter((b) => b.amount > 0n).map((b) => ({ mint: b.mint, amount: b.amount }));
}

export async function decimalsOf(mint: string): Promise<number> {
  if (isSol(mint)) return 9;
  const sup = await rpc<{ value: { decimals: number } }>("getTokenSupply", [mint]);
  return sup.value.decimals;
}

export function toBaseUnits(ui: string, decimals: number): bigint {
  const clean = ui.trim();
  if (!/^\d+(\.\d+)?$/.test(clean)) throw new Error("Enter a positive number.");
  const [whole, frac = ""] = clean.split(".");
  if (frac.length > decimals) throw new Error(`At most ${decimals} decimal places.`);
  const v = BigInt(whole + frac.padEnd(decimals, "0"));
  if (v <= 0n) throw new Error("Amount must be more than zero.");
  return v;
}

export function fromBaseUnits(v: bigint, decimals: number): string {
  const s = v.toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals);
  const frac = s.slice(s.length - decimals).replace(/0+$/, "");
  return frac ? `${Number(whole).toLocaleString()}.${frac}` : Number(whole).toLocaleString();
}

function need(): RingSession {
  const s = currentSession();
  if (!s) throw new Error("Unlock your Ring balance first.");
  return s;
}

export async function deposit(mint: string, amount: bigint): Promise<string> {
  const s = need();
  let tx;
  if (isSol(mint)) {
    tx = await buildDepositTransaction({
      client: s.client, feePayer: s.payer, depositor: s.payer, recipient: s.keys.address(), asset: address(mint), amount,
    });
  } else {
    const tokenProgram = address(await tokenProgramOf(mint));
    const ata = await getAssociatedTokenAddress(s.payer, address(mint), tokenProgram);
    // If this token has never been in the Ring, the SDK adds the vault setup
    // to this same transaction, so it's still one approval.
    tx = await buildDepositTransaction({
      client: s.client, feePayer: s.payer, depositor: s.payer, recipient: s.keys.address(), asset: address(mint),
      splTokenAccount: ata, splTokenProgram: tokenProgram, amount,
    });
  }
  const sig = await sendKitTransaction(tx);
  await syncWallet({ client: s.client, wallet: s.wallet, keys: s.keys });
  return sig;
}

export async function transfer(mint: string, recipient: string, amount: bigint): Promise<string> {
  const s = need();
  const tx = await buildTransferTransaction({
    client: s.client, wallet: s.wallet, keys: s.keys, feePayer: s.payer,
    recipient: address(recipient), asset: address(mint), amount,
  });
  // Mainnet's Ring has the in-proof (EdDSA) owner circuit switched off, so the
  // Ring key co-signs the transaction instead and the wallet pays the fee.
  const sig = await sendWithRingKey(tx, s.keypair);
  await syncWallet({ client: s.client, wallet: s.wallet, keys: s.keys });
  return sig;
}

export async function withdraw(mint: string, recipient: string, amount: bigint): Promise<string> {
  const s = need();
  const tx = await buildWithdrawalTransaction({
    client: s.client, wallet: s.wallet, keys: s.keys, feePayer: s.payer,
    recipient: address(recipient), asset: address(mint), amount,
    ...(isSol(mint) ? {} : { splTokenProgram: address(await tokenProgramOf(mint)) }),
  });
  const sig = await sendWithRingKey(tx, s.keypair);
  await syncWallet({ client: s.client, wallet: s.wallet, keys: s.keys });
  return sig;
}

/** Public token balance of the connected wallet for a mint (ui units). */
export async function publicBalance(owner: string, mint: string): Promise<number> {
  if (isSol(mint)) return (await solBalance(owner));
  const res = await rpc<{ value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number } } } } } }[] }>(
    "getTokenAccountsByOwner", [owner, { mint }, { encoding: "jsonParsed" }],
  );
  return res.value.reduce((n, a) => n + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
}

/** Raw (base-unit) public token balance of a wallet for a mint. */
export async function publicBalanceRaw(owner: string, mint: string): Promise<bigint> {
  if (isSol(mint)) return BigInt((await rpc<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }])).value);
  const res = await rpc<{ value: { account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } } }[] }>(
    "getTokenAccountsByOwner", [owner, { mint }, { encoding: "jsonParsed" }],
  );
  return res.value.reduce((n, a) => n + BigInt(a.account.data.parsed.info.tokenAmount.amount ?? "0"), 0n);
}

export async function solBalance(owner: string): Promise<number> {
  const r = await rpc<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }]);
  return r.value / 1e9;
}
