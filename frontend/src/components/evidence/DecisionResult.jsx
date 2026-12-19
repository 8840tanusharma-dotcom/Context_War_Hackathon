import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Clock,
  Copy,
  Check,
  Code2,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  XCircle,
  Ban,
  Info,
  ChevronDown,
  ChevronUp,
  FilePenLine,
} from 'lucide-react'
import { DECISION_META } from '../ui/DecisionBadge'
import { EvidenceChip } from '../ui/EvidenceChip'
import { analyzeDocumentRelationships } from '../../lib/caseHelpers'

export function DecisionResult({
  caseRecord,
  selectedDocId,
  onSelectDoc,
  compact = false,
}) {
  const [showJson, setShowJson] = useState(false)
  const [copied, setCopied] = useState(false)
  const [expandedEvidenceIds, setExpandedEvidenceIds] = useState(() => new Set())

  const toggleEvidenceDetail = (docId) => {
    setExpandedEvidenceIds((prev) => {
      const next = new Set(prev)
      if (next.has(docId)) next.delete(docId)
      else next.add(docId)
      return next
    })
  }

  const response = caseRecord?.response
  const request = caseRecord?.request
  const meta = DECISION_META[response?.decision] || DECISION_META.insufficient_info
  const Icon = meta.icon

  const analysis = useMemo(
    () =>
      analyzeDocumentRelationships(
        request?.documents || [],
        response?.evidence || []
      ),
    [request, response]
  )

  if (!response) return null

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(response, null, 2))
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Ignore clipboard failures.
    }
  }

  const selectedDocs = analysis.documents.filter((d) => d.isSelectedEvidence)
  const excludedDocs = analysis.documents.filter((d) => !d.isSelectedEvidence)

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="space-y-4"
    >
      {/* Hero Verdict Banner */}
      <div
        className={`relative overflow-hidden rounded-2xl border p-5 sm:p-6 ${meta.bannerClass}`}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: meta.glowStyle }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${meta.badgeClass}`}
            >
              <Icon className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">
                  Case {response.case_id}
                </span>
                {typeof caseRecord.latencyMs === 'number' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-black/25 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                    <Clock className="h-2.5 w-2.5" />
                    {caseRecord.latencyMs}ms
                  </span>
                )}
              </div>
              <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-[28px]">
                {meta.label}
              </h2>
              <p className="max-w-xl text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                {meta.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start">
            <button
              type="button"
              onClick={() => setShowJson((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-black/30 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-violet-400/40 hover:bg-white/[0.06] cursor-pointer"
            >
              <Code2 className="h-3.5 w-3.5" />
              {showJson ? 'Hide JSON' : 'Raw JSON'}
            </button>
          </div>
        </div>

        {/* Selected Evidence Chips */}
        <div className="relative z-10 mt-5 border-t border-white/[0.08] pt-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-300">
              Selected Evidence IDs ({response.evidence.length} / 5 max)
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              Click chip to inspect source
            </span>
          </div>

          {response.evidence.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {response.evidence.map((docId) => {
                const matched = analysis.documents.find((d) => d.id === docId)
                return (
                  <EvidenceChip
                    key={docId}
                    docId={docId}
                    label={matched?.category.shortLabel}
                    tone={meta.tone}
                    active={selectedDocId === docId}
                    onClick={onSelectDoc ? () => onSelectDoc(docId) : undefined}
                    size={compact ? 'md' : 'lg'}
                  />
                )
              })}
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl border border-amber-400/20 bg-amber-500/[0.07] px-3 py-2 text-xs text-amber-200">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>
                Backend returned no supporting evidence IDs (<code className="font-mono">[]</code>).
              </span>
            </div>
          )}
        </div>

        {/* Collapsible raw backend JSON */}
        <AnimatePresence>
          {showJson && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="relative z-10 overflow-hidden"
            >
              <div className="mt-4 rounded-xl border border-white/[0.1] bg-[#060912]/90 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Exact response from POST /api/context-war
                  </span>
                  <button
                    type="button"
                    onClick={copyJson}
                    className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] px-2 py-1 text-[10.5px] font-medium text-slate-200 transition hover:bg-white/[0.1] cursor-pointer"
                  >
                    {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-cyan-200">
                  {JSON.stringify(response, null, 2)}
                </pre>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Transparent Reasoning / Metadata Trace */}
      {(
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-white/[0.06] pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/12 text-violet-300">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">Transparent Evidence Trace</h3>
                <p className="text-[11px] text-slate-400">
                  Derived solely from submitted metadata &amp; returned backend evidence IDs.
                </p>
              </div>
            </div>
            <span className="self-start rounded-full border border-slate-600/50 bg-slate-800/60 px-2.5 py-0.5 font-mono text-[10px] text-slate-300 sm:self-center">
              Strict Contract Mode
            </span>
          </div>

          <div className="rounded-xl border border-indigo-400/15 bg-indigo-500/[0.05] px-3.5 py-2.5 text-xs leading-relaxed text-slate-300 flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" />
            <span>
              <strong className="text-indigo-200">No fabricated rationale:</strong> ProofIQ&apos;s{' '}
              <code className="font-mono text-indigo-200">POST /api/context-war</code> strictly
              returns <code className="font-mono text-indigo-200">{'{ case_id, decision, evidence }'}</code>{' '}
              with no extra fields. Below is the verifiable mapping of your submitted documents to
              that real response.
            </span>
          </div>

          {/* Selected breakdown */}
          <div className="space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-300">
              Cited by Backend ({selectedDocs.length})
            </h4>
            {selectedDocs.length > 0 ? (
              <div className="space-y-2">
                {selectedDocs.map((doc) => {
                  const isOpen = expandedEvidenceIds.has(doc.id)
                  return (
                    <div
                      key={doc.id}
                      className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.05] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          toggleEvidenceDetail(doc.id)
                          onSelectDoc?.(doc.id)
                        }}
                        className="flex w-full items-start gap-3 p-3 text-left transition hover:bg-emerald-500/[0.08] cursor-pointer"
                      >
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-white">{doc.id}</span>
                            <span className="text-[11px] text-emerald-200/90">{doc.category.label}</span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {doc.authority} / {doc.status}
                            </span>
                          </div>
                          {!isOpen && (
                            <p className="mt-1 line-clamp-2 text-xs text-slate-300">{doc.content}</p>
                          )}
                        </div>
                        {isOpen ? (
                          <ChevronUp className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        )}
                      </button>
                      <AnimatePresence>
                        {isOpen && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden border-t border-emerald-400/15 bg-black/25 px-3 py-2.5 space-y-2 text-[11px]"
                          >
                            <div className="flex flex-wrap gap-2 font-mono text-[10px] text-slate-300">
                              <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5">
                                type: {doc.document_type}
                              </span>
                              <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5">
                                status: {doc.status}
                              </span>
                              <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5">
                                authority: {doc.authority}
                              </span>
                              {doc.supersedes && (
                                <span className="rounded border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-200">
                                  supersedes: {doc.supersedes}
                                </span>
                              )}
                            </div>
                            <p className="rounded-lg border border-white/[0.06] bg-[#060912]/80 p-2.5 font-mono text-[11px] leading-relaxed text-slate-200 whitespace-pre-wrap">
                              {doc.content}
                            </p>
                            <p className="text-slate-400">{doc.standingNote}</p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No documents were cited for this decision.</p>
            )}
          </div>

          {/* Excluded breakdown */}
          {excludedDocs.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                Ignored, Draft, or Superseded ({excludedDocs.length})
              </h4>
              <div className="space-y-2">
                {excludedDocs.map((doc) => {
                  const isOpen = expandedEvidenceIds.has(doc.id)
                  const ExcludedIcon = doc.isSuperseded
                    ? Ban
                    : doc.isDraft
                      ? FilePenLine
                      : XCircle
                  const pillTone = doc.isSuperseded
                    ? 'border-rose-400/30 bg-rose-500/10 text-rose-200'
                    : doc.isDraft
                      ? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
                      : doc.isUnofficial
                        ? 'border-rose-400/25 bg-rose-500/[0.08] text-rose-200'
                        : 'border-white/[0.08] bg-white/[0.04] text-slate-300'

                  return (
                    <div
                      key={doc.id}
                      className="rounded-xl border border-white/[0.06] bg-white/[0.02] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          toggleEvidenceDetail(doc.id)
                          onSelectDoc?.(doc.id)
                        }}
                        className="flex w-full items-start gap-3 p-3 text-left transition hover:bg-white/[0.04] cursor-pointer"
                      >
                        <ExcludedIcon
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            doc.isSuperseded
                              ? 'text-rose-300/80'
                              : doc.isDraft
                                ? 'text-amber-300/80'
                                : 'text-slate-500'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`font-mono text-xs font-semibold ${
                                doc.isSuperseded ? 'text-slate-400 line-through' : 'text-slate-200'
                              }`}
                            >
                              {doc.id}
                            </span>
                            <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${pillTone}`}>
                              {doc.standingLabel}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {doc.authority} / {doc.status}
                            </span>
                          </div>
                          <p className="mt-1 text-[11.5px] text-slate-400">{doc.standingNote}</p>
                        </div>
                        {isOpen ? (
                          <ChevronUp className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                        ) : (
                          <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                        )}
                      </button>
                      <AnimatePresence>
                        {isOpen && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden border-t border-white/[0.06] bg-black/25 px-3 py-2.5 space-y-2 text-[11px]"
                          >
                            <div className="flex flex-wrap gap-2 font-mono text-[10px] text-slate-400">
                              <span className="rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5">
                                type: {doc.document_type}
                              </span>
                              <span className="rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5">
                                status: {doc.status}
                              </span>
                              <span className="rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5">
                                authority: {doc.authority}
                              </span>
                              {doc.supersedes && (
                                <span className="rounded border border-amber-400/20 bg-amber-500/[0.08] px-1.5 py-0.5 text-amber-200">
                                  supersedes: {doc.supersedes}
                                </span>
                              )}
                            </div>
                            <p className="rounded-lg border border-white/[0.06] bg-[#060912]/80 p-2.5 font-mono text-[11px] leading-relaxed text-slate-300 whitespace-pre-wrap">
                              {doc.content}
                            </p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </motion.div>
  )
}
