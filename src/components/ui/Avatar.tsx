// Kept clear of green, yellow and red: those mean plan status in this app.
const PALETTE = ["#8FC4FF", "#C3B1FF", "#86DDEA", "#F2B3D0", "#C8D6E6", "#A9B4FF"];

function colorFor(name: string): string {
  const sum = [...name].reduce((total, ch) => total + ch.charCodeAt(0), 0);
  return PALETTE[sum % PALETTE.length];
}

export function Avatar({ name, size = 32, online = false }: { name: string; size?: number; online?: boolean }) {
  return (
    <span className="relative inline-flex shrink-0" title={online ? `${name} is here now` : name}>
      <span
        aria-hidden="true"
        className="flex items-center justify-center rounded-full font-bold text-on-primary"
        style={{ width: size, height: size, backgroundColor: colorFor(name), fontSize: size * 0.42 }}
      >
        <span className="translate-y-[0.06em]">{name.trim().charAt(0).toUpperCase() || "?"}</span>
      </span>
      {online && (
        <span
          aria-hidden="true"
          className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-bg bg-success"
        />
      )}
    </span>
  );
}
