import { useState } from 'react'
import { Star } from 'lucide-react'

export const STAR_LABELS = {
  1: 'Needs support',
  2: 'Fair contribution',
  3: 'Good work',
  4: 'Great work',
  5: 'Outstanding!',
}

export function StarRatingDisplay({ value = 0, count = null, size = 'sm', showNumeric = true }) {
  const numeric = Number(value) || 0
  const rounded = Math.round(numeric)
  const iconCls = size === 'lg' ? 'h-5 w-5' : size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5'

  return (
    <span className="inline-flex items-center gap-1" title={count != null ? `${numeric.toFixed(1)} / 5 from ${count} rating(s)` : `${rounded} / 5 stars`}>
      <span className="inline-flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= rounded
          return (
            <Star
              key={star}
              className={`${iconCls} ${
                filled
                  ? 'fill-amber-400 text-amber-400'
                  : 'fill-transparent text-slate-300'
              }`}
            />
          )
        })}
      </span>
      {showNumeric && numeric > 0 && (
        <span className="font-mono text-xs font-bold text-slate-800 ml-0.5">
          {count != null ? numeric.toFixed(1) : `${rounded}.0`}
        </span>
      )}
      {count != null && (
        <span className="text-[11px] text-slate-500">({count})</span>
      )}
    </span>
  )
}

export function StarRatingInput({ value = 5, onChange }) {
  const [hover, setHover] = useState(0)
  const active = hover || value

  return (
    <div className="space-y-1.5">
      <div
        className="inline-flex items-center gap-1.5"
        onMouseLeave={() => setHover(0)}
        role="radiogroup"
        aria-label="Rate teammate from 1 to 5 stars"
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= active
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${star} star${star > 1 ? 's' : ''} — ${STAR_LABELS[star]}`}
              onMouseEnter={() => setHover(star)}
              onClick={() => onChange?.(star)}
              className="rounded-lg p-1 transition hover:scale-110 focus:outline-none focus:ring-2 focus:ring-amber-400/50 cursor-pointer"
            >
              <Star
                className={`h-7 w-7 transition-colors ${
                  filled
                    ? 'fill-amber-400 text-amber-400'
                    : 'fill-transparent text-slate-300 hover:text-amber-300'
                }`}
              />
            </button>
          )
        })}
        <span className="ml-2 text-xs font-semibold text-amber-700">
          {active}/5 · {STAR_LABELS[active]}
        </span>
      </div>
    </div>
  )
}
