import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Plus,
  FlaskConical,
  ArrowRight,
  FolderKanban,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  ShieldCheck,
  GitBranch,
  Cpu,
  FileCheck2,
  Trash2,
  Clock,
  Sparkles,
} from 'lucide-react'
import { GlassPanel } from '../components/ui/GlassPanel'
import { DecisionBadge } from '../components/ui/DecisionBadge'
import { Badge } from '../components/ui/Badge'
import { formatRelativeTime } from '../lib/caseHelpers'

const PIPELINE_STAGES = [
  {
    step: '01',
    title: 'Document Intake',
    detail: 'Up to 30 records with unique IDs & metadata',
    icon: FolderKanban,
    accent: 'violet',
  },
  {
    step: '02',
    title: 'Authority & Supersession',
    detail: 'Final overrides draft; corrections replace records',
    icon: GitBranch,
    accent: 'cyan',
  },
  {
    step: '03',
    title: 'Deterministic Engine',
    detail: 'Rule-based verification with conflict guards',
    icon: Cpu,
    accent: 'indigo',
  },
  {
    step: '04',
    title: 'Minimal Evidence',
    detail: '1–5 distinct valid IDs, zero fabricated claims',
    icon: FileCheck2,
    accent: 'emerald',
  },
]

const STAGE_COLORS = {
  violet: 'border-violet-400/30 bg-violet-500/12 text-violet-300',
  cyan: 'border-cyan-400/30 bg-cyan-500/12 text-cyan-300',
  indigo: 'border-indigo-400/30 bg-indigo-500/12 text-indigo-300',
  emerald: 'border-emerald-400/30 bg-emerald-500/12 text-emerald-300',
}

