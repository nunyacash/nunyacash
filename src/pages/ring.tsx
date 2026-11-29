import { useState } from "preact/hooks";
import { toast } from "../ui/toast";

/** The Ring on Elysium. Same page as before; unlocking shows "Ring loading.." until it's live. */
export function RingPage(_: { initialMint?: string }) {
  const [loading, setLoading] = useState(false);
  return (
    <div class="page">
      <div class="wrap">
        <div class="page-head">
          <p class="kicker" style={{ margin: 0 }}>Ring</p>
          <h1>Hide any token.</h1>
          <p>Any token on Elysium works here, not just nunya launches: HYPE, kHYPE, USDC, your bags. If a token has never been in the Ring, your first deposit sets up its vault. Unlocking signs one message, and your private keys stay in this tab.</p>
        </div>

        <div class="grid-2">
          <div class="panel form">
            <h2>Unlock the Ring</h2>
            <p class="muted" style={{ margin: 0 }}>Your wallet signs a plain message (free, no transaction) that creates your private Ring key. The first time, you'll also approve a small one-time setup so others can send to you privately.</p>
            <button class="btn primary" onClick={() => { setLoading(true); toast("Ring loading.."); }} disabled={loading} style={{ justifySelf: "start", minHeight: 52 }}>
              {loading ? "Ring loading.." : "Unlock with my wallet"}
            </button>
          </div>

          <div class="panel form">
            <h2 style={{ margin: 0 }}>Private balances</h2>
            <p class="muted" style={{ margin: 0 }}>Locked. Only you can see these once you unlock.</p>
            <p class="hint" style={{ margin: 0 }}>Outside observers see only that your wallet used the Ring, not these numbers.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
