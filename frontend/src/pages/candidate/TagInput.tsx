import { X } from 'lucide-react'
import { useId, useState, type KeyboardEvent } from 'react'
import { inputClass } from '../../components/ui'

interface Props {
  label: string
  value: string[]
  onChange: (next: string[]) => void
  max?: number
  placeholder?: string
  /** Optional suggestions shown in a datalist. */
  suggestions?: string[]
  onQueryChange?: (q: string) => void
}

/** Editable list of short strings (skills, target roles). Enter or comma adds a tag. */
export function TagInput({ label, value, onChange, max = 100, placeholder, suggestions, onQueryChange }: Props) {
  const [draft, setDraft] = useState('')
  const id = useId()

  const add = (raw: string) => {
    const v = raw.trim()
    if (!v || value.length >= max || value.some((x) => x.toLowerCase() === v.toLowerCase())) return
    onChange([...value, v])
    setDraft('')
    onQueryChange?.('')
  }

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      add(draft)
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1))
    }
  }

  return (
    <div className="text-sm">
      <label htmlFor={id} className="font-medium text-slate-700">
        {label}
      </label>
      <div className="mt-1 flex flex-wrap gap-1">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200">
            {t}
            <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((x) => x !== t))} className="hover:text-indigo-900">
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <input
        id={id}
        className={`${inputClass} mt-2`}
        value={draft}
        list={suggestions ? `${id}-list` : undefined}
        placeholder={placeholder ?? 'Type and press Enter'}
        disabled={value.length >= max}
        onChange={(e) => {
          setDraft(e.target.value)
          onQueryChange?.(e.target.value)
        }}
        onKeyDown={onKey}
        onBlur={() => draft && add(draft)}
      />
      {suggestions && (
        <datalist id={`${id}-list`}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
      <span className="mt-1 block text-xs text-slate-500">
        {value.length}/{max}
      </span>
    </div>
  )
}
