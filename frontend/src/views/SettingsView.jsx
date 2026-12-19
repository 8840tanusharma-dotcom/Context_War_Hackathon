import { useState } from 'react'
import {
  Server,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Save,
  Download,
  Trash2,
  ShieldCheck,
  Terminal,
} from 'lucide-react'
import { getApiBaseUrl, setApiBaseUrl } from '../lib/api'
import { GlassPanel } from '../components/ui/GlassPanel'
import { Badge } from '../components/ui/Badge'

export function SettingsView({
  health,
  onRefreshHealth,
  cases,
  onClearHistory,
  notify,
}) {
  const [apiUrl, setApiUrl] = useState(() => getApiBaseUrl())
  const [saving, setSaving] = useState(false)

  const handleSaveUrl = async (e) => {
    e.preventDefault()
    setSaving(true)
    setApiBaseUrl(apiUrl)
    await onRefreshHealth()
    setSaving(false)
    notify?.({
      type: 'success',
      title: 'Endpoint Updated',
      message: apiUrl.trim()
        ? `API requests now target ${apiUrl.trim()}`
        : 'Using Vite dev proxy (/api and /health → http://127.0.0.1:8000).',
    })
  }

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(cases, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `proofiq-cases-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    notify?.({
      type: 'info',
      title: 'History Exported',
      message: `Exported ${cases.length} evaluated case record(s).`,
    })
  }

  const isOnline = health.status === 'online'

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-1">
        <h2 className="font-display text-2xl font-bold tracking-tight text-white">
          Settings &amp; Backend Connection
        </h2>
        <p className="text-sm text-slate-400">
          Configure the FastAPI endpoint, inspect live health diagnostics, and manage local session history.
        </p>
      </div>

      {/* Backend connection card */}
      <GlassPanel className="p-6 space-y-5">
        <div className="flex flex-col gap-3 border-b border-white/[0.07] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-400/25 bg-violet-500/12 text-violet-300">
              <Server className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">FastAPI Backend Endpoint</h3>
              <p className="text-xs text-slate-400">
                Leave empty during local dev to use the built-in Vite proxy.
              </p>
            </div>
          </div>

          <Badge tone={isOnline ? 'emerald' : 'rose'} dot>
            {isOnline ? `Healthy · ${health.latencyMs}ms` : 'Offline'}
          </Badge>
        </div>

        <form onSubmit={handleSaveUrl} className="space-y-3">
          <label htmlFor="api-base-url" className="text-xs font-medium text-slate-300">
            API Base URL Override (optional)
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              id="api-base-url"
              type="text"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="http://127.0.0.1:8000 (leave blank for Vite proxy)"
              className="input-surface flex-1 rounded-xl px-3.5 py-2.5 font-mono text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={saving}
              className="btn-primary-gradient inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              Save &amp; Test
            </button>
            <button
              type="button"
              onClick={onRefreshHealth}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08] cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${health.status === 'checking' ? 'animate-spin' : ''}`} />
              Ping
            </button>
          </div>
        </form>

        {/* Health diagnostics */}
        <div className="rounded-xl border border-white/[0.07] bg-[#060912]/80 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-slate-400">
              Latest GET /health Probe
            </span>
            {isOnline ? (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> Connected
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-rose-300">
                <XCircle className="h-3.5 w-3.5" /> Unreachable
              </span>
            )}
          </div>
          <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-cyan-200">
            {JSON.stringify(
              {
                status: health.status,
                project: health.project || null,
                latencyMs: health.latencyMs ?? null,
                endpoint: health.endpoint || '/health',
                error: health.error || null,
              },
              null,
              2
            )}
          </pre>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-indigo-400/20 bg-indigo-500/[0.06] px-4 py-3 text-xs text-slate-300">
          <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" />
          <div>
            <p className="font-medium text-indigo-200">Start the ProofIQ backend locally</p>
            <code className="mt-1 block font-mono text-[11px] text-slate-300">
              cd backend; .\.venv\Scripts\Activate.ps1; uvicorn app.main:app --reload
            </code>
          </div>
        </div>
      </GlassPanel>

      {/* Strict Contract Reference */}
      <GlassPanel className="p-6 space-y-4">
        <div className="flex items-center gap-3 border-b border-white/[0.07] pb-3.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
            <ShieldCheck className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">API Contract Reference</h3>
            <p className="text-xs text-slate-400">
              Frontend strictly respects ProofIQ&apos;s FastAPI &amp; Pydantic schemas.
            </p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-white/[0.07] bg-black/30 p-3.5 space-y-2">
            <p className="font-mono text-[11px] font-semibold text-emerald-300">GET /health</p>
            <pre className="font-mono text-[11px] leading-relaxed text-slate-300">{`{
  "status": "healthy",
  "project": "ProofIQ"
}`}</pre>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-black/30 p-3.5 space-y-2">
            <p className="font-mono text-[11px] font-semibold text-violet-300">POST /api/context-war</p>
            <pre className="font-mono text-[11px] leading-relaxed text-slate-300">{`{
  "case_id": "CASE001",
  "decision": "eligible" | "ineligible" | "insufficient_info",
  "evidence": ["D1", "D3", "D5"] // max 5 distinct
}`}</pre>
          </div>
        </div>
      </GlassPanel>

      {/* Local history storage */}
      <GlassPanel className="p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Local Case History</h3>
            <p className="text-xs text-slate-400">
              {cases.length} evaluated case(s) stored in browser <code className="font-mono">localStorage</code>.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExport}
              disabled={cases.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={onClearHistory}
              disabled={cases.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear History
            </button>
          </div>
        </div>
      </GlassPanel>
    </div>
  )
}
