// Wallet Standard connection (Phantom, Solflare, Backpack, ...), no adapter libs.
import { getWallets } from "@wallet-standard/app";
import type { Wallet as StdWallet, WalletAccount } from "@wallet-standard/base";
import { signal } from "../lib/store";

const CHAIN = "solana:mainnet";

export interface Connected {
  wallet: StdWallet;
  account: WalletAccount;
  address: string;
}

export const walletState = signal<Connected | null>(null);
export const availableWallets = signal<StdWallet[]>([]);

function isSolanaWallet(w: StdWallet): boolean {
  return "standard:connect" in w.features && "solana:signTransaction" in w.features;
}

export function watchWallets(): void {
  const { get, on } = getWallets();
  const refresh = () => availableWallets.set(get().filter(isSolanaWallet));
  refresh();
  on("register", refresh);
  on("unregister", refresh);
}

export async function connect(w: StdWallet): Promise<Connected> {
  const feature = w.features["standard:connect"] as { connect: (i?: { silent?: boolean }) => Promise<{ accounts: readonly WalletAccount[] }> };
  const { accounts } = await feature.connect();
  const account = accounts[0] ?? w.accounts[0];
  if (!account) throw new Error("The wallet didn't share an account.");
  const c = { wallet: w, account, address: account.address };
  walletState.set(c);
  try { localStorage.setItem("nunya.wallet", w.name); } catch { /* storage may be off */ }
  const events = w.features["standard:events"] as { on: (e: "change", cb: (p: { accounts?: readonly WalletAccount[] }) => void) => () => void } | undefined;
  events?.on("change", ({ accounts }) => {
    if (!accounts) return;
    const a = accounts[0];
    walletState.set(a ? { wallet: w, account: a, address: a.address } : null);
  });
  return c;
}

export async function disconnect(): Promise<void> {
  const c = walletState.get();
  const f = c?.wallet.features["standard:disconnect"] as { disconnect: () => Promise<void> } | undefined;
  await f?.disconnect().catch(() => {});
  walletState.set(null);
  try { localStorage.removeItem("nunya.wallet"); } catch { /* ignore */ }
}

export function requireWallet(): Connected {
  const c = walletState.get();
  if (!c) throw new Error("Connect a wallet first.");
  return c;
}

export async function signTransactionBytes(bytes: Uint8Array): Promise<Uint8Array> {
  const { wallet, account } = requireWallet();
  const f = wallet.features["solana:signTransaction"] as {
    signTransaction: (...i: { account: WalletAccount; transaction: Uint8Array; chain?: string }[]) => Promise<{ signedTransaction: Uint8Array }[]>;
  };
  const [out] = await f.signTransaction({ account, transaction: bytes, chain: CHAIN });
  return out.signedTransaction;
}

/** Signs several transactions with one wallet prompt where the wallet supports it. */
export async function signTransactionsBytes(list: Uint8Array[]): Promise<Uint8Array[]> {
  if (list.length === 1) return [await signTransactionBytes(list[0])];
  const { wallet, account } = requireWallet();
  const f = wallet.features["solana:signTransaction"] as {
    signTransaction: (...i: { account: WalletAccount; transaction: Uint8Array; chain?: string }[]) => Promise<{ signedTransaction: Uint8Array }[]>;
  };
  try {
    const out = await f.signTransaction(...list.map((transaction) => ({ account, transaction, chain: CHAIN })));
    if (out.length === list.length) return out.map((o) => o.signedTransaction);
  } catch (e) {
    if (/reject|denied|cancel/i.test((e as Error)?.message ?? "")) throw e;
  }
  const signed: Uint8Array[] = [];
  for (const t of list) signed.push(await signTransactionBytes(t));
  return signed;
}

export async function signMessageBytes(message: Uint8Array): Promise<Uint8Array> {
  const { wallet, account } = requireWallet();
  const f = wallet.features["solana:signMessage"] as
    | { signMessage: (...i: { account: WalletAccount; message: Uint8Array }[]) => Promise<{ signature: Uint8Array }[]> }
    | undefined;
  if (!f) throw new Error(`${wallet.name} can't sign messages, which the Ring needs to derive your private keys.`);
  const [out] = await f.signMessage({ account, message });
  return out.signature;
}

export function shortAddr(a: string, n = 4): string {
  return a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a;
}
