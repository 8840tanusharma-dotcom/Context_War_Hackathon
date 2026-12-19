import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  FlaskConical,
  Play,
  PlayCircle,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowUpRight,
  RotateCcw,
  AlertCircle,
} from 'lucide-react'
import { TEST_SCENARIOS } from '../lib/testScenarios'
import { evaluateCase } from '../lib/api'
import { GlassPanel } from '../components/ui/GlassPanel'
import { Badge } from '../components/ui/Badge'
import { DecisionBadge } from '../components/ui/DecisionBadge'

function verifyScenarioResult(scenario, response) {
  const decisionMatches = response.decision === scenario.expectedDecision
  const evidenceSetValid =
    Array.isArray(response.evidence) &&
    response.evidence.length <= (scenario.maxEvidence ?? 5) &&
    new Set(response.evidence).size === response.evidence.length

  let evidenceMatches = true
  if (Array.isArray(scenario.expectedEvidence)) {
    const actualSorted = [...response.evidence].sort().join(',')
    const expectedSorted = [...scenario.expectedEvidence].sort().join(',')
    evidenceMatches = actualSorted === expectedSorted
  }

  return {
    passed: decisionMatches && evidenceSetValid && evidenceMatches,
    decisionMatches,
    evidenceMatches,
    evidenceSetValid,
  }
}

