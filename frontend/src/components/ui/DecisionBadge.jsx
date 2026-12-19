import { CheckCircle2, XCircle, AlertTriangle, HelpCircle } from 'lucide-react'

export const DECISION_META = {
  eligible: {
    key: 'eligible',
    label: 'Eligible',
    shortLabel: 'Eligible',
    description: 'Authoritative active records satisfy every active policy condition.',
    icon: CheckCircle2,
    tone: 'emerald',
    badgeClass: 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200',
    dotClass: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]',
    bannerClass: 'border-emerald-400/30 bg-gradient-to-br from-emerald-500/14 via-emerald-950/30 to-[#0B0F1E]',
    glowStyle: 'radial-gradient(ellipse 70% 80% at 15% 20%, rgba(16,185,129,0.22), transparent 65%)',
    textAccent: 'text-emerald-300',
  },
  ineligible: {
    key: 'ineligible',
    label: 'Ineligible',
    shortLabel: 'Ineligible',
    description: 'At least one authoritative policy condition is disqualified by active evidence.',
    icon: XCircle,
    tone: 'rose',
    badgeClass: 'border-rose-400/35 bg-rose-500/12 text-rose-200',
    dotClass: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.8)]',
    bannerClass: 'border-rose-400/30 bg-gradient-to-br from-rose-500/14 via-rose-950/30 to-[#0B0F1E]',
    glowStyle: 'radial-gradient(ellipse 70% 80% at 15% 20%, rgba(244,63,94,0.22), transparent 65%)',
    textAccent: 'text-rose-300',
  },
  insufficient_info: {
    key: 'insufficient_info',
    label: 'Insufficient Information',
    shortLabel: 'Insufficient',
    description: 'Required evidence is missing or equal-authority records conflict without resolution.',
    icon: AlertTriangle,
    tone: 'amber',
    badgeClass: 'border-amber-400/35 bg-amber-500/12 text-amber-200',
    dotClass: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]',
    bannerClass: 'border-amber-400/30 bg-gradient-to-br from-amber-500/14 via-amber-950/25 to-[#0B0F1E]',
    glowStyle: 'radial-gradient(ellipse 70% 80% at 15% 20%, rgba(245,158,11,0.20), transparent 65%)',
    textAccent: 'text-amber-300',
  },
}

export function DecisionBadge({ decision, size = 'sm' }) {
  const meta = DECISION_META[decision]
  if (!meta) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-500/30 bg-slate-500/10 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
        <HelpCircle className="h-3 w-3" />
        Pending
      </span>
    )
  }

  const Icon = meta.icon
  const sizeClass =
    size === 'md'
      ? 'px-3 py-1 text-xs gap-1.5'
      : 'px-2.5 py-0.5 text-[11px] gap-1.5'

  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold tracking-wide whitespace-nowrap ${meta.badgeClass} ${sizeClass}`}
    >
      <Icon className={size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3'} />
      {meta.label}
    </span>
  )
}
