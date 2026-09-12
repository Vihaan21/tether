import type { ReactNode } from "react";

type BadgeTone = "neutral" | "primary" | "success" | "warning" | "danger";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-surface-elevated text-text-secondary border-border",
  primary: "bg-primary-soft text-primary border-primary/40",
  success: "bg-[var(--success)]/15 text-[var(--success)] border-[var(--success)]/30",
  warning: "bg-[var(--warning)]/15 text-[var(--warning)] border-[var(--warning)]/30",
  danger: "bg-danger-soft text-danger border-danger/30",
};

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}
