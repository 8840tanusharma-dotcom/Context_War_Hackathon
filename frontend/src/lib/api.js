/**
 * Real API service connecting to the ProofIQ FastAPI backend.
 * Endpoints:
 *   - GET  /health
 *   - POST /api/context-war
 *
 * Strictly returns real backend responses and errors—never fabricates data.
 */

const STORAGE_KEY = 'proofiq_api_base_url'

export function getApiBaseUrl() {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved !== null) return saved.trim().replace(/\/+$/, '')
  }
  const envUrl = import.meta.env.VITE_API_BASE_URL || ''
  return envUrl.trim().replace(/\/+$/, '')
}

export function setApiBaseUrl(url) {
  if (typeof window === 'undefined') return
  const cleaned = (url || '').trim().replace(/\/+$/, '')
  if (cleaned) {
    window.localStorage.setItem(STORAGE_KEY, cleaned)
  } else {
    window.localStorage.removeItem(STORAGE_KEY)
  }
}

export function resolveApiUrl(path) {
  const base = getApiBaseUrl()
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return base ? `${base}${normalizedPath}` : normalizedPath
}

export class ApiError extends Error {
  constructor(message, { status = 0, detail = null, raw = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
    this.raw = raw
  }
}

export async function checkBackendHealth({ signal } = {}) {
  const start = performance.now()
  const url = resolveApiUrl('/health')
  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  const latencyMs = Math.round(performance.now() - start)

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    throw new ApiError(`Health check failed (HTTP ${response.status}).`, {
      status: response.status,
      raw: data,
    })
  }

  return {
    status: data?.status || 'unknown',
    project: data?.project || 'ProofIQ',
    latencyMs,
    checkedAt: new Date().toISOString(),
    endpoint: url,
  }
}

export async function evaluateCase(payload, { signal } = {}) {
  const start = performance.now()
  const url = resolveApiUrl('/api/context-war')

  // Clean payload to match strict Pydantic ContextWarRequest schema.
  const requestBody = {
    case_id: String(payload.case_id ?? '').trim(),
    question: String(payload.question ?? '').trim(),
    documents: (payload.documents || []).map((doc) => ({
      id: String(doc.id ?? '').trim(),
      content: String(doc.content ?? '').trim(),
      document_type: String(doc.document_type || 'policy').trim(),
      status: String(doc.status || 'final').trim(),
      authority: String(doc.authority || 'official').trim(),
      supersedes: doc.supersedes && String(doc.supersedes).trim() ? String(doc.supersedes).trim() : null,
    })),
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(requestBody),
    signal,
  })
  const latencyMs = Math.round(performance.now() - start)

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const message =
      data?.message ||
      data?.error ||
      `Backend returned HTTP ${response.status}.`
    throw new ApiError(message, {
      status: response.status,
      detail: Array.isArray(data?.detail) ? data.detail : null,
      raw: data,
    })
  }

  // Validate expected strict response contract on the client as well.
  if (
    !data ||
    typeof data.case_id !== 'string' ||
    !['eligible', 'ineligible', 'insufficient_info'].includes(data.decision) ||
    !Array.isArray(data.evidence)
  ) {
    throw new ApiError('Backend returned an unexpected response schema.', {
      status: response.status,
      raw: data,
    })
  }

  return {
    response: data,
    request: requestBody,
    latencyMs,
    evaluatedAt: new Date().toISOString(),
  }
}

export async function getOcrStatus({ signal } = {}) {
  const url = resolveApiUrl('/api/documents/ocr-status')
  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!response.ok) {
    throw new ApiError(`Failed to check OCR status (HTTP ${response.status}).`, {
      status: response.status,
    })
  }
  return response.json()
}

/**
 * Upload real PDF / TXT files to POST /api/documents/extract for server-side
 * validation and text extraction (pypdf for PDF, PyMuPDF+Tesseract OCR fallback
 * for scanned PDFs, UTF-8 + fallbacks for TXT).
 * Never manually sets Content-Type so the browser attaches the multipart boundary.
 */
export async function extractDocuments(
  files,
  { existingIds = [], onStageChange, signal } = {}
) {
  const url = resolveApiUrl('/api/documents/extract')
  const formData = new FormData()

  for (const file of files) {
    formData.append('files', file, file.name)
  }
  if (existingIds.length > 0) {
    formData.append('existing_ids', JSON.stringify(existingIds))
  }

  const hasPdf = files.some((f) => f.name.toLowerCase().endsWith('.pdf'))
  onStageChange?.('uploading')

  let response
  try {
    const extractTimer = window.setTimeout(() => {
      onStageChange?.('extracting')
    }, 120)
    // If a PDF takes >1.4s on the backend, it is likely falling back to OCR page rendering.
    const ocrTimer = hasPdf
      ? window.setTimeout(() => {
          onStageChange?.('ocr_processing')
        }, 1400)
      : null

    try {
      response = await fetch(url, {
        method: 'POST',
        body: formData,
        signal,
      })
    } finally {
      window.clearTimeout(extractTimer)
      if (ocrTimer) window.clearTimeout(ocrTimer)
    }
  } catch (err) {
    throw new ApiError(
      err?.message || 'Unable to reach backend extraction endpoint.',
      { status: 0, raw: null }
    )
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const fileErrors = Array.isArray(data?.errors) ? data.errors : []
    const detailItems = Array.isArray(data?.detail) ? data.detail : []
    const message =
      typeof data?.message === 'string' && data.message
        ? data.message
        : typeof data?.detail === 'string' && data.detail
          ? data.detail
          : response.status >= 502 && response.status <= 504
            ? `Backend extraction service is unreachable (HTTP ${response.status}). Make sure FastAPI is running on port 8000.`
            : `Document extraction returned HTTP ${response.status}. Check the file format, size (max 5 MB), and backend logs.`
    throw new ApiError(message, {
      status: response.status,
      detail: fileErrors.length > 0 ? fileErrors : detailItems.length > 0 ? detailItems : null,
      raw: data,
    })
  }

  return {
    documents: Array.isArray(data?.documents) ? data.documents : [],
    errors: Array.isArray(data?.errors) ? data.errors : [],
  }
}
