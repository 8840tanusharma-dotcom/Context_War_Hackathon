const TONE_CLASSES = {
  violet: 'border-violet-400/25 bg-violet-500/12 text-violet-200',
  indigo: 'border-indigo-400/25 bg-indigo-500/12 text-indigo-200',
  cyan: 'border-cyan-400/25 bg-cyan-500/10 text-cyan-200',
  emerald: 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200',
  amber: 'border-amber-400/30 bg-amber-500/10 text-amber-200',
  rose: 'border-rose-400/25 bg-rose-500/10 text-rose-200',
  slate: 'border-slate-400/20 bg-slate-500/10 text-slate-300',
}

export function Badge({ children, tone = 'slate', dot = false, className = '' }) {
  const dotColors = {
    violet: 'bg-violet-400',
    indigo: 'bg-indigo-400',
    cyan: 'bg-cyan-400',
    emerald: 'bg-emerald-400',
    amber: 'bg-amber-400',
    rose: 'bg-rose-400',
    slate: 'bg-slate-400',
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide whitespace-nowrap ${TONE_CLASSES[tone] || TONE_CLASSES.slate} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dotColors[tone] || dotColors.slate}`} />}
      {children}
    </span>
  )
}
