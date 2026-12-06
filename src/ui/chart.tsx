// Market-cap charts drawn from the coin's own trades (see chain/trades.ts).
// Plain SVG: a line with a flat fill, a volume strip, and a crosshair.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Trade } from "../chain/trades";
import { ago } from "../lib/data";

export function money(v: number, usd: boolean): string {
  if (!isFinite(v)) return "—";
  if (!usd) return `${v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(2) : v.toFixed(3)} SOL`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(v >= 1e5 ? 0 : 1)}K`;
  return `$${v.toFixed(0)}`;
}

function changeText(a: number, b: number): { text: string; up: boolean } {
  if (!(a > 0)) return { text: "", up: true };
  const p = ((b - a) / a) * 100;
  return { text: `${p >= 0 ? "+" : ""}${Math.abs(p) >= 100 ? p.toFixed(0) : p.toFixed(1)}%`, up: p >= 0 };
}

/** A small line of the last few trades, for Explore cards. */
export function Sparkline({ trades, w = 120, h = 36 }: { trades: Trade[]; w?: number; h?: number }) {
  const pts = [...trades].reverse();
  if (pts.length < 2) return <div class="spark-empty" style={{ height: h }}>{pts.length ? "1 trade" : "No trades yet"}</div>;
  const vs = pts.map((t) => t.mcapSol);
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || hi || 1;
  const x = (i: number) => (i / (pts.length - 1)) * w;
  const y = (v: number) => h - 3 - ((v - lo) / span) * (h - 6);
  const d = pts.map((t, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(t.mcapSol).toFixed(1)}`).join("");
  const { up } = changeText(vs[0], vs[vs.length - 1]);
  return (
    <svg class={`spark ${up ? "up" : "down"}`} viewBox={`0 0 ${w} ${h}`} width={w} height={h} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d}L${w} ${h}L0 ${h}Z`} class="spark-fill" />
      <path d={d} class="spark-line" vector-effect="non-scaling-stroke" />
    </svg>
  );
}

export function sparkChange(trades: Trade[]): { text: string; up: boolean } {
  if (trades.length < 2) return { text: "", up: true };
  return changeText(trades[trades.length - 1].mcapSol, trades[0].mcapSol);
}

const FRAMES = [
  { id: "1h", label: "1H", sec: 3600 },
  { id: "6h", label: "6H", sec: 6 * 3600 },
  { id: "24h", label: "24H", sec: 86400 },
  { id: "all", label: "All", sec: Infinity },
] as const;
type Frame = (typeof FRAMES)[number]["id"];

/** The coin page's market-cap chart. `trades` are newest first. */
export function PriceChart({ trades, solUsd, loading, note }: { trades: Trade[]; solUsd: number | null; loading: boolean; note?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [frame, setFrame] = useState<Frame>("all");
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const usd = !!solUsd;
  const k = solUsd ?? 1;
  const now = Math.floor(Date.now() / 1000);
  const sec = FRAMES.find((f) => f.id === frame)!.sec;
  const pts = useMemo(() => [...trades].reverse().filter((t) => now - t.ts <= sec), [trades, frame, Math.floor(now / 30)]);
  const H = 300, VOL = 54, TOP = 14, RIGHT = 64, BOTTOM = 26;
  const plotW = w - RIGHT, plotH = H - VOL - TOP - BOTTOM;
  const t0 = pts.length ? (sec === Infinity ? pts[0].ts : now - sec) : now - 3600;
  const t1 = now;
  const vals = pts.map((p) => p.mcapSol * k);
  const lo0 = vals.length ? Math.min(...vals) : 0, hi0 = vals.length ? Math.max(...vals) : 1;
  const pad = (hi0 - lo0) * 0.12 || hi0 * 0.05 || 1;
  const lo = Math.max(0, lo0 - pad), hi = hi0 + pad;
  const X = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * plotW;
  const Y = (v: number) => TOP + plotH - ((v - lo) / (hi - lo || 1)) * plotH;

  const line = pts.map((p, i) => `${i ? "L" : "M"}${X(p.ts).toFixed(1)} ${Y(p.mcapSol * k).toFixed(1)}`).join("") + (pts.length ? `L${plotW} ${Y(vals[vals.length - 1]).toFixed(1)}` : "");
  const area = pts.length ? `${line}L${plotW} ${TOP + plotH}L${X(pts[0].ts).toFixed(1)} ${TOP + plotH}Z` : "";

  // Volume in ~56 buckets across the window.
  const NB = 56;
  const buckets = Array.from({ length: NB }, () => ({ buy: 0, sell: 0 }));
  for (const p of pts) {
    const b = Math.min(NB - 1, Math.max(0, Math.floor(((p.ts - t0) / Math.max(1, t1 - t0)) * NB)));
    if (p.buy) buckets[b].buy += p.sol; else buckets[b].sell += p.sol;
  }
  const vmax = Math.max(1e-9, ...buckets.map((b) => b.buy + b.sell));
  const bw = plotW / NB;

  const ticks = [0, 1, 2, 3].map((i) => lo + ((hi - lo) * (i + 0.5)) / 4);
  const timeTicks = [0.1, 0.4, 0.7, 0.95].map((f) => t0 + (t1 - t0) * f);
  const tlabel = (t: number) => {
    const d = new Date(t * 1000);
    return t1 - t0 > 2 * 86400 ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  };

  const last = vals[vals.length - 1];
  const ch = vals.length > 1 ? changeText(vals[0], last) : { text: "", up: true };
  const hp = hover !== null ? pts[hover] : null;

  const onMove = (e: PointerEvent) => {
    if (!pts.length) return;
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const t = t0 + ((e.clientX - r.left) / plotW) * (t1 - t0);
    let best = 0;
    for (let i = 0; i < pts.length; i++) if (Math.abs(pts[i].ts - t) < Math.abs(pts[best].ts - t)) best = i;
    setHover(best);
  };

  return (
    <div class="pchart">
      <div class="pchart-head">
        <div>
          <span class="pchart-label">{hp ? (hp.buy ? "Buy" : "Sell") + " · " + ago(hp.ts) : "Market cap"}</span>
          <div class="pchart-value">
            <b class="num">{hp ? money(hp.mcapSol * k, usd) : last !== undefined ? money(last, usd) : "—"}</b>
            {!hp && ch.text && <span class={`num ${ch.up ? "up" : "down"}`}>{ch.text}</span>}
            {hp && <span class="num faint">{hp.sol.toFixed(hp.sol < 1 ? 3 : 2)} SOL</span>}
          </div>
        </div>
        <div class="tabs small" role="tablist" aria-label="Time range">
          {FRAMES.map((f) => <button key={f.id} role="tab" aria-selected={frame === f.id} onClick={() => { setFrame(f.id); setHover(null); }}>{f.label}</button>)}
        </div>
      </div>
      <div class="pchart-box" ref={box}>
        {loading && !trades.length ? (
          <div class="skeleton" style={{ height: H }} />
        ) : pts.length < 1 ? (
          <div class="pchart-empty" style={{ height: H }}>{trades.length ? "No trades in this range. Try All." : "No trades yet. The chart starts with the first buy."}</div>
        ) : (
          <svg class={`pchart-svg ${ch.up ? "up" : "down"}`} width={w} height={H} viewBox={`0 0 ${w} ${H}`} onPointerMove={onMove as any} onPointerLeave={() => setHover(null)} role="img" aria-label={`Market cap chart, now ${money(last, usd)}`}>
            {ticks.map((v) => <g key={v}><line x1="0" x2={plotW} y1={Y(v)} y2={Y(v)} class="grid" /><text x={plotW + 8} y={Y(v) + 4} class="axis">{money(v, usd)}</text></g>)}
            {timeTicks.map((t) => <text key={t} x={X(t)} y={H - 8} class="axis" text-anchor="middle">{tlabel(t)}</text>)}
            <path d={area} class="pfill" />
            <path d={line} class="pline" />
            {buckets.map((b, i) => {
              const tot = b.buy + b.sell;
              if (!tot) return null;
              const hTot = (tot / vmax) * (VOL - 8);
              const hBuy = (b.buy / tot) * hTot;
              const y0 = H - BOTTOM;
              return <g key={i}><rect x={i * bw + 1} y={y0 - hTot} width={Math.max(1, bw - 2)} height={hTot - hBuy} class="vsell" /><rect x={i * bw + 1} y={y0 - hBuy} width={Math.max(1, bw - 2)} height={hBuy} class="vbuy" /></g>;
            })}
            {last !== undefined && <g><line x1="0" x2={plotW} y1={Y(last)} y2={Y(last)} class="lastline" /><rect x={plotW + 2} y={Y(last) - 10} width={RIGHT - 4} height={20} rx="3" class="lastbox" /><text x={plotW + 8} y={Y(last) + 4} class="lasttext">{money(last, usd)}</text></g>}
            {hp && (
              <g>
                <line x1={X(hp.ts)} x2={X(hp.ts)} y1={TOP} y2={H - BOTTOM} class="cross" />
                <circle cx={X(hp.ts)} cy={Y(hp.mcapSol * k)} r="4.5" class={hp.buy ? "dot buy" : "dot sell"} />
              </g>
            )}
          </svg>
        )}
      </div>
      {note && <p class="pchart-note">{note}</p>}
    </div>
  );
}

/** Launches per day over the last `days` days, as bars. */
export function LaunchChart({ times, days = 14 }: { times: (number | null)[]; days?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const day = 86400;
  const today = Math.floor(Date.now() / 1000 / day);
  const counts = Array.from({ length: days }, () => 0);
  for (const t of times) {
    if (!t) continue;
    const i = days - 1 - (today - Math.floor(t / day));
    if (i >= 0 && i < days) counts[i]++;
  }
  const max = Math.max(1, ...counts);
  const label = (i: number) => new Date((today - (days - 1 - i)) * day * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const shown = hover ?? days - 1;
  return (
    <div class="lchart">
      <div class="lchart-head">
        <span class="faint">Launches per day</span>
        <span><b class="num">{counts[shown]}</b> <span class="faint">{hover === null ? "today" : label(shown)}</span></span>
      </div>
      <div class="lchart-bars" onPointerLeave={() => setHover(null)} role="img" aria-label={`Launches over the last ${days} days: ${counts.reduce((a, b) => a + b, 0)}`}>
        {counts.map((c, i) => (
          <div key={i} class={`lbar ${i === shown ? "on" : ""}`} onPointerEnter={() => setHover(i)}>
            <i style={{ height: `${c ? Math.max(6, (c / max) * 100) : 2}%` }} />
          </div>
        ))}
      </div>
      <div class="lchart-axis faint"><span>{label(0)}</span><span>Today</span></div>
    </div>
  );
}
