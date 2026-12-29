import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { geocoderIsKeyless, searchDestinations, type GeocodeMatch } from "../../lib/geocode";

export type Destination = { name: string; lat: number | null; lng: number | null; timeZone?: string };

/** Type-ahead destination picker (combobox pattern: arrows move, Enter picks, Escape closes). */
export function DestinationField({ value, onChange }: { value: Destination; onChange: (d: Destination) => void }) {
  const listId = useId();
  const [matches, setMatches] = useState<GeocodeMatch[]>([]);
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState<"idle" | "searching" | "none" | "failed">("idle");
  const request = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      request.current?.abort();
    },
    [],
  );

  function type(text: string) {
    onChange({ name: text, lat: null, lng: null });
    clearTimeout(timer.current);
    request.current?.abort();
    if (text.trim().length < 2) {
      setMatches([]);
      setStatus("idle");
      return;
    }
    timer.current = setTimeout(async () => {
      const controller = new AbortController();
      request.current = controller;
      setStatus("searching");
      try {
        const found = await searchDestinations(text, controller.signal);
        setMatches(found);
        setActive(0);
        setStatus(found.length === 0 ? "none" : "idle");
      } catch {
        if (controller.signal.aborted) return;
        setMatches([]);
        setStatus("failed");
      }
    }, 250);
  }

  function pick(m: GeocodeMatch) {
    onChange({ name: [m.name, m.detail].filter(Boolean).join(", ").slice(0, 80), lat: m.lat, lng: m.lng, timeZone: m.timeZone });
    setMatches([]);
    setStatus("idle");
  }

  function onKeyDown(e: KeyboardEvent) {
    if (matches.length === 0) return;
    if (e.key === "ArrowDown") setActive((i) => (i + 1) % matches.length);
    else if (e.key === "ArrowUp") setActive((i) => (i - 1 + matches.length) % matches.length);
    else if (e.key === "Enter") pick(matches[active]);
    else if (e.key === "Escape") setMatches([]);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  return (
    <div className="relative">
      <input
        className="field"
        role="combobox"
        aria-label="Destination"
        aria-expanded={matches.length > 0}
        aria-controls={listId}
        aria-activedescendant={matches.length > 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={value.name}
        onChange={(e) => type(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => setMatches([])}
        placeholder="Lisbon"
      />
      {matches.length > 0 && (
        <ul id={listId} role="listbox" className="mt-1 overflow-hidden rounded-lg border border-border bg-surface-elevated py-1">
          {matches.map((m, i) => (
            <li
              key={m.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault(); // keep focus so blur doesn't close the list first
                pick(m);
              }}
              className={`cursor-pointer px-3 py-2 text-[15px] ${i === active ? "bg-primary-soft" : ""}`}
            >
              <span className="font-semibold text-text-primary">{m.name}</span>{" "}
              <span className="text-text-secondary">{m.detail}</span>
            </li>
          ))}
          {geocoderIsKeyless && (
            <li role="presentation" className="px-3 pb-1 pt-1.5 text-xs text-text-muted">
              Search by{" "}
              <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer" onMouseDown={(e) => e.preventDefault()}>
                Open-Meteo
              </a>
              , data from GeoNames
            </li>
          )}
        </ul>
      )}
      <p aria-live="polite" className="mt-1 text-sm text-text-muted empty:hidden">
        {status === "none" && "No matching city. Check the spelling."}
        {status === "failed" && "Destination search isn't responding. Try typing it again."}
      </p>
    </div>
  );
}
