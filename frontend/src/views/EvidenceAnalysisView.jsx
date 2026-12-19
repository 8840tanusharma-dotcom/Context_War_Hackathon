import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  GitBranch,
  Plus,
  FlaskConical,
  FileSearch,
  CheckCircle2,
  Ban,
  ArrowRight,
  Clock,
} from 'lucide-react'
import { GlassPanel } from '../components/ui/GlassPanel'
import { Badge } from '../components/ui/Badge'
import { DecisionBadge } from '../components/ui/DecisionBadge'
import { DocumentTimeline } from '../components/evidence/DocumentTimeline'
import { DecisionResult } from '../components/evidence/DecisionResult'
import { analyzeDocumentRelationships, formatRelativeTime } from '../lib/caseHelpers'

export function EvidenceAnalysisView({
  cases,
  activeCaseId,
  onSelectCase,
  onCreateNewCase,
  onOpenTestLab,
}) {
  const activeCase = useMemo(
    () => cases.find((c) => c.id === activeCaseId) || cases[0] || null,
    [cases, activeCaseId]
  )

  const [selectedDocId, setSelectedDocId] = useState(null)

  useEffect(() => {
    if (!activeCase) {
      setSelectedDocId(null)
      return
    }
    const firstEvidence = activeCase.response?.evidence?.[0]
    const firstDoc = activeCase.request?.documents?.[0]?.id
    setSelectedDocId(firstEvidence || firstDoc || null)
  }, [activeCase?.id])

  const analysis = useMemo(
    () =>
      activeCase
        ? analyzeDocumentRelationships(
            activeCase.request?.documents || [],
            activeCase.response?.evidence || []
          )
        : null,
    [activeCase]
  )

  const inspectedDoc = useMemo(
    () => analysis?.documents.find((d) => d.id === selectedDocId) || null,
    [analysis, selectedDocId]
  )

  if (!activeCase) {
    return (
      <GlassPanel className="flex flex-col items-center justify-center px-6 py-20 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-violet-400/25 bg-violet-500/10">
          <GitBranch className="h-7 w-7 text-violet-300" />
        </div>
        <h2 className="mt-5 font-display text-xl font-bold text-white">
          No Evaluated Case Selected
        </h2>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-400">
          Evaluate a case via New Case or run a live verification scenario in the Test Lab to explore
          document relationships, supersession chains, and backend-selected evidence.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onCreateNewCase}
            className="btn-primary-gradient inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create New Case
          </button>
          <button
            type="button"
            onClick={onOpenTestLab}
            className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-white/[0.08] cursor-pointer"
          >
            <FlaskConical className="h-4 w-4 text-violet-300" />
            Open Test Lab
          </button>
        </div>
      </GlassPanel>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header + case selector */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-violet-300">
              {activeCase.response.case_id}
            </span>
            <DecisionBadge decision={activeCase.response.decision} />
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Clock className="h-3 w-3" />
              {formatRelativeTime(activeCase.evaluatedAt)}
            </span>
          </div>
          <h2 className="truncate font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
            {activeCase.request.question}
          </h2>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <label htmlFor="case-selector" className="text-xs font-medium text-slate-400">
            Case:
          </label>
          <select
            id="case-selector"
            value={activeCase.id}
            onChange={(e) => onSelectCase(e.target.value)}
            className="input-surface rounded-xl px-3.5 py-2 font-mono text-xs text-white max-w-[240px]"
          >
            {cases.map((item) => (
              <option key={item.id} value={item.id} className="bg-[#0D1224]">
                {item.response.case_id} · {item.response.decision}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Decision Result + Transparent Metadata Trace */}
      <DecisionResult
        caseRecord={activeCase}
        selectedDocId={selectedDocId}
        onSelectDoc={setSelectedDocId}
      />

      {/* Document Timeline + Inspector split */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <GlassPanel className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3.5">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Document Relationship &amp; Timeline View
                </h3>
                <p className="text-xs text-slate-400">
                  Visualizes submitted documents, authority categories, and supersession overrides.
                </p>
              </div>
              <Badge tone="indigo">{activeCase.request.documents.length} Docs</Badge>
            </div>

            <DocumentTimeline
              documents={activeCase.request.documents}
              selectedEvidence={activeCase.response.evidence}
              selectedDocId={selectedDocId}
              onSelectDoc={setSelectedDocId}
            />
          </GlassPanel>
        </div>

        {/* Sticky Document Inspector */}
        <div className="xl:col-span-4">
          <div className="xl:sticky xl:top-24">
            <GlassPanel className="p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <div className="flex items-center gap-2">
                  <FileSearch className="h-4 w-4 text-cyan-300" />
                  <h3 className="text-sm font-semibold text-white">Document Inspector</h3>
                </div>
                {inspectedDoc && (
                  <span className="font-mono text-xs font-bold text-violet-300">
                    {inspectedDoc.id}
                  </span>
                )}
              </div>

              {inspectedDoc ? (
                <motion.div
                  key={inspectedDoc.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-4"
                >
                  {/* Standing pill */}
                  {inspectedDoc.isSelectedEvidence ? (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/12 px-3 py-2 text-xs font-medium text-emerald-200">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                      <span>Cited as backend evidence</span>
                    </div>
                  ) : inspectedDoc.isSuperseded ? (
                    <div className="flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200">
                      <Ban className="h-4 w-4 shrink-0 text-rose-300" />
                      <span>Superseded by {inspectedDoc.overriders.join(', ')}</span>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-slate-300">
                      {inspectedDoc.standingLabel}
                    </div>
                  )}

                  {/* Metadata grid */}
                  <div className="grid grid-cols-2 gap-2.5">
                    {[
                      { label: 'Category', value: inspectedDoc.category.label },
                      { label: 'Type', value: inspectedDoc.document_type },
                      { label: 'Status', value: inspectedDoc.status },
                      { label: 'Authority', value: inspectedDoc.authority },
                    ].map((field) => (
                      <div
                        key={field.label}
                        className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2"
                      >
                        <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                          {field.label}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-xs text-slate-100">
                          {field.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Full text */}
                  <div className="space-y-1.5">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                      Document Content
                    </p>
                    <div className="rounded-xl border border-white/[0.08] bg-[#060912]/85 p-3.5 text-xs leading-relaxed text-slate-200 whitespace-pre-wrap">
                      {inspectedDoc.content}
                    </div>
                  </div>

                  {/* Supersession links */}
                  {(inspectedDoc.supersedes || inspectedDoc.overriders.length > 0) && (
                    <div className="space-y-2 border-t border-white/[0.06] pt-3">
                      {inspectedDoc.supersedes && (
                        <button
                          type="button"
                          onClick={() => setSelectedDocId(inspectedDoc.supersedes)}
                          className="flex w-full items-center justify-between rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] px-3 py-2 text-xs text-emerald-200 transition hover:bg-emerald-500/12 cursor-pointer"
                        >
                          <span>Supersedes <strong className="font-mono">{inspectedDoc.supersedes}</strong></span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {inspectedDoc.overriders.map((ovId) => (
                        <button
                          key={ovId}
                          type="button"
                          onClick={() => setSelectedDocId(ovId)}
                          className="flex w-full items-center justify-between rounded-xl border border-rose-400/20 bg-rose-500/[0.06] px-3 py-2 text-xs text-rose-200 transition hover:bg-rose-500/12 cursor-pointer"
                        >
                          <span>Replaced by <strong className="font-mono">{ovId}</strong></span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      ))}
                    </div>
                  )}

                  <p className="text-[11px] leading-relaxed text-slate-500">
                    {inspectedDoc.standingNote}
                  </p>
                </motion.div>
              ) : (
                <p className="py-6 text-center text-xs text-slate-500">
                  Select a document node or evidence chip to inspect its details.
                </p>
              )}
            </GlassPanel>
          </div>
        </div>
      </div>
    </div>
  )
}
