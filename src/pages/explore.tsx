import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useSignal } from "../lib/store";
import { tokensSig, loadTokens, fmt, pctText, ago } from "../lib/data";
import { RingGauge, TokenCard, TokenImage } from "../ui/token-card";
import type { NunyaToken } from "../chain/explore";

type Sort = "new" | "private" | "mcap" | "graduating";
const SORTS: { id: Sort; label: string }[] = [
  { id: "new", label: "Newest" },
  { id: "private", label: "Most private" },
  { id: "mcap", label: "Market cap" },
  { id: "graduating", label: "About to graduate" },
];

const BY: Record<Sort, (a: NunyaToken, b: NunyaToken) => number> = {
  new: (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0),
  private: (a, b) => b.pct - a.pct,
  mcap: (a, b) => (b.marketCapSol ?? -1) - (a.marketCapSol ?? -1),
  graduating: (a, b) => (b.curveProgress ?? 0) - (a.curveProgress ?? 0),
};

function Quietest({ t }: { t: NunyaToken }) {
  return (
    <a class="feature" href={`#coin-${t.mint}`}>
      <div class="feature-gauge"><RingGauge pct={t.pct} size={168} /></div>
      <div class="feature-body">
        <p class="kicker" style={{ margin: 0 }}>Quietest coin right now</p>
        <div class="feature-id">
          <TokenImage t={t} size={64} radius={18} />
          <div>
            <h2>{t.name}</h2>
            <span class="faint">${t.symbol} · launched {ago(t.createdAt) || "recently"}</span>
          </div>
        </div>
        <p class="muted" style={{ margin: 0 }}>
          <b style={{ color: "var(--bone)" }}>{pctText(t.pct)}</b> of its supply is inside the Ring. Who holds it and how much they're moving? nunya.
        </p>
      </div>
    </a>
  );
}

export function Explore() {
  const tokens = useSignal(tokensSig);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>(() => {
    try { return (localStorage.getItem("nunya.sort") as Sort) || "new"; } catch { return "new"; }
  });
  const known = useRef<Set<string> | null>(null);

  useEffect(() => {
    loadTokens();
    const t = setInterval(() => loadTokens(true), 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { try { localStorage.setItem("nunya.sort", sort); } catch { /* ignore */ } }, [sort]);

  // Coins that appeared since the first load get a highlight.
  const fresh = useMemo(() => {
    const now = new Set(tokens.data.map((t) => t.mint));
    if (!known.current && tokens.state === "ok") { known.current = now; return new Set<string>(); }
    const f = new Set<string>();
    if (known.current) for (const m of now) if (!known.current.has(m)) f.add(m);
    return f;
  }, [tokens.data]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let l = tokens.data;
    if (needle) l = l.filter((t) => t.name.toLowerCase().includes(needle) || t.symbol.toLowerCase().includes(needle) || t.mint.toLowerCase().startsWith(needle) || t.creator.toLowerCase().startsWith(needle));
    if (sort === "graduating") l = l.filter((t) => !t.graduated);
    return [...l].sort(BY[sort]);
  }, [tokens.data, q, sort]);

  const all = tokens.data;
  const graduated = all.filter((t) => t.graduated).length;
  const avg = all.length ? all.reduce((n, t) => n + t.pct, 0) / all.length : 0;
  const today = all.filter((t) => t.createdAt && Date.now() / 1000 - t.createdAt < 86400).length;
  const quietest = [...all].sort(BY.private)[0];
  const loading = tokens.state === "loading" && !all.length;

  return (
    <div class="page">
      <div class="wrap">
        <div class="explore-head">
          <div class="page-head" style={{ margin: 0 }}>
            <p class="kicker" style={{ margin: 0 }}>Explore</p>
            <h1>Every nunya token.</h1>
            <p>Every coin launched on nunya, read live from Solana. Each one shipped with a Helius Ring vault, so holders can go private from block one.</p>
          </div>
          <dl class="kpis">
            <div><dt>Launched</dt><dd class="num">{loading ? "—" : fmt(all.length, 0)}</dd></div>
            <div><dt>Last 24h</dt><dd class="num">{loading ? "—" : fmt(today, 0)}</dd></div>
            <div><dt>Graduated</dt><dd class="num">{loading ? "—" : fmt(graduated, 0)}</dd></div>
            <div><dt>Avg. in Ring</dt><dd class="num">{loading ? "—" : pctText(avg)}</dd></div>
          </dl>
        </div>

        {quietest && quietest.pct > 0 && !q && <Quietest t={quietest} />}

        <div class="toolbar sticky-bar">
          <div class="tabs" role="tablist" aria-label="Sort">
            {SORTS.map((s) => (
              <button key={s.id} role="tab" aria-selected={sort === s.id} onClick={() => setSort(s.id)}>{s.label}</button>
            ))}
          </div>
          <label class="sr" for="q">Search</label>
          <input id="q" class="input search" type="search" placeholder="Search name, ticker, mint or creator" value={q} onInput={(e) => setQ((e.currentTarget as HTMLInputElement).value)} />
          <span class="refresh faint" aria-live="polite">
            <span class={`live-dot ${tokens.state === "loading" ? "busy" : ""}`} /> {tokens.state === "loading" ? "Updating…" : tokens.at ? `Live · updated ${ago(Math.floor(tokens.at / 1000)) || "just now"}` : ""}
          </span>
        </div>

        {loading ? (
          <div class="tgrid">{Array.from({ length: 6 }, (_, i) => <div class="skeleton" key={i} style={{ minHeight: 250 }} />)}</div>
        ) : tokens.state === "err" && !all.length ? (
          <div class="empty">Couldn't read Solana right now. <button class="btn small" onClick={() => loadTokens(true)}>Try again</button></div>
        ) : all.length === 0 ? (
          <div class="empty big-empty">
            <div class="empty-ring" aria-hidden="true" />
            <h2>No nunya tokens yet.</h2>
            <p class="muted">The first coin launched here shows up right here, Ring vault and all.</p>
            <a class="btn primary" href="#launch">Launch the first one</a>
          </div>
        ) : list.length === 0 ? (
          <div class="empty">Nothing matches “{q}”.</div>
        ) : (
          <div class="tgrid">{list.map((t) => <TokenCard key={t.mint} t={t} fresh={fresh.has(t.mint)} />)}</div>
        )}
      </div>
    </div>
  );
}
