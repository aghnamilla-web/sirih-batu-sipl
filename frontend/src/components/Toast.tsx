import { useEffect } from "react";
import { create } from "zustand";
import { cx } from "@/lib/cx";
import { PixelCell } from "./Badge";

/**
 * Toast: short notices at the bottom right, such as "Titik di luar wilayah studi".
 * Call toast({ title, description, tone }) from anywhere; <Toaster/> renders the stack once, in the shell.
 * Errors stay until closed; the rest close after 5 s. Enter: fade and rise 8 px (transform and opacity only).
 */
export type ToastTone = "info" | "success" | "warning" | "danger";

export interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
  duration: number | null;
}

interface ToastStore {
  items: ToastItem[];
  push: (t: Omit<ToastItem, "id" | "duration"> & { duration?: number | null }) => number;
  dismiss: (id: number) => void;
}

let seq = 0;

export const useToastStore = create<ToastStore>((set) => ({
  items: [],
  push: ({ duration, ...t }) => {
    const id = ++seq;
    const d = duration === undefined ? (t.tone === "danger" ? null : 5000) : duration;
    // Keep the newest four: a burst of notices never covers the map.
    set((s) => ({ items: [...s.items, { ...t, id, duration: d }].slice(-4) }));
    return id;
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));

export const toast = (t: { title: string; description?: string; tone?: ToastTone; duration?: number | null }) =>
  useToastStore.getState().push({ tone: "info", ...t });

const cell: Record<ToastTone, string> = {
  info: "bg-secondary",
  success: "bg-status-success",
  warning: "bg-status-warning",
  danger: "bg-status-danger",
};

function ToastCard({ item }: { item: ToastItem }) {
  const dismiss = useToastStore((s) => s.dismiss);
  useEffect(() => {
    if (item.duration == null) return;
    const t = window.setTimeout(() => dismiss(item.id), item.duration);
    return () => window.clearTimeout(t);
  }, [item.id, item.duration, dismiss]);

  return (
    <li
      role={item.tone === "danger" ? "alert" : "status"}
      className="pointer-events-auto flex w-full items-start gap-3 rounded-lg border border-hairline bg-card p-4 shadow-panel motion-safe:animate-[toast-in_var(--dur-short)_var(--ease-out)]"
    >
      <PixelCell className={cx("mt-1.5", cell[item.tone])} />
      <div className="min-w-0 flex-1">
        <p className="text-[length:var(--text-md)] font-semibold text-ink">{item.title}</p>
        {item.description ? <p className="mt-0.5 text-[length:var(--text-sm)] text-ink-muted">{item.description}</p> : null}
      </div>
      <button
        type="button"
        onClick={() => dismiss(item.id)}
        aria-label="Tutup notifikasi"
        className="-m-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-faint transition-colors duration-micro ease-out hover:bg-sunken hover:text-ink active:bg-hairline"
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </li>
  );
}

export function Toaster() {
  const items = useToastStore((s) => s.items);
  return (
    <ol
      aria-label="Notifikasi"
      className="pointer-events-none fixed bottom-4 right-4 z-50 m-0 flex w-[min(360px,calc(100vw-32px))] list-none flex-col gap-2 p-0"
    >
      {items.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </ol>
  );
}
