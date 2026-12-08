a'aas
# nunyasddss
dss
aaa


How much did you send? nunya.

Launch coins on pump.fun, then move them through Helius Solana Privacy Rings with the coin and amount encrypted.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
```

`.env` holds `HELIUS_API_KEY`, `PINATA_JWT` and `VITE_NUNYA_FEE_WALLET`. It's read only by the server-side proxy (`server/proxy.ts`) and never shipped to the browser.

## Deploy (Vercel)

1. Push the repo (`.env` is gitignored).
2. In Vercel, add `HELIUS_API_KEY`, `PINATA_JWT` and `VITE_NUNYA_FEE_WALLET` under Environment Variables.
3. Deploy. `vercel.json` routes `/api/*` to the edge function in `api/proxy.ts` and sets security headers.

## How it's wired

| Piece | File |
| --- | --- |
| pump.fun launch (IPFS metadata, `create_v2` + optional dev buy) | `src/chain/pump.ts` |
| Ring unlock / deposit / transfer / withdraw | `src/chain/ring.ts` (`@heliuslabs/zolana`) |
| Ring explorer (registry accounts, vault % of supply, live tx feed) | `src/chain/explore.ts` |
| Wallets (Phantom, Solflare, Backpack via Wallet Standard) | `src/chain/wallet.ts` |
| 3D hero | `src/hero/scene.ts` (three.js) |
| API proxy: Helius RPC (method allowlist + caching), Pinata IPFS uploads, Ring indexer/prover | `server/proxy.ts` |

## Your token + socials

Optional, shown in the hero (the CA decrypts itself on load), nav and footer: `VITE_TOKEN_CA`, `VITE_TOKEN_TICKER`, `VITE_TWITTER_URL`, `VITE_TELEGRAM_URL`, `VITE_DISCORD_URL`. Redeploy after changing them.

## Launch fee and Explore

Every launch pays `VITE_LAUNCH_FEE_SOL` (default 0.02 SOL) to `VITE_NUNYA_FEE_WALLET`, in the same transaction that opens the coin's Ring vault. Explore lists nunya tokens by reading that wallet's history, so:

- **Set `VITE_NUNYA_FEE_WALLET` in `.env` (and in Vercel) before launching.** Launching is disabled until it's set.
- Use a wallet you control and don't change it later, or earlier launches drop off Explore.

## Notes

- Mainnet only. Helius Privacy Rings are beta: test with small amounts.
- Ring transactions use Solana's version 1 transaction format. A wallet that can't sign v1 will fail on deposit, transfer and withdraw.
- Fee distribution (40 / 40 / 20) is documented in the app but not implemented.

## Brand assets

`brand/` renders the profile picture and banner from the same 3D scene. With `npm run dev` running, open `/brand/index.html?a=pfp` or `?a=banner`.





