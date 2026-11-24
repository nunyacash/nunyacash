import { useEffect, useState } from "preact/hooks";
import { useSignal } from "../lib/store";
import { tokensSig, loadTokens } from "../lib/data";
import { shortAddr, walletState } from "../chain/wallet";
import { errText, toast } from "../ui/toast";

type Tab = "deposit" | "transfer" | "withdraw";
type Ring = typeof import("../chain/ring");

let ringMod: Promise<Ring> | null = null;
let ringModSync: Ring | null = null;
const ring = () => (ringMod ??= import("../chain/ring").then((m) => (ringModSync = m)));

const VALID = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function RingPage({ initialMint }: { initialMint?: string }) {
  const wallet = useSignal(walletState);
  const coins = useSignal(tokensSig);
  const [unlocked, setUnlocked] = useState(false);
  const [ringAddr, setRingAddr] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState<string | null>(null);
  const [balances, setBalances] = useState<{ mint: string; amount: bigint; decimals: number }[]>([]);
  const [tab, setTab] = useState<Tab>("deposit");
  const [mint, setMint] = useState(initialMint && VALID.test(initialMint) ? initialMint : "");
  const [amount, setAmount] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [pub, setPub] = useState<number | null>(null);
  const [status, setStatus] = useState<{ kind: "ok" | "err"; text: string; sig?: string } | null>(null);

  useEffect(() => { loadTokens(); }, []);
  useEffect(() => { if (initialMint && VALID.test(initialMint)) setMint(initialMint); }, [initialMint]);
  useEffect(() => {
    // Wallet switched or disconnected: drop the private session.
    setUnlocked(false);
    setBalances([]);
    setRingAddr(null);
    ring().then((r) => {
      if (!wallet) { r.lockRing(); return; }
      const s = r.currentSession();
      setUnlocked(!!s);
      setRingAddr(s ? String(s.owner) : null);
    });
  }, [wallet?.address]);

  // Public balance of the selected mint for the deposit tab.
  useEffect(() => {
    setPub(null);
    if (!wallet || !VALID.test(mint)) return;
    let live = true;
    ring().then((r) => r.publicBalance(wallet.address, mint)).then((n) => live && setPub(n)).catch(() => live && setPub(null));
    return () => { live = false; };
  }, [wallet?.address, mint, status]);

  const nameOf = (m: string) => {
    const c = coins.data.find((x) => x.mint === m);
    return c ? `$${c.symbol}` : shortAddr(m);
  };

  async function refreshBalances() {
    const r = await ring();
    const list = r.privateBalances();
    const withDec = await Promise.all(list.map(async (b) => ({ ...b, decimals: await r.decimalsOf(b.mint).catch(() => 6) })));
    setBalances(withDec);
  }

  async function unlock() {
    if (!wallet) { toast("Connect a wallet first (top right).", "err"); return; }
    setStatus(null);
    try {
      const r = await ring();
      const s = await r.unlockRing((st) => setUnlocking(st));
      setUnlocked(true);
      setRingAddr(String(s.owner));
      await refreshBalances();
    } catch (e) {
      setStatus({ kind: "err", text: errText(e) });
    } finally {
      setUnlocking(null);
    }
  }

  async function sync() {
    setBusy(true);
    try { const r = await ring(); await r.resync(); await refreshBalances(); toast("Private balance synced"); }
    catch (e) { toast(errText(e), "err"); }
    finally { setBusy(false); }
  }

  async function act(e: Event) {
    e.preventDefault();
    setStatus(null);
    if (!VALID.test(mint)) { setStatus({ kind: "err", text: "Enter a valid mint address." }); return; }
    if (tab !== "deposit" && !VALID.test(to)) { setStatus({ kind: "err", text: "Enter a valid recipient wallet address." }); return; }
    setBusy(true);
    try {
      const r = await ring();
      if (!(await r.isRegistered(mint))) throw new Error("That coin doesn't have a Ring vault. Every coin launched on nunya has one.");
      const dec = await r.decimalsOf(mint);
      const base = r.toBaseUnits(amount, dec);
      let sig: string;
      if (tab === "deposit") sig = await r.deposit(mint, base);
      else if (tab === "transfer") sig = await r.transfer(mint, to.trim(), base);
      else sig = await r.withdraw(mint, to.trim(), base);
      setStatus({ kind: "ok", text: tab === "deposit" ? "Deposited into your Ring balance." : tab === "transfer" ? "Sent. The coin and amount are encrypted onchain." : "Withdrawn to a public token account.", sig });
      setAmount("");
      await refreshBalances();
      loadTokens(true);
    } catch (err) {
      const t = errText(err);
      setStatus({ kind: "err", text: /RECIPIENT_NOT_REGISTERED/.test(t) ? "That isn't a Ring address. Ask them to unlock on nunya.cash and send you the Ring address it shows (it's different from their wallet address). Or withdraw to their normal wallet instead." : t });
    } finally {
      setBusy(false);
    }
  }

  const selectedPrivate = balances.find((b) => b.mint === mint);

  function maxAmount() {
    if (tab === "deposit") { if (pub !== null) setAmount(String(pub)); return; }
    if (selectedPrivate) {
      const r = ringModSync;
      setAmount(r ? r.fromBaseUnits(selectedPrivate.amount, selectedPrivate.decimals).replace(/,/g, "") : String(Number(selectedPrivate.amount) / 10 ** selectedPrivate.decimals));
    }
  }

  return (
    <div class="page">
      <div class="wrap">
        <div class="page-head">
          <p class="kicker" style={{ margin: 0 }}>Ring</p>
          <h1>Your private balance.</h1>
          <p>Hold any nunya token privately. Unlocking signs one message with your wallet. The Ring SDK turns that signature into your private keys, in this tab only. Nothing leaves your browser except encrypted proof requests.</p>
        </div>

        <div class="grid-2">
          <div class="panel form">
            {!unlocked ? (
              <>
                <h2>Unlock the Ring</h2>
                <p class="muted" style={{ margin: 0 }}>Your wallet signs a plain message (free, no transaction) that creates your private Ring key. The first time, you'll also approve a small one-time setup so others can send to you privately.</p>
                {unlocking && <div class="notice" role="status">{unlocking}…</div>}
                {status?.kind === "err" && <div class="notice err" role="alert">{status.text}</div>}
                <button class="btn primary" onClick={unlock} disabled={!!unlocking || !wallet} style={{ justifySelf: "start", minHeight: 52 }}>
                  {unlocking ? "Unlocking…" : wallet ? "Unlock with my wallet" : "Connect a wallet first"}
                </button>
              </>
            ) : (
              <form class="form" onSubmit={act}>
                <div class="tabs" role="tablist" aria-label="Ring action">
                  {(["deposit", "transfer", "withdraw"] as Tab[]).map((t) => (
                    <button type="button" role="tab" key={t} aria-selected={tab === t} onClick={() => { setTab(t); setStatus(null); }}>
                      {t[0].toUpperCase() + t.slice(1)}
                    </button>
                  ))}
                </div>
                <p class="muted" style={{ margin: 0 }}>
                  {tab === "deposit" && "Moves tokens from your wallet into your Ring balance. The deposit is public."}
                  {tab === "transfer" && "Sends inside the Ring. Both wallets are public, the coin and the amount are encrypted."}
                  {tab === "withdraw" && "Moves tokens out of the Ring to any wallet's normal token account. Public."}
                </p>
                <label class="field">Coin (mint)
                  <select class="input" value={coins.data.some((c) => c.mint === mint) || balances.some((b) => b.mint === mint) ? mint : ""} onChange={(e) => setMint((e.currentTarget as HTMLSelectElement).value)}>
                    <option value="">Pick a nunya token…</option>
                    {balances.filter((b) => !coins.data.some((c) => c.mint === b.mint)).map((b) => <option key={b.mint} value={b.mint}>{shortAddr(b.mint)} (in your Ring balance)</option>)}
                    {coins.data.map((c) => <option key={c.mint} value={c.mint}>{c.name} · ${c.symbol}</option>)}
                  </select>
                  <input class="input mono" value={mint} onInput={(e) => setMint((e.currentTarget as HTMLInputElement).value.trim())} placeholder="…or paste a mint address" spellcheck={false} autoComplete="off" aria-label="Mint address" />
                  {VALID.test(mint) && (
                    <span class="hint">
                      {nameOf(mint)} · public {pub === null ? "…" : pub.toLocaleString()}
                      {selectedPrivate && ` · private ${(Number(selectedPrivate.amount) / 10 ** selectedPrivate.decimals).toLocaleString()}`}
                    </span>
                  )}
                </label>
                {tab !== "deposit" && (
                  <label class="field">{tab === "transfer" ? "Their Ring address" : "Send to wallet"}
                    <input class="input mono" value={to} onInput={(e) => setTo((e.currentTarget as HTMLInputElement).value.trim())} placeholder={tab === "transfer" ? "The Ring address shown on their nunya Ring page" : "Any Solana wallet address"} spellcheck={false} autoComplete="off" />
                    {tab === "transfer" && <span class="hint">Private transfers go to Ring addresses, not wallet addresses. They get one by unlocking on nunya.cash once.</span>}
                    {tab === "withdraw" && wallet && <button type="button" class="btn small ghost" style={{ justifySelf: "start" }} onClick={() => setTo(wallet.address)}>Use my wallet</button>}
                  </label>
                )}
                <label class="field">Amount
                  <div class="prefixed">
                    <input class="input mono" value={amount} onInput={(e) => setAmount((e.currentTarget as HTMLInputElement).value)} placeholder="0.0" inputMode="decimal" />
                    <button type="button" class="btn small ghost max" onClick={maxAmount}>Max</button>
                  </div>
                </label>
                {status && (
                  <div class={`notice ${status.kind}`} role="status">
                    {status.text}{" "}
                    {status.sig && <a href={`https://solscan.io/tx/${status.sig}`} target="_blank" rel="noreferrer">View tx</a>}
                  </div>
                )}
                <button class="btn primary" type="submit" disabled={busy || !mint || !amount} style={{ minHeight: 52 }}>
                  {busy ? "Building proof and waiting for your wallet…" : tab === "deposit" ? "Deposit" : tab === "transfer" ? "Send privately" : "Withdraw"}
                </button>
                <span class="hint">Transfers and withdrawals need a zero-knowledge proof first, so they take a few seconds before your wallet pops up.</span>
              </form>
            )}
          </div>

          <div class="panel form">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <h2 style={{ margin: 0 }}>Private balances</h2>
              {unlocked && <button class="btn small ghost" onClick={sync} disabled={busy}>Sync</button>}
            </div>
            {!unlocked ? (
              <p class="muted" style={{ margin: 0 }}>Locked. Only you can see these once you unlock.</p>
            ) : balances.length === 0 ? (
              <div class="empty" style={{ padding: 24 }}>Nothing in your Ring balance yet. Deposit a registered coin to start.</div>
            ) : (
              <ul class="bal-list">
                {balances.map((b) => (
                  <li key={b.mint}>
                    <button class="btn small ghost" style={{ padding: 0, minHeight: 0, border: 0 }} onClick={() => setMint(b.mint)}>{nameOf(b.mint)}</button>
                    <span class="mono">{(Number(b.amount) / 10 ** b.decimals).toLocaleString(undefined, { maximumFractionDigits: 6 })}</span>
                  </li>
                ))}
              </ul>
            )}
            <p class="hint" style={{ margin: 0 }}>Outside observers see only that your wallet used the Ring, not these numbers.</p>
            {unlocked && ringAddr && (
              <div class="ring-addr">
                <span class="faint" style={{ fontSize: 13 }}>Your Ring address (share it to get paid privately)</span>
                <button class="ca" onClick={() => navigator.clipboard?.writeText(ringAddr).then(() => toast("Ring address copied"), () => {})}>
                  <span class="mono">{ringAddr}</span><span class="faint">Copy</span>
                </button>
              </div>
            )}
            {unlocked && (
              <button class="btn small ghost" style={{ justifySelf: "start" }} onClick={async () => { (await ring()).lockRing(); setUnlocked(false); setBalances([]); setRingAddr(null); }}>Lock</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
