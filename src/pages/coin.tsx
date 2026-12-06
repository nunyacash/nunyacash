import { useEffect, useRef, useState } from "preact/hooks";
import { useSignal } from "../lib/store";
import { tokensSig, loadTokens, fmt, pctText, ago, mcapText } from "../lib/data";
import { RingGauge, TokenImage } from "../ui/token-card";
import { shortAddr } from "../chain/wallet";
import { toast } from "../ui/toast";
import type { Socials, VaultMove } from "../chain/explore";
import type { Trade } from "../chain/trades";
import { PriceChart, money } from "../ui/chart";
import { TradePanel } from "../ui/trade-panel";

function RecentTrades({ trades, loading, symbol, solUsd }: { trades: Trade[]; loading: boolean; symbol: string; solUsd: number | null }) {
  const [n, setN] = useState(25);
  const seen = useRef<Set<string> | null>(null);
  const keyOf = (t: Trade) => t.sig + t.sol;
  const fresh = new Set<string>();
  if (seen.current) for (const t of trades) if (!seen.current.has(keyOf(t))) fresh.add(keyOf(t));
  useEffect(() => { if (trades.length) seen.current = new Set(trades.map(keyOf)); }, [trades]);
  const buys = trades.filter((t) => t.buy).length;
  return (
    <section class="panel trades">
      <div class="panel-head">
        <h2>Recent trades</h2>
        {trades.length > 0 && <span class="faint num">{buys} buys · {trades.length - buys} sells <span class="live-dot" aria-hidden="true" /> live</span>}
      </div>
      {loading && !trades.length ? (
        <div class="skeleton" style={{ minHeight: 180 }} />
      ) : !trades.length ? (
        <p class="muted" style={{ margin: 0 }}>No trades yet. Be the first to buy ${symbol}.</p>
      ) : (
        <>
          <div class="tx-table" role="table" aria-label="Recent trades">
            <div class="tx-row tx-headrow" role="row"><span>Type</span><span>Account</span><span class="r">SOL</span><span class="r">${symbol}</span><span class="r hide-sm">MCap</span><span class="r">Time</span></div>
            {trades.slice(0, n).map((t) => (
              <div key={keyOf(t)} class={`tx-row ${fresh.has(keyOf(t)) ? "fresh" : ""}`} role="row">
                <span><span class={`side ${t.buy ? "buy" : "sell"}`}>{t.buy ? "Buy" : "Sell"}</span></span>
                <a class="mono" href={`https://solscan.io/account/${t.user}`} target="_blank" rel="noreferrer">{shortAddr(t.user)}</a>
                <span class="r num">{t.sol < 0.001 ? "<0.001" : t.sol.toFixed(t.sol < 1 ? 3 : 2)}</span>
                <span class="r num">{fmt(t.tokens)}</span>
                <span class="r num faint hide-sm">{money(t.mcapSol * (solUsd ?? 1), !!solUsd)}</span>
                <a class="r faint" href={`https://solscan.io/tx/${t.sig}`} target="_blank" rel="noreferrer">{ago(t.ts) || "now"} ↗</a>
              </div>
            ))}
          </div>
          {trades.length > n && <button class="btn small ghost" style={{ marginTop: 14 }} onClick={() => setN(n + 50)}>Show more</button>}
        </>
      )}
    </section>
  );
}

