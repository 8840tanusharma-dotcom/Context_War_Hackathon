import { AnimatePresence, motion } from 'framer-motion'
import {
  LayoutDashboard,
  FilePlus2,
  GitBranch,
  FlaskConical,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Activity,
} from 'lucide-react'
import { Logo } from '../ui/Logo'

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'new-case', label: 'New Case', icon: FilePlus2 },
  { id: 'analysis', label: 'Evidence Analysis', icon: GitBranch },
  { id: 'test-lab', label: 'Test Lab', icon: FlaskConical },
  { id: 'settings', label: 'Settings', icon: Settings },
]

function SidebarContent({
  activeView,
  onNavigate,
  collapsed,
  onToggleCollapse,
  health,
  caseCount,
  mobile = false,
  onCloseMobile,
}) {
  const isOnline = health.status === 'online'
  const isChecking = health.status === 'checking'

  return (
    <div className="flex h-full flex-col justify-between p-3.5">
      {/* Top logo + nav */}
      <div className="space-y-6">
        <div className={`flex items-center ${collapsed && !mobile ? 'justify-center px-0' : 'justify-between px-1.5'} pt-1`}>
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="text-left focus:outline-none"
            aria-label="Go to ProofIQ Dashboard"
          >
            <Logo collapsed={collapsed && !mobile} size={34} />
          </button>
          {mobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation links */}
        <nav className="space-y-1" aria-label="Primary navigation">
          {!collapsed && (
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              Workspace
            </p>
          )}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const isActive = activeView === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id)
                  if (mobile && onCloseMobile) onCloseMobile()
                }}
                title={collapsed && !mobile ? item.label : undefined}
                className={`group relative flex w-full items-center ${
                  collapsed && !mobile ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5'
                } rounded-xl text-[13.5px] font-medium transition-colors duration-150 ${
                  isActive
                    ? 'text-white'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={mobile ? 'sidebar-active-mobile' : 'sidebar-active-desktop'}
                    className="absolute inset-0 rounded-xl border border-violet-400/30"
                    style={{
                      background:
                        'linear-gradient(95deg, rgba(124,58,237,0.28) 0%, rgba(99,102,241,0.16) 60%, rgba(34,211,238,0.08) 100%)',
                      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.09), 0 8px 24px -10px rgba(124,58,237,0.5)',
                    }}
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  />
                )}
                {isActive && !collapsed && (
                  <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-gradient-to-b from-violet-300 via-indigo-400 to-cyan-300" />
                )}
                <Icon
                  className={`relative z-10 h-[18px] w-[18px] shrink-0 transition-colors ${
                    isActive
                      ? 'text-violet-200'
                      : 'text-slate-400 group-hover:text-violet-300'
                  }`}
                />
                {(!collapsed || mobile) && (
                  <span className="relative z-10 flex-1 truncate text-left">
                    {item.label}
                  </span>
                )}
                {(!collapsed || mobile) && item.id === 'analysis' && caseCount > 0 && (
                  <span className="relative z-10 rounded-md border border-slate-700/80 bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {caseCount}
                  </span>
                )}
              </button>
            )
          })}
        </nav>
      </div>

      {/* Footer status & collapse toggle */}
      <div className="space-y-2.5 pt-4 border-t border-white/[0.06]">
        {/* Backend connection indicator */}
        <div
          className={`flex items-center rounded-xl border border-white/[0.07] bg-white/[0.025] ${
            collapsed && !mobile ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2.5'
          }`}
          title={
            isOnline
              ? `API connected (${health.latencyMs}ms)`
              : isChecking
                ? 'Checking backend...'
                : 'Backend offline'
          }
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            {isOnline && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-50" />
            )}
            <span
              className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                isOnline
                  ? 'bg-emerald-400'
                  : isChecking
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-rose-400'
              }`}
            />
          </span>
          {(!collapsed || mobile) && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11.5px] font-medium text-slate-200">
                {isOnline ? 'API Connected' : isChecking ? 'Checking API…' : 'API Offline'}
              </p>
              <p className="truncate font-mono text-[10px] text-slate-500">
                {isOnline
                  ? `GET /health · ${health.latencyMs}ms`
                  : isChecking
                    ? 'Pinging /health'
                    : 'Start FastAPI :8000'}
              </p>
            </div>
          )}
          {(!collapsed || mobile) && (
            <Activity className={`h-3.5 w-3.5 shrink-0 ${isOnline ? 'text-emerald-400/70' : 'text-slate-600'}`} />
          )}
        </div>

        {/* Collapse button (desktop) */}
        {!mobile && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className={`flex w-full items-center ${
              collapsed ? 'justify-center px-0' : 'justify-between px-3'
            } rounded-xl border border-transparent py-2 text-xs font-medium text-slate-400 transition hover:border-white/[0.08] hover:bg-white/[0.04] hover:text-slate-100`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {!collapsed && <span>Collapse sidebar</span>}
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        )}
      </div>
    </div>
  )
}

export function Sidebar({
  activeView,
  onNavigate,
  collapsed,
  onToggleCollapse,
  health,
  caseCount,
  mobileOpen,
  onCloseMobile,
}) {
  return (
    <>
      {/* Desktop collapsible sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 78 : 260 }}
        transition={{ type: 'spring', stiffness: 360, damping: 36 }}
        className="sticky top-0 z-30 hidden h-screen shrink-0 border-r border-white/[0.07] bg-[#090C16]/80 backdrop-blur-2xl lg:block"
      >
        <SidebarContent
          activeView={activeView}
          onNavigate={onNavigate}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          health={health}
          caseCount={caseCount}
        />
      </motion.aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="relative z-10 h-full w-[268px] border-r border-white/[0.09] bg-[#090C16]/95 backdrop-blur-2xl"
            >
              <SidebarContent
                activeView={activeView}
                onNavigate={onNavigate}
                collapsed={false}
                health={health}
                caseCount={caseCount}
                mobile
                onCloseMobile={onCloseMobile}
              />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}
