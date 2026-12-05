import { useEffect, useState } from "preact/hooks";

export const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const GLYPHS = "█▓▒░";
/** Settles letters out of block glyphs, then re-encrypts every few seconds. */
export function Scramble({ text, delay = 0, every = 5200 }: { text: string; delay?: number; every?: number }) {
  const [out, setOut] = useState(text.split("").map((ch) => ({ ch, g: false })));
  useEffect(() => {
    if (reduced()) return;
    let raf = 0, start = 0, timer = 0;
    const run = (t: number) => {
      if (!start) start = t + delay;
      const e = t - start;
      if (e < 0) { raf = requestAnimationFrame(run); return; }
      const settled = Math.floor(e / 85);
      setOut(text.split("").map((ch, i) => (i < settled || ch === " " ? { ch, g: false } : { ch: GLYPHS[(Math.random() * GLYPHS.length) | 0], g: true })));
      if (settled <= text.length) raf = requestAnimationFrame(run);
      else timer = window.setTimeout(() => { start = 0; raf = requestAnimationFrame(run); }, every);
    };
    raf = requestAnimationFrame(run);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
  }, [text]);
  // Hovering a letter encrypts it for a moment.
  const [hot, setHot] = useState<Record<number, string>>({});
  const poke = (i: number) => {
    if (reduced() || text[i] === " ") return;
    let n = 0;
    const tick = () => {
      n++;
      setHot((h) => ({ ...h, [i]: GLYPHS[(Math.random() * GLYPHS.length) | 0] }));
      if (n < 7) setTimeout(tick, 45);
      else setHot((h) => { const c = { ...h }; delete c[i]; return c; });
    };
    tick();
  };
  return (
    <span class="scr" aria-label={text}>
      {out.map((c, i) => (
        <span key={i} aria-hidden="true" class={c.g || hot[i] ? "g" : ""} onPointerEnter={() => poke(i)}>{hot[i] ?? (c.ch === " " ? "\u00a0" : c.ch)}</span>
      ))}
    </span>
  );
}

