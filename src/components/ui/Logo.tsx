/** Two stops joined by a line: the product in one mark. Also Tether's avatar in chat. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" className="shrink-0">
      <path d="M6 21v-7a6 6 0 0 1 6-6h10" fill="none" stroke="rgb(var(--primary))" strokeWidth="3" strokeLinecap="round" />
      <circle cx="6" cy="21.5" r="3.4" fill="rgb(var(--bg))" stroke="rgb(var(--text-primary))" strokeWidth="2.4" />
      <circle cx="22" cy="8" r="3.4" fill="rgb(var(--bg))" stroke="rgb(var(--text-primary))" strokeWidth="2.4" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark />
      <span className="translate-y-px text-xl font-bold tracking-tight text-text-primary">Tether</span>
    </span>
  );
}
