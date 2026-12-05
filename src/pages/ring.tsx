import { useEffect, useMemo, useState } from "preact/hooks";
import { useSignal } from "../lib/store";
import { tokensSig, loadTokens } from "../lib/data";
import { shortAddr, walletState } from "../chain/wallet";
import { errText, toast } from "../ui/toast";
import { TokenPicker, TokenLogo, type PickItem } from "../ui/token-picker";
import type { Holding, TokenMeta } from "../chain/holdings";
import { POPULAR, isSol } from "../chain/popular";

const holdingsMod = () => import("../chain/holdings");
const uiNum = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: n < 1 ? 6 : 2 });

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
  const [status, setStatus] = useState<{ kind: "ok" | "err" | "info"; text: string; sig?: string } | null>(null);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [holdingsLoading, setHoldingsLoading] = useState(false);
  const [meta, setMeta] = useState<Map<string, TokenMeta>>(new Map());

  const [checks, setChecks] = useState<import("../chain/selfcheck").Check[] | "running" | null>(null);
  async function runChecks() {
    setChecks("running");
    try { setChecks(await (await import("../chain/selfcheck")).ringSelfCheck()); }
    catch (e) { setChecks([{ name: "Check", state: "fail", detail: errText(e) }]); }
  }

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

  // Everything the connected wallet holds, any token.
  async function loadHoldings() {
    if (!wallet) { setHoldings([]); return; }
    setHoldingsLoading(true);
    try { setHoldings(await (await holdingsMod()).walletHoldings(wallet.address)); }
    catch { /* picker still accepts a pasted mint */ }
    finally { setHoldingsLoading(false); }
  }
  useEffect(() => { loadHoldings(); }, [wallet?.address]);

  // Names and logos for whatever is in the Ring balance or typed in.
  useEffect(() => {
    const want = [...balances.map((b) => b.mint), ...POPULAR.map((p) => p.mint), ...(VALID.test(mint) ? [mint] : [])].filter((m) => !meta.has(m) && !holdings.some((h) => h.mint === m));
    if (!want.length) return;
    holdingsMod().then((h) => h.tokenMeta(want)).then((m) => setMeta((cur) => new Map([...cur, ...m])));
  }, [balances, mint, holdings]);

  // Public balance of the selected mint for the deposit tab.
  useEffect(() => {
    setPub(null);
    if (!wallet || !VALID.test(mint)) return;
    let live = true;
    ring().then((r) => r.publicBalance(wallet.address, mint)).then((n) => live && setPub(n)).catch(() => live && setPub(null));
    return () => { live = false; };
  }, [wallet?.address, mint, status]);

  const metaOf = (m: string): TokenMeta => {
    const h = holdings.find((x) => x.mint === m);
    if (h?.symbol) return h;
    const c = coins.data.find((x) => x.mint === m);
    if (c) return { mint: m, symbol: c.symbol, name: c.name, image: c.image };
    const p = POPULAR.find((x) => x.mint === m);
    const md = meta.get(m);
    if (p) return { ...p, image: md?.image };
    return md ?? { mint: m, symbol: "", name: "" };
  };
  const nameOf = (m: string) => { const t = metaOf(m); return t.symbol ? `$${t.symbol}` : shortAddr(m); };

  const pickItems = useMemo<PickItem[]>(() => {
    const held = new Map(holdings.map((h) => [h.mint, h]));
    const bal = (m: string) => { const h = held.get(m); return h ? uiNum(h.ui) : undefined; };
    const ringItems: PickItem[] = balances.map((b) => ({ ...metaOf(b.mint), balance: uiNum(Number(b.amount) / 10 ** b.decimals), group: "In your Ring (private)" }));
    // nunya launches first (ones you hold on top), then popular tokens with live Ring vaults, then the rest of the wallet.
    const nunyaItems: PickItem[] = coins.data
      .map((c) => ({ mint: c.mint, symbol: c.symbol, name: c.name, image: c.image, balance: bal(c.mint), group: "Launched on nunya" }))
      .sort((a, b) => Number(!!b.balance) - Number(!!a.balance));
    const popularItems: PickItem[] = POPULAR.map((p) => ({ ...p, image: (held.get(p.mint) ?? meta.get(p.mint))?.image, balance: bal(p.mint), group: "Popular · Ring vault live" }));
    const listed = new Set([...nunyaItems, ...popularItems].map((i) => i.mint));
    const restItems: PickItem[] = holdings.filter((h) => !listed.has(h.mint)).map((h) => ({ ...h, balance: uiNum(h.ui), group: "Rest of your wallet" }));
    return tab === "deposit"
      ? [...nunyaItems, ...popularItems, ...restItems, ...ringItems]
      : [...ringItems, ...nunyaItems, ...popularItems, ...restItems];
  }, [balances, holdings, coins.data, meta, tab]);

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
      await r.tokenProgramOf(mint); // clear error if it isn't a token mint
      const dec = await r.decimalsOf(mint);
      const base = r.toBaseUnits(amount, dec);
      if (tab === "deposit") {
        const have = await r.publicBalanceRaw(wallet!.address, mint);
        if (have < base) throw new Error(`You don't have that much ${nameOf(mint)} in your wallet (you have ${uiNum(Number(have) / 10 ** dec)}).`);
      } else if (!selectedPrivate || selectedPrivate.amount < base) {
        throw new Error(`Your Ring balance of ${nameOf(mint)} is ${selectedPrivate ? uiNum(Number(selectedPrivate.amount) / 10 ** selectedPrivate.decimals) : "0"}. Deposit more first.`);
      }
      const registered = await r.isRegistered(mint);
      if (!registered && tab !== "deposit") throw new Error("Nobody has brought this token into the Ring yet, so there's nothing private to move. Deposit some first.");
      if (!registered) {
        // The SDK puts the vault setup in the same transaction as the deposit.
        setStatus({ kind: "info", text: `First time ${nameOf(mint)} enters the Ring. This deposit also opens its vault for everyone (small one-time network fee). One approval.` });
      }
      let sig: string;
      if (tab === "deposit") sig = await r.deposit(mint, base);
      else if (tab === "transfer") sig = await r.transfer(mint, to.trim(), base);
      else sig = await r.withdraw(mint, to.trim(), base);
      setStatus({ kind: "ok", text: tab === "deposit" ? "Deposited into your Ring balance." : tab === "transfer" ? "Sent. The coin and amount are encrypted onchain." : "Withdrawn to a public token account.", sig });
      setAmount("");
      await refreshBalances();
      loadHoldings();
    } catch (err) {
      const t = errText(err);
      setStatus({ kind: "err", text: /RECIPIENT_NOT_REGISTERED/.test(t) ? "That isn't a Ring address. Ask them to unlock on nunya.cash and send you the Ring address it shows (it's different from their wallet address). Or withdraw to their normal wallet instead." : t });
    } finally {
      setBusy(false);
    }
  }

  const selectedPrivate = balances.find((b) => b.mint === mint);

  function maxAmount() {
    if (tab === "deposit") {
      if (pub === null) return;
      // Leave a little SOL for network fees.
      setAmount(isSol(mint) ? String(Math.max(0, Math.floor((pub - 0.01) * 1e9) / 1e9)) : String(pub));
      return;
    }
    if (selectedPrivate) {
      const r = ringModSync;
      setAmount(r ? r.fromBaseUnits(selectedPrivate.amount, selectedPrivate.decimals).replace(/,/g, "") : String(Number(selectedPrivate.amount) / 10 ** selectedPrivate.decimals));
    }
  }

  return (
    <div class="page">
      <div class="wrap">
        <div class="page-head">
          <h1>The Ring</h1>
          <p>Deposit any Solana token, send it privately, withdraw it to any wallet. If a token has never been in the Ring, your first deposit sets up its vault. Unlocking signs one message, and your Ring key stays in this tab.</p>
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
                <div class="field">
                  <span>Token</span>
                  <TokenPicker value={mint} items={pickItems} onChange={(m) => { setMint(m); setStatus(null); }} loading={holdingsLoading} />
                  {VALID.test(mint) && (
                    <span class="hint">
                      {nameOf(mint)} · in wallet {pub === null ? "…" : uiNum(pub)}
                      {selectedPrivate && ` · in your Ring ${uiNum(Number(selectedPrivate.amount) / 10 ** selectedPrivate.decimals)}`}
                    </span>
                  )}
                </div>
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
              <p class="muted" style={{ margin: 0 }}>Nothing in your Ring balance yet. Deposit a token to start.</p>
            ) : (
              <ul class="bal-list">
                {balances.map((b) => (
                  <li key={b.mint}>
                    <button class="bal-tok" onClick={() => setMint(b.mint)}><TokenLogo t={metaOf(b.mint)} size={26} />{nameOf(b.mint)}</button>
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
              <button class="link" style={{ justifySelf: "start" }} onClick={async () => { (await ring()).lockRing(); setUnlocked(false); setBalances([]); setRingAddr(null); }}>Lock</button>
            )}
          </div>
        </div>

        <section class="selfcheck" aria-labelledby="check-title">
          <div>
            <h2 id="check-title">Connection check</h2>
            <p class="muted">Reads only. It confirms Helius's prover policy verifies, and that this site can reach Solana and the Ring gateway. It doesn't need a wallet.</p>
            <button class="btn small" onClick={runChecks} disabled={checks === "running"}>{checks === "running" ? "Checking…" : checks ? "Run again" : "Run the check"}</button>
          </div>
          {Array.isArray(checks) && (
            <ul aria-live="polite">
              {checks.map((c) => (
                <li key={c.name} class={c.state}>
                  <b>{c.name}</b>
                  <span class="state">{c.state === "ok" ? "OK" : c.state === "warn" ? "Check this" : "Failed"}</span>
                  <span class="muted">{c.detail}</span>
                </li>
              ))}
              <li><b>Prover</b><span class="state">Not tested here</span><span class="muted">It only runs for a real transfer or withdrawal, where its enclave is verified against the policy above.</span></li>
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
