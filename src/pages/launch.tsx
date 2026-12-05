import { useEffect, useMemo, useState } from "preact/hooks";
import { useSignal } from "../lib/store";
import { walletState } from "../chain/wallet";
import { errText, toast } from "../ui/toast";
import { Steps, type StepState } from "../ui/steps";
import { loadTokens, fmt } from "../lib/data";
import { FEE_WALLET, LAUNCH_FEE_SOL } from "../chain/config";
import { TokenCard } from "../ui/token-card";
import type { NunyaToken } from "../chain/explore";

interface Form {
  name: string; symbol: string; description: string;
  twitter: string; telegram: string; website: string;
  devBuy: string; goPrivate: boolean;
}
const EMPTY: Form = { name: "", symbol: "", description: "", twitter: "", telegram: "", website: "", devBuy: "0", goPrivate: true };
const PRESETS = ["0", "0.1", "0.25", "0.5", "1", "2"];

function loadDraft(): Form {
  try { return { ...EMPTY, ...JSON.parse(localStorage.getItem("nunya.draft") ?? "{}") }; } catch { return EMPTY; }
}

type Phase = "form" | "running" | "done";
interface Done { mint: string; sig: string; ringReady: boolean; ringError?: string; devBuyError?: string; symbol: string; name: string }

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
  const wallet = useSignal(walletState);
  const [f, setF] = useState<Form>(loadDraft);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [phase, setPhase] = useState<Phase>("form");
  const [steps, setSteps] = useState<{ label: string; state: StepState }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [quote, setQuote] = useState<{ tokens: number; pct: number } | null>(null);
  const [quoteErr, setQuoteErr] = useState(false);
  const [sol, setSol] = useState<number | null>(null);
  const [priv, setPriv] = useState<{ state: "idle" | "running" | "done" | "err"; text?: string }>({ state: "idle" });
  const [fixing, setFixing] = useState(false);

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

  // Wallet SOL balance.
  useEffect(() => {
    setSol(null);
    if (!wallet) return;
    let live = true;
    import("../chain/ring").then((r) => r.solBalance(wallet.address)).then((b) => live && setSol(b)).catch(() => {});
    return () => { live = false; };
  }, [wallet?.address, phase]);

  const devBuy = Number(f.devBuy || 0);
  // Live dev-buy quote from pump.fun's config.
  useEffect(() => {
    setQuoteErr(false);
    if (!(devBuy > 0)) { setQuote(null); return; }
    let live = true;
    const t = setTimeout(() => {
      import("../chain/pump").then((p) => p.quoteDevBuy(devBuy)).then((q) => live && setQuote(q)).catch(() => live && setQuoteErr(true));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [devBuy]);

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
  if (devBuy < 0 || devBuy > 50 || Number.isNaN(devBuy)) problems.push("a dev buy between 0 and 50 SOL");
  const lowSol = sol !== null && devBuy + LAUNCH_FEE_SOL + 0.03 > sol;
  if (!FEE_WALLET) problems.push("the site owner to set a fee wallet");
  const valid = problems.length === 0;

  const previewToken: NunyaToken = useMemo(() => ({
    mint: "preview", creator: wallet?.address ?? "YourWa11etAddress1111111111111111111111111", createdAt: Math.floor(Date.now() / 1000), launchSig: "",
    name: f.name || "Your coin", symbol: (f.symbol || "TICKER").toUpperCase(), image: preview ?? undefined, description: f.description || undefined,
    supply: 1e9, inRing: 0, pct: 0, marketCapSol: null, marketCapUsd: null, curveProgress: 0, graduated: false,
  }), [f.name, f.symbol, f.description, preview, wallet?.address]);

  const plan = [
    "Uploading image and metadata to IPFS",
    "Building your launch",
    "Approve in your wallet",
    "Creating the coin on pump.fun",
    "Opening its Ring vault",
  ];

  async function submit(e: Event) {
    e.preventDefault();
    if (!wallet) { toast("Connect a wallet first (top right).", "err"); return; }
    if (!valid || !image) return;
    setError(null);
    setPhase("running");
    let labels = [...plan];
    const mark = (label: string) => {
      if (!labels.includes(label)) labels = [...labels, label];
      const i = labels.indexOf(label);
      setSteps(labels.map((l, j) => ({ label: l, state: j < i ? "done" : j === i ? "doing" : "todo" })));
    };
    mark(labels[0]);
    try {
      const { launchCoin } = await import("../chain/pump");
      const r = await launchCoin({
        name: f.name.trim(), symbol: f.symbol.trim().toUpperCase(), description: f.description.trim(), image,
        twitter: f.twitter.trim() || undefined, telegram: f.telegram.trim() || undefined, website: f.website.trim() || undefined,
        devBuySol: devBuy,
      }, mark);
      setSteps(labels.map((l) => ({ label: l, state: l.startsWith("Opening") && !r.ringReady ? "fail" : l.startsWith("Placing") && r.devBuyError ? "fail" : "done" })));
      const d: Done = { mint: r.mint, sig: r.signatures[0], ringReady: r.ringReady, ringError: r.ringError, devBuyError: r.devBuyError, symbol: f.symbol.trim().toUpperCase(), name: f.name.trim() };
      setDone(d);
      setPhase("done");
      try { localStorage.removeItem("nunya.draft"); } catch { /* ignore */ }
      loadTokens(true);
      if (f.goPrivate && devBuy > 0 && r.ringReady && !r.devBuyError) goPrivate(d.mint);
    } catch (err) {
      setError(errText(err));
      setSteps((s) => s.map((x) => (x.state === "doing" ? { ...x, state: "fail" } : x)));
      setPhase("form");
    }
  }

  async function goPrivate(mint: string) {
    setPriv({ state: "running", text: "Unlocking your Ring balance" });
    try {
      const r = await import("../chain/ring");
      await r.unlockRing((s) => setPriv({ state: "running", text: s }));
      const amt = await r.publicBalanceRaw(walletState.get()!.address, mint);
      if (amt <= 0n) throw new Error("No tokens in your wallet to move yet.");
      setPriv({ state: "running", text: "Approve the deposit" });
      await r.deposit(mint, amt);
      setPriv({ state: "done", text: "Your dev bag is inside the Ring. How much is it? nunya." });
      loadTokens(true);
    } catch (e) {
      setPriv({ state: "err", text: errText(e) });
    }
  }

  async function fixRing() {
    if (!done) return;
    setFixing(true);
    try {
      const { finishRingSetup } = await import("../chain/pump");
      await finishRingSetup(done.mint);
      setDone({ ...done, ringReady: true, ringError: undefined });
      loadTokens(true);
      toast("Ring vault open. It's on Explore now.", "ok");
    } catch (e) { toast(errText(e), "err"); }
    finally { setFixing(false); }
  }

  function reset() {
    setDone(null); setSteps([]); setF(EMPTY); setImage(null); setPreview(null); setPhase("form"); setPriv({ state: "idle" });
  }

  if (phase === "done" && done) {
    const shareText = `just launched $${done.symbol} on nunya. how much did i buy? nunya.`;
    return (
      <div class="page launch-done">
        <div class="wrap">
          <div class="confetti" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ "--i": i } as any} />)}</div>
          <div class="done-grid">
            <CoinFlip image={preview} symbol={done.symbol} flipped />
            <div class="form">
              <p class="kicker" style={{ margin: 0 }}>It's live</p>
              <h1 class="done-title">${done.symbol} is out there.<br /><span class="faint">Who's buying? nunya.</span></h1>
              <button class="ca" onClick={() => navigator.clipboard?.writeText(done.mint).then(() => toast("Contract address copied"), () => {})}>
                <span class="mono">{done.mint}</span><span class="faint">Copy</span>
              </button>
              {done.ringReady ? (
                <div class="notice ok">Ring vault open and listed on Explore. Holders can go private right away.</div>
              ) : (
                <div class="notice err">
                  The coin launched, but its Ring vault didn't open{done.ringError ? `: ${done.ringError}` : "."} It won't show on Explore until it does.
                  <div style={{ marginTop: 10 }}><button class="btn small primary" disabled={fixing} onClick={fixRing}>{fixing ? "Opening…" : "Open the Ring vault"}</button></div>
                </div>
              )}
              {done.devBuyError && <div class="notice err">Your dev buy didn't go through: {done.devBuyError}</div>}
              {priv.state !== "idle" && (
                <div class={`notice ${priv.state === "err" ? "err" : priv.state === "done" ? "ok" : ""}`} role="status">
                  {priv.state === "running" && <span class="spin" aria-hidden="true" />} {priv.text}
                </div>
              )}
              {priv.state === "idle" && devBuy > 0 && done.ringReady && !done.devBuyError && (
                <button class="btn" style={{ justifySelf: "start" }} onClick={() => goPrivate(done.mint)}>Hide my dev bag in the Ring</button>
              )}
              {priv.state === "err" && <button class="btn small" style={{ justifySelf: "start" }} onClick={() => goPrivate(done.mint)}>Try again</button>}
              <div class="coin-actions">
                <a class="btn primary" href={`#coin-${done.mint}`}>Open coin page</a>
                <a class="btn" href={`https://pump.fun/coin/${done.mint}`} target="_blank" rel="noreferrer">pump.fun</a>
                <a class="btn" href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">Post on X</a>
                <a class="btn ghost" href={`https://solscan.io/tx/${done.sig}`} target="_blank" rel="noreferrer">Launch tx</a>
              </div>
              <button class="btn ghost small" style={{ justifySelf: "start" }} onClick={reset}>Launch another</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div class="page">
      <div class="wrap">
        <div class="page-head">
          <p class="kicker" style={{ margin: 0 }}>Launch</p>
          <h1>Launch it loud.<br /><span class="faint">Let holders go quiet.</span></h1>
          <p>Your coin goes out on pump.fun with its own bonding curve, and ships with a Helius Ring vault from block one. It's listed on Explore automatically.</p>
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
              <header><span class="step-n">2</span><div><h2>Links <span class="faint">(optional)</span></h2><p class="muted">Shown on pump.fun and your nunya page.</p></div></header>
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
                    {p === "0" ? "None" : `${p} SOL`}
                  </button>
                ))}
                <div class="prefixed chip-input"><input class="input mono" type="number" min={0} max={50} step="0.01" value={f.devBuy} onInput={set("devBuy")} inputMode="decimal" aria-label="Custom dev buy in SOL" /><span>SOL</span></div>
              </div>
              <div class="quote" aria-live="polite">
                {devBuy > 0 ? (
                  quote ? <>≈ <b class="num">{fmt(quote.tokens)}</b> ${(f.symbol || "TICKER").toUpperCase()} · <b class="num">{quote.pct.toFixed(2)}%</b> of supply</>
                    : quoteErr ? <span class="faint">Couldn't fetch a quote from pump.fun right now.</span>
                    : <span class="faint">Quoting…</span>
                ) : <span class="faint">No dev buy. The curve starts untouched.</span>}
                {wallet && <span class="faint bal">Wallet: <span class="num">{sol === null ? "…" : `${sol.toFixed(3)} SOL`}</span></span>}
              </div>
              {lowSol && <div class="notice err">Your wallet can't cover the {LAUNCH_FEE_SOL} SOL launch fee{devBuy > 0 ? ", the dev buy" : ""} and network costs. {devBuy > 0 ? "Lower the dev buy or top up." : "Top up a little SOL."}</div>}
              {devBuy > 0 && (
                <label class="check">
                  <input type="checkbox" checked={f.goPrivate} onChange={set("goPrivate")} />
                  <span><b style={{ color: "var(--bone)" }}>Hide my dev bag.</b> Right after launch, move what you bought into your Ring balance. <span class="faint">(Sign once to unlock, then approve the deposit.)</span></span>
                </label>
              )}
            </section>

            {error && <div class="notice err" role="alert">{error}</div>}
            <div class="launch-bar">
              <div>
                <b>{LAUNCH_FEE_SOL} SOL launch fee{devBuy > 0 ? ` + ${devBuy} SOL dev buy` : ""}</b>
                <span class="faint"> + Solana and pump.fun costs · one wallet approval</span>
              </div>
              <button class="btn primary launch-btn" type="submit" disabled={!valid || phase === "running" || !wallet}>
                {phase === "running" ? "Launching…" : !wallet ? "Connect a wallet to launch" : "Launch on nunya"}
              </button>
            </div>
            {!valid && <span class="hint">Still needs {problems.join(", ")}.</span>}
          </form>

          <aside class="launch-side">
            <div class="panel side-preview">
              <CoinFlip image={preview} symbol={(f.symbol || "TICKER").toUpperCase()} />
              <p class="hint" style={{ textAlign: "center", margin: 0 }}>Front: what pump.fun shows. Back: what a Ring transfer shows.</p>
            </div>
            <div class="side-card">
              <p class="faint" style={{ margin: "0 0 10px", fontSize: 14 }}>How it'll look on Explore</p>
              <div style={{ pointerEvents: "none" }}><TokenCard t={previewToken} /></div>
            </div>
            <div class="panel">
              <h2 style={{ fontSize: 18 }}>{phase === "running" ? "Launching" : "When you hit launch"}</h2>
              {steps.length > 0 ? (
                <div style={{ marginTop: 14 }}><Steps items={steps} /></div>
              ) : (
                <ul class="what-happens">
                  <li><b>Created on pump.fun</b><span>Normal bonding curve, normal trading.</span></li>
                  <li><b>Ring vault opened</b><span>In the same approval, with the {LAUNCH_FEE_SOL} SOL launch fee. Holders can go private immediately.</span></li>
                  <li><b>Listed on nunya</b><span>Shows up on Explore as a nunya token, read from the chain.</span></li>
                </ul>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
