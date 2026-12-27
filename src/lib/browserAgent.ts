import { getToken } from "./api"

const BASE_URL = ((typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL) || "").replace(/\/+$/, "")

export type BrowserAgentRunState = "QUEUED" | "EXPLORING" | "DRAFT" | "BLOCKED" | "CANCELLED"

export type BrowserAgentRunEventType = "EXPLORING" | "OBSERVATION" | "ACTION" | "DRAFT_READY" | "BLOCKED" | "CANCELLED"

export type BrowserAgentBlockedCode =
  | "ACTION_BUDGET_EXCEEDED"
  | "ACTIVE_TIME_EXCEEDED"
  | "ASSERTION_EVIDENCE_FAILED"
  | "ASSERTION_NOT_OBSERVED"
  | "BROWSER_ACTION_FAILED"
  | "EGRESS_GUARD_FAILED"
  | "EXPLORATION_FAILED"
  | "MODEL_REF_NOT_OBSERVED"
  | "MODEL_UNAVAILABLE"
  | "REPEATED_ACTION_REFUSED"
  | "RISKY_ACTION_BLOCKED"
  | "RUN_INTERRUPTED"
  | "RUN_WORKER_UNAVAILABLE"
  | "WEBSOCKET_BLOCKED"
  | "WRITE_BLOCKED"

export type BrowserAgentApiErrorCode =
  | "BROWSER_AGENT_UNAVAILABLE"
  | "CLIENT_NOT_FOUND"
  | "INTENT_INVALID"
  | "LOCAL_FIXTURE_REQUIRED"
  | "RUN_NOT_ACTIVE"
  | "RUN_NOT_FOUND"
  | "SLOT_BUSY"

export type BrowserAgentRunEvent = {
  id: number
  type: BrowserAgentRunEventType
  message: string
  details: string | null
  createdAt: string
}

export type BrowserAgentClickStep = {
  kind: "click"
  observedLabel: string
}

export type BrowserAgentObservedAssertion = {
  type: "visible_text"
  text: string
  observed: true
  snapshotSha256: string
}

export type BrowserAgentDraft = {
  status: "DRAFT"
  intent: string
  steps: BrowserAgentClickStep[]
  assertions: [BrowserAgentObservedAssertion, ...BrowserAgentObservedAssertion[]]
}

export type BrowserAgentRun = {
  runId: string
  state: BrowserAgentRunState
  intent: string
  actionCount: number
  blockedCode: BrowserAgentBlockedCode | null
  draft: BrowserAgentDraft | null
  events: BrowserAgentRunEvent[]
}

export type BrowserAgentStartRequest = { intent: string }

const ACTIVE_RUN_PREFIX = "assuredia.browserAgent.activeRun."

/** Remembers the active run for this tab so a reload can reattach to durable server state. */
export function rememberBrowserAgentRun(clientId: number, runId: string) {
  if (typeof window === "undefined") return
  try {
    window.sessionStorage.setItem(`${ACTIVE_RUN_PREFIX}${clientId}`, runId)
  } catch {
    // Storage can be unavailable (private mode/quota); polling still works within the page.
  }
}

export function recallBrowserAgentRun(clientId: number): string | null {
  if (typeof window === "undefined") return null
  try {
    return window.sessionStorage.getItem(`${ACTIVE_RUN_PREFIX}${clientId}`)
  } catch {
    return null
  }
}

