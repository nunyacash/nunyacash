import { useState } from "preact/hooks";
import type { NunyaToken } from "../chain/explore";
import { ago, fmt, pctText } from "../lib/data";
import { shortAddr } from "../chain/wallet";

/** The brand's ring as a gauge: how much of the supply sits inside the Ring. */
export function RingGauge({ pct, size = 58, label = true }: { pct: number; size?: number; label?: boolean }) {
  const r = 22, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return (
    <div class="gauge" style={{ width: size, height: size }} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p} aria-label={`${pctText(p)} of supply in the Ring`}>
      <svg viewBox="0 0 56 56" width={size} height={size} aria-hidden="true">
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--ink-3)" stroke-width="6" />
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--ember)" stroke-width="6" stroke-linecap="round"
          stroke-dasharray={`${(p / 100) * c} ${c}`} transform="rotate(-90 28 28)" class="gauge-arc" style={{ "--c": c } as any} />
      </svg>
      {label && <span class="num">{p === 0 ? 0 : p >= 10 ? Math.round(p) : p.toFixed(p < 1 ? 1 : 0)}<small>%</small></span>}
    </div>
  );
}

export function TokenImage({ t, size = 56, radius = 14 }: { t: Pick<NunyaToken, "image" | "symbol">; size?: number; radius?: number }) {
  const [bad, setBad] = useState(false);
  const style = { width: size, height: size, borderRadius: radius };
  if (!t.image || bad) {
    return <div class="timg fallback" style={{ ...style, fontSize: size * 0.34 }} aria-hidden="true">{t.symbol.slice(0, 2)}</div>;
  }
  return <img class="timg" src={t.image} alt="" width={size} height={size} style={style} loading="lazy" referrerpolicy="no-referrer" onError={() => setBad(true)} />;
}

export function TokenCard({ t, fresh }: { t: NunyaToken; fresh?: boolean }) {
  return (
    <a class={`tcard ${fresh ? "fresh" : ""}`} href={`#coin-${t.mint}`}>
      <div class="tcard-top">
        <TokenImage t={t} />
        <div class="tcard-id">
          <div class="tcard-name">{t.name}</div>
          <div class="tcard-sym">${t.symbol} <span class="faint">· {ago(t.createdAt) || "just now"}</span></div>
        </div>
        <RingGauge pct={t.pct} />
      </div>
      {t.description && <p class="tcard-desc">{t.description}</p>}
      <div class="tcard-stats">
        <div><span>Market cap</span><b class="num">{t.marketCapSol === null ? "—" : `${fmt(t.marketCapSol)} SOL`}</b></div>
        <div><span>In the Ring</span><b class="num">{fmt(t.inRing)}</b></div>
      </div>
      <div class="curve">
        <div class="curve-label"><span>{t.graduated ? "Graduated to PumpSwap" : "Bonding curve"}</span><span class="num">{t.curveProgress === null ? "—" : `${Math.round(t.curveProgress * 100)}%`}</span></div>
        <div class="curve-bar"><i style={{ width: `${(t.curveProgress ?? 0) * 100}%` }} /></div>
      </div>
      <div class="tcard-foot">
        <span>by <span class="mono">{shortAddr(t.creator)}</span></span>
        {t.graduated ? <span class="pill enc">graduated</span> : <span class="pill pub">on curve</span>}
      </div>
    </a>
  );
}
