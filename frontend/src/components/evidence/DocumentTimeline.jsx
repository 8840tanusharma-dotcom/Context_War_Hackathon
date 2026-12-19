import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ShieldCheck,
  FilePenLine,
  FileSpreadsheet,
  FileBadge,
  MessageSquareWarning,
  ArrowRight,
  GitBranch,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Ban,
} from 'lucide-react'
import { analyzeDocumentRelationships } from '../../lib/caseHelpers'
import { Badge } from '../ui/Badge'

const CATEGORY_STYLES = {
  final_policy: {
    icon: ShieldCheck,
    border: 'border-violet-400/35',
    bg: 'bg-violet-500/[0.08]',
    accentText: 'text-violet-300',
    iconBg: 'bg-violet-500/15 text-violet-300 border-violet-400/25',
    badgeTone: 'violet',
  },
  draft_policy: {
    icon: FilePenLine,
    border: 'border-amber-400/30 border-dashed',
    bg: 'bg-amber-500/[0.05]',
    accentText: 'text-amber-300',
    iconBg: 'bg-amber-500/12 text-amber-300 border-amber-400/25',
    badgeTone: 'amber',
  },
  draft_record: {
    icon: FilePenLine,
    border: 'border-amber-400/30 border-dashed',
    bg: 'bg-amber-500/[0.05]',
    accentText: 'text-amber-300',
    iconBg: 'bg-amber-500/12 text-amber-300 border-amber-400/25',
    badgeTone: 'amber',
  },
  official_record: {
    icon: FileSpreadsheet,
    border: 'border-cyan-400/30',
    bg: 'bg-cyan-500/[0.06]',
    accentText: 'text-cyan-300',
    iconBg: 'bg-cyan-500/14 text-cyan-300 border-cyan-400/25',
    badgeTone: 'cyan',
  },
  official_correction: {
    icon: FileBadge,
    border: 'border-emerald-400/35',
    bg: 'bg-emerald-500/[0.07]',
    accentText: 'text-emerald-300',
    iconBg: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
    badgeTone: 'emerald',
  },
  unofficial: {
    icon: MessageSquareWarning,
    border: 'border-rose-400/25',
    bg: 'bg-rose-500/[0.05]',
    accentText: 'text-rose-300',
    iconBg: 'bg-rose-500/12 text-rose-300 border-rose-400/25',
    badgeTone: 'rose',
  },
}

const LANE_CONFIG = [
  { key: 'policies', title: 'Policies & Drafts', subtitle: 'Rules governing eligibility' },
  { key: 'records', title: 'Official Records', subtitle: 'Authoritative student evidence' },
  { key: 'corrections', title: 'Official Corrections', subtitle: 'Amendments overriding earlier records' },
  { key: 'unofficial', title: 'Unofficial / Messages', subtitle: 'Non-authoritative claims' },
]

