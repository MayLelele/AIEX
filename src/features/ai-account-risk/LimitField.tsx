import { useEffect, useState } from 'react';

/** 限额输入：失焦或回车后才生效，避免输入过程中的半成品数值被引擎采用。 */
export function LimitField({
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  integer = false,
  onCommit,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  function commit() {
    const parsed = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, integer ? Math.round(parsed) : parsed));
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  }

  return (
    <label className="block min-w-0">
      <span className="text-xs font-medium text-foreground">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        className="mt-1.5 h-9 w-full rounded-lg border border-input bg-card px-3 text-[13px] text-foreground font-tabular hover:border-ring focus:border-ai focus:outline-none"
      />
      <span className="mt-1 block text-[11px] text-muted-foreground">{hint}</span>
    </label>
  );
}
