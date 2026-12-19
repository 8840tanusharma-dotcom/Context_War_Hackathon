import { motion } from 'framer-motion'

export function LoadingState({ label = 'Evaluating evidence against policy rules...', compact = false }) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'py-6 gap-3' : 'py-14 gap-4'
      }`}
    >
      <div className="relative h-14 w-14">
        <motion.span
          className="absolute inset-0 rounded-full border-2 border-violet-500/20"
        />
        <motion.span
          className="absolute inset-0 rounded-full border-2 border-transparent border-t-violet-400 border-r-cyan-400"
          animate={{ rotate: 360 }}
          transition={{ duration: 1.15, repeat: Infinity, ease: 'linear' }}
        />
        <motion.span
          className="absolute inset-2.5 rounded-full border border-indigo-400/40 border-b-cyan-300/80"
          animate={{ rotate: -360 }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'linear' }}
        />
        <motion.span
          className="absolute inset-5 rounded-full bg-violet-400/70 blur-[2px]"
          animate={{ scale: [0.85, 1.15, 0.85], opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium text-slate-200">{label}</p>
        <p className="font-mono text-[11px] uppercase tracking-widest text-slate-500">
          POST /api/context-war
        </p>
      </div>
    </div>
  )
}
