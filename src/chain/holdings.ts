// Any SPL / Token-2022 token: what a wallet holds, plus names and logos.
// The Ring isn't limited to nunya launches. Any mint can get a Ring vault
// (permissionless, one-time) and then be deposited, sent and withdrawn.
import { rpc } from "./rpc";
import { TOKEN_2022, TOKEN_LEGACY } from "./config";
import { assets, imageOf } from "./explore";
import { SOL_ASSET, WSOL_MINT } from "./popular";

export interface TokenMeta { mint: string; name: string; symbol: string; image?: string }
export interface Holding extends TokenMeta { ui: number; raw: bigint; decimals: number; program: string }

const metaCache = new Map<string, TokenMeta>();

/** Names, tickers and logos for any mints (Helius DAS), cached for the session. */
export async function tokenMeta(mints: string[]): Promise<Map<string, TokenMeta>> {
  if (mints.includes(SOL_ASSET) && !metaCache.has(SOL_ASSET)) {
    const w = await tokenMeta([WSOL_MINT]);
    metaCache.set(SOL_ASSET, { mint: SOL_ASSET, symbol: "SOL", name: "Solana", image: w.get(WSOL_MINT)?.image });
  }
  const missing = [...new Set(mints)].filter((m) => !metaCache.has(m));
  if (missing.length) {
    const found = await assets(missing).catch(() => new Map<string, any>());
    for (const m of missing) {
      const a = found.get(m);
      const md = a?.content?.metadata ?? {};
      const symbol = String(md.symbol || a?.token_info?.symbol || "").trim().slice(0, 12);
      const name = String(md.name || "").trim().slice(0, 40);
      metaCache.set(m, { mint: m, symbol, name: name || symbol, image: imageOf(a) });
    }
  }
  return new Map(mints.map((m) => [m, metaCache.get(m) ?? { mint: m, name: "", symbol: "" }]));
}

type Parsed = { account: { owner: string; data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number; uiAmount: number | null } } } } } };

/** Every fungible token the wallet holds (legacy SPL and Token-2022), biggest first by count of tokens. */
export async function walletHoldings(owner: string): Promise<Holding[]> {
  const lamports = rpc<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }]).then((r) => r.value).catch(() => 0);
  const lists = await Promise.all(
    [TOKEN_LEGACY, TOKEN_2022].map((programId) =>
      rpc<{ value: Parsed[] }>("getTokenAccountsByOwner", [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }])
        .then((r) => r.value.map((v) => ({ ...v, program: programId })))
        .catch(() => [] as (Parsed & { program: string })[]),
    ),
  );
  const by = new Map<string, { raw: bigint; decimals: number; program: string }>();
  for (const acc of lists.flat()) {
    const info = acc.account.data.parsed?.info;
    if (!info?.mint) continue;
    const raw = BigInt(info.tokenAmount.amount || "0");
    if (raw === 0n) continue;
    const cur = by.get(info.mint);
    by.set(info.mint, { raw: (cur?.raw ?? 0n) + raw, decimals: info.tokenAmount.decimals, program: acc.program });
  }
  // Skip NFTs (0 decimals, exactly 1 held).
  const mints = [...by.entries()].filter(([, v]) => !(v.decimals === 0 && v.raw === 1n)).map(([m]) => m);
  const meta = await tokenMeta([...mints, SOL_ASSET]);
  const sol = await lamports;
  const solRow: Holding[] = sol > 0 ? [{ ...meta.get(SOL_ASSET)!, raw: BigInt(sol), decimals: 9, program: "native", ui: sol / 1e9 }] : [];
  return solRow.concat(mints
    .map((m) => {
      const v = by.get(m)!;
      return { ...meta.get(m)!, raw: v.raw, decimals: v.decimals, program: v.program, ui: Number(v.raw) / 10 ** v.decimals };
    })
    .sort((a, b) => Number(!!b.symbol) - Number(!!a.symbol) || b.ui - a.ui));
}
