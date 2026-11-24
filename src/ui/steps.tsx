export type StepState = "todo" | "doing" | "done" | "fail";
export function Steps({ items }: { items: { label: string; state: StepState }[] }) {
  return (
    <ol class="steps" aria-live="polite">
      {items.map((s) => (
        <li key={s.label} class={s.state}>
          <span class="ic" aria-hidden="true">{s.state === "done" ? "✓" : s.state === "fail" ? "!" : ""}</span>
          {s.label}
        </li>
      ))}
    </ol>
  );
}
