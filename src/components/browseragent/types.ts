export type ExplorationStep = {
  id: string
  title: string
  observed: string
  action: string
  result: string
  elapsedSeconds: number
}

export type DraftPlanStep = {
  id: string
  action: string
  assertions: readonly string[]
}

type RunSnapshot = {
  steps: readonly ExplorationStep[]
  actionsUsed: number
  elapsedSeconds: number
}

export type BrowserAgentState =
  | { status: "idle" }
  | { status: "occupied"; reason?: string }
  | (RunSnapshot & { status: "running" | "reconnecting"; cancelling?: boolean })
  | (RunSnapshot & { status: "draft"; plan: { title: string; steps: readonly DraftPlanStep[] } })
  | (RunSnapshot & { status: "blocked" | "failed"; reason: string })
  | (RunSnapshot & { status: "cancelled"; reason?: string })

export type BrowserAgentProps = {
  targetUrl: string
  intent: string
  state: BrowserAgentState
  onIntentChange: (intent: string) => void
  onStart: (intent: string) => void
  onCancel: () => void
  locale?: "en" | "ar"
}
