import { Icon } from './Icon';

export function SearchBox({ value, onChange, placeholder = 'Search…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="search">
      <Icon name="search" size={16} />
      <input className="input" type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

export interface SelectOption { value: string; label: string }

export function StatusFilter({ value, onChange, options, allLabel = 'All statuses' }: { value: string; onChange: (v: string) => void; options: SelectOption[]; allLabel?: string }) {
  return (
    <select className="select select-sm" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Filter by status">
      <option value="">{allLabel}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function DateRangeFilter({ from, to, onFrom, onTo, onClear }: { from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void; onClear: () => void }) {
  return (
    <div className="inline-actions">
      <label className="small muted" htmlFor="range-from">From</label>
      <input id="range-from" className="input input-sm" type="date" value={from} onChange={(e) => onFrom(e.target.value)} style={{ width: 140 }} />
      <label className="small muted" htmlFor="range-to">To</label>
      <input id="range-to" className="input input-sm" type="date" value={to} onChange={(e) => onTo(e.target.value)} style={{ width: 140 }} />
      {(from || to) && <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}>Clear</button>}
    </div>
  );
}