export function Coin({ mint }: { mint?: string }) {
  const tokens = useSignal(tokensSig);
  const [socials, setSocials] = useState<Socials>({});
  const [moves, setMoves] = useState<VaultMove[] | null>(null);
  const [movesErr, setMovesErr] = useState(false);

  const [trades, setTrades] = useState<Trade[]>([]);
  const [tradesLoading, setTradesLoading] = useState(true);
  const [px, setPx] = useState<number | null>(null);

  useEffect(() => { loadTokens(); }, []);
  const t = tokens.data.find((x) => x.mint === mint);

  const refreshTrades = (first = false) => {
    if (!mint) return Promise.resolve();
    return import("../chain/trades")
      .then((m) => m.loadTrades(mint, { limit: 200, onPart: first ? setTrades : undefined }))
      .then(setTrades)
      .catch(() => {})
      .finally(() => setTradesLoading(false));
  };
  useEffect(() => {
    if (!mint) return;
    setTrades([]); setTradesLoading(true);
    refreshTrades(true);
    import("../chain/explore").then((m) => m.solUsd()).then(setPx).catch(() => {});
    const id = setInterval(() => { if (!document.hidden) refreshTrades(); }, 15_000);
    return () => clearInterval(id);
  }, [mint]);

  useEffect(() => {
    if (!t) return;
    let live = true;
    import("../chain/explore").then(async (m) => {
      m.loadSocials(t.jsonUri).then((s) => live && setSocials(s)).catch(() => {});
      try { const v = await m.vaultActivity(t.mint); if (live) setMoves(v); } catch { if (live) setMovesErr(true); }
    });
    return () => { live = false; };
  }, [t?.mint]);

  if (!t) {
    return (
      <div class="page"><div class="wrap">
        {tokens.state === "ok" ? (
          <div class="empty">
            <h2>That coin wasn't launched on nunya.</h2>
            <p class="muted">Only coins launched on nunya get a page here.</p>
            <a class="btn" href="#explore">Back to Explore</a>
          </div>
        ) : tokens.state === "err" ? (
          <div class="empty">Couldn't read Solana right now. <button class="btn small" onClick={() => loadTokens(true)}>Try again</button></div>
        ) : (
          <div class="skeleton" style={{ minHeight: 420 }} />
        )}
      </div></div>
    );
  }

  const copy = () => navigator.clipboard?.writeText(t.mint).then(() => toast("Contract address copied"), () => toast("Couldn't copy", "err"));
  const ins = moves?.filter((m) => m.kind === "in").reduce((n, m) => n + m.amount, 0) ?? 0;
  const outs = moves?.filter((m) => m.kind === "out").reduce((n, m) => n + m.amount, 0) ?? 0;

  return (
    <div class="page">
      <div class="wrap">
        <a class="back" href="#explore">← All coins</a>
        <header class="coin-head">
          <TokenImage t={t} size={112} radius={28} />
          <div class="coin-title">
            <h1>{t.name}</h1>
            <div class="coin-sub">
              <span class="sym">${t.symbol}</span>
              <span class="faint">launched {ago(t.createdAt) || "recently"} by <a class="mono" href={`https://solscan.io/account/${t.creator}`} target="_blank" rel="noreferrer">{shortAddr(t.creator)}</a></span>
            </div>
            <button class="ca" onClick={copy} title="Copy contract address"><span class="mono">{t.mint}</span><span class="faint">Copy</span></button>
          </div>
          <div class="coin-cta">
            <a class="btn" href={`#ring-${t.mint}`}>Move it through the Ring</a>
            <a class="link" href={`https://pump.fun/coin/${t.mint}`} target="_blank" rel="noreferrer">View on pump.fun ↗</a>
          </div>
        </header>

        <div class="coin-layout">
          <div class="coin-main">
            <section class="panel chart-panel">
              <PriceChart trades={trades} solUsd={px} loading={tradesLoading}
                note={t.graduated ? "Shows trading on the bonding curve, up to graduation. Trading since then is on PumpSwap; see pump.fun for that." : "Every buy and sell on the bonding curve, read from Solana. Updates every 15 seconds."} />
            </section>
            <RecentTrades trades={trades} loading={tradesLoading} symbol={t.symbol} solUsd={px} />
            <section class="panel activity">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                <h2>Deposits and withdrawals</h2>
                {moves && moves.length > 0 && <span class="faint num">+{fmt(ins)} in · −{fmt(outs)} out (last {moves.length})</span>}
              </div>
              <p class="muted" style={{ margin: "0 0 14px" }}>These are public. Transfers inside the Ring are not, so they can't be listed here.</p>
              {moves === null && !movesErr ? (
                <div class="skeleton" style={{ minHeight: 140 }} />
              ) : movesErr ? (
                <p class="muted" style={{ margin: 0 }}>Couldn't load activity.</p>
              ) : moves!.length === 0 ? (
                <p class="muted" style={{ margin: 0 }}>Nobody has deposited ${t.symbol} into the Ring yet. <a class="link" href={`#ring-${t.mint}`}>Deposit some</a></p>
              ) : (
                <ul class="moves">
                  {moves!.map((m) => (
                    <li key={m.signature}>
                      <span class={`mv ${m.kind}`}>{m.kind === "in" ? "Went private" : "Came out"}</span>
                      <a class="mono" href={`https://solscan.io/account/${m.who}`} target="_blank" rel="noreferrer">{shortAddr(m.who)}</a>
                      <span class="num">{m.kind === "in" ? "+" : "−"}{fmt(m.amount)}</span>
                      <a class="faint" href={`https://solscan.io/tx/${m.signature}`} target="_blank" rel="noreferrer">{ago(m.time)}</a>
                    </li>
                  ))}
                  <li class="nunya-row"><span class="mv">Moved inside</span><span class="redact" style={{ width: 70 }} /><span class="redact" style={{ width: 56 }} /><span class="hand">nunya</span></li>
                </ul>
              )}
            </section>
          </div>
          <aside class="coin-side">
            <TradePanel t={t} onTraded={() => { setTimeout(() => { refreshTrades(); loadTokens(true); }, 1500); }} />
          <section class="panel ring-panel">
            <h2>Inside the Ring</h2>
            <div class="ring-panel-body">
              <RingGauge pct={t.pct} size={128} />
              <div class="ring-facts">
                <div><span>Held privately</span><b class="num">{fmt(t.inRing)} ${t.symbol}</b></div>
                <div><span>Total supply</span><b class="num">{fmt(t.supply)}</b></div>
                <div><span>Share of supply</span><b class="num">{pctText(t.pct)}</b></div>
                <div><span>Who holds it</span><b class="hand">nunya</b></div>
              </div>
            </div>
            <p class="hint" style={{ margin: 0 }}>Read from this coin's Ring vault onchain. Transfers between holders inside the Ring don't touch the vault, so they never show up anywhere.</p>
          </section>

          <section class="panel">
            <h2>On pump.fun</h2>
            <div class="stat-rows">
              <div><span>Market cap</span><b class="num">{mcapText(t)}</b></div>
              <div><span>Status</span><b>{t.graduated ? "Graduated to PumpSwap" : "On the bonding curve"}</b></div>
            </div>
            <div class="curve" style={{ marginTop: 10 }}>
              <div class="curve-label"><span>Bonding curve</span><span class="num">{t.curveProgress === null ? "—" : `${Math.round(t.curveProgress * 100)}%`}</span></div>
              <div class="curve-bar big"><i style={{ width: `${(t.curveProgress ?? 0) * 100}%` }} /></div>
            </div>
            {(socials.description ?? t.description) && <p class="muted" style={{ margin: "18px 0 0" }}>{socials.description ?? t.description}</p>}
            {(socials.twitter || socials.telegram || (socials.website && !socials.website.includes(t.mint))) && (
              <div class="coin-actions" style={{ marginTop: 16 }}>
                {socials.twitter && <a class="link" href={socials.twitter} target="_blank" rel="noreferrer nofollow">X ↗</a>}
                {socials.telegram && <a class="link" href={socials.telegram} target="_blank" rel="noreferrer nofollow">Telegram ↗</a>}
                {socials.website && !socials.website.includes(t.mint) && <a class="link" href={socials.website} target="_blank" rel="noreferrer nofollow">Website ↗</a>}
              </div>
            )}
          </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