export function forgetBrowserAgentRun(clientId: number, runId?: string) {
  if (typeof window === "undefined") return
  try {
    const key = `${ACTIVE_RUN_PREFIX}${clientId}`
    if (runId === undefined || window.sessionStorage.getItem(key) === runId) {
      window.sessionStorage.removeItem(key)
    }
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

export type BrowserAgentStartResponse = {
  runId: string
  state: "QUEUED"
}

export type BrowserAgentApiErrorBody = {
  error: string
  code?: BrowserAgentApiErrorCode
}

export class BrowserAgentApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: BrowserAgentApiErrorCode | null = null,
  ) {
    super(message)
    this.name = "BrowserAgentApiError"
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()
  const headers = new Headers(options.headers)
  headers.set("Accept", "application/json")
  if (options.body) headers.set("Content-Type", "application/json")
  if (token) headers.set("Authorization", `Bearer ${token}`)
  let response: Response
  try {
    response = await fetch(`${BASE_URL}${path}`, { ...options, headers })
  } catch {
    throw new BrowserAgentApiError("The Browser Agent service could not be reached.", 0)
  }
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  if (!response.ok) {
    const error = body as Partial<BrowserAgentApiErrorBody> | null
    throw new BrowserAgentApiError(
      typeof error?.error === "string" ? error.error : "The Browser Agent request failed.",
      response.status,
      error?.code ?? null,
    )
  }
  return body as T
}

export function apiStartBrowserAgent(clientId: number, intent: string): Promise<BrowserAgentStartResponse> {
  return request(`/dashboard-api/clients/${clientId}/browser-agent/runs`, {
    method: "POST",
    body: JSON.stringify({ intent } satisfies BrowserAgentStartRequest),
  })
}

export function apiGetBrowserAgentRun(clientId: number, runId: string, signal?: AbortSignal): Promise<BrowserAgentRun> {
  return request(`/dashboard-api/clients/${clientId}/browser-agent/runs/${encodeURIComponent(runId)}`, { signal })
}

export function apiCancelBrowserAgentRun(
  clientId: number,
  runId: string,
): Promise<{ runId: string; state: "CANCELLED" }> {
  return request(`/dashboard-api/clients/${clientId}/browser-agent/runs/${encodeURIComponent(runId)}/cancel`, {
    method: "POST",
  })
}

// Representative API payloads, including the state returned by explicit cancellation.
export const browserAgentRunStateExamples = {
  queued: {
    runId: "11111111-1111-4111-8111-111111111111",
    state: "QUEUED",
    intent: "Open the local catalog",
    actionCount: 0,
    blockedCode: null,
    draft: null,
    events: [],
  },
  exploring: {
    runId: "22222222-2222-4222-8222-222222222222",
    state: "EXPLORING",
    intent: "Open the local catalog",
    actionCount: 2,
    blockedCode: null,
    draft: null,
    events: [
      {
        id: 1,
        type: "EXPLORING",
        message: "Starting local fixture exploration",
        details: null,
        createdAt: "2026-12-25T12:00:00Z",
      },
      {
        id: 2,
        type: "OBSERVATION",
        message: "Opened the registered fixture",
        details: "Observed 2 controls",
        createdAt: "2026-12-25T12:00:01Z",
      },
    ],
  },
  draft: {
    runId: "33333333-3333-4333-8333-333333333333",
    state: "DRAFT",
    intent: "Open the local catalog",
    actionCount: 5,
    blockedCode: null,
    draft: {
      status: "DRAFT",
      intent: "Open the local catalog",
      steps: [{ kind: "click", observedLabel: "Browse catalog" }],
      assertions: [
        {
          type: "visible_text",
          text: "Local catalog ready",
          observed: true,
          snapshotSha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        },
      ],
    },
    events: [
      {
        id: 1,
        type: "DRAFT_READY",
        message: "Observed assertion saved in the draft",
        details: "Visible text: Local catalog ready",
        createdAt: "2026-12-25T12:00:04Z",
      },
    ],
  },
  blocked: {
    runId: "44444444-4444-4444-8444-444444444444",
    state: "BLOCKED",
    intent: "Open the local catalog",
    actionCount: 3,
    blockedCode: "WRITE_BLOCKED",
    draft: null,
    events: [
      {
        id: 1,
        type: "BLOCKED",
        message: "A write request was blocked; this run is blocked",
        details: null,
        createdAt: "2026-12-25T12:00:02Z",
      },
    ],
  },
  cancelled: {
    runId: "55555555-5555-4555-8555-555555555555",
    state: "CANCELLED",
    intent: "Open the local catalog",
    actionCount: 2,
    blockedCode: null,
    draft: null,
    events: [
      {
        id: 1,
        type: "CANCELLED",
        message: "Exploration was cancelled",
        details: null,
        createdAt: "2026-12-25T12:00:03Z",
      },
    ],
  },
} satisfies Record<string, BrowserAgentRun>

export const browserAgentApiErrorExamples = {
  invalidIntent: { error: "Intent must be between 1 and 1000 characters", code: "INTENT_INVALID" },
  slotBusy: { error: "A Browser Agent run is already active for this client", code: "SLOT_BUSY" },
  localFixtureRequired: {
    error: "Browser Agent runs are limited to registered local fixtures",
    code: "LOCAL_FIXTURE_REQUIRED",
  },
  unavailable: { error: "Browser Agent is not available", code: "BROWSER_AGENT_UNAVAILABLE" },
  runNotFound: { error: "Browser Agent run was not found", code: "RUN_NOT_FOUND" },
  runNotActive: { error: "This Browser Agent run is already finished", code: "RUN_NOT_ACTIVE" },
} satisfies Record<string, BrowserAgentApiErrorBody>
