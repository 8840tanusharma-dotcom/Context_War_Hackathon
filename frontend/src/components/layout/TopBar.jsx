import { Menu, RefreshCw, Plus } from 'lucide-react'

const VIEW_HEADERS = {
  dashboard: {
    eyebrow: 'Overview',
    title: 'Command Center',
  },
  'new-case': {
    eyebrow: 'Intake',
    title: 'New Case Evaluation',
  },
  analysis: {
    eyebrow: 'Traceability',
    title: 'Evidence Analysis',
  },
  'test-lab': {
    eyebrow: 'Verification',
    title: 'Context War Test Lab',
  },
  settings: {
    eyebrow: 'System',
    title: 'Settings & Connection',
  },
}

export function TopBar({
  activeView,
  onOpenMobile,
  health,
  onRefreshHealth,
  onCreateNewCase,
}) {
  const header = VIEW_HEADERS[activeView] || VIEW_HEADERS.dashboard
  const isOnline = health.status === 'online'
  const isChecking = health.status === 'checking'

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-white/[0.06] bg-[#080A12]/72 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobile}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.03] text-slate-300 transition hover:bg-white/[0.08] hover:text-white lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex min-w-0 items-center gap-2.5">
          <span className="hidden text-xs font-medium text-slate-500 sm:inline">
            {header.eyebrow}
          </span>
          <span className="hidden text-slate-700 sm:inline">/</span>
          <h1 className="truncate font-display text-[15px] font-semibold tracking-tight text-white">
            {header.title}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onRefreshHealth}
          className={`hidden items-center gap-2 rounded-full border px-3 py-1.5 text-[11.5px] font-medium transition sm:inline-flex ${
            isOnline
              ? 'border-emerald-400/25 bg-emerald-500/8 text-emerald-200 hover:bg-emerald-500/14'
              : isChecking
                ? 'border-amber-400/25 bg-amber-500/8 text-amber-200'
                : 'border-rose-400/25 bg-rose-500/8 text-rose-200 hover:bg-rose-500/14'
          }`}
          title="Recheck backend health (GET /health)"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isOnline ? 'bg-emerald-400' : isChecking ? 'bg-amber-400 animate-pulse' : 'bg-rose-400'
            }`}
          />
          <span>
            {isOnline
              ? `Backend Ready · ${health.latencyMs}ms`
              : isChecking
                ? 'Connecting…'
                : 'Backend Offline'}
          </span>
          <RefreshCw className={`h-3 w-3 opacity-70 ${isChecking ? 'animate-spin' : ''}`} />
        </button>

        {activeView !== 'new-case' && (
          <button
            type="button"
            onClick={onCreateNewCase}
            className="btn-primary-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">New Case</span>
            <span className="sm:hidden">New</span>
          </button>
        )}
      </div>
    </header>
  )
}
