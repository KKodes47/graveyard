import { SITTING_OPTIONS } from '../lib/settings.js'

export default function SittingPicker({ value, onChange }) {
  return (
    <div className="sitting-options" data-testid="sitting-length">
      <span className="sitting-options-label">Sitting</span>
      {SITTING_OPTIONS.map((n) => (
        <button
          key={n}
          type="button"
          className="ghost sitting-option"
          aria-pressed={value === n}
          onClick={() => onChange(n)}
        >
          {n}
        </button>
      ))}
    </div>
  )
}
