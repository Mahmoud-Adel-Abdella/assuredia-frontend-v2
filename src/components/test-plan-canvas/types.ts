/**
 * Presentation-level contract for the Test Plan Canvas.
 * These are VIEW types only. The parent maps the canonical Test Definition
 * (definitionSourceJson) into `PlanStepView[]` and maps `StepPatch` back
 * into its own definition update. The canvas never reads or writes raw JSON.
 */

export type Locale = "en" | "ar"

/** Only actions supported by the canonical definition should be mapped here. */
export type StepAction = "navigate" | "click" | "fill" | "assert" | "other"

export type BindingStatus = "resolved" | "missing" | "unresolved" | "unknown"

export interface StepBinding {
  /** Supplied by the application. Never infer "resolved" in the UI. */
  status: BindingStatus
  /** Optional explanation supplied by the application (generic copy otherwise). */
  message?: string
}

export interface StepLocator {
  /** e.g. "role", "css", "text" - display only, as stored in the definition. */
  strategy?: string
  value: string
}

export interface PlanStepView {
  id: string
  /** 1-based position in the definition's ordered step list. */
  order: number
  action: StepAction
  /** Canonical opcode for a supported action without a purpose-built Canvas editor. */
  actionLabel?: string
  /** Human-readable label from the definition (editable). */
  label: string
  /** Element/locator reference, read-only here. Absent for `navigate`. */
  locator?: StepLocator
  /** navigate: URL. fill: input value (omit when sensitive). */
  value?: string
  /** assert: expected result / condition text. */
  expected?: string
  /**
   * True when the value is a secret/credential. The parent must NOT pass the
   * actual value; the canvas only renders a masked placeholder.
   */
  sensitive?: boolean
  /** True when a sensitive value exists server-side (shows "Value is set"). */
  sensitiveValueSet?: boolean
  binding?: StepBinding
  /** Whether the canonical action actually has a locator to inspect. */
  needsElement?: boolean
}

export interface PlanView {
  name: string
  description?: string
  /** Optional display strings, e.g. "v3", "Northwind Web". */
  versionLabel?: string
  targetApp?: string
  steps: PlanStepView[]
}

/** Lifecycle stage as already shown elsewhere in the product. */
export interface LifecycleView {
  /** Display label from the existing lifecycle, e.g. "Draft", "In Review". */
  label: string
  tone: "neutral" | "warning" | "info" | "success"
  /** Whether the existing lifecycle allows edits. */
  editable: boolean
  /** Whether the existing lifecycle currently permits the confirm/continue action. */
  canConfirm: boolean
  /** Label of the existing continue action, e.g. "Submit for Review". */
  confirmLabel?: string
  /** Shown when confirm is unavailable because of lifecycle/permission. */
  confirmUnavailableReason?: string
}

export type CanvasLoadState = "loading" | "ready" | "empty" | "unavailable"
export type SaveState = "idle" | "saving" | "saved" | "failed"
export type ValidationState = "idle" | "validating" | "valid" | "invalid"

export interface ValidationIssue {
  id: string
  stepId?: string
  /** Property key the issue relates to. */
  field?: "label" | "value" | "expected" | "locator"
  message: string
}

/** Only properties that exist in the canonical step. */
export interface StepPatch {
  label?: string
  value?: string
  expected?: string
}

export interface TestPlanCanvasProps {
  loadState: CanvasLoadState
  plan: PlanView | null
  lifecycle: LifecycleView

  selectedStepId: string | null
  onSelectStep: (stepId: string) => void

  /** True when the local edit buffer differs from the saved draft. */
  hasUnsavedChanges: boolean
  saveState: SaveState
  /** Generic message only; the real error contract is owned by the app. */
  saveErrorMessage?: string

  validationState: ValidationState
  issues: ValidationIssue[]

  onChangeStep: (stepId: string, patch: StepPatch) => void
  onValidate: () => void
  onSaveDraft: () => void
  onDiscardChanges: () => void
  /** Existing Review / Confirm flow. Invoked only after the in-canvas dialog. */
  onConfirmPlan: () => void
  onRetryLoad?: () => void
  onBack?: () => void
  /** Optional hand-off to the existing JSON editor view. */
  onOpenJson?: () => void
  /** Optional hand-off to wherever bindings are repaired today. */
  onResolveBinding?: (stepId: string) => void
  onDismissSaveFeedback?: () => void
  /** Explicit recovery after a save conflict; never discards local edits automatically. */
  onReloadLatest?: () => void

  locale?: Locale
  /** Force a layout (used by previews). Default "auto" follows viewport. */
  layout?: "auto" | "wide" | "narrow"
}