function DocumentNode({ doc, selectedDocId, onSelectDoc, compact = false }) {
  const style = CATEGORY_STYLES[doc.category.key] || CATEGORY_STYLES.official_record
  const Icon = style.icon
  const isFocused = selectedDocId === doc.id

  return (
    <motion.button
      type="button"
      onClick={() => onSelectDoc?.(doc.id)}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.16 }}
      className={`group relative w-full rounded-xl border p-3.5 text-left transition-all duration-200 cursor-pointer ${
        doc.isSelectedEvidence
          ? 'border-violet-400/70 bg-gradient-to-br from-violet-500/16 via-indigo-500/10 to-[#0C1225] shadow-[0_0_28px_-10px_rgba(139,92,246,0.6)]'
          : doc.isSuperseded
            ? 'border-slate-700/60 bg-slate-900/50 opacity-70 hover:opacity-95'
            : `${style.border} ${style.bg} hover:border-white/25`
      } ${isFocused ? 'ring-2 ring-cyan-400/60 ring-offset-1 ring-offset-[#080A12]' : ''}`}
    >
      {/* Top row */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${style.iconBg}`}>
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`font-mono text-xs font-bold tracking-tight ${
                  doc.isSuperseded ? 'text-slate-400 line-through decoration-rose-400/80' : 'text-white'
                }`}
              >
                {doc.id}
              </span>
              <Badge tone={style.badgeTone}>{doc.category.shortLabel}</Badge>
            </div>
            <p className="mt-0.5 truncate font-mono text-[10px] uppercase tracking-wider text-slate-400">
              {doc.authority} · {doc.status}
            </p>
          </div>
        </div>

        {/* Evidence / Superseded status pill */}
        {doc.isSelectedEvidence ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-emerald-200">
            <CheckCircle2 className="h-2.5 w-2.5" />
            Evidence
          </span>
        ) : doc.isSuperseded ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-400/30 bg-rose-500/12 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-rose-200">
            <Ban className="h-2.5 w-2.5" />
            Superseded
          </span>
        ) : !doc.isAuthoritative ? (
          <span className="shrink-0 rounded-full border border-slate-600/50 bg-slate-800/70 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-slate-400">
            Ignored
          </span>
        ) : null}
      </div>

      {/* Content preview */}
      <p
        className={`mt-2.5 text-xs leading-relaxed ${
          doc.isSuperseded ? 'text-slate-500 line-through decoration-slate-600' : 'text-slate-200'
        } ${compact ? 'line-clamp-2' : 'line-clamp-3'}`}
      >
        {doc.content}
      </p>

      {/* Supersession footer */}
      {(doc.supersedes || doc.isSuperseded) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-2 text-[11px]">
          {doc.supersedes && (
            <span className="inline-flex items-center gap-1 font-mono text-emerald-300/90">
              <GitBranch className="h-3 w-3" />
              supersedes <strong className="text-emerald-200">{doc.supersedes}</strong>
            </span>
          )}
          {doc.isSuperseded && (
            <span className="inline-flex items-center gap-1 font-mono text-rose-300/90">
              <ArrowRight className="h-3 w-3" />
              replaced by <strong className="text-rose-200">{doc.overriders.join(', ')}</strong>
            </span>
          )}
        </div>
      )}
    </motion.button>
  )
}

export function DocumentTimeline({
  documents = [],
  selectedEvidence = [],
  selectedDocId = null,
  onSelectDoc,
}) {
  const [viewMode, setViewMode] = useState('lanes') // 'lanes' | 'timeline'

  const analysis = useMemo(
    () => analyzeDocumentRelationships(documents, selectedEvidence),
    [documents, selectedEvidence]
  )

  const activeLanes = LANE_CONFIG.map((lane) => ({
    ...lane,
    items: analysis.documents.filter((d) => d.category.lane === lane.key),
  })).filter((lane) => lane.items.length > 0)

  if (!documents.length) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700/70 bg-slate-900/30 px-6 py-12 text-center">
        <GitBranch className="h-8 w-8 text-slate-600" />
        <p className="mt-3 text-sm font-medium text-slate-300">No documents to visualize</p>
        <p className="mt-1 text-xs text-slate-500">
          Submit a case with policy, record, or correction documents to inspect relationships.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Toolbar & legend */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <Badge tone="violet" dot>{analysis.counts.finalPolicies} Final Policy</Badge>
          <Badge tone="amber" dot>{analysis.counts.drafts} Draft/Inactive</Badge>
          <Badge tone="cyan" dot>{analysis.counts.officialRecords} Official Record</Badge>
          <Badge tone="emerald" dot>{analysis.counts.corrections} Correction</Badge>
          {analysis.counts.unofficial > 0 && (
            <Badge tone="rose" dot>{analysis.counts.unofficial} Unofficial</Badge>
          )}
          {analysis.counts.superseded > 0 && (
            <Badge tone="rose">{analysis.counts.superseded} Superseded</Badge>
          )}
        </div>

        <div className="inline-flex self-start rounded-xl border border-white/[0.08] bg-black/30 p-1">
          <button
            type="button"
            onClick={() => setViewMode('lanes')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
              viewMode === 'lanes'
                ? 'bg-violet-500/20 text-violet-100 border border-violet-400/30'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            By Type
          </button>
          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
              viewMode === 'timeline'
                ? 'bg-violet-500/20 text-violet-100 border border-violet-400/30'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            Timeline
          </button>
        </div>
      </div>

      {/* Supersession chain warning or summary strip */}
      {(analysis.hasCycle || analysis.invalidSupersedes.length > 0) && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <div className="space-y-1">
            {analysis.hasCycle && (
              <p className="font-medium">
                Cycle detected in document <code className="font-mono">supersedes</code> references.
              </p>
            )}
            {analysis.invalidSupersedes.map((item) => (
              <p key={`${item.sourceId}-${item.targetId}`} className="text-amber-200/90">
                {item.reason}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Active supersession relationship banner */}
      {analysis.links.length > 0 && (
        <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.05] px-3.5 py-2.5">
          <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-emerald-300">
            Active Supersession Chains
          </p>
          <div className="flex flex-wrap gap-2">
            {analysis.links.map((link) => (
              <div
                key={`${link.sourceId}-${link.targetId}`}
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/25 bg-[#0A1020] px-2.5 py-1 font-mono text-xs"
              >
                <span className="font-semibold text-emerald-300">{link.sourceId}</span>
                <ArrowRight className="h-3 w-3 text-slate-500" />
                <span className="text-slate-400 line-through decoration-rose-400/70">
                  {link.targetId}
                </span>
                <span className="font-sans text-[10px] text-slate-400">overrides</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Mode 1: Categorized Lanes */}
      {viewMode === 'lanes' ? (
        <div className="grid gap-4 md:grid-cols-2">
          {activeLanes.map((lane) => (
            <div
              key={lane.key}
              className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                <div>
                  <h4 className="text-xs font-semibold text-white">{lane.title}</h4>
                  <p className="text-[11px] text-slate-500">{lane.subtitle}</p>
                </div>
                <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                  {lane.items.length}
                </span>
              </div>
              <div className="space-y-2.5">
                {lane.items.map((doc) => (
                  <DocumentNode
                    key={doc.id}
                    doc={doc}
                    selectedDocId={selectedDocId}
                    onSelectDoc={onSelectDoc}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Mode 2: Vertical Relationship Timeline */
        <div className="relative pl-6 sm:pl-8">
          <div
            className="absolute left-2.5 top-2 bottom-2 w-px sm:left-3.5"
            style={{
              background:
                'linear-gradient(180deg, rgba(139,92,246,0.65) 0%, rgba(34,211,238,0.4) 50%, rgba(148,163,184,0.18) 100%)',
            }}
          />
          <div className="space-y-3.5">
            {analysis.documents.map((doc, idx) => {
              const dotColor = doc.isSelectedEvidence
                ? 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]'
                : doc.isSuperseded
                  ? 'bg-rose-400/70'
                  : doc.category.color === 'violet'
                    ? 'bg-violet-400'
                    : doc.category.color === 'cyan'
                      ? 'bg-cyan-400'
                      : doc.category.color === 'emerald'
                        ? 'bg-emerald-400'
                        : doc.category.color === 'amber'
                          ? 'bg-amber-400'
                          : 'bg-rose-400'

              return (
                <motion.div
                  key={doc.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(idx * 0.04, 0.3), duration: 0.22 }}
                  className="relative"
                >
                  <span
                    className={`absolute -left-[19px] top-5 h-3 w-3 rounded-full border-2 border-[#080A12] sm:-left-[23px] ${dotColor}`}
                  />
                  <DocumentNode
                    doc={doc}
                    selectedDocId={selectedDocId}
                    onSelectDoc={onSelectDoc}
                  />
                </motion.div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
