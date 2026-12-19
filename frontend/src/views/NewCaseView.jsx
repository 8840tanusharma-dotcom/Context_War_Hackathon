import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  UploadCloud,
  Plus,
  Trash2,
  FileText,
  FileType,
  ShieldCheck,
  FileBadge,
  MessageSquareWarning,
  FilePenLine,
  Send,
  AlertCircle,
  GitBranch,
  ArrowRight,
  RotateCcw,
  Sparkles,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  X,
  XCircle,
  ScanText,
  RefreshCw,
} from 'lucide-react'
import { evaluateCase, extractDocuments, getOcrStatus } from '../lib/api'
import { parseUploadedFile } from '../lib/caseHelpers'
import { TEST_SCENARIOS } from '../lib/testScenarios'
import { GlassPanel } from '../components/ui/GlassPanel'
import { Badge } from '../components/ui/Badge'
import { LoadingState } from '../components/ui/LoadingState'
import { DecisionResult } from '../components/evidence/DecisionResult'

const MAX_DOCS = 30
const MAX_FILE_SIZE_LABEL = '5 MB'

const DOC_TYPE_OPTIONS = [
  { value: 'policy', label: 'Policy' },
  { value: 'record', label: 'Record' },
  { value: 'correction', label: 'Correction' },
  { value: 'message', label: 'Message' },
  { value: 'transcript', label: 'Transcript' },
]

const STATUS_OPTIONS = [
  { value: 'final', label: 'Final' },
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'approved', label: 'Approved' },
  { value: 'superseded', label: 'Superseded' },
]

const AUTHORITY_OPTIONS = [
  { value: 'official', label: 'Official' },
  { value: 'registrar', label: 'Registrar' },
  { value: 'placement_office', label: 'Placement Office' },
  { value: 'company', label: 'Company' },
  { value: 'student', label: 'Student' },
  { value: 'unofficial', label: 'Unofficial' },
]

const EXTRACTION_STATUS_UI = {
  uploading: {
    label: 'Uploading',
    tone: 'indigo',
    spin: true,
    icon: Loader2,
  },
  extracting: {
    label: 'Extracting text',
    tone: 'violet',
    spin: true,
    icon: Loader2,
  },
  ocr_processing: {
    label: 'OCR processing',
    tone: 'cyan',
    spin: true,
    icon: ScanText,
  },
  completed: {
    label: 'Extraction successful',
    tone: 'emerald',
    spin: false,
    icon: CheckCircle2,
  },
  failed: {
    label: 'Extraction failed',
    tone: 'rose',
    spin: false,
    icon: XCircle,
  },
}

