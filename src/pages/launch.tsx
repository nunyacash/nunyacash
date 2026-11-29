import { useEffect, useMemo, useState } from "preact/hooks";
import { toast } from "../ui/toast";
import { LAUNCH_FEE_HYPE, type NunyaToken } from "../lib/elysium";
import { TokenCard } from "../ui/token-card";

interface Form {
  name: string; symbol: string; description: string;
  twitter: string; telegram: string; website: string;
  devBuy: string; goPrivate: boolean;
}
const EMPTY: Form = { name: "", symbol: "", description: "", twitter: "", telegram: "", website: "", devBuy: "0", goPrivate: true };
const PRESETS = ["0", "1", "2.5", "5", "10", "25"];

function loadDraft(): Form {
  try { return { ...EMPTY, ...JSON.parse(localStorage.getItem("nunya.draft") ?? "{}") }; } catch { return EMPTY; }
}


function CoinFlip({ image, symbol, flipped }: { image: string | null; symbol: string; flipped?: boolean }) {
  return (
    <div class={`flip ${flipped ? "is-flipped" : ""}`} aria-hidden="true">
      <div class="flip-inner">
        <div class="flip-face front">
          {image ? <img src={image} alt="" /> : <span>${(symbol || "TICKER").slice(0, 6)}</span>}
        </div>
        <div class="flip-face back">
          <i style={{ width: "62%" }} /><i style={{ width: "48%" }} /><i style={{ width: "30%" }} />
        </div>
      </div>
    </div>
  );
}

function Field({ label, count, max, children, hint }: { label: string; count?: number; max?: number; children: preact.ComponentChildren; hint?: string }) {
  return (
    <label class="field">
      <span class="field-row"><span>{label}</span>{max !== undefined && <span class={`count ${count! > max * 0.9 ? "warn" : ""}`}>{count}/{max}</span>}</span>
      {children}
      {hint && <span class="hint">{hint}</span>}
    </label>
  );
}

