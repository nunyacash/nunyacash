import { useEffect, useState } from "preact/hooks";
import { useSignal } from "../lib/store";
import { tokensSig, loadTokens, fmt, pctText, ago } from "../lib/data";
import { RingGauge, TokenImage } from "../ui/token-card";
import { shortAddr } from "../chain/wallet";
import { toast } from "../ui/toast";
import type { Socials, VaultMove } from "../chain/explore";

export function Coin({ mint }: { mint?: string }) {
  const tokens = useSignal(tokensSig);
  const [socials, setSocials] = useState<Socials>({});
  const [moves, setMoves] = useState<VaultMove[] | null>(null);
  const [movesErr, setMovesErr] = useState(false);

  useEffect(() => { loadTokens(); }, []);
  const t = tokens.data.find((x) => x.mint === mint);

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
          <div class="empty big-empty">
            <h2>That's not a nunya token.</h2>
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
        <a class="back" href="#explore">← All nunya tokens</a>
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
            <a class="btn primary" href={`https://pump.fun/coin/${t.mint}`} target="_blank" rel="noreferrer">Trade on pump.fun</a>
            <a class="btn" href={`#ring-${t.mint}`}>Go private</a>
          </div>
        </header>

        <div class="coin-grid">
          <section class="panel ring-panel">
            <h2>Inside the Ring</h2>
            <div class="ring-panel-body">
              <RingGauge pct={t.pct} size={200} />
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
              <div><span>Market cap</span><b class="num">{t.marketCapSol === null ? "—" : `${fmt(t.marketCapSol)} SOL`}</b></div>
              <div><span>Status</span><b>{t.graduated ? "Graduated to PumpSwap" : "On the bonding curve"}</b></div>
            </div>
            <div class="curve" style={{ marginTop: 10 }}>
              <div class="curve-label"><span>Bonding curve</span><span class="num">{t.curveProgress === null ? "—" : `${Math.round(t.curveProgress * 100)}%`}</span></div>
              <div class="curve-bar big"><i style={{ width: `${(t.curveProgress ?? 0) * 100}%` }} /></div>
            </div>
            {(socials.description ?? t.description) && <p class="muted" style={{ margin: "18px 0 0" }}>{socials.description ?? t.description}</p>}
            {(socials.twitter || socials.telegram || socials.website) && (
              <div class="coin-actions" style={{ marginTop: 16 }}>
                {socials.twitter && <a class="btn small" href={socials.twitter} target="_blank" rel="noreferrer nofollow">X</a>}
                {socials.telegram && <a class="btn small" href={socials.telegram} target="_blank" rel="noreferrer nofollow">Telegram</a>}
                {socials.website && <a class="btn small" href={socials.website} target="_blank" rel="noreferrer nofollow">Website</a>}
              </div>
            )}
          </section>

          <section class="panel activity">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
              <h2>Ring door</h2>
              {moves && moves.length > 0 && <span class="faint num">+{fmt(ins)} in · −{fmt(outs)} out (last {moves.length})</span>}
            </div>
            <p class="muted" style={{ margin: "0 0 14px" }}>Deposits and withdrawals are public. What happens between them is nunya.</p>
            {moves === null && !movesErr ? (
              <div class="skeleton" style={{ minHeight: 140 }} />
            ) : movesErr ? (
              <div class="empty" style={{ padding: 20 }}>Couldn't load activity.</div>
            ) : moves!.length === 0 ? (
              <div class="empty" style={{ padding: 20 }}>Nobody has gone private with ${t.symbol} yet. <a href={`#ring-${t.mint}`}>Be first.</a></div>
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
      </div>
    </div>
  );
}
