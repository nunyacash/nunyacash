<p align="center">
  <img src="public/favicon.svg" width="72" height="72" alt="nunya" />
</p>

<h1 align="center">nunya.</h1>

<p align="center">
  <strong>launch on pump.fun. move it privately.</strong><br />
  A pump.fun launchpad and a private balance for any Solana token, built on Helius Solana Privacy Rings.
</p>

<p align="center">
  <a href="https://nunya.cash">nunya.cash</a> ·
  <a href="https://x.com/nunya_cash">@nunya_cash</a> ·
  <a href="https://www.helius.dev/docs/privacy">Helius Privacy Rings</a>
</p>

---

## What it does

| | |
| --- | --- |
| **Launch** | Create a coin on pump.fun from your own wallet: its own bonding curve, its own public chart. The same approval opens the coin's Ring vault and lists it on Explore. |
| **Deposit** | Move any Solana token (SPL or Token-2022) from your wallet into your Ring balance, including coins that never launched here. |
| **Send** | Transfer inside the Ring. The chain sees two wallets and a fee; the coin and the amount are encrypted. |
| **Withdraw** | Move tokens back out to a normal token account whenever you want. |
| **Trade** | Every coin page has a live market-cap chart, recent trades, and buy/sell on the bonding curve. |
| **Explore** | Every nunya launch, with how much of its supply sits inside the Ring, read straight from Solana. |

## How the privacy works

1. **Your Ring key.** Your wallet signs one plain message. The signature is hashed with SHA-256 and used as the seed of an Ed25519 key. The key stays in your browser tab, and the same wallet always derives the same key.
2. **Encrypted notes.** Tokens inside the Ring are held as encrypted notes only your Ring key can read. A transfer spends old notes and writes new ones, so the coin and amount never appear onchain in the clear.
3. **Zero-knowledge proofs.** Each transfer and withdrawal carries a proof that the notes exist, belong to the sender and haven't been spent, without revealing them.
4. **Attested prover.** Proofs are built by Helius's prover inside an AWS Nitro enclave. nunya verifies Helius's signed policy file first, and the SDK checks the enclave's attestation against it.

**What stays public:** the wallets on each transaction, network fees, deposits and withdrawals into a coin's vault, and all pump.fun trading. For coins with few Ring users, timing can sometimes link a deposit to a withdrawal. More holders in the Ring means more cover.

## Verify it yourself

You shouldn't have to take our word for any of this.

- **The prover policy.** Run the Helius policy check from the home page or from the connection check on the Ring page. It runs in your browser.
- **Launches and fees.** Every launch pays its fee to the nunya fee wallet in the same transaction that creates the coin, so the full list is public on Solscan.
- **Explore numbers.** The Ring percentages and charts are read from Solana on every load. There is no database and nothing self-reported.
- **This code.** What runs on nunya.cash is built from this repository.

## Built with

| Piece | Where |
| --- | --- |
| pump.fun launch (IPFS metadata, `create_v2`, optional dev buy) and trading | [`src/chain/pump.ts`](src/chain/pump.ts) via `@pump-fun/pump-sdk` |
| Ring unlock, deposit, transfer, withdraw | [`src/chain/ring.ts`](src/chain/ring.ts) via `@heliuslabs/zolana` |
| Prover policy check | [`src/chain/tee-policy.ts`](src/chain/tee-policy.ts) |
| Charts and recent trades (pump.fun `TradeEvent`s decoded from transaction logs) | [`src/chain/trades.ts`](src/chain/trades.ts) |
| Explore (launch list, Ring % of supply) | [`src/chain/explore.ts`](src/chain/explore.ts) |
| Wallets (Phantom, Solflare, Backpack via Wallet Standard) | [`src/chain/wallet.ts`](src/chain/wallet.ts) |
| 3D Ring hero | [`src/hero/scene.ts`](src/hero/scene.ts) (three.js) |
| API proxy: RPC method allowlist and caching, IPFS uploads, Ring indexer and prover | [`server/proxy.ts`](server/proxy.ts) |

Front end: Vite, Preact, three.js, GSAP and Lenis. Hosted on Vercel, with the API on the edge runtime.

## Run it locally

```sh
npm install
cp .env.example .env   # then fill it in
npm run dev            # http://localhost:5173
```

## Configuration

Set these in `.env` for local work, and under **Vercel → Settings → Environment Variables** for production. Real values never go in this repository.

| Variable | Needed | What it is |
| --- | --- | --- |
| `HELIUS_API_KEY` | Yes | Helius key for RPC and the Ring. **Server-only**, never sent to the browser. |
| `PINATA_JWT` | Yes | Pinata token for coin images and metadata. **Server-only.** Mark it *Sensitive* in Vercel. |
| `VITE_NUNYA_FEE_WALLET` | Yes | Public address that receives launch fees. Explore finds launches through it, so don't change it once set. |
| `VITE_LAUNCH_FEE_SOL` | No | Launch fee in SOL. Default `0.02`. |
| `SITE_URL` | No | Your domain, used in coin metadata and as the default website for coins launched without one. Default `https://nunya.cash`. |
| `VITE_TOKEN_TICKER` | No | Ticker shown next to the contract address. Default `NUNYA`. |
| `VITE_TELEGRAM_URL`, `VITE_DISCORD_URL` | No | Footer links. Left empty, they're hidden. |

Only `VITE_` variables reach the browser, and those are public on purpose. Keys stay in the proxy.

## Security

- No private keys, seed phrases or API keys live in this repo or its history. `.env` is gitignored.
- nunya never holds your funds or your keys. Every transaction is signed in your own wallet, and your Ring key is derived in your browser tab.
- The API proxy only forwards an allowlist of RPC methods (reads, plus sending transactions you've already signed). Security headers and the CSP are set in [`vercel.json`](vercel.json).
- Found a problem? DM [@nunya_cash](https://x.com/nunya_cash) instead of opening a public issue.

## Status.

- **Mainnet, beta.** Helius Privacy Rings are new and still labelled beta. Start with small amounts.
- Ring transactions use Solana's version 1 transaction format. If your wallet can't sign one, try another wallet or update it.
- The 40 / 40 / 20 fee split in the docs isn't automated yet.

---

<p align="center"><sub>nunya isn't affiliated with Helius or pump.fun. Nothing here is financial advice.</sub></p>
