import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { checkBackendHealth } from './lib/api'
import {
  clearCaseHistory,
  loadCaseHistory,
  loadSidebarCollapsed,
  saveCaseHistory,
  saveSidebarCollapsed,
} from './lib/storage'
import { AmbientBackground } from './components/ui/AmbientBackground'
import { ToastContainer } from './components/ui/Toast'
import { Sidebar } from './components/layout/Sidebar'
import { TopBar } from './components/layout/TopBar'
import { DashboardView } from './views/DashboardView'
import { NewCaseView } from './views/NewCaseView'
import { EvidenceAnalysisView } from './views/EvidenceAnalysisView'
import { TestLabView } from './views/TestLabView'
import { SettingsView } from './views/SettingsView'

export default function App() {
  const [activeView, setActiveView] = useState('dashboard')
  const [collapsed, setCollapsed] = useState(() => loadSidebarCollapsed())
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [cases, setCases] = useState(() => loadCaseHistory())
  const [activeCaseId, setActiveCaseId] = useState(() => loadCaseHistory()[0]?.id || null)
  const [toasts, setToasts] = useState([])
  const [health, setHealth] = useState({
    status: 'checking',
    project: 'ProofIQ',
    latencyMs: null,
    endpoint: '/health',
    error: null,
  })

  const notify = useCallback(({ type = 'info', title, message }) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [...prev.slice(-3), { id, type, title, message }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4200)
  }, [])

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const refreshHealth = useCallback(async () => {
    setHealth((prev) => ({ ...prev, status: 'checking', error: null }))
    try {
      const res = await checkBackendHealth()
      setHealth({
        status: 'online',
        project: res.project,
        latencyMs: res.latencyMs,
        endpoint: res.endpoint,
        error: null,
      })
    } catch (err) {
      setHealth({
        status: 'offline',
        project: null,
        latencyMs: null,
        endpoint: '/health',
        error: err.message || 'Backend unreachable',
      })
    }
  }, [])

  useEffect(() => {
    refreshHealth()
  }, [refreshHealth])

  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev
      saveSidebarCollapsed(next)
      return next
    })
  }

  const handleCaseEvaluated = useCallback((record) => {
    setCases((prev) => {
      const next = [record, ...prev]
      saveCaseHistory(next)
      return next
    })
    setActiveCaseId(record.id)
  }, [])

  const handleDeleteCase = useCallback((id) => {
    setCases((prev) => {
      const next = prev.filter((c) => c.id !== id)
      saveCaseHistory(next)
      if (activeCaseId === id) {
        setActiveCaseId(next[0]?.id || null)
      }
      return next
    })
    notify({ type: 'info', title: 'Removed', message: 'Case removed from local history.' })
  }, [activeCaseId, notify])

  const handleClearHistory = useCallback(() => {
    clearCaseHistory()
    setCases([])
    setActiveCaseId(null)
    notify({ type: 'info', title: 'History Cleared', message: 'Local case history has been cleared.' })
  }, [notify])

  const handleOpenCase = useCallback((id) => {
    setActiveCaseId(id)
    setActiveView('analysis')
  }, [])

  const renderView = () => {
    switch (activeView) {
      case 'new-case':
        return (
          <NewCaseView
            onCaseEvaluated={handleCaseEvaluated}
            onInspectCase={handleOpenCase}
            notify={notify}
          />
        )
      case 'analysis':
        return (
          <EvidenceAnalysisView
            cases={cases}
            activeCaseId={activeCaseId}
            onSelectCase={setActiveCaseId}
            onCreateNewCase={() => setActiveView('new-case')}
            onOpenTestLab={() => setActiveView('test-lab')}
          />
        )
      case 'test-lab':
        return (
          <TestLabView
            onCaseEvaluated={handleCaseEvaluated}
            onInspectCase={handleOpenCase}
            notify={notify}
          />
        )
      case 'settings':
        return (
          <SettingsView
            health={health}
            onRefreshHealth={refreshHealth}
            cases={cases}
            onClearHistory={handleClearHistory}
            notify={notify}
          />
        )
      case 'dashboard':
      default:
        return (
          <DashboardView
            cases={cases}
            health={health}
            onCreateNewCase={() => setActiveView('new-case')}
            onOpenTestLab={() => setActiveView('test-lab')}
            onOpenCase={handleOpenCase}
            onDeleteCase={handleDeleteCase}
          />
        )
    }
  }

  return (
    <div className="relative flex min-h-screen w-full bg-[#080A12] text-slate-100">
      <AmbientBackground />

      <Sidebar
        activeView={activeView}
        onNavigate={setActiveView}
        collapsed={collapsed}
        onToggleCollapse={handleToggleCollapse}
        health={health}
        caseCount={cases.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <TopBar
          activeView={activeView}
          onOpenMobile={() => setMobileMenuOpen(true)}
          health={health}
          onRefreshHealth={refreshHealth}
          onCreateNewCase={() => setActiveView('new-case')}
        />

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              {renderView()}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="border-t border-white/[0.05] px-4 py-4 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-2 text-[11px] text-slate-500 sm:flex-row">
            <p>ProofIQ · AI Evidence &amp; Decision Agent</p>
            <p className="font-mono">Deterministic rules · Zero fabricated evidence</p>
          </div>
        </footer>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
