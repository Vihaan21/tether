const PALETTE = ["#4DA3FF", "#49D18A", "#F6C85F", "#FF9F6B", "#B58AFF", "#6BD3D9"];

function colorForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export function Avatar({
  name,
  size = 32,
  isAgent = false,
}: {
  name: string;
  size?: number;
  isAgent?: boolean;
}) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  const bg = isAgent ? "var(--primary-strong)" : colorForName(name);

  return (
    <div
      aria-hidden="true"
      title={name}
      className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, backgroundColor: bg, fontSize: size * 0.42 }}
    >
      {initial}
    </div>
  );
}
