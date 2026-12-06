// Buy and sell a nunya coin on its pump.fun bonding curve without leaving the site.
import { useEffect, useState } from "preact/hooks";
import { useSignal } from "../lib/store";
import { availableWallets, connect, walletState } from "../chain/wallet";
import { toast, errText } from "./toast";
import { fmt } from "../lib/data";
import type { NunyaToken } from "../chain/explore";

type Side = "buy" | "sell";
const pump = () => import("../chain/pump");

export function TradePanel({ t, onTraded }: { t: NunyaToken; onTraded: () => void }) {
  const wallet = useSignal(walletState);
  const wallets = useSignal(availableWallets);
  const [side, setSide] = useState<Side>("buy");
  const [amount, setAmount] = useState("");
  const [slip, setSlip] = useState(() => { try { return Number(localStorage.getItem("nunya.slip")) || 10; } catch { return 10; } });
  const [quote, setQuote] = useState<number | null>(null);
  const [bal, setBal] = useState<{ sol: number; tokens: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => { try { localStorage.setItem("nunya.slip", String(slip)); } catch { /* ignore */ } }, [slip]);
  useEffect(() => { setAmount(""); setQuote(null); }, [side]);

  useEffect(() => {
    if (!wallet) { setBal(null); return; }
    let live = true;
    pump().then((m) => m.balancesFor(wallet.address, t.mint)).then((b) => live && setBal(b)).catch(() => {});
    return () => { live = false; };
  }, [wallet?.address, t.mint, tick]);

  const n = Number(amount);
  useEffect(() => {
    if (!(n > 0)) { setQuote(null); return; }
    let live = true;
    const id = setTimeout(() => {
      pump().then((m) => (side === "buy" ? m.quoteBuy(t.mint, n) : m.quoteSell(t.mint, n))).then((q) => live && setQuote(q)).catch(() => live && setQuote(null));
    }, 250);
    return () => { live = false; clearTimeout(id); };
  }, [amount, side, t.mint]);

  if (t.graduated) {
    return (
      <section class="panel trade">
        <h2>Trade</h2>
        <p class="muted" style={{ margin: "0 0 14px" }}>${t.symbol} filled its bonding curve and moved to PumpSwap, so it trades there now.</p>
        <a class="btn primary" style={{ width: "100%" }} href={`https://pump.fun/coin/${t.mint}`} target="_blank" rel="noreferrer">Trade on pump.fun ↗</a>
      </section>
    );
  }

  const maxSol = bal ? Math.max(0, bal.sol - 0.01) : 0; // leave a little for fees
  const over = side === "buy" ? !!bal && n > maxSol : !!bal && n > bal.tokens;
  const presets = side === "buy" ? ["0.1", "0.5", "1"] : ["25", "50", "100"];

  const go = async () => {
    if (!(n > 0) || busy) return;
    setBusy(true);
    try {
      const m = await pump();
      const sig = side === "buy" ? await m.buyCoin(t.mint, n, slip) : await m.sellCoin(t.mint, n, slip);
      toast(side === "buy" ? `Bought $${t.symbol}` : `Sold $${t.symbol}`, "ok", { href: `https://solscan.io/tx/${sig}`, label: "View" });
      setAmount("");
      setTick((x) => x + 1);
      onTraded();
    } catch (e) {
      const msg = errText(e);
      toast(/slippage|TooMuchSolRequired|TooLittleSolReceived|6002|6003/i.test(msg) ? "The price moved past your slippage. Try again or raise slippage." : msg, "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="panel trade">
      <div class="trade-top">
        <div class="seg2" role="tablist" aria-label="Buy or sell">
          <button role="tab" aria-selected={side === "buy"} class="b" onClick={() => setSide("buy")}>Buy</button>
          <button role="tab" aria-selected={side === "sell"} class="s" onClick={() => setSide("sell")}>Sell</button>
        </div>
        <label class="slip">Slippage
          <select class="input" value={slip} onChange={(e) => setSlip(Number((e.currentTarget as HTMLSelectElement).value))}>
            {[1, 3, 5, 10, 15, 25].map((s) => <option key={s} value={s}>{s}%</option>)}
          </select>
        </label>
      </div>

      <label class="trade-field">
        <span class="trade-field-top">
          <span>{side === "buy" ? "You pay" : "You sell"}</span>
          {bal && <span class="faint num">Balance: {side === "buy" ? `${bal.sol.toFixed(3)} SOL` : `${fmt(bal.tokens)} $${t.symbol}`}</span>}
        </span>
        <span class="trade-input">
          <input class="input mono" inputMode="decimal" placeholder="0.0" value={amount}
            onInput={(e) => setAmount((e.currentTarget as HTMLInputElement).value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1"))} />
          <b>{side === "buy" ? "SOL" : `$${t.symbol}`}</b>
        </span>
      </label>

      <div class="quick">
        {presets.map((p) => (
          <button key={p} class="btn small ghost" disabled={side === "sell" && !bal?.tokens}
            onClick={() => setAmount(side === "buy" ? p : bal ? String(Math.floor(bal.tokens * Number(p)) / 100) : "")}>
            {side === "buy" ? `${p} SOL` : p === "100" ? "Max" : `${p}%`}
          </button>
        ))}
      </div>

      <div class="trade-quote">
        <span>You get about</span>
        <b class="num">{quote === null ? "—" : side === "buy" ? `${fmt(quote)} $${t.symbol}` : `${quote.toFixed(4)} SOL`}</b>
      </div>

      {!wallet ? (
        wallets.length === 0 ? (
          <p class="hint" style={{ margin: 0 }}>Install Phantom, Solflare or Backpack to trade here.</p>
        ) : (
          <div class="trade-connect">
            {wallets.slice(0, 3).map((x) => (
              <button key={x.name} class="btn" onClick={() => connect(x).catch((e) => toast(errText(e), "err"))}>
                {x.icon && <img src={x.icon} alt="" width={20} height={20} />}Connect {x.name}
              </button>
            ))}
          </div>
        )
      ) : (
        <button class={`btn trade-go ${side}`} disabled={!(n > 0) || busy || over} onClick={go}>
          {busy ? "Confirm in your wallet…" : over ? "Not enough balance" : side === "buy" ? `Buy $${t.symbol}` : `Sell $${t.symbol}`}
        </button>
      )}
      <p class="hint" style={{ margin: 0 }}>
        Trades go straight to pump.fun's bonding curve, with pump.fun's usual fees. {side === "sell" && "Only tokens in your wallet can be sold; anything inside the Ring has to be withdrawn first."}
      </p>
    </section>
  );
}