export function DashboardView({
  cases,
  health,
  onCreateNewCase,
  onOpenTestLab,
  onOpenCase,
  onDeleteCase,
}) {
  const [query, setQuery] = useState('')
  const [decisionFilter, setDecisionFilter] = useState('all')

  const stats = useMemo(() => {
    const total = cases.length
    const eligible = cases.filter((c) => c.response?.decision === 'eligible').length
    const ineligible = cases.filter((c) => c.response?.decision === 'ineligible').length
    const insufficient = cases.filter((c) => c.response?.decision === 'insufficient_info').length
    return { total, eligible, ineligible, insufficient }
  }, [cases])

  const filteredCases = useMemo(() => {
    const q = query.trim().toLowerCase()
    return cases.filter((item) => {
      if (decisionFilter !== 'all' && item.response?.decision !== decisionFilter) {
        return false
      }
      if (!q) return true
      return (
        item.response?.case_id?.toLowerCase().includes(q) ||
        item.request?.question?.toLowerCase().includes(q) ||
        item.response?.decision?.toLowerCase().includes(q)
      )
    })
  }, [cases, query, decisionFilter])

  const latestCase = cases[0] || null

  const statCards = [
    {
      label: 'Cases Evaluated',
      value: stats.total,
      hint: stats.total === 0 ? 'No evaluations yet' : 'Real backend runs',
      icon: FolderKanban,
      accent: 'text-violet-300',
      iconWrap: 'border-violet-400/25 bg-violet-500/12',
      barColor: 'from-violet-500 to-indigo-400',
      ratio: stats.total > 0 ? 100 : 0,
    },
    {
      label: 'Eligible',
      value: stats.eligible,
      hint: stats.total > 0 ? `${Math.round((stats.eligible / stats.total) * 100)}% of evaluated` : 'Awaiting cases',
      icon: CheckCircle2,
      accent: 'text-emerald-300',
      iconWrap: 'border-emerald-400/25 bg-emerald-500/12',
      barColor: 'from-emerald-500 to-teal-300',
      ratio: stats.total > 0 ? Math.round((stats.eligible / stats.total) * 100) : 0,
    },
    {
      label: 'Ineligible',
      value: stats.ineligible,
      hint: stats.total > 0 ? `${Math.round((stats.ineligible / stats.total) * 100)}% of evaluated` : 'Awaiting cases',
      icon: XCircle,
      accent: 'text-rose-300',
      iconWrap: 'border-rose-400/25 bg-rose-500/12',
      barColor: 'from-rose-500 to-pink-400',
      ratio: stats.total > 0 ? Math.round((stats.ineligible / stats.total) * 100) : 0,
    },
    {
      label: 'Insufficient Info',
      value: stats.insufficient,
      hint: stats.total > 0 ? `${Math.round((stats.insufficient / stats.total) * 100)}% of evaluated` : 'Awaiting cases',
      icon: AlertTriangle,
      accent: 'text-amber-300',
      iconWrap: 'border-amber-400/25 bg-amber-500/12',
      barColor: 'from-amber-400 to-orange-400',
      ratio: stats.total > 0 ? Math.round((stats.insufficient / stats.total) * 100) : 0,
    },
  ]

  return (
    <div className="space-y-8">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#0F1429]/90 via-[#0A0E1C]/90 to-[#081221]/90 p-6 sm:p-8 lg:p-10 shadow-[0_30px_80px_-30px_rgba(79,70,229,0.35)]">
        {/* Hero ambient glow */}
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full opacity-40 blur-[90px]"
          style={{
            background: 'radial-gradient(circle, rgba(139,92,246,0.65) 0%, rgba(34,211,238,0.22) 60%, transparent 80%)',
          }}
          aria-hidden="true"
        />
        <div className="pointer-events-none grid-pattern absolute inset-0 opacity-35" aria-hidden="true" />

        <div className="relative z-10 grid gap-8 xl:grid-cols-12 xl:items-center">
          {/* Left copy */}
          <div className="xl:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-500/10 px-3 py-1 text-[11.5px] font-medium text-violet-200">
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              <span>ProofIQ · Deterministic Evidence Engine</span>
              <span className="h-1 w-1 rounded-full bg-violet-300/60" />
              <span className="font-mono text-[10.5px] text-cyan-200">v0.1</span>
            </div>

            <div className="space-y-3">
              <h1 className="font-display text-4xl font-bold leading-[1.06] tracking-[-0.03em] sm:text-5xl lg:text-[54px]">
                <span className="gradient-text-hero">
                  Evidence.
                  <br />
                  Intelligence.
                  <br />
                  Decisions.
                </span>
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-slate-300 sm:text-[17px]">
                Turn complex records into transparent, evidence-backed decisions.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={onCreateNewCase}
                className="btn-primary-gradient inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Create New Case
                <ArrowRight className="h-4 w-4 opacity-80" />
              </motion.button>

              <button
                type="button"
                onClick={onOpenTestLab}
                className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-3 text-sm font-medium text-slate-200 transition hover:border-violet-400/40 hover:bg-white/[0.07] cursor-pointer"
              >
                <FlaskConical className="h-4 w-4 text-violet-300" />
                Open Test Lab
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Strict API schema (<code className="font-mono text-slate-300">extra=&quot;forbid&quot;</code>)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <FileCheck2 className="h-3.5 w-3.5 text-cyan-400" />
                1–5 minimal evidence IDs
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health.status === 'online' ? 'bg-emerald-400' : 'bg-rose-400'
                  }`}
                />
                {health.status === 'online' ? 'FastAPI Connected' : 'Awaiting FastAPI'}
              </span>
            </div>
          </div>

          {/* Right: Evidence Analysis Pipeline Preview (NO fabricated analysis results) */}
          <div className="xl:col-span-5">
            <div className="relative overflow-hidden rounded-2xl border border-white/[0.1] bg-[#070B17]/85 p-5 shadow-2xl">
              {/* Subtle animated scan line */}
              <div
                className="animate-scan-line pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-violet-500/12 to-transparent"
                aria-hidden="true"
              />

              <div className="relative z-10 flex items-center justify-between border-b border-white/[0.07] pb-3">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.9)]" />
                  <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-200">
                    Evidence Pipeline Preview
                  </span>
                </div>
                <Badge tone={latestCase ? 'emerald' : 'indigo'}>
                  {latestCase ? 'Latest Real Run' : 'Architecture'}
                </Badge>
              </div>

              <div className="relative z-10 mt-4 space-y-2.5">
                {PIPELINE_STAGES.map((stage, idx) => {
                  const Icon = stage.icon
                  return (
                    <motion.div
                      key={stage.step}
                      initial={{ opacity: 0, x: 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.08 * idx, duration: 0.25 }}
                      className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5"
                    >
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${STAGE_COLORS[stage.accent]}`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-slate-500">{stage.step}</span>
                          <span className="truncate text-xs font-semibold text-white">{stage.title}</span>
                        </div>
                        <p className="truncate text-[11px] text-slate-400">{stage.detail}</p>
                      </div>
                    </motion.div>
                  )
                })}
              </div>

              {/* Footer: shows real latest case OR clean empty schema preview */}
              <div className="relative z-10 mt-4 rounded-xl border border-dashed border-white/[0.1] bg-black/30 px-3.5 py-3">
                {latestCase ? (
                  <button
                    type="button"
                    onClick={() => onOpenCase(latestCase.id)}
                    className="flex w-full items-center justify-between gap-3 text-left cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                        Last Evaluated · {latestCase.response.case_id}
                      </p>
                      <p className="truncate text-xs font-medium text-slate-200 group-hover:text-violet-200 transition">
                        {latestCase.request.documents.length} docs → {latestCase.response.evidence.length} cited IDs
                      </p>
                    </div>
                    <DecisionBadge decision={latestCase.response.decision} />
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                        Output Contract
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {'{ case_id, decision, evidence }'}
                      </p>
                    </div>
                    <span className="rounded-md border border-slate-700/70 bg-slate-800/50 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                      No case yet
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Statistics Row (Real local session counts only) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold tracking-tight text-slate-200">
            Session Evaluation Metrics
          </h2>
          <span className="font-mono text-[10.5px] text-slate-500">
            Derived strictly from real POST /api/context-war calls
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {statCards.map((card, idx) => {
            const Icon = card.icon
            return (
              <GlassPanel
                key={card.label}
                hover
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.05, duration: 0.28 }}
                className="p-5"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-400">{card.label}</p>
                    <p className={`mt-2 font-display text-3xl font-bold tracking-tight ${card.value === 0 ? 'text-slate-300' : 'text-white'}`}>
                      {card.value}
                    </p>
                  </div>
                  <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${card.iconWrap}`}>
                    <Icon className={`h-5 w-5 ${card.accent}`} />
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${card.ratio}%` }}
                      transition={{ duration: 0.55, ease: 'easeOut' }}
                      className={`h-full rounded-full bg-gradient-to-r ${card.barColor}`}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">{card.hint}</p>
                </div>
              </GlassPanel>
            )
          })}
        </div>
      </section>

      {/* Recent Cases Table */}
      <section className="glass-panel rounded-2xl overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-white/[0.07] p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold tracking-tight text-white">
              Recent Cases
            </h2>
            <p className="text-xs text-slate-400">
              Evaluated cases stored locally in this browser with full backend responses.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search case ID or question..."
                className="input-surface w-full rounded-xl py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 sm:w-56"
              />
            </div>

            <div className="inline-flex rounded-xl border border-white/[0.08] bg-black/30 p-1">
              {[
                { id: 'all', label: 'All' },
                { id: 'eligible', label: 'Eligible' },
                { id: 'ineligible', label: 'Ineligible' },
                { id: 'insufficient_info', label: 'Insufficient' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDecisionFilter(opt.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                    decisionFilter === opt.id
                      ? 'bg-violet-500/20 text-violet-100 border border-violet-400/30'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredCases.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-violet-400/20 bg-violet-500/[0.08]">
              <FolderKanban className="h-6 w-6 text-violet-300/80" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-white">
              {cases.length === 0 ? 'No cases evaluated yet' : 'No matching cases found'}
            </h3>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
              {cases.length === 0
                ? 'Create a new case or run a live verification scenario in the Test Lab to see real backend decisions here.'
                : 'Try clearing your search filter or switching the decision status tab.'}
            </p>
            {cases.length === 0 && (
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onCreateNewCase}
                  className="btn-primary-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create New Case
                </button>
                <button
                  type="button"
                  onClick={onOpenTestLab}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08] cursor-pointer"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-violet-300" />
                  Run Test Lab
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left">
              <thead>
                <tr className="border-b border-white/[0.06] bg-white/[0.015] text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                  <th className="px-5 py-3">Case ID</th>
                  <th className="px-4 py-3">Question</th>
                  <th className="px-4 py-3">Decision</th>
                  <th className="px-4 py-3">Evidence</th>
                  <th className="px-4 py-3">Latency</th>
                  <th className="px-4 py-3">Evaluated</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredCases.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => onOpenCase(item.id)}
                    className="group cursor-pointer transition-colors hover:bg-violet-500/[0.05]"
                  >
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-white">
                      {item.response.case_id}
                    </td>
                    <td className="max-w-xs truncate px-4 py-3.5 text-xs text-slate-300">
                      {item.request.question}
                    </td>
                    <td className="px-4 py-3.5">
                      <DecisionBadge decision={item.response.decision} />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1">
                        {item.response.evidence.length > 0 ? (
                          item.response.evidence.map((eid) => (
                            <span
                              key={eid}
                              className="rounded-md border border-violet-400/25 bg-violet-500/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-violet-200"
                            >
                              {eid}
                            </span>
                          ))
                        ) : (
                          <span className="font-mono text-[11px] text-slate-500">none</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-slate-500" />
                        {typeof item.latencyMs === 'number' ? `${item.latencyMs}ms` : '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-400">
                      {formatRelativeTime(item.evaluatedAt)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div
                        className="inline-flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenCase(item.id)}
                          className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-violet-400/40 hover:text-white cursor-pointer"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCase(item.id)}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/12 hover:text-rose-300 cursor-pointer"
                          title="Remove from local history"
                          aria-label={`Delete case ${item.response.case_id}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