export function TestLabView({ onCaseEvaluated, onInspectCase, notify }) {
  const [results, setResults] = useState({})
  const [runningId, setRunningId] = useState(null)
  const [runningAll, setRunningAll] = useState(false)

  const runScenario = async (scenario) => {
    setRunningId(scenario.id)
    try {
      const apiRes = await evaluateCase(scenario.payload)
      const check = verifyScenarioResult(scenario, apiRes.response)
      const record = {
        id: `${apiRes.response.case_id}-${Date.now()}`,
        ...apiRes,
      }
      setResults((prev) => ({
        ...prev,
        [scenario.id]: {
          status: check.passed ? 'pass' : 'fail',
          check,
          record,
        },
      }))
      onCaseEvaluated?.(record)
      return check.passed
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [scenario.id]: {
          status: 'error',
          error: err.message || 'Backend request failed.',
        },
      }))
      return false
    } finally {
      setRunningId(null)
    }
  }

  const handleRunAll = async () => {
    setRunningAll(true)
    let passed = 0
    for (const scenario of TEST_SCENARIOS) {
      const ok = await runScenario(scenario)
      if (ok) passed += 1
    }
    setRunningAll(false)
    notify?.({
      type: passed === TEST_SCENARIOS.length ? 'success' : 'info',
      title: 'Test Suite Completed',
      message: `${passed} / ${TEST_SCENARIOS.length} live backend scenarios passed.`,
    })
  }

  const totalRun = Object.keys(results).length
  const passedCount = Object.values(results).filter((r) => r.status === 'pass').length
  const failedCount = Object.values(results).filter((r) => r.status === 'fail' || r.status === 'error').length

  return (
    <div className="space-y-6">
      {/* Header banner */}
      <GlassPanel className="p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Badge tone="violet" dot>Live Backend Runner</Badge>
              <span className="font-mono text-[10.5px] text-slate-500">
                Mirrors backend/tests/test_context_war.py
              </span>
            </div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              Context War Test Lab
            </h2>
            <p className="max-w-2xl text-sm text-slate-400">
              Every scenario below sends its real payload to <code className="font-mono text-xs text-violet-300">POST /api/context-war</code> and verifies the live response against the hackathon contract.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {totalRun > 0 && (
              <button
                type="button"
                onClick={() => setResults({})}
                disabled={runningAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-slate-300 transition hover:bg-white/[0.07] disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={handleRunAll}
              disabled={runningAll || runningId !== null}
              className="btn-primary-gradient inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
            >
              <PlayCircle className="h-4 w-4" />
              {runningAll ? 'Running Live Suite…' : `Run All ${TEST_SCENARIOS.length} Scenarios`}
            </button>
          </div>
        </div>

        {/* Summary progress strip */}
        {totalRun > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-white/[0.07] pt-4 text-xs">
            <span className="font-mono text-slate-300">
              Executed: <strong className="text-white">{totalRun}/{TEST_SCENARIOS.length}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {passedCount} Passed
            </span>
            {failedCount > 0 && (
              <span className="inline-flex items-center gap-1.5 font-mono text-rose-300">
                <XCircle className="h-3.5 w-3.5" />
                {failedCount} Failed / Error
              </span>
            )}
            <div className="h-1.5 flex-1 min-w-[140px] overflow-hidden rounded-full bg-white/[0.06]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${(totalRun / TEST_SCENARIOS.length) * 100}%` }}
              />
            </div>
          </div>
        )}
      </GlassPanel>

      {/* Scenario Cards Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {TEST_SCENARIOS.map((scenario, idx) => {
          const outcome = results[scenario.id]
          const isRunning = runningId === scenario.id

          return (
            <motion.div
              key={scenario.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.03, duration: 0.22 }}
              className={`glass-panel rounded-2xl p-5 space-y-3.5 border transition-colors ${
                outcome?.status === 'pass'
                  ? 'border-emerald-400/35'
                  : outcome?.status === 'fail' || outcome?.status === 'error'
                    ? 'border-rose-400/35'
                    : 'border-white/[0.1]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-violet-300">
                      {scenario.id}
                    </span>
                    <Badge tone="indigo">{scenario.category}</Badge>
                    <span className="font-mono text-[10px] text-slate-500">
                      {scenario.payload.documents.length} docs
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{scenario.title}</h3>
                </div>

                {outcome?.status === 'pass' && (
                  <Badge tone="emerald" dot>PASS</Badge>
                )}
                {outcome?.status === 'fail' && (
                  <Badge tone="rose" dot>FAIL</Badge>
                )}
                {outcome?.status === 'error' && (
                  <Badge tone="rose" dot>ERROR</Badge>
                )}
              </div>

              <p className="text-xs leading-relaxed text-slate-400">{scenario.description}</p>

              {/* Expected contract */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/25 px-3 py-2 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">Expected:</span>
                  <DecisionBadge decision={scenario.expectedDecision} />
                </div>
                <span className="font-mono text-slate-400">
                  {scenario.expectedEvidence
                    ? `[${scenario.expectedEvidence.join(', ')}]`
                    : `≤ ${scenario.maxEvidence ?? 5} IDs`}
                </span>
              </div>

              {/* Actual backend result */}
              {outcome?.status === 'error' && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/[0.08] px-3 py-2 text-xs text-rose-200">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{outcome.error}</span>
                </div>
              )}

              {outcome?.record && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-400">Actual:</span>
                    <DecisionBadge decision={outcome.record.response.decision} />
                    <span className="font-mono text-violet-200">
                      [{outcome.record.response.evidence.join(', ')}]
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    {outcome.record.latencyMs}ms
                  </span>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => runScenario(scenario)}
                  disabled={isRunning || runningAll}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/30 bg-violet-500/12 px-3.5 py-2 text-xs font-semibold text-violet-100 transition hover:bg-violet-500/22 disabled:opacity-50 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  {isRunning ? 'Calling Backend…' : 'Run Live Test'}
                </button>

                {outcome?.record && (
                  <button
                    type="button"
                    onClick={() => onInspectCase?.(outcome.record.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/10 cursor-pointer"
                  >
                    <span>Inspect Trace</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </motion.div>
          )
        })}
      </div>

      {/* Subtle note */}
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <FlaskConical className="h-3.5 w-3.5 text-violet-400" />
        <span>
          No mocked responses: if the FastAPI backend is offline, tests report real connection errors.
        </span>
      </div>
    </div>
  )
}
