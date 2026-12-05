import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { TokenMeta } from "../chain/holdings";
import { shortAddr } from "../chain/wallet";

const VALID = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface PickItem extends TokenMeta { balance?: string; group: string }

export function TokenLogo({ t, size = 32 }: { t: { symbol?: string; name?: string; image?: string; mint: string }; size?: number }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [t.image]);
  const label = (t.symbol || t.name || t.mint).replace(/^\$/, "").slice(0, 2).toUpperCase();
  return t.image && !bad ? (
    <img class="tlogo" src={t.image} alt="" width={size} height={size} loading="lazy" style={{ width: size, height: size }} onError={() => setBad(true)} />
  ) : (
    <span class="tlogo fallback" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.36 }}>{label}</span>
  );
}

const display = (t: TokenMeta) => (t.symbol ? `$${t.symbol}` : shortAddr(t.mint));

/** Searchable picker for any SPL / Token-2022 mint. Groups come in the order given. */
export function TokenPicker({ value, items, onChange, loading }: {
  value: string;
  items: PickItem[];
  onChange: (mint: string) => void;
  loading?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const selected = items.find((i) => i.mint === value);
  const needle = q.trim().toLowerCase().replace(/^\$/, "");
  const shown = useMemo(() => {
    const seen = new Set<string>();
    return items.filter((i) => {
      const key = i.group + i.mint;
      if (seen.has(key)) return false;
      seen.add(key);
      return !needle || i.symbol.toLowerCase().includes(needle) || i.name.toLowerCase().includes(needle) || i.mint.toLowerCase() === needle;
    });
  }, [items, needle]);
  const groups = [...new Set(shown.map((i) => i.group))];
  const pasted = VALID.test(q.trim()) && !items.some((i) => i.mint === q.trim()) ? q.trim() : null;

  const pick = (m: string) => { onChange(m); setOpen(false); setQ(""); };

  return (
    <div class="tpick" ref={root}>
      <button type="button" class="tpick-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {value ? (
          <>
            <TokenLogo t={selected ?? { mint: value }} />
            <span class="tpick-name">
              <strong>{selected ? display(selected) : shortAddr(value)}</strong>
              <span class="faint">{selected?.name && selected.name !== selected.symbol ? selected.name : shortAddr(value, 6)}</span>
            </span>
            {selected?.balance && <span class="mono tpick-bal">{selected.balance}</span>}
          </>
        ) : (
          <span class="tpick-name"><strong>Pick any token</strong><span class="faint">From your wallet, your Ring, or paste a mint</span></span>
        )}
        <svg class="chev" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
      </button>
      {open && (
        <div class="tpick-pop" role="listbox" aria-label="Tokens">
          <input ref={search} class="input" value={q} onInput={(e) => setQ((e.currentTarget as HTMLInputElement).value)} placeholder="Search a ticker or paste any mint address" spellcheck={false} autoComplete="off" aria-label="Search tokens" />
          <div class="tpick-list">
            {pasted && (
              <button type="button" role="option" class="tpick-row" onClick={() => pick(pasted)}>
                <TokenLogo t={{ mint: pasted }} />
                <span class="tpick-name"><strong>Use this mint</strong><span class="faint mono">{shortAddr(pasted, 8)}</span></span>
              </button>
            )}
            {groups.map((g) => (
              <div key={g}>
                <div class="tpick-group">{g}</div>
                {shown.filter((i) => i.group === g).map((i) => (
                  <button type="button" role="option" aria-selected={i.mint === value} class="tpick-row" key={g + i.mint} onClick={() => pick(i.mint)}>
                    <TokenLogo t={i} />
                    <span class="tpick-name"><strong>{display(i)}</strong><span class="faint">{i.name && i.name !== i.symbol ? i.name : shortAddr(i.mint, 6)}</span></span>
                    {i.balance && <span class="mono tpick-bal">{i.balance}</span>}
                  </button>
                ))}
              </div>
            ))}
            {!pasted && !shown.length && (
              <p class="faint" style={{ margin: 0, padding: "14px 10px", fontSize: 14 }}>
                {loading ? "Reading your wallet…" : needle ? "No match. Paste the token's mint address to use any token." : "No tokens found in this wallet yet."}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
