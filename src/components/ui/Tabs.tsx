export type TabItem<T extends string> = { id: T; label: string; badge?: number };

export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<TabItem<T>>;
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div role="tablist" className="flex gap-1 rounded-lg border border-border bg-surface p-1">
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`relative flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              isActive
                ? "bg-primary-soft text-primary"
                : "text-text-secondary hover:bg-surface-hover hover:text-text-primary"
            }`}
          >
            {tab.label}
            {!!tab.badge && (
              <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-on-primary">
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
