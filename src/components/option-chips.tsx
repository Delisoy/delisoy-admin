"use client";

export function OptionChips<T extends string | number>({
  label,
  options,
  selected,
  onSelect,
  disabled = false,
  multiple = false,
}: {
  label: string;
  options: readonly T[];
  selected: readonly T[];
  onSelect: (value: T) => void;
  disabled?: boolean;
  multiple?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={selected.includes(value)}
            onClick={() => onSelect(value)}
            className={`min-h-11 rounded-full border px-4 text-sm transition-colors duration-fast motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-40 ${selected.includes(value) ? "border-primary bg-primary text-surface" : "border-border bg-surface hover:bg-soft"}`}
          >
            {typeof value === "number" ? `${value}%` : value}
            {selected.includes(value) && (
              <span aria-hidden="true" className="ml-2">
                ✓
              </span>
            )}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">
        {multiple
          ? "Select all options customers may choose."
          : "Choose one option."}
      </p>
    </fieldset>
  );
}