export function Launch() {
  const [f, setF] = useState<Form>(loadDraft);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => { try { localStorage.setItem("nunya.draft", JSON.stringify(f)); } catch { /* ignore */ } }, [f]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  // Paste an image straight onto the page.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (file) { e.preventDefault(); pick(file); }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const devBuy = Number(f.devBuy || 0);
  const set = (k: keyof Form, transform?: (v: string) => string) => (e: Event) => {
    const t = e.currentTarget as HTMLInputElement;
    setF((cur) => ({ ...cur, [k]: t.type === "checkbox" ? t.checked : transform ? transform(t.value) : t.value }));
  };

  function pick(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { toast("That file isn't an image.", "err"); return; }
    if (file.size > 4 * 1024 * 1024) { toast("Keep the image under 4 MB.", "err"); return; }
    setImage(file);
    setPreview((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(file); });
  }

  const urlOk = (u: string) => !u.trim() || /^https:\/\/\S+\.\S+/.test(u.trim());
  const problems: string[] = [];
  if (!image) problems.push("an image");
  if (!f.name.trim()) problems.push("a name");
  if (!f.symbol.trim()) problems.push("a ticker");
  if (![f.twitter, f.telegram, f.website].every(urlOk)) problems.push("links that start with https://");
  if (devBuy < 0 || devBuy > 1000 || Number.isNaN(devBuy)) problems.push("a dev buy between 0 and 1,000 HYPE");
  const valid = problems.length === 0;

  const previewToken: NunyaToken = useMemo(() => ({
    mint: "preview", creator: "0x0000000000000000000000000000000000000000", createdAt: Math.floor(Date.now() / 1000),
    name: f.name || "Your coin", symbol: (f.symbol || "TICKER").toUpperCase(), image: preview ?? undefined, description: f.description || undefined,
    supply: 1e9, inRing: 0, pct: 0, marketCapHype: null, marketCapUsd: null, curveProgress: 0, graduated: false,
  }), [f.name, f.symbol, f.description, preview]);

  function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    setLoading(true);
    toast("Launch loading..");
  }

  return (
    <div class="page">
      <div class="wrap">
        <div class="page-head">
          <p class="kicker" style={{ margin: 0 }}>Launch</p>
          <h1>Launch it loud.<br /><span class="faint">Let holders go quiet.</span></h1>
          <p>Your coin goes out on Elysium with its own pool, and ships with a Ring vault from block one. It's listed on Explore automatically.</p>
        </div>

        <div class="launch-grid">
          <form class="form" onSubmit={submit} noValidate>
            <section class="panel step-card">
              <header><span class="step-n">1</span><div><h2>The coin</h2><p class="muted">What people see first.</p></div></header>
              <div class="identity">
                <label class={`drop ${over ? "over" : ""} ${preview ? "has" : ""}`} for="img"
                  onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
                  onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer?.files[0]); }}>
                  {preview ? <img src={preview} alt="Coin image" width={160} height={160} /> : (
                    <>
                      <span class="drop-icon" aria-hidden="true">+</span>
                      <strong>Add image</strong>
                      <span class="hint">Drop, click or paste</span>
                    </>
                  )}
                  <input id="img" class="sr" type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={(e) => pick((e.currentTarget as HTMLInputElement).files?.[0])} />
                </label>
                <div class="form">
                  <Field label="Name" count={f.name.length} max={32}>
                    <input class="input" maxLength={32} value={f.name} onInput={set("name")} placeholder="Hush Puppy" autoComplete="off" />
                  </Field>
                  <Field label="Ticker" count={f.symbol.length} max={10}>
                    <div class="prefixed"><span>$</span><input class="input" maxLength={10} value={f.symbol} onInput={set("symbol", (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="HUSH" autoComplete="off" /></div>
                  </Field>
                </div>
              </div>
              <Field label="Description" count={f.description.length} max={500}>
                <textarea class="input" maxLength={500} value={f.description} onInput={set("description")} placeholder="What's the coin about? Keep it short. Mystery sells." />
              </Field>
            </section>

            <section class="panel step-card">
              <header><span class="step-n">2</span><div><h2>Links <span class="faint">(optional)</span></h2><p class="muted">Shown on your nunya page.</p></div></header>
              <div class="row-3">
                <Field label="X"><input class={`input ${urlOk(f.twitter) ? "" : "bad"}`} value={f.twitter} onInput={set("twitter")} placeholder="https://x.com/…" inputMode="url" /></Field>
                <Field label="Telegram"><input class={`input ${urlOk(f.telegram) ? "" : "bad"}`} value={f.telegram} onInput={set("telegram")} placeholder="https://t.me/…" inputMode="url" /></Field>
                <Field label="Website"><input class={`input ${urlOk(f.website) ? "" : "bad"}`} value={f.website} onInput={set("website")} placeholder="https://…" inputMode="url" /></Field>
              </div>
            </section>

            <section class="panel step-card">
              <header><span class="step-n">3</span><div><h2>Dev buy</h2><p class="muted">Buy in the same transaction as the launch, before anyone else can.</p></div></header>
              <div class="chips" role="radiogroup" aria-label="Dev buy presets">
                {PRESETS.map((p) => (
                  <button type="button" role="radio" aria-checked={f.devBuy === p} class={`chip ${f.devBuy === p ? "on" : ""}`} key={p} onClick={() => setF({ ...f, devBuy: p })}>
                    {p === "0" ? "None" : `${p} HYPE`}
                  </button>
                ))}
                <div class="prefixed chip-input"><input class="input mono" type="number" min={0} max={1000} step="0.01" value={f.devBuy} onInput={set("devBuy")} inputMode="decimal" aria-label="Custom dev buy in HYPE" /><span>HYPE</span></div>
              </div>
              <div class="quote" aria-live="polite">
                {devBuy > 0 ? <span class="faint">Quote loading..</span> : <span class="faint">No dev buy. The pool starts untouched.</span>}
              </div>
              {devBuy > 0 && (
                <label class="check">
                  <input type="checkbox" checked={f.goPrivate} onChange={set("goPrivate")} />
                  <span><b style={{ color: "var(--bone)" }}>Hide my dev bag.</b> Right after launch, move what you bought into your Ring balance. <span class="faint">(Sign once to unlock, then approve the deposit.)</span></span>
                </label>
              )}
            </section>

            <div class="launch-bar">
              <div>
                <b>{LAUNCH_FEE_HYPE} HYPE launch fee{devBuy > 0 ? ` + ${devBuy} HYPE dev buy` : ""}</b>
                <span class="faint"> + Elysium gas · one wallet approval</span>
              </div>
              <button class="btn primary launch-btn" type="submit" disabled={!valid || loading}>
                {loading ? "Launch loading.." : "Launch on nunya"}
              </button>
            </div>
            {!valid && <span class="hint">Still needs {problems.join(", ")}.</span>}
          </form>

          <aside class="launch-side">
            <div class="panel side-preview">
              <CoinFlip image={preview} symbol={(f.symbol || "TICKER").toUpperCase()} />
              <p class="hint" style={{ textAlign: "center", margin: 0 }}>Front: what Elysium shows. Back: what a Ring transfer shows.</p>
            </div>
            <div class="side-card">
              <p class="faint" style={{ margin: "0 0 10px", fontSize: 14 }}>How it'll look on Explore</p>
              <div style={{ pointerEvents: "none" }}><TokenCard t={previewToken} /></div>
            </div>
            <div class="panel">
              <h2 style={{ fontSize: 18 }}>When you hit launch</h2>
              <ul class="what-happens">
                <li><b>Created on Elysium</b><span>Its own pool, normal trading, 100ms blocks.</span></li>
                <li><b>Ring vault opened</b><span>In the same approval, with the {LAUNCH_FEE_HYPE} HYPE launch fee. Holders can go private immediately.</span></li>
                <li><b>Listed on nunya</b><span>Shows up on Explore as a nunya token, read from the chain.</span></li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