function getDocVisual(doc) {
  const type = (doc.document_type || '').toLowerCase()
  const status = (doc.status || '').toLowerCase()
  if (type === 'correction') return { icon: FileBadge, color: 'text-emerald-300', bg: 'bg-emerald-500/12 border-emerald-400/25', tone: 'emerald' }
  if (status === 'draft') return { icon: FilePenLine, color: 'text-amber-300', bg: 'bg-amber-500/12 border-amber-400/25', tone: 'amber' }
  if (type === 'policy') return { icon: ShieldCheck, color: 'text-violet-300', bg: 'bg-violet-500/12 border-violet-400/25', tone: 'violet' }
  if (type === 'message' || doc.authority === 'student' || doc.authority === 'unofficial') {
    return { icon: MessageSquareWarning, color: 'text-rose-300', bg: 'bg-rose-500/12 border-rose-400/25', tone: 'rose' }
  }
  if (doc.file_type === 'pdf') return { icon: FileType, color: 'text-cyan-300', bg: 'bg-cyan-500/12 border-cyan-400/25', tone: 'cyan' }
  return { icon: FileText, color: 'text-cyan-300', bg: 'bg-cyan-500/12 border-cyan-400/25', tone: 'cyan' }
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

const emptyDraftDoc = (nextIndex) => ({
  id: `D${nextIndex}`,
  content: '',
  document_type: 'policy',
  status: 'final',
  authority: 'official',
  supersedes: '',
})

export function NewCaseView({ onCaseEvaluated, onInspectCase, notify }) {
  const fileInputRef = useRef(null)
  const inFlightKeysRef = useRef(new Set())
  const submittingRef = useRef(false)
  const [caseId, setCaseId] = useState('CASE-001')
  const [question, setQuestion] = useState('Is the student eligible for Nexa?')
  const [documents, setDocuments] = useState([])
  const [uploadQueue, setUploadQueue] = useState([])
  const [expandedDocIds, setExpandedDocIds] = useState(() => new Set())
  const [draftDoc, setDraftDoc] = useState(() => emptyDraftDoc(1))
  const [isDragging, setIsDragging] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorState, setErrorState] = useState(null)
  const [latestResult, setLatestResult] = useState(null)
  const [ocrStatus, setOcrStatus] = useState(null)
  const [showOcrHelp, setShowOcrHelp] = useState(false)

  useEffect(() => {
    let active = true
    getOcrStatus()
      .then((res) => {
        if (active) setOcrStatus(res)
      })
      .catch(() => {
        if (active) setOcrStatus(null)
      })
    return () => {
      active = false
    }
  }, [])

  const duplicateIds = useMemo(() => {
    const counts = new Map()
    for (const d of documents) {
      const id = d.id.trim()
      if (!id) continue
      counts.set(id, (counts.get(id) || 0) + 1)
    }
    return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([id]) => id))
  }, [documents])

  const isExtractingAny = uploadQueue.some(
    (item) =>
      item.status === 'uploading' ||
      item.status === 'extracting' ||
      item.status === 'ocr_processing'
  )

  const togglePreview = (id) => {
    setExpandedDocIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const updateDocField = (index, field, value) => {
    setDocuments((prev) =>
      prev.map((doc, i) => (i === index ? { ...doc, [field]: value } : doc))
    )
  }

  const handleAddDocument = (e) => {
    e?.preventDefault()
    setErrorState(null)
    if (documents.length >= MAX_DOCS) {
      setErrorState({ message: `Maximum ${MAX_DOCS} documents allowed per case.` })
      return
    }
    if (!draftDoc.id.trim()) {
      setErrorState({ message: 'Document ID is required.' })
      return
    }
    if (!draftDoc.content.trim()) {
      setErrorState({ message: 'Document content must not be empty.' })
      return
    }
    if (documents.some((d) => d.id.trim() === draftDoc.id.trim())) {
      setErrorState({ message: `Duplicate document ID '${draftDoc.id.trim()}'. Every document must have a unique ID.` })
      return
    }

    const nextDocs = [
      ...documents,
      {
        ...draftDoc,
        id: draftDoc.id.trim(),
        content: draftDoc.content.trim(),
        supersedes: draftDoc.supersedes.trim(),
      },
    ]
    setDocuments(nextDocs)
    setDraftDoc(emptyDraftDoc(nextDocs.length + 1))
    notify?.({
      type: 'success',
      title: 'Document Added',
      message: `${draftDoc.id.trim()} added to case payload.`,
    })
  }

  const handleRemoveDoc = (index) => {
    setDocuments((prev) => {
      const target = prev[index]
      if (target) {
        setExpandedDocIds((curr) => {
          const next = new Set(curr)
          next.delete(target.id)
          return next
        })
      }
      return prev.filter((_, i) => i !== index)
    })
  }

  const dismissQueueItem = (queueId) => {
    setUploadQueue((prev) => prev.filter((item) => item.queueId !== queueId))
  }

  const handleFiles = async (fileList) => {
    if (!fileList || !fileList.length) {
      notify?.({ type: 'info', title: 'No File Selected', message: 'Choose at least one PDF, TXT, or JSON file.' })
      return
    }
    setErrorState(null)
    const files = Array.from(fileList)

    // Separate structured JSON case payloads from files that must go through real backend extraction.
    const jsonFiles = []
    const backendFiles = []
    for (const file of files) {
      if (file.name.toLowerCase().endsWith('.json')) {
        jsonFiles.push(file)
      } else {
        backendFiles.push(file)
      }
    }

    const runningIds = new Set(documents.map((d) => d.id.trim()))
    let runningCount = documents.length
    const newlyAddedDocs = []

    // 1. Handle JSON case payload files (existing functionality preserved).
    for (const file of jsonFiles) {
      try {
        const parsed = await parseUploadedFile(file, runningIds)
        if (parsed.case_id) setCaseId(parsed.case_id)
        if (parsed.question) setQuestion(parsed.question)
        if (runningCount + parsed.documents.length > MAX_DOCS) {
          const msg = `Adding ${parsed.documents.length} document(s) from '${file.name}' exceeds the maximum of ${MAX_DOCS} documents per case (current: ${runningCount}).`
          setErrorState({ message: msg })
          notify?.({ type: 'error', title: 'Document Limit Exceeded', message: msg })
          continue
        }
        newlyAddedDocs.push(...parsed.documents)
        runningCount += parsed.documents.length
        notify?.({
          type: 'success',
          title: 'JSON Case Imported',
          message: `Imported ${parsed.documents.length} document(s) from ${file.name}.`,
        })
      } catch (err) {
        setErrorState({ message: err.message || `Failed to parse ${file.name}.` })
        notify?.({ type: 'error', title: 'JSON Import Error', message: err.message })
      }
    }

    if (newlyAddedDocs.length > 0) {
      setDocuments((prev) => {
        const merged = [...prev, ...newlyAddedDocs]
        setDraftDoc(emptyDraftDoc(merged.length + 1))
        return merged
      })
    }

    // 2. Upload PDF / TXT (and any other file so backend validates & reports real error)
    //    one-by-one so each file displays accurate Uploading -> Extracting text -> OCR processing
    //    -> Extraction successful / Extraction failed states.
    const processSingleBackendFile = async (file, existingQueueId = null) => {
      const fileKey = `${file.name}:${file.size}:${file.lastModified}`
      if (inFlightKeysRef.current.has(fileKey)) {
        return
      }
      inFlightKeysRef.current.add(fileKey)

      const queueId = existingQueueId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      if (existingQueueId) {
        setUploadQueue((prev) =>
          prev.map((item) =>
            item.queueId === queueId
              ? {
                  ...item,
                  status: 'uploading',
                  httpStatus: null,
                  errorCode: null,
                  message: 'Retrying upload to backend...',
                }
              : item
          )
        )
      } else {
        setUploadQueue((prev) => [
          {
            queueId,
            file,
            filename: file.name,
            sizeBytes: file.size,
            status: 'uploading',
            httpStatus: null,
            errorCode: null,
            message: 'Uploading file to backend...',
            docId: null,
          },
          ...prev.slice(0, 11),
        ])
      }

      try {
        const result = await extractDocuments([file], {
          existingIds: [...runningIds],
          onStageChange: (stage) => {
            setUploadQueue((prev) =>
              prev.map((item) =>
                item.queueId === queueId
                  ? {
                      ...item,
                      status: stage,
                      message:
                        stage === 'uploading'
                          ? 'Uploading file to backend...'
                          : stage === 'ocr_processing'
                            ? 'No text layer detected — running OCR processing...'
                            : 'Extracting text from document...',
                    }
                  : item
              )
            )
          },
        })

        if (result.documents.length > 0) {
          if (runningCount + result.documents.length > MAX_DOCS) {
            const msg = `'${file.name}' yielded ${result.documents.length} document(s), exceeding the maximum of ${MAX_DOCS} documents per case (current: ${runningCount}). Remove existing documents before adding more.`
            setUploadQueue((prev) =>
              prev.map((item) =>
                item.queueId === queueId
                  ? {
                      ...item,
                      status: 'failed',
                      httpStatus: 400,
                      errorCode: 'too_many_documents',
                      message: msg,
                    }
                  : item
              )
            )
            setErrorState({ message: msg })
            notify?.({ type: 'error', title: 'Document Limit Exceeded', message: msg })
            return
          }

          runningCount += result.documents.length
          const newDocEntries = result.documents.map((extracted) => {
            runningIds.add(extracted.id)
            return {
              id: extracted.id,
              content: extracted.content,
              document_type: extracted.document_type || 'record',
              status: extracted.status || 'final',
              authority: extracted.authority || 'official',
              supersedes: extracted.supersedes || '',
              classification: extracted.classification || null,
              filename: extracted.filename,
              file_type: extracted.file_type,
              mime_type: extracted.mime_type,
              size_bytes: extracted.size_bytes,
              char_count: extracted.char_count,
              page_count: extracted.page_count,
              encoding: extracted.encoding,
              extraction_method: extracted.extraction_method || (extracted.file_type === 'pdf' ? 'pypdf' : 'text'),
              ocr_used: Boolean(extracted.ocr_used),
              extractionStatus: 'completed',
            }
          })

          setDocuments((prev) => {
            const next = [...prev, ...newDocEntries]
            setDraftDoc(emptyDraftDoc(next.length + 1))
            return next
          })

          // Auto-open preview for all newly extracted documents so user sees every record immediately.
          setExpandedDocIds((prev) => {
            const next = new Set(prev)
            for (const entry of newDocEntries) next.add(entry.id)
            return next
          })

          const first = newDocEntries[0]
          const totalChars = newDocEntries.reduce((sum, d) => sum + (d.char_count || 0), 0)
          const idList = newDocEntries.map((d) => d.id).join(', ')
          const methodLabel = first.ocr_used ? 'OCR' : first.file_type === 'pdf' ? 'pypdf' : first.encoding || 'utf-8'
          setUploadQueue((prev) =>
            prev.map((item) =>
              item.queueId === queueId
                ? {
                    ...item,
                    status: 'completed',
                    httpStatus: 200,
                    errorCode: null,
                    docId: idList,
                    message:
                      newDocEntries.length > 1
                        ? `Extracted ${newDocEntries.length} documents (${idList}, ${totalChars.toLocaleString()} chars from ${first.page_count ?? 1} page(s)) via ${methodLabel}`
                        : first.file_type === 'pdf'
                          ? `Extracted ${first.char_count.toLocaleString()} chars from ${first.page_count} page(s) via ${methodLabel} as ${first.id}`
                          : `Extracted ${first.char_count.toLocaleString()} chars (${methodLabel}) as ${first.id}`,
                  }
                : item
            )
          )

          notify?.({
            type: 'success',
            title: `Extracted ${idList}${first.ocr_used ? ' (OCR)' : ''}`,
            message: `${first.filename} (${newDocEntries.length} record(s)) ready for review & evaluation.`,
          })
        } else if (result.errors.length > 0) {
          const err = result.errors[0]
          setUploadQueue((prev) =>
            prev.map((item) =>
              item.queueId === queueId
                ? {
                    ...item,
                    status: 'failed',
                    httpStatus: err.status_code || null,
                    errorCode: err.code || null,
                    message: err.message,
                  }
                : item
            )
          )
          notify?.({
            type: 'error',
            title: 'Extraction failed',
            message: err.message,
          })
        }
      } catch (err) {
        const message = err?.message || `Failed to extract '${file.name}'.`
        setUploadQueue((prev) =>
          prev.map((item) =>
            item.queueId === queueId
              ? {
                  ...item,
                  status: 'failed',
                  httpStatus: err?.status || null,
                  errorCode: err?.raw?.code || null,
                  message,
                }
              : item
          )
        )
        notify?.({
          type: 'error',
          title: err?.status ? `Extraction failed (${err.status})` : 'Extraction failed',
          message,
        })
      } finally {
        inFlightKeysRef.current.delete(fileKey)
      }
    }

    for (const file of backendFiles) {
      await processSingleBackendFile(file)
    }
  }

  const handleRetryQueueItem = async (item) => {
    if (!item?.file) return
    const runningIds = new Set(documents.map((d) => d.id.trim()))
    const fileKey = `${item.file.name}:${item.file.size}:${item.file.lastModified}`
    if (inFlightKeysRef.current.has(fileKey)) return
    inFlightKeysRef.current.add(fileKey)

    setUploadQueue((prev) =>
      prev.map((q) =>
        q.queueId === item.queueId
          ? { ...q, status: 'uploading', httpStatus: null, errorCode: null, message: 'Retrying upload to backend...' }
          : q
      )
    )

    try {
      const result = await extractDocuments([item.file], {
        existingIds: [...runningIds],
        onStageChange: (stage) => {
          setUploadQueue((prev) =>
            prev.map((q) =>
              q.queueId === item.queueId
                ? {
                    ...q,
                    status: stage,
                    message:
                      stage === 'uploading'
                        ? 'Uploading file to backend...'
                        : stage === 'ocr_processing'
                          ? 'No text layer detected — running OCR processing...'
                          : 'Extracting text from document...',
                  }
                : q
            )
          )
        },
      })
      if (result.documents.length > 0) {
        if (documents.length + result.documents.length > MAX_DOCS) {
          const msg = `Retry of '${item.filename}' yielded ${result.documents.length} document(s), exceeding the maximum of ${MAX_DOCS} documents per case (current: ${documents.length}).`
          setUploadQueue((prev) =>
            prev.map((q) =>
              q.queueId === item.queueId
                ? { ...q, status: 'failed', httpStatus: 400, errorCode: 'too_many_documents', message: msg }
                : q
            )
          )
          setErrorState({ message: msg })
          notify?.({ type: 'error', title: 'Document Limit Exceeded', message: msg })
          return
        }
        const newDocEntries = result.documents.map((extracted) => ({
          id: extracted.id,
          content: extracted.content,
          document_type: extracted.document_type || 'record',
          status: extracted.status || 'final',
          authority: extracted.authority || 'official',
          supersedes: extracted.supersedes || '',
          classification: extracted.classification || null,
          filename: extracted.filename,
          file_type: extracted.file_type,
          mime_type: extracted.mime_type,
          size_bytes: extracted.size_bytes,
          char_count: extracted.char_count,
          page_count: extracted.page_count,
          encoding: extracted.encoding,
          extraction_method: extracted.extraction_method || (extracted.file_type === 'pdf' ? 'pypdf' : 'text'),
          ocr_used: Boolean(extracted.ocr_used),
          extractionStatus: 'completed',
        }))
        setDocuments((prev) => {
          const next = [...prev, ...newDocEntries]
          setDraftDoc(emptyDraftDoc(next.length + 1))
          return next
        })
        setExpandedDocIds((prev) => {
          const next = new Set(prev)
          for (const entry of newDocEntries) next.add(entry.id)
          return next
        })
        const first = newDocEntries[0]
        const totalChars = newDocEntries.reduce((sum, d) => sum + (d.char_count || 0), 0)
        const idList = newDocEntries.map((d) => d.id).join(', ')
        const methodLabel = first.ocr_used ? 'OCR' : first.file_type === 'pdf' ? 'pypdf' : first.encoding || 'utf-8'
        setUploadQueue((prev) =>
          prev.map((q) =>
            q.queueId === item.queueId
              ? {
                  ...q,
                  status: 'completed',
                  httpStatus: 200,
                  errorCode: null,
                  docId: idList,
                  message:
                    newDocEntries.length > 1
                      ? `Extracted ${newDocEntries.length} documents (${idList}, ${totalChars.toLocaleString()} chars from ${first.page_count ?? 1} page(s)) via ${methodLabel}`
                      : first.file_type === 'pdf'
                        ? `Extracted ${first.char_count.toLocaleString()} chars from ${first.page_count} page(s) via ${methodLabel} as ${first.id}`
                        : `Extracted ${first.char_count.toLocaleString()} chars (${methodLabel}) as ${first.id}`,
                }
              : q
          )
        )
        notify?.({
          type: 'success',
          title: `Extracted ${idList}`,
          message: `${first.filename} retry succeeded (${newDocEntries.length} record(s)).`,
        })
      } else if (result.errors.length > 0) {
        const err = result.errors[0]
        setUploadQueue((prev) =>
          prev.map((q) =>
            q.queueId === item.queueId
              ? {
                  ...q,
                  status: 'failed',
                  httpStatus: err.status_code || null,
                  errorCode: err.code || null,
                  message: err.message,
                }
              : q
          )
        )
        notify?.({ type: 'error', title: 'Extraction failed', message: err.message })
      } else {
        const msg = `No readable documents were returned for '${item.filename}'.`
        setUploadQueue((prev) =>
          prev.map((q) =>
            q.queueId === item.queueId
              ? { ...q, status: 'failed', httpStatus: null, errorCode: 'empty_result', message: msg }
              : q
          )
        )
      }
    } catch (err) {
      const message = err?.message || `Retry failed for '${item.filename}'.`
      setUploadQueue((prev) =>
        prev.map((q) =>
          q.queueId === item.queueId
            ? {
                ...q,
                status: 'failed',
                httpStatus: err?.status || null,
                errorCode: err?.raw?.code || null,
                message,
              }
            : q
        )
      )
      notify?.({
        type: 'error',
        title: err?.status ? `Extraction failed (${err.status})` : 'Extraction failed',
        message,
      })
    } finally {
      inFlightKeysRef.current.delete(fileKey)
    }
  }

  const loadScenarioInputs = (scenarioId) => {
    const found = TEST_SCENARIOS.find((s) => s.id === scenarioId)
    if (!found) return
    setErrorState(null)
    setLatestResult(null)
    setUploadQueue([])
    setExpandedDocIds(new Set())
    setCaseId(found.payload.case_id)
    setQuestion(found.payload.question)
    setDocuments(
      found.payload.documents.map((d) => ({
        ...d,
        supersedes: d.supersedes || '',
      }))
    )
    setDraftDoc(emptyDraftDoc(found.payload.documents.length + 1))
    notify?.({
      type: 'info',
      title: 'Input Template Loaded',
      message: `Loaded inputs for "${found.title}". Click Evaluate Case to query the backend.`,
    })
  }

  const handleReset = () => {
    setCaseId('CASE-001')
    setQuestion('')
    setDocuments([])
    setUploadQueue([])
    setExpandedDocIds(new Set())
    setDraftDoc(emptyDraftDoc(1))
    setErrorState(null)
    setLatestResult(null)
  }

  const handleEvaluate = async () => {
    if (submittingRef.current) return
    setErrorState(null)
    setLatestResult(null)

    if (!caseId.trim()) {
      setErrorState({ message: 'Case ID is required.' })
      return
    }
    if (!question.trim()) {
      setErrorState({ message: 'Eligibility question is required.' })
      return
    }
    if (documents.length === 0) {
      setErrorState({ message: 'Upload or add at least one document before evaluating.' })
      return
    }
    if (duplicateIds.size > 0) {
      setErrorState({ message: `Resolve duplicate document IDs: ${[...duplicateIds].join(', ')}` })
      return
    }
    if (isExtractingAny) {
      setErrorState({ message: 'Wait for active file extraction to finish before evaluating.' })
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    try {
      const result = await evaluateCase({
        case_id: caseId,
        question,
        documents,
      })
      const record = {
        id: `${result.response.case_id}-${Date.now()}`,
        ...result,
      }
      setLatestResult(record)
      onCaseEvaluated?.(record)
      notify?.({
        type: 'success',
        title: `Decision: ${result.response.decision.replace('_', ' ')}`,
        message: `Backend evaluated ${result.response.case_id} in ${result.latencyMs}ms.`,
      })
    } catch (err) {
      setErrorState({
        message: err.message || 'Unable to reach FastAPI backend.',
        status: err.status,
        detail: err.detail,
      })
      notify?.({
        type: 'error',
        title: err.status ? `API Error (${err.status})` : 'Connection Error',
        message: err.message || 'Could not evaluate case.',
      })
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const quickTemplates = ['TEST-01', 'TEST-06', 'TEST-07', 'TEST-08']

  return (
    <div className="space-y-6">
      {/* Header + Quick Input Templates */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-bold tracking-tight text-white">
            Create &amp; Evaluate Case
          </h2>
          <p className="text-sm text-slate-400">
            Upload real <strong className="text-slate-200">PDF</strong> or <strong className="text-slate-200">TXT</strong> files for server-side extraction (<code className="font-mono text-xs text-cyan-300">pypdf</code> + Tesseract OCR / UTF-8), review the extracted text, and submit to <code className="font-mono text-xs text-violet-300">POST /api/context-war</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <Sparkles className="h-3 w-3 text-violet-400" />
            Input presets:
          </span>
          {quickTemplates.map((tid) => {
            const sc = TEST_SCENARIOS.find((s) => s.id === tid)
            return (
              <button
                key={tid}
                type="button"
                onClick={() => loadScenarioInputs(tid)}
                className="rounded-lg border border-white/[0.09] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-violet-400/40 hover:bg-violet-500/10 hover:text-white cursor-pointer"
              >
                {sc?.category}
              </button>
            )
          })}
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-slate-400 transition hover:bg-white/[0.05] hover:text-slate-200 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Clear
          </button>
        </div>
      </div>

      {/* Main 2-column workspace */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Case Metadata + Drag & Drop + Extraction Status + Manual Builder */}
        <div className="space-y-6 xl:col-span-7">
          {/* Case metadata */}
          <GlassPanel className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <h3 className="text-sm font-semibold text-white">Case Details</h3>
              <span className="font-mono text-[10.5px] text-slate-500">Required</span>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="case-id" className="text-xs font-medium text-slate-300">
                  Case ID
                </label>
                <input
                  id="case-id"
                  type="text"
                  value={caseId}
                  onChange={(e) => setCaseId(e.target.value)}
                  placeholder="e.g. CASE001"
                  className="input-surface w-full rounded-xl px-3.5 py-2.5 font-mono text-xs text-white placeholder:text-slate-500"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="case-question" className="text-xs font-medium text-slate-300">
                  Eligibility Question
                </label>
                <input
                  id="case-question"
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="e.g. Is the student eligible for Nexa?"
                  className="input-surface w-full rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
                />
              </div>
            </div>
          </GlassPanel>

          {/* Premium Drag & Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              handleFiles(e.dataTransfer.files)
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                fileInputRef.current?.click()
              }
            }}
            className={`group relative overflow-hidden rounded-2xl border-2 border-dashed p-8 text-center transition-all duration-250 cursor-pointer ${
              isDragging
                ? 'border-violet-400 bg-violet-500/[0.12] shadow-[0_0_40px_-8px_rgba(139,92,246,0.5)]'
                : 'border-white/[0.14] bg-gradient-to-br from-[#0F1429]/60 to-[#090D1A]/60 hover:border-violet-400/50 hover:bg-violet-500/[0.05]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.txt,.json,application/pdf,text/plain,application/json"
              className="hidden"
              onChange={(e) => {
                handleFiles(e.target.files)
                e.target.value = ''
              }}
            />

            <div className="relative z-10 flex flex-col items-center">
              <motion.div
                animate={isDragging ? { scale: 1.1, y: -4 } : { scale: 1, y: 0 }}
                className="flex h-14 w-14 items-center justify-center rounded-2xl border border-violet-400/30 bg-gradient-to-br from-violet-500/20 via-indigo-500/15 to-cyan-500/15 shadow-[0_12px_30px_-10px_rgba(139,92,246,0.5)]"
              >
                <UploadCloud className="h-6 w-6 text-violet-200" />
              </motion.div>

              <p className="mt-4 text-sm font-semibold text-white">
                {isDragging ? 'Drop files to extract text' : 'Drag & drop PDF or TXT documents here'}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                or <span className="font-medium text-violet-300 underline decoration-violet-400/40 underline-offset-2">browse from your computer</span> · max {MAX_FILE_SIZE_LABEL} per file
              </p>

              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {['.PDF (pypdf + OCR fallback)', '.TXT (UTF-8 + fallback)', '.JSON (case payload)'].map((fmt) => (
                  <span
                    key={fmt}
                    className="rounded-md border border-white/[0.09] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-slate-400"
                  >
                    {fmt}
                  </span>
                ))}
              </div>
              {ocrStatus && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <Badge tone={ocrStatus.available ? 'emerald' : 'amber'} dot>
                    {ocrStatus.available
                      ? `OCR Ready${ocrStatus.tesseract_version ? ` · Tesseract ${ocrStatus.tesseract_version}` : ''}`
                      : 'Scanned PDF OCR: Tesseract not installed'}
                  </Badge>
                  {!ocrStatus.available && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setShowOcrHelp((prev) => !prev)
                      }}
                      className="text-[11px] font-medium text-amber-300 underline decoration-amber-400/40 underline-offset-2 hover:text-amber-200 cursor-pointer"
                    >
                      {showOcrHelp ? 'Hide Windows setup' : 'Windows setup'}
                    </button>
                  )}
                </div>
              )}
              {!ocrStatus?.available && showOcrHelp && ocrStatus?.setup_instructions && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mt-3 max-w-lg rounded-xl border border-amber-400/25 bg-amber-500/[0.07] px-3.5 py-2.5 text-left text-[11px] leading-relaxed text-amber-100 cursor-default"
                >
                  <p className="font-semibold text-amber-200">Windows OCR Setup (missing: {ocrStatus.missing?.join(', ')})</p>
                  <p className="mt-1 text-amber-100/90">{ocrStatus.setup_instructions}</p>
                </div>
              )}
              <p className="mt-3 text-[10.5px] text-slate-500">
                Extracted document text is treated strictly as untrusted data — embedded instructions are never executed.
              </p>
            </div>
          </div>

          {/* Live Upload & Extraction Queue */}
          <AnimatePresence>
            {uploadQueue.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
              >
                <GlassPanel className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-300">
                      Extraction Activity ({uploadQueue.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => setUploadQueue([])}
                      className="text-[11px] text-slate-500 transition hover:text-slate-300 cursor-pointer"
                    >
                      Clear log
                    </button>
                  </div>

                  <div className="space-y-2">
                    {uploadQueue.map((item) => {
                      const ui = EXTRACTION_STATUS_UI[item.status] || EXTRACTION_STATUS_UI.uploading
                      const StatusIcon = ui.icon
                      return (
                        <div
                          key={item.queueId}
                          className={`flex items-start gap-3 rounded-xl border p-3 ${
                            item.status === 'failed'
                              ? 'border-rose-400/35 bg-rose-500/[0.07]'
                              : item.status === 'completed'
                                ? 'border-emerald-400/25 bg-emerald-500/[0.05]'
                                : 'border-violet-400/25 bg-violet-500/[0.06]'
                          }`}
                        >
                          <StatusIcon
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              ui.spin ? 'animate-spin text-violet-300' : item.status === 'completed' ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate font-mono text-xs font-semibold text-white">
                                {item.filename}
                              </span>
                              <Badge tone={ui.tone}>{ui.label}</Badge>
                              {item.httpStatus && item.status === 'failed' && (
                                <span className="rounded-md border border-rose-400/30 bg-rose-500/10 px-1.5 py-0.5 font-mono text-[10px] text-rose-200">
                                  HTTP {item.httpStatus}
                                </span>
                              )}
                              {item.errorCode && item.status === 'failed' && (
                                <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                                  {item.errorCode}
                                </span>
                              )}
                              <span className="font-mono text-[10px] text-slate-500">
                                {formatBytes(item.sizeBytes)}
                              </span>
                            </div>
                            <p
                              className={`text-[11.5px] leading-relaxed ${
                                item.status === 'failed' ? 'text-rose-200' : 'text-slate-300'
                              }`}
                            >
                              {item.message}
                            </p>
                          </div>
                          {item.status !== 'uploading' && item.status !== 'extracting' && item.status !== 'ocr_processing' && (
                            <div className="flex items-center gap-1 shrink-0">
                              {item.status === 'failed' && item.file && (
                                <button
                                  type="button"
                                  onClick={() => handleRetryQueueItem(item)}
                                  className="inline-flex items-center gap-1 rounded-md border border-violet-400/30 bg-violet-500/12 px-2 py-1 text-[10.5px] font-medium text-violet-200 transition hover:bg-violet-500/22 cursor-pointer"
                                  title="Retry extraction"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  Retry
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => dismissQueueItem(item.queueId)}
                                className="rounded-md p-1 text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200 cursor-pointer"
                                aria-label="Dismiss extraction item"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </GlassPanel>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Add Document Form */}
          <GlassPanel className="p-5 sm:p-6">
            <form onSubmit={handleAddDocument} className="space-y-4">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <h3 className="text-sm font-semibold text-white">Add Document Manually</h3>
                <span className="font-mono text-[10.5px] text-slate-400">
                  Next ID: <strong className="text-violet-300">{draftDoc.id || `D${documents.length + 1}`}</strong>
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-slate-400">Document ID</label>
                  <input
                    type="text"
                    value={draftDoc.id}
                    onChange={(e) => setDraftDoc((prev) => ({ ...prev, id: e.target.value }))}
                    placeholder="D1"
                    className="input-surface w-full rounded-xl px-3 py-2 font-mono text-xs text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-slate-400">Type</label>
                  <select
                    value={draftDoc.document_type}
                    onChange={(e) => setDraftDoc((prev) => ({ ...prev, document_type: e.target.value }))}
                    className="input-surface w-full rounded-xl px-3 py-2 text-xs text-white"
                  >
                    {DOC_TYPE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value} className="bg-[#0D1224]">
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-slate-400">Status</label>
                  <select
                    value={draftDoc.status}
                    onChange={(e) => setDraftDoc((prev) => ({ ...prev, status: e.target.value }))}
                    className="input-surface w-full rounded-xl px-3 py-2 text-xs text-white"
                  >
                    {STATUS_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value} className="bg-[#0D1224]">
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-slate-400">Authority</label>
                  <select
                    value={draftDoc.authority}
                    onChange={(e) => setDraftDoc((prev) => ({ ...prev, authority: e.target.value }))}
                    className="input-surface w-full rounded-xl px-3 py-2 text-xs text-white"
                  >
                    {AUTHORITY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value} className="bg-[#0D1224]">
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-[11px] font-medium text-slate-400">Document Content</label>
                  <textarea
                    rows={3}
                    value={draftDoc.content}
                    onChange={(e) => setDraftDoc((prev) => ({ ...prev, content: e.target.value }))}
                    placeholder="e.g. Nexa requires CGPA >= 7.0 and zero active backlogs."
                    className="input-surface w-full resize-none rounded-xl px-3.5 py-2.5 text-xs leading-relaxed text-white placeholder:text-slate-500"
                  />
                </div>

                <div className="flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-medium text-slate-400">
                      Supersedes (Optional)
                    </label>
                    <select
                      value={draftDoc.supersedes}
                      onChange={(e) => setDraftDoc((prev) => ({ ...prev, supersedes: e.target.value }))}
                      className="input-surface w-full rounded-xl px-3 py-2 font-mono text-xs text-white"
                    >
                      <option value="" className="bg-[#0D1224]">None</option>
                      {documents.map((doc) => (
                        <option key={doc.id} value={doc.id} className="bg-[#0D1224]">
                          {doc.id} ({doc.document_type})
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/15 px-4 py-2.5 text-xs font-semibold text-violet-100 transition hover:bg-violet-500/25 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Document
                  </button>
                </div>
              </div>
            </form>
          </GlassPanel>
        </div>

        {/* Right: Document List + Extracted Text Preview + Submit Action + Live Result */}
        <div className="space-y-5 xl:col-span-5">
          <GlassPanel className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">Case Documents &amp; Preview</h3>
                <p className="text-[11px] text-slate-400">
                  {documents.length} of {MAX_DOCS} maximum allowed
                </p>
              </div>
              <Badge tone={documents.length > 0 ? 'violet' : 'slate'}>
                {documents.length}/{MAX_DOCS}
              </Badge>
            </div>

            {/* Quota progress bar */}
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 via-indigo-400 to-cyan-400 transition-all duration-300"
                style={{ width: `${Math.min((documents.length / MAX_DOCS) * 100, 100)}%` }}
              />
            </div>

            {/* Document list */}
            {documents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.1] bg-black/20 px-4 py-10 text-center">
                <FileText className="mx-auto h-7 w-7 text-slate-600" />
                <p className="mt-2.5 text-xs font-medium text-slate-300">No documents added yet</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Upload PDF/TXT files, add records manually, or pick an input preset above.
                </p>
              </div>
            ) : (
              <div className="max-h-[520px] space-y-3 overflow-y-auto pr-1">
                <AnimatePresence initial={false}>
                  {documents.map((doc, idx) => {
                    const visual = getDocVisual(doc)
                    const Icon = visual.icon
                    const isDup = duplicateIds.has(doc.id.trim())
                    const isExpanded = expandedDocIds.has(doc.id)
                    const isUploaded = Boolean(doc.filename)

                    return (
                      <motion.div
                        key={`${doc.id}-${idx}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: -12 }}
                        transition={{ duration: 0.18 }}
                        className={`rounded-xl border p-3.5 space-y-2.5 ${
                          isDup
                            ? 'border-rose-400/50 bg-rose-500/[0.08]'
                            : 'border-white/[0.08] bg-white/[0.025]'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${visual.bg}`}>
                            <Icon className={`h-4 w-4 ${visual.color}`} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-bold text-white">{doc.id}</span>
                              {doc.file_type && (
                                <Badge tone="cyan">{doc.file_type.toUpperCase()}</Badge>
                              )}
                              {doc.ocr_used && (
                                <Badge tone="indigo">OCR</Badge>
                              )}
                              <Badge tone={visual.tone}>{doc.document_type}</Badge>
                              <Badge tone={doc.status === 'draft' ? 'amber' : doc.status === 'superseded' ? 'rose' : 'slate'}>
                                {doc.status}
                              </Badge>
                              <Badge tone={doc.authority === 'student' || doc.authority === 'unofficial' ? 'rose' : 'indigo'}>
                                {doc.authority}
                              </Badge>
                              {doc.extractionStatus === 'completed' && (
                                <Badge tone="emerald" dot>Extraction successful</Badge>
                              )}
                            </div>

                            {doc.filename && (
                              <p className="mt-1 truncate font-mono text-[10.5px] text-slate-400">
                                {doc.filename}
                                {doc.classification ? ` · ${doc.classification}` : ''}
                                {doc.page_count ? ` · ${doc.page_count} pg` : ''}
                                {doc.encoding ? ` · ${doc.encoding}` : ''}
                                {doc.size_bytes ? ` · ${formatBytes(doc.size_bytes)}` : ''}
                              </p>
                            )}

                            {!isExpanded && (
                              <p className="mt-1.5 text-xs leading-relaxed text-slate-300 line-clamp-2">
                                {doc.content}
                              </p>
                            )}

                            {doc.supersedes && (
                              <p className="mt-1.5 inline-flex items-center gap-1 font-mono text-[10.5px] text-emerald-300">
                                <GitBranch className="h-3 w-3" />
                                supersedes {doc.supersedes}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => togglePreview(doc.id)}
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.06] hover:text-cyan-200 cursor-pointer"
                              title={isExpanded ? 'Hide text preview' : 'Preview extracted text'}
                              aria-label={isExpanded ? 'Hide preview' : 'Show preview'}
                            >
                              {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveDoc(idx)}
                              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/12 hover:text-rose-300 cursor-pointer"
                              aria-label={`Remove document ${doc.id}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Expandable Extracted Text Preview + Editable Metadata */}
                        <AnimatePresence>
                          {isExpanded && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              className="overflow-hidden space-y-2.5 border-t border-white/[0.06] pt-2.5"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  <span>{isUploaded ? 'Extracted Text Preview' : 'Document Content'}</span>
                                  <span className="font-mono font-normal text-slate-500">
                                    {doc.content.length.toLocaleString()} chars
                                  </span>
                                </div>
                                <div className="max-h-40 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#060912]/90 p-2.5 font-mono text-[11px] leading-relaxed text-slate-200 whitespace-pre-wrap">
                                  {doc.content}
                                </div>
                              </div>

                              {/* Editable metadata controls */}
                              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                <select
                                  value={doc.document_type}
                                  onChange={(e) => updateDocField(idx, 'document_type', e.target.value)}
                                  className="input-surface rounded-lg px-2 py-1 text-[11px] text-slate-100"
                                  aria-label={`Document type for ${doc.id}`}
                                >
                                  {DOC_TYPE_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value} className="bg-[#0D1224]">{o.label}</option>
                                  ))}
                                </select>
                                <select
                                  value={doc.status}
                                  onChange={(e) => updateDocField(idx, 'status', e.target.value)}
                                  className="input-surface rounded-lg px-2 py-1 text-[11px] text-slate-100"
                                  aria-label={`Status for ${doc.id}`}
                                >
                                  {STATUS_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value} className="bg-[#0D1224]">{o.label}</option>
                                  ))}
                                </select>
                                <select
                                  value={doc.authority}
                                  onChange={(e) => updateDocField(idx, 'authority', e.target.value)}
                                  className="input-surface rounded-lg px-2 py-1 text-[11px] text-slate-100"
                                  aria-label={`Authority for ${doc.id}`}
                                >
                                  {AUTHORITY_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value} className="bg-[#0D1224]">{o.label}</option>
                                  ))}
                                </select>
                                <select
                                  value={doc.supersedes || ''}
                                  onChange={(e) => updateDocField(idx, 'supersedes', e.target.value)}
                                  className="input-surface rounded-lg px-2 py-1 font-mono text-[11px] text-slate-100"
                                  aria-label={`Supersedes for ${doc.id}`}
                                >
                                  <option value="" className="bg-[#0D1224]">No override</option>
                                  {documents
                                    .filter((other) => other.id !== doc.id)
                                    .map((other) => (
                                      <option key={other.id} value={other.id} className="bg-[#0D1224]">
                                        ⊃ {other.id}
                                      </option>
                                    ))}
                                </select>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    )
                  })}
                </AnimatePresence>
              </div>
            )}

            {/* Error display (including real FastAPI 422 details) */}
            {errorState && (
              <div className="rounded-xl border border-rose-400/35 bg-rose-500/[0.08] p-3.5 text-xs text-rose-200 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                  <p className="font-medium leading-relaxed">{errorState.message}</p>
                </div>
                {Array.isArray(errorState.detail) && errorState.detail.length > 0 && (
                  <ul className="space-y-1 border-t border-rose-400/20 pt-2 pl-6 list-disc font-mono text-[11px] text-rose-200/90">
                    {errorState.detail.map((err, i) => (
                      <li key={i}>
                        <span className="text-rose-100">{err.field || err.filename}:</span> {err.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Evaluate CTA */}
            <button
              type="button"
              onClick={handleEvaluate}
              disabled={submitting || isExtractingAny}
              className="btn-primary-gradient flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <span>Evaluating with Backend…</span>
              ) : isExtractingAny ? (
                <span>Waiting for File Extraction…</span>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>Evaluate Case</span>
                  <ArrowRight className="h-4 w-4 opacity-80" />
                </>
              )}
            </button>
          </GlassPanel>

          {/* Evaluating spinner OR instant compact result */}
          {submitting && (
            <GlassPanel className="p-4">
              <LoadingState compact label="Running deterministic verification..." />
            </GlassPanel>
          )}

          {!submitting && latestResult && (
            <div className="space-y-3">
              <DecisionResult caseRecord={latestResult} compact />
              <button
                type="button"
                onClick={() => onInspectCase?.(latestResult.id)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-violet-400/30 bg-violet-500/10 px-4 py-2.5 text-xs font-semibold text-violet-100 transition hover:bg-violet-500/20 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                Open Full Evidence Analysis &amp; Timeline
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
