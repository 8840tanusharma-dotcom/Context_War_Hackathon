import { motion } from 'framer-motion'
import { FileCheck2 } from 'lucide-react'

export function EvidenceChip({
  docId,
  label,
  active = false,
  tone = 'violet',
  onClick,
  size = 'md',
}) {
  const toneMap = {
    emerald: active
      ? 'border-emerald-300/70 bg-emerald-500/25 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.28)]'
      : 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200 hover:border-emerald-300/60 hover:bg-emerald-500/20',
    rose: active
      ? 'border-rose-300/70 bg-rose-500/25 text-rose-100 shadow-[0_0_20px_rgba(244,63,94,0.28)]'
      : 'border-rose-400/35 bg-rose-500/12 text-rose-200 hover:border-rose-300/60 hover:bg-rose-500/20',
    amber: active
      ? 'border-amber-300/70 bg-amber-500/25 text-amber-100 shadow-[0_0_20px_rgba(245,158,11,0.28)]'
      : 'border-amber-400/35 bg-amber-500/12 text-amber-200 hover:border-amber-300/60 hover:bg-amber-500/20',
    violet: active
      ? 'border-violet-300/70 bg-violet-500/28 text-white shadow-[0_0_20px_rgba(139,92,246,0.32)]'
      : 'border-violet-400/35 bg-violet-500/12 text-violet-100 hover:border-violet-300/60 hover:bg-violet-500/22',
  }

  const sizes = {
    sm: 'px-2 py-0.5 text-[11px] gap-1',
    md: 'px-3 py-1.5 text-xs gap-1.5',
    lg: 'px-3.5 py-2 text-sm gap-2',
  }

  return (
    <motion.button
      type="button"
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className={`inline-flex items-center rounded-lg border font-mono font-semibold transition-all duration-150 ${onClick ? 'cursor-pointer' : 'cursor-default'} ${toneMap[tone] || toneMap.violet} ${sizes[size] || sizes.md}`}
      title={label ? `${docId} — ${label}` : `Inspect evidence document ${docId}`}
    >
      <FileCheck2 className={size === 'sm' ? 'h-3 w-3 opacity-80' : 'h-3.5 w-3.5 opacity-85'} />
      <span>{docId}</span>
      {label && <span className="font-sans text-[11px] font-normal opacity-75">{label}</span>}
    </motion.button>
  )
}
