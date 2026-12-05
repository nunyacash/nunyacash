import { LAUNCH_FEE_SOL } from "../chain/config";
const SECTIONS = [
  ["what", "What nunya is"],
  ["flow", "The flow"],
  ["privacy", "What's private"],
  ["tracking", "Explore"],
  ["fees", "Fees"],
  ["notes", "Good to know"],
] as const;

export function Docs() {
  return (
    <div class="page">
      <div class="wrap">
        <div class="page-head">
          <p class="kicker" style={{ margin: 0 }}>Docs</p>
          <h1>The short version.</h1>
        </div>
        <div class="docs">
          <nav aria-label="Docs sections">
            {SECTIONS.map(([id, label]) => <a key={id} href={`#docs`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); }}>{label}</a>)}
          </nav>
          <article>
            <section id="what">
              <h2>What nunya is</h2>
              <p>A launchpad for pump.fun coins, and a private balance for any Solana token, powered by Helius Solana Privacy Rings. Coins launch normally on pump.fun. Any token, launched here or not, can then move through the Ring privately.</p>
            </section>

            <section id="flow">
              <h2>The flow</h2>
              <p><strong>Launch → deposit → transfer → withdraw.</strong></p>
              <ol>
                <li><strong>Launch.</strong> Creates the coin on pump.fun from your wallet, with its own bonding curve, trading and public history. The same wallet approval opens the coin's Ring vault and lists it on Explore.</li>
                <li><strong>Deposit.</strong> Move tokens from your wallet into your Ring balance. <strong>This works with any Solana token</strong> (SPL or Token-2022), not only coins launched here. If a token has never been in the Ring, the first deposit creates its vault (one extra approval, small network fee).</li>
                <li><strong>Transfer.</strong> Send to another wallet inside the Ring with the coin and amount encrypted.</li>
                <li><strong>Withdraw.</strong> Move tokens back out to a normal token account.</li>
              </ol>
            </section>

            <section id="privacy">
              <h2>What's private</h2>
              <table>
                <thead><tr><th>Thing</th><th>Visible onchain?</th></tr></thead>
                <tbody>
                  <tr><td>Wallet addresses</td><td>Yes</td></tr>
                  <tr><td>Deposits and withdrawals</td><td>Yes</td></tr>
                  <tr><td>Coin inside a Ring transfer</td><td>No, encrypted</td></tr>
                  <tr><td>Amount inside a Ring transfer</td><td>No, encrypted</td></tr>
                </tbody>
              </table>
              <p>For coins with only a few Ring users, people can sometimes guess by matching deposit and withdrawal timing. More holders in the Ring means more cover.</p>
            </section>

            <section id="tracking">
              <h2>Explore</h2>
              <p>Every coin launched on nunya is listed automatically, read straight from Solana. For each one, nunya reads its Ring vault and shows how much of the total supply is held inside the Ring. No database, nothing self-reported.</p>
            </section>

            <section id="fees">
              <h2>Fees</h2>
              <p><strong>Launching costs {LAUNCH_FEE_SOL} SOL</strong>, paid to nunya in the same transaction that creates the coin, on top of Solana and pump.fun's own costs.</p>
              <p>Platform fees follow a fixed split:</p>
              <div class="split" role="img" aria-label="40% launcher, 40% coin holders, 20% nunya token holders">
                <div>40% launcher</div><div>40% coin holders</div><div>20% nunya holders</div>
              </div>
              <ul>
                <li><strong>40%</strong> to the coin's launcher.</li>
                <li><strong>40%</strong> to enrolled holders of that coin.</li>
                <li><strong>20%</strong> to enrolled holders of the nunya platform token.</li>
              </ul>
              <p>Payouts are designed to go out as encrypted Ring transfers, with cover transfers so individual payouts are harder to pick out. <strong>Automated fee distribution is not live yet.</strong></p>
            </section>

            <section id="notes" style={{ borderBottom: 0 }}>
              <h2>Good to know</h2>
              <ul>
                <li>Helius Privacy Rings are new and still labeled beta. Start with small amounts.</li>
                <li>Ring transactions use Solana's newer transaction format. If your wallet won't sign one, try another wallet or update it.</li>
                <li>Private transfers go to Ring addresses. Unlocking on nunya.cash (one free signature) gives your wallet its own Ring address, shown on the Ring page. Share that one to get paid privately.</li>
                <li>nunya isn't affiliated with Helius or pump.fun.</li>
              </ul>
            </section>
          </article>
        </div>
      </div>
    </div>
  );
}
