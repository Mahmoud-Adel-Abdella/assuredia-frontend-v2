import { useCallback, useEffect, useRef, useState } from "react"
import BrowserAgent from "./BrowserAgent"
import type { BrowserAgentState, ExplorationStep } from "./types"
import { useLang } from "../../lib/i18n"
import { ApiError, apiClientDetails } from "../../lib/api"
import {
  apiCancelBrowserAgentRun,
  apiGetBrowserAgentRun,
  apiStartBrowserAgent,
  BrowserAgentApiError,
  forgetBrowserAgentRun,
  rememberBrowserAgentRun,
  type BrowserAgentRun,
  type BrowserAgentRunEvent,
} from "../../lib/browserAgent"

const POLL_INTERVAL_MS = 750

export type BrowserAgentStartRequest = { id: number; intent: string }

export default function BrowserAgentHost({
  clientId,
  onUnauthorized,
  startRequest,
  initialRunId = null,
}: {
  clientId: number
  onUnauthorized: () => void
  startRequest?: BrowserAgentStartRequest
  initialRunId?: string | null
}) {
  const { lang } = useLang()
  const [targetUrl, setTargetUrl] = useState("")
  const [intent, setIntent] = useState("")
  const [runId, setRunId] = useState<string | null>(initialRunId)
  const [state, setState] = useState<BrowserAgentState>(initialRunId
    ? { status: "reconnecting", steps: [], actionsUsed: 0, elapsedSeconds: 0 }
    : { status: "idle" })
  const cancelInFlight = useRef(false)
  const startedRequestId = useRef<number | null>(null)

  useEffect(() => {
    let mounted = true
    apiClientDetails(clientId)
      .then((details) => {
        if (mounted) setTargetUrl(details.client.base_url ?? "")
      })
      .catch((error: unknown) => {
        if (!mounted) return
        if (error instanceof ApiError && error.status === 401) {
          onUnauthorized()
          return
        }
        setState({ status: "failed", steps: [], actionsUsed: 0, elapsedSeconds: 0, reason: "The client URL could not be loaded." })
      })
    return () => {
      mounted = false
    }
  }, [clientId, onUnauthorized])

  const acceptRun = useCallback((run: BrowserAgentRun) => {
    const snapshot = makeSnapshot(run.events, run.actionCount, lang)
    setIntent(run.intent)
    if (run.state === "DRAFT" && run.draft) {
      forgetBrowserAgentRun(clientId, run.runId)
      setState({
        status: "draft",
        ...snapshot,
        plan: {
          title: run.draft.intent,
          steps: run.draft.steps.length
            ? run.draft.steps.map((step, index) => ({
                id: `draft-${index + 1}`,
                action: `Click ${step.observedLabel}`,
                assertions: index === run.draft!.steps.length - 1
                  ? run.draft!.assertions.map((assertion) => assertion.text)
                  : [],
              }))
            : [
                {
                  id: "draft-observation",
                  action: "Observe the registered fixture page",
                  assertions: run.draft.assertions.map((assertion) => assertion.text),
                },
              ],
        },
      })
      setRunId(null)
      return
    }
    if (run.state === "BLOCKED") {
      forgetBrowserAgentRun(clientId, run.runId)
      setState({ status: "blocked", ...snapshot, reason: blockedReason(run.blockedCode, lang) })
      setRunId(null)
      return
    }
    if (run.state === "CANCELLED") {
      forgetBrowserAgentRun(clientId, run.runId)
      setState({ status: "cancelled", ...snapshot })
      setRunId(null)
      return
    }
    setState({ status: "running", ...snapshot })
  }, [clientId, lang])

  useEffect(() => {
    if (!runId) return
    let mounted = true
    const poll = async () => {
      try {
        const run = await apiGetBrowserAgentRun(clientId, runId)
        if (mounted && !cancelInFlight.current) acceptRun(run)
      } catch (error) {
        if (!mounted || cancelInFlight.current) return
        if (error instanceof BrowserAgentApiError && error.status === 401) {
          onUnauthorized()
          return
        }
        if (error instanceof BrowserAgentApiError && error.status === 404) {
          forgetBrowserAgentRun(clientId, runId)
          setState((current) => ({
            status: "failed",
            ...snapshotOf(current),
            reason: "This exploration could no longer be found.",
          }))
          setRunId(null)
          return
        }
        setState((current) => ({ status: "reconnecting", ...snapshotOf(current) }))
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), POLL_INTERVAL_MS)
    return () => {
      mounted = false
      window.clearInterval(timer)
    }
  }, [acceptRun, clientId, onUnauthorized, runId])

  async function start(submittedIntent: string) {
    setIntent(submittedIntent)
    cancelInFlight.current = false
    try {
      const started = await apiStartBrowserAgent(clientId, submittedIntent)
      rememberBrowserAgentRun(clientId, started.runId)
      setRunId(started.runId)
      setState({ status: "running", steps: [], actionsUsed: 0, elapsedSeconds: 0 })
    } catch (error) {
      if (error instanceof BrowserAgentApiError && error.status === 401) {
        onUnauthorized()
        return
      }
      if (error instanceof BrowserAgentApiError && error.code === "SLOT_BUSY") {
        setState({ status: "occupied" })
        return
      }
      if (error instanceof BrowserAgentApiError && error.code === "LOCAL_FIXTURE_REQUIRED") {
        setState({
          status: "blocked",
          steps: [],
          actionsUsed: 0,
          elapsedSeconds: 0,
          reason: lang === "ar"
            ? "يعمل وكيل المتصفح على التركيبات المحلية المسجّلة فقط."
            : "Browser Agent runs are limited to registered local fixtures.",
        })
        return
      }
      setState({
        status: "failed",
        steps: [],
        actionsUsed: 0,
        elapsedSeconds: 0,
        reason: lang === "ar" ? "تعذّر بدء استكشاف المتصفح." : "Browser Agent could not start.",
      })
    }
  }

  useEffect(() => {
    if (!startRequest || startedRequestId.current === startRequest.id) return
    startedRequestId.current = startRequest.id
    setIntent(startRequest.intent)
    void start(startRequest.intent)
    // Start each explicit request exactly once, even as the run state re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, startRequest?.id])

  async function cancel() {
    if (!runId || cancelInFlight.current) return
    const activeRunId = runId
    cancelInFlight.current = true
    setState((current) => ({ ...snapshotOf(current), status: "running", cancelling: true }))
    try {
      await apiCancelBrowserAgentRun(clientId, activeRunId)
      forgetBrowserAgentRun(clientId, activeRunId)
      setState((current) => ({ status: "cancelled", ...snapshotOf(current) }))
      setRunId(null)
    } catch (error) {
      if (error instanceof BrowserAgentApiError && error.status === 401) {
        onUnauthorized()
        return
      }
      if (error instanceof BrowserAgentApiError && error.code === "RUN_NOT_ACTIVE") {
        const run = await apiGetBrowserAgentRun(clientId, activeRunId).catch(() => null)
        if (run) acceptRun(run)
        else setRunId(null)
        return
      }
      setState((current) => ({ status: "reconnecting", ...snapshotOf(current) }))
    } finally {
      cancelInFlight.current = false
    }
  }

  return (
    <BrowserAgent
      targetUrl={targetUrl}
      intent={intent}
      state={state}
      locale={lang}
      onIntentChange={setIntent}
      onStart={start}
      onCancel={cancel}
    />
  )
}

function makeSnapshot(events: BrowserAgentRunEvent[], actionsUsed: number, lang: "en" | "ar") {
  const firstTimestamp = events.length ? Date.parse(events[0].createdAt) : 0
  let nextAction = "Opened the registered fixture"
  let pendingAction: BrowserAgentRunEvent | null = null
  const steps: ExplorationStep[] = []
  let elapsedSeconds = 0
  for (const event of events) {
    const timestamp = Date.parse(event.createdAt)
    if (Number.isFinite(timestamp) && firstTimestamp > 0) {
      elapsedSeconds = Math.max(elapsedSeconds, Math.floor((timestamp - firstTimestamp) / 1000))
    }
    if (event.type === "ACTION") {
      nextAction = event.details && !event.details.startsWith("http")
        ? `${lang === "ar" ? "انقر " : "Click "}${event.details}`
        : event.message
      pendingAction = event
    } else if (event.type === "OBSERVATION") {
      steps.push({
        id: `event-${event.id}`,
        title: event.message,
        observed: event.details ?? event.message,
        action: nextAction,
        result: event.message,
        elapsedSeconds,
      })
      nextAction = lang === "ar" ? "متابعة استكشاف التركيب" : "Continue exploring the fixture"
      pendingAction = null
    }
  }
  if (pendingAction) {
    steps.push({
      id: `event-${pendingAction.id}`,
      title: pendingAction.message,
      observed: lang === "ar" ? "تم اختيار عنصر من لقطة التركيب الحالية." : "A control from the current fixture snapshot was selected.",
      action: nextAction,
      result: lang === "ar" ? "بانتظار ملاحظة المتصفح." : "Waiting for the browser observation.",
      elapsedSeconds,
    })
  }
  return { steps, actionsUsed, elapsedSeconds }
}

function snapshotOf(state: BrowserAgentState) {
  if ("steps" in state) return { steps: state.steps, actionsUsed: state.actionsUsed, elapsedSeconds: state.elapsedSeconds }
  return { steps: [] as ExplorationStep[], actionsUsed: 0, elapsedSeconds: 0 }
}

function blockedReason(code: string | null, lang: "en" | "ar") {
  if (lang === "ar") {
    switch (code) {
      case "WRITE_BLOCKED": return "تم حظر طلب الكتابة قبل وصوله إلى التركيب المحلي."
      case "WEBSOCKET_BLOCKED": return "تم حظر اتصال WebSocket قبل وصوله إلى التركيب المحلي."
      case "ACTIVE_TIME_EXCEEDED": return "انتهت مهلة الاستكشاف البالغة خمس دقائق."
      case "ACTION_BUDGET_EXCEEDED": return "تم بلوغ حد الاستكشاف البالغ 20 إجراءً."
      default: return "توقف الاستكشاف بأمان."
    }
  }
  switch (code) {
    case "WRITE_BLOCKED": return "A write request was blocked before it reached the fixture."
    case "WEBSOCKET_BLOCKED": return "A WebSocket connection was blocked before it reached the fixture."
    case "ACTIVE_TIME_EXCEEDED": return "The five-minute exploration limit was reached."
    case "ACTION_BUDGET_EXCEEDED": return "The 20-action exploration limit was reached."
    default: return "Exploration stopped safely."
  }
}
