import { useEffect, useState, type ReactNode } from 'react';

type Kind = 'money' | 'pct' | 'int';

function show(value: number, kind: Kind): string {
  if (kind === 'pct') return String(Math.round(value * 10000) / 100);
  if (kind === 'money') return Math.round(value).toLocaleString('en-US');
  return String(value);
}

interface NumProps {
  label: string;
  value: number;
  onChange: (v: number) => void;
  kind?: Kind;
  min?: number;
  max?: number;
  hint?: string;
}

/** Numeric field. Percentages are edited as "7" and stored as 0.07. */
export function Num({ label, value, onChange, kind = 'money', min = 0, max = Infinity, hint }: NumProps) {
  const [text, setText] = useState(show(value, kind));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(show(value, kind));
  }, [value, kind, focused]);

  const commit = (raw: string) => {
    setText(raw);
    const parsed = parseFloat(raw.replace(/[$,%\s]/g, ''));
    if (!Number.isFinite(parsed)) return;
    let next = kind === 'pct' ? parsed / 100 : kind === 'int' ? Math.round(parsed) : parsed;
    next = Math.min(max, Math.max(min, next));
    onChange(next);
  };

  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="field-box">
        {kind === 'money' && <span className="affix">$</span>}
        <input
          type="text"
          inputMode="decimal"
          value={text}
          onFocus={(e) => {
            setFocused(true);
            e.target.select();
          }}
          onBlur={() => setFocused(false)}
          onChange={(e) => commit(e.target.value)}
        />
        {kind === 'pct' && <span className="affix">%</span>}
      </span>
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function Text({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="field-box">
        <input type="text" value={value} onChange={(e) => onChange(e.target.value)} />
      </span>
    </label>
  );
}

interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  hint?: string;
}

export function Select<T extends string>({ label, value, options, onChange, hint }: SelectProps<T>) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="field-box">
        <select value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </span>
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Section({ title, summary, children, open = false }: { title: string; summary?: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="section" open={open}>
      <summary>
        <span>{title}</span>
        {summary && <span className="section-summary">{summary}</span>}
      </summary>
      <div className="section-body">{children}</div>
    </details>
  );
}

interface SegProps<T extends string> {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}

export function Segmented<T extends string>({ value, options, onChange, label }: SegProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
