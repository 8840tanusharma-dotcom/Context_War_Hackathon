/**
 * Local browser persistence for evaluated cases.
 * Note: ProofIQ's FastAPI backend is stateless (POST /api/context-war),
 * so this module stores ONLY real user-evaluated case requests and
 * actual backend responses in localStorage.
 */

const CASES_KEY = 'proofiq_case_history_v1'
const SIDEBAR_KEY = 'proofiq_sidebar_collapsed_v1'

export function loadCaseHistory() {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(CASES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
  } catch {
    return []
  }
}

export function saveCaseHistory(cases) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CASES_KEY, JSON.stringify(cases.slice(0, 100)))
  } catch {
    // Ignore storage quota issues.
  }
}

export function clearCaseHistory() {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(CASES_KEY)
}

export function loadSidebarCollapsed() {
  if (typeof window === 'undefined') return false
  return window.localStorage.getItem(SIDEBAR_KEY) === 'true'
}

export function saveSidebarCollapsed(collapsed) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(SIDEBAR_KEY, collapsed ? 'true' : 'false')
}
