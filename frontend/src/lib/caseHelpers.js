/**
 * Pure metadata helpers derived strictly from actual submitted documents
 * and the actual backend POST /api/context-war response.
 * Never fabricates eligibility decisions, evidence IDs, or fake reasoning.
 */

const OFFICIAL_AUTHORITIES = new Set([
  'official',
  'registrar',
  'placement_office',
  'placement',
  'admin',
  'university',
  'college',
  'company',
  'faculty',
  'verified',
])

const UNOFFICIAL_AUTHORITIES = new Set([
  'student',
  'unofficial',
  'informal',
  'self_reported',
  'rumor',
  'chat',
  'unverified',
  'unknown',
])

const FINAL_STATUSES = new Set([
  'final',
  'active',
  'approved',
  'published',
  'corrected',
  'verified',
])

const DRAFT_STATUSES = new Set(['draft', 'provisional', 'pending', 'tentative'])

const INACTIVE_STATUSES = new Set([
  'superseded',
  'deprecated',
  'expired',
  'retracted',
  'cancelled',
  'canceled',
  'archived',
])

export function getAuthorityRank(authority = '') {
  const norm = authority.trim().toLowerCase()
  if (OFFICIAL_AUTHORITIES.has(norm)) return 2
  if (UNOFFICIAL_AUTHORITIES.has(norm)) return 0
  return 1
}

export function getStatusRank(status = '') {
  const norm = status.trim().toLowerCase()
  if (FINAL_STATUSES.has(norm)) return 2
  if (DRAFT_STATUSES.has(norm)) return 1
  if (INACTIVE_STATUSES.has(norm)) return 0
  return 1
}

/**
 * Classify a document into a visual presentation category based strictly on its metadata.
 */
export function classifyDocument(doc) {
  const type = (doc.document_type || '').trim().toLowerCase()
  const status = (doc.status || '').trim().toLowerCase()
  const authority = (doc.authority || '').trim().toLowerCase()

  const isOfficial = getAuthorityRank(authority) >= 2
  const isUnofficial = getAuthorityRank(authority) === 0
  const isDraft = DRAFT_STATUSES.has(status)
  const isInactive = INACTIVE_STATUSES.has(status)
  const isCorrection =
    type === 'correction' ||
    type === 'amendment' ||
    type === 'rectification' ||
    /\b(official correction|correction:|amended|rectified)\b/i.test(doc.content || '')

  if (isCorrection && isOfficial && !isDraft && !isInactive) {
    return {
      key: 'official_correction',
      label: 'Official Correction',
      shortLabel: 'Correction',
      lane: 'corrections',
      color: 'emerald',
    }
  }
  if (type === 'policy' || type === 'rule' || type === 'guideline') {
    if (isDraft || isInactive) {
      return {
        key: 'draft_policy',
        label: isInactive ? 'Inactive Policy' : 'Draft Policy',
        shortLabel: isInactive ? 'Inactive' : 'Draft',
        lane: 'policies',
        color: 'amber',
      }
    }
    if (isOfficial) {
      return {
        key: 'final_policy',
        label: 'Final Policy',
        shortLabel: 'Final Policy',
        lane: 'policies',
        color: 'violet',
      }
    }
  }
  if (isUnofficial || type === 'message' || type === 'email' || type === 'note') {
    return {
      key: 'unofficial',
      label: isUnofficial ? 'Unofficial / Message' : 'Message / Note',
      shortLabel: 'Message',
      lane: 'unofficial',
      color: 'rose',
    }
  }
  if (isDraft || isInactive) {
    return {
      key: 'draft_record',
      label: isInactive ? 'Inactive Record' : 'Draft Record',
      shortLabel: isInactive ? 'Inactive' : 'Draft',
      lane: 'records',
      color: 'amber',
    }
  }
  return {
    key: 'official_record',
    label: isOfficial ? 'Official Record' : 'Record',
    shortLabel: 'Record',
    lane: 'records',
    color: 'cyan',
  }
}

/**
 * Build real document relationship & supersession metadata matching backend rules.
 */
