import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'

const STYLES = {
  success: {
    icon: CheckCircle2,
    border: 'border-emerald-400/35',
    iconColor: 'text-emerald-300',
  },
  error: {
    icon: AlertCircle,
    border: 'border-rose-400/35',
    iconColor: 'text-rose-300',
  },
  info: {
    icon: Info,
    border: 'border-violet-400/35',
    iconColor: 'text-violet-300',
  },
}

export function ToastContainer({ toasts, onDismiss }) {
  return (
    <div
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2.5"
      aria-live="polite"
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const style = STYLES[toast.type] || STYLES.info
          const Icon = style.icon
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className={`pointer-events-auto glass-panel flex items-start gap-3 rounded-xl border ${style.border} p-3.5 shadow-2xl`}
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} />
              <div className="min-w-0 flex-1">
                {toast.title && (
                  <p className="text-xs font-semibold text-white">{toast.title}</p>
                )}
                <p className="text-xs leading-relaxed text-slate-300">{toast.message}</p>
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                className="rounded-md p-0.5 text-slate-500 transition hover:bg-white/5 hover:text-slate-200"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
