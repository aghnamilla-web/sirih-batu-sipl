import type { ReactNode } from "react";

/** The title block of a reading page: Plus Jakarta Sans 700, 30 px (PRD 3.3), one line of context under it. */
export function PageHeader({ title, lead, action }: { title: ReactNode; lead?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 pb-6 pt-10 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0 max-w-2xl">
        <h1 className="font-heading text-[length:var(--text-2xl)] font-bold">{title}</h1>
        {lead ? <p className="mt-2 text-[length:var(--text-base)] text-ink-muted">{lead}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