export function analyzeDocumentRelationships(documents = [], selectedEvidence = []) {
  const byId = new Map()
  for (const doc of documents) {
    byId.set(doc.id, doc)
  }

  const evidenceSet = new Set(selectedEvidence || [])
  const supersededBy = new Map() // targetId -> [supersedingDocId]
  const invalidSupersedes = [] // { sourceId, targetId, reason }
  const validLinks = [] // { sourceId, targetId }

  for (const doc of documents) {
    const targetId = doc.supersedes && String(doc.supersedes).trim()
    if (!targetId) continue

    const target = byId.get(targetId)
    if (!target) {
      invalidSupersedes.push({
        sourceId: doc.id,
        targetId,
        reason: `References unknown document ID '${targetId}'.`,
      })
      continue
    }

    const canOverride =
      getStatusRank(doc.status) >= 1 &&
      getAuthorityRank(doc.authority) >= getAuthorityRank(target.authority) &&
      getStatusRank(doc.status) >= getStatusRank(target.status)

    if (canOverride) {
      if (!supersededBy.has(targetId)) supersededBy.set(targetId, [])
      supersededBy.get(targetId).push(doc.id)
      validLinks.push({ sourceId: doc.id, targetId })
    } else {
      invalidSupersedes.push({
        sourceId: doc.id,
        targetId,
        reason: `${doc.id} (${doc.authority}/${doc.status}) cannot override higher-precedence ${targetId} (${target.authority}/${target.status}).`,
      })
    }
  }

  // Detect cycles in supersedes references.
  let hasCycle = false
  for (const doc of documents) {
    const visited = new Set()
    let current = doc.id
    while (current && byId.has(current)) {
      if (visited.has(current)) {
        hasCycle = true
        break
      }
      visited.add(current)
      const next = byId.get(current).supersedes
      current = next && next.trim() ? next.trim() : null
    }
    if (hasCycle) break
  }

  const enriched = documents.map((doc) => {
    const category = classifyDocument(doc)
    const overriders = supersededBy.get(doc.id) || []
    const isSuperseded = overriders.length > 0
    const isInactive = getStatusRank(doc.status) === 0
    const isAuthoritative = getAuthorityRank(doc.authority) >= 2 && getStatusRank(doc.status) >= 2
    const isSelectedEvidence = evidenceSet.has(doc.id)

    let standingLabel = 'Active Authoritative'
    let standingNote = 'Eligible for backend evaluation.'
    let standingCategory = 'active'

    const isDraftStatus = DRAFT_STATUSES.has(String(doc.status || '').trim().toLowerCase())
    const isUnofficialAuth = getAuthorityRank(doc.authority) === 0

    if (isSelectedEvidence) {
      standingLabel = 'Selected Evidence'
      standingNote = 'Returned by POST /api/context-war as supporting evidence.'
      standingCategory = 'selected'
    } else if (isSuperseded) {
      standingLabel = `Superseded by ${overriders.join(', ')}`
      standingNote = `Overridden via explicit supersedes chain by ${overriders.join(', ')}.`
      standingCategory = 'superseded'
    } else if (isInactive) {
      standingLabel = 'Inactive Status'
      standingNote = `Status '${doc.status}' is excluded from active evidence.`
      standingCategory = 'inactive'
    } else if (isDraftStatus) {
      standingLabel = 'Draft (Ignored)'
      standingNote = `Draft status ('${doc.status}') does not override final official documents.`
      standingCategory = 'draft'
    } else if (isUnofficialAuth) {
      standingLabel = 'Unofficial (Ignored)'
      standingNote = `Authority '${doc.authority}' is non-authoritative and cannot override official records or policies.`
      standingCategory = 'unofficial'
    } else if (!isAuthoritative) {
      standingLabel = 'Non-Authoritative'
      standingNote = `Metadata (${doc.authority}/${doc.status}) is below official/final threshold.`
      standingCategory = 'ignored'
    } else if (selectedEvidence && selectedEvidence.length > 0) {
      standingLabel = 'Not Selected'
      standingNote = 'Authoritative, but not needed in the backend minimal evidence set.'
      standingCategory = 'unused'
    }

    return {
      ...doc,
      category,
      isSuperseded,
      overriders,
      isDraft: isDraftStatus,
      isUnofficial: isUnofficialAuth,
      isInactive,
      isAuthoritative,
      isSelectedEvidence,
      standingLabel,
      standingNote,
      standingCategory,
    }
  })

  const counts = {
    total: enriched.length,
    finalPolicies: enriched.filter((d) => d.category.key === 'final_policy').length,
    drafts: enriched.filter((d) => d.category.key === 'draft_policy' || d.category.key === 'draft_record').length,
    officialRecords: enriched.filter((d) => d.category.key === 'official_record').length,
    corrections: enriched.filter((d) => d.category.key === 'official_correction').length,
    unofficial: enriched.filter((d) => d.category.key === 'unofficial').length,
    superseded: enriched.filter((d) => d.isSuperseded).length,
    selected: enriched.filter((d) => d.isSelectedEvidence).length,
  }

  return {
    documents: enriched,
    links: validLinks,
    invalidSupersedes,
    hasCycle,
    counts,
  }
}

