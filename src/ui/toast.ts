import { signal } from "../lib/store";

export interface Toast { id: number; text: string; kind: "info" | "err" | "ok"; link?: { href: string; label: string } }
export const toasts = signal<Toast[]>([]);
let id = 0;
export function toast(text: string, kind: Toast["kind"] = "info", link?: Toast["link"], ms = 6000): void {
  const t = { id: ++id, text, kind, link };
  toasts.set([...toasts.get(), t]);
  setTimeout(() => toasts.set(toasts.get().filter((x) => x.id !== t.id)), ms);
}