/**
 * Parse uploaded files into ProofIQ DocumentInput records.
 * Supports .json (Case payload or document array), .txt, .md, and .csv.
 */
export async function parseUploadedFile(file, existingIds = new Set()) {
  const text = await file.text()
  const name = file.name || 'document.txt'
  const ext = name.split('.').pop()?.toLowerCase() || ''

  const makeUniqueId = (preferred, indexFallback) => {
    let candidate = (preferred || `D${indexFallback}`).trim()
    let counter = 1
    while (existingIds.has(candidate)) {
      candidate = `${preferred || 'D'}_${counter}`
      counter += 1
    }
    existingIds.add(candidate)
    return candidate
  }

  if (ext === 'json') {
    const parsed = JSON.parse(text)
    if (Array.isArray(parsed)) {
      return {
        documents: parsed.map((item, idx) => ({
          id: makeUniqueId(item.id, existingIds.size + idx + 1),
          content: String(item.content || ''),
          document_type: String(item.document_type || 'policy'),
          status: String(item.status || 'final'),
          authority: String(item.authority || 'official'),
          supersedes: item.supersedes ? String(item.supersedes) : '',
          _sourceFile: name,
        })),
      }
    }
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.documents)) {
      return {
        case_id: parsed.case_id ? String(parsed.case_id) : undefined,
        question: parsed.question ? String(parsed.question) : undefined,
        documents: parsed.documents.map((item, idx) => ({
          id: makeUniqueId(item.id, existingIds.size + idx + 1),
          content: String(item.content || ''),
          document_type: String(item.document_type || 'policy'),
          status: String(item.status || 'final'),
          authority: String(item.authority || 'official'),
          supersedes: item.supersedes ? String(item.supersedes) : '',
          _sourceFile: name,
        })),
      }
    }
    throw new Error(`JSON file '${name}' must be an array of documents or an object with a 'documents' array.`)
  }

  // .txt, .md, .csv fallback: infer metadata hints gently from filename only as editable defaults
  const lowerName = name.toLowerCase()
  let document_type = 'record'
  let status = 'final'
  let authority = 'official'

  if (lowerName.includes('policy')) document_type = 'policy'
  if (lowerName.includes('correction') || lowerName.includes('amend')) document_type = 'correction'
  if (lowerName.includes('msg') || lowerName.includes('message') || lowerName.includes('chat')) {
    document_type = 'message'
    authority = 'student'
  }
  if (lowerName.includes('draft')) status = 'draft'

  const baseNameId = name
    .replace(/\.[^/.]+$/, '')
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 18)

  return {
    documents: [
      {
        id: makeUniqueId(baseNameId || `D${existingIds.size + 1}`, existingIds.size + 1),
        content: text.trim(),
        document_type,
        status,
        authority,
        supersedes: '',
        _sourceFile: name,
      },
    ],
  }
}

export function formatRelativeTime(isoString) {
  if (!isoString) return '—'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return '—'
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
  if (diffSec < 10) return 'Just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
