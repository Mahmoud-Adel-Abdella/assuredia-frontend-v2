import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Button, Card, ErrorState, cx, useToast } from "../primitives"
import { useLang, langLocale } from "../../lib/i18n"
import {
  apiActivateTestDefinitionVersion,
  apiApproveTestDefinitionVersion,
  apiArchiveTestDefinitionVersion,
  apiArchiveTestDefinition,
  apiDeleteTestDefinition,
  apiCreateTestDefinitionVersion,
  apiEditTestDefinitionDraft,
  apiExecuteTestDefinitionProving,
  apiExecuteTestDefinitionTrial,
  apiGetTestDefinition,
  apiGetTestDefinitionRun,
  apiGetTestDefinitionVersion,
  apiValidateTestDefinitionVersion,
  type TestDefinitionDetails,
  type TestDefinitionValidationReport,
  type TestDefinitionVersion,
} from "../../lib/api"
import {
  IdempotencyRegistry,
  availabilityOf,
  isContentEditable,
  lifecycleAvailability,
  mapTestDefinitionFailure,
  type LifecycleAction,
  type OperationIdentity,
} from "../../lib/testDefinitionLifecycle"
import {
  runViewFromDetails,
  runViewFromExecutionResponse,
  type DefinitionRunView,
} from "../../lib/testDefinitionRuns"
import {
  formatDefinitionSource,
  parseDefinitionSource,
  resolveSaveSchemaVersion,
  validateDefinitionSource,
} from "../../lib/testDefinitionSchema"
import { TestPlanCanvas, type SaveState } from "../test-plan-canvas"
import {
  applyCanvasPatch,
  canvasIssues,
  canvasPlanFromSource,
} from "./testPlanCanvasAdapter"
import { ConfirmDialog } from "./ConfirmDialog"
import { AddToFlowModal } from "./AddToFlowModal"
import { ScheduleDefinitionModal } from "./ScheduleDefinitionModal"
import { TestDefinitionRunPanel } from "./TestDefinitionRunPanel"
import {
  ActiveBadge,
  BackButton,
  FieldError,
  JsonEditor,
  LifecycleBadge,
  MetaRow,
  SectionHeading,
  ValidationFindings,
  formatTimestamp,
} from "./shared"

/** Which lifecycle step is currently on the wire; only one may be. */
type PendingAction = LifecycleAction | "save" | "deleteDraft" | "archiveTest" | null

/** The sensitive steps that require an explicit confirmation. */
type ConfirmTarget = "approve" | "proving" | "archive" | "deleteDraft" | "archiveTest" | "leave"

function parseStoredReport(
  json: string | null,
): TestDefinitionValidationReport | null {
  if (!json) return null
  try {
    const parsed = JSON.parse(json) as TestDefinitionValidationReport
    if (typeof parsed?.valid !== "boolean") return null
    return {
      valid: parsed.valid,
      errors: parsed.errors ?? [],
      warnings: parsed.warnings ?? [],
      schemaVersion: parsed.schemaVersion ?? null,
      validatorVersion: parsed.validatorVersion ?? null,
    }
  } catch {
    return null
  }
}

/** Customer-facing opcode label, e.g. "ui.fill" → "UI_FILL". */
function opcodeLabel(action: unknown): string {
  return typeof action === "string" && action.trim() !== ""
    ? action.trim().toUpperCase().replace(/\./g, "_")
    : "STEP"
}

/**
 * A short, human hint describing a step's target for the structured row. It
 * never surfaces a fill's input value (which may be a literal credential); the
 * full source stays in the JSON editor below, so this exposes nothing new.
 */
function stepDetail(step: unknown): string {
  if (typeof step !== "object" || step === null) return ""
  const s = step as Record<string, unknown>
  if (typeof s.name === "string" && s.name.trim() !== "") return s.name.trim()
  if (typeof s.url === "string" && s.url.trim() !== "") return s.url.trim()
  const loc = s.locator
  if (typeof loc === "object" && loc !== null) {
    const l = loc as Record<string, unknown>
    for (const key of ["name", "value", "role", "testId"]) {
      const v = l[key]
      if (typeof v === "string" && v.trim() !== "") return v.trim()
    }
  }
  if (typeof s.expected === "string" && s.expected.trim() !== "") return s.expected.trim()
  return ""
}

/** The draft's steps/outcomes when it parses to an object; null otherwise. */
function readDraftStructure(
  draft: string,
): { steps: unknown[]; outcomes: unknown[] } | null {
  const parsed = parseDefinitionSource(draft)
  if (!parsed.ok || typeof parsed.value !== "object" || parsed.value === null) {
    return null
  }
  const doc = parsed.value as Record<string, unknown>
  return {
    steps: Array.isArray(doc.steps) ? doc.steps : [],
    outcomes: Array.isArray(doc.expectedOutcomes) ? doc.expectedOutcomes : [],
  }
}

export function TestDefinitionDetail({
  clientId,
  clientName,
  definitionId,
  isAdmin,
  onBack,
  onUnauthorized,
  onChanged,
}: {
  clientId: number
  clientName: string
  definitionId: number
  isAdmin: boolean
  onBack: () => void
  onUnauthorized: () => void
  onChanged?: () => void
}) {
  const { t } = useLang()
  const toast = useToast()
  const locale = langLocale()

  const [definition, setDefinition] = useState<TestDefinitionDetails | null>(
    null,
  )
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [selectedVersionId, setSelectedVersionId] = useState<number | null>(
    null,
  )
  const [version, setVersion] = useState<TestDefinitionVersion | null>(null)
  const [versionLoading, setVersionLoading] = useState(false)
  const [versionError, setVersionError] = useState<string | null>(null)

  const [draft, setDraft] = useState("")
  const [draftError, setDraftError] = useState<string | null>(null)
  const [canvasSelectedStepId, setCanvasSelectedStepId] = useState<string | null>(null)
  const [canvasSaveState, setCanvasSaveState] = useState<SaveState>("idle")
  const [canvasSaveError, setCanvasSaveError] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingAction>(null)
  const [confirm, setConfirm] = useState<ConfirmTarget | null>(null)
  /* Which structured item (an Action step or an Expected result) a delete
     confirmation is currently open for; null when no confirmation is showing. */
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: "step" | "outcome"; index: number } | null
  >(null)
  /* Scheduling is not a lifecycle step: it opens its own dialog and changes
     nothing about the version on screen. */
  const [scheduleOpen, setScheduleOpen] = useState(false)
  /* Add-to-Flow is likewise independent of the version: it binds/creates a flow
     for the definition aggregate. */
  const [addToFlowOpen, setAddToFlowOpen] = useState(false)

  const [engineReport, setEngineReport] =
    useState<TestDefinitionValidationReport | null>(null)
  const [run, setRun] = useState<DefinitionRunView | null>(null)
  const [runRefreshing, setRunRefreshing] = useState(false)

  /* One registry per mounted detail view: keys live only as long as the view. */
  const idempotencyRef = useRef(new IdempotencyRegistry())
  const definitionRequestRef = useRef(0)
  const versionRequestRef = useRef(0)
  const sourceEditorRef = useRef<HTMLDivElement>(null)

  const dirty = version !== null && draft !== version.sourceJson

  /* The parsed Action/Expected-result lists backing the structured editor; null
     while the draft is not a JSON object (the JSON editor handles that case). */
  const structure = useMemo(() => readDraftStructure(draft), [draft])
  const canvasPlan = useMemo(
    () => canvasPlanFromSource(draft, definition?.name ?? "Test definition", version ? `v${version.versionNumber}` : undefined),
    [definition?.name, draft, version],
  )
  const localCanvasValidation = useMemo(() => validateDefinitionSource(draft), [draft])
  const canvasValidationIssues = useMemo(
    () => canvasIssues([...(localCanvasValidation.errors ?? []), ...(engineReport?.errors ?? [])]),
    [engineReport?.errors, localCanvasValidation.errors],
  )

  useEffect(() => {
    if (!canvasPlan?.plan.steps.length) {
      setCanvasSelectedStepId(null)
      return
    }
    if (!canvasPlan.plan.steps.some((step) => step.id === canvasSelectedStepId)) {
      setCanvasSelectedStepId(canvasPlan.plan.steps[0].id)
    }
  }, [canvasPlan, canvasSelectedStepId])

  /* ---- Loading ------------------------------------------------------ */

  const loadDefinition = useCallback(
    async (opts: { keepVersion?: boolean } = {}) => {
      const rid = ++definitionRequestRef.current
      if (!opts.keepVersion) setLoadError(null)
      try {
        const details = await apiGetTestDefinition(clientId, definitionId)
        if (rid !== definitionRequestRef.current) return
        setDefinition(details)
        setSelectedVersionId((current) => {
          if (
            opts.keepVersion &&
            current != null &&
            details.versions.some((v) => v.id === current)
          ) {
            return current
          }
          // versions[] arrives newest-first from the engine.
          return details.versions[0]?.id ?? null
        })
      } catch (err) {
        if (rid !== definitionRequestRef.current) return
        const failure = mapTestDefinitionFailure(err)
        if (failure.kind === "unauthenticated") {
          onUnauthorized()
          return
        }
        setLoadError(failure.message)
      }
    },
    [clientId, definitionId, onUnauthorized],
  )

  useEffect(() => {
    void loadDefinition()
    return () => {
      definitionRequestRef.current++
    }
  }, [loadDefinition, reloadKey])

  /* The source document and the stored validation report live on the version
     route; `versions[]` in the aggregate deliberately omits both. */
  useEffect(() => {
    if (selectedVersionId == null) {
      setVersion(null)
      setDraft("")
      setEngineReport(null)
      setVersionLoading(false)
      return
    }
    const rid = ++versionRequestRef.current
    setVersionError(null)
    setVersionLoading(true)
    apiGetTestDefinitionVersion(clientId, definitionId, selectedVersionId)
      .then((loaded) => {
        if (rid !== versionRequestRef.current) return
        setVersion(loaded)
        setDraft(loaded.sourceJson)
        setDraftError(null)
        setCanvasSaveState("idle")
        setCanvasSaveError(null)
        setEngineReport(parseStoredReport(loaded.validationReportJson))
        setVersionLoading(false)
      })
      .catch((err) => {
        if (rid !== versionRequestRef.current) return
        setVersionLoading(false)
        const failure = mapTestDefinitionFailure(err)
        if (failure.kind === "unauthenticated") {
          onUnauthorized()
          return
        }
        setVersionError(failure.message)
      })
    return () => {
      versionRequestRef.current++
    }
  }, [clientId, definitionId, selectedVersionId, onUnauthorized])

  /* Lifecycle actions describe the ACTIVE version: until it is on screen they
     stay disabled (with a visible reason) instead of briefly offering DRAFT
     actions that their handlers would have to ignore. */
  const versionLoaded = version !== null
  const lifecycleGate =
    versionLoading || !versionLoaded
      ? { disabled: true, reason: t("testdef.reason.loading") as string }
      : { disabled: false, reason: null as string | null }

  /* A dirty draft is protected against a full page unload as well as in-app
     navigation; this is the only guard the dashboard has, so it is explicit. */
  useEffect(() => {
    if (!dirty) return
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [dirty])

  const availability = useMemo(
    () =>
      lifecycleAvailability({
        status: version?.status ?? "DRAFT",
        definitionArchived: definition?.isArchived ?? false,
        flowId: definition?.flowId ?? null,
        isAdmin,
        active: definition?.activatedAt != null,
      }),
    [version?.status, definition?.isArchived, definition?.flowId, definition?.activatedAt, isAdmin],
  )

  const editable =
    version !== null &&
    isContentEditable(version.status, definition?.isArchived ?? false)
  const approveAvailability = availabilityOf(availability, "approve")
  const canvasLifecycle = {
    label: version ? t(`testdef.status.${version.status.toLowerCase()}`) : t("testdef.reason.loading"),
    tone: version?.status === "READY" ? "success" as const : version?.status === "VALIDATED" ? "info" as const : version?.status === "ARCHIVED" ? "neutral" as const : "warning" as const,
    editable,
    canConfirm: approveAvailability.enabled,
    confirmLabel: t("testdef.action.approve"),
    confirmUnavailableReason: approveAvailability.reason ?? t("testdef.reason.loading"),
  }
  const canvasLoadState = versionLoading
    ? "loading" as const
    : !canvasPlan
      ? "unavailable" as const
      : canvasPlan.plan.steps.length === 0
        ? "empty" as const
        : "ready" as const
  const canvasValidationState = pending === "validate"
    ? "validating" as const
    : engineReport
      ? engineReport.valid ? "valid" as const : "invalid" as const
      : localCanvasValidation.valid ? "idle" as const : "invalid" as const

  /* ---- Shared failure handling -------------------------------------- */

  /**
   * Applies one failed lifecycle call. A stale-state conflict reloads from the
   * server rather than guessing; the caller never advances the UI on its own.
   */
  const handleFailure = useCallback(
    (err: unknown, title: string): void => {
      const failure = mapTestDefinitionFailure(err)
      if (failure.kind === "unauthenticated") {
        onUnauthorized()
        return
      }
      toast({ title, description: failure.message, variant: "error" })
      if (failure.requiresReload) {
        toast({ title: t("testdef.reloadNeeded"), variant: "info" })
        void loadDefinition({ keepVersion: true })
        setReloadKey((k) => k + 1)
      }
    },
    [loadDefinition, onUnauthorized, t, toast],
  )

  /** Re-reads the aggregate and the selected version after any transition. */
  const refreshFromServer = useCallback(async () => {
    await loadDefinition({ keepVersion: true })
    if (selectedVersionId != null) {
      try {
        const reloaded = await apiGetTestDefinitionVersion(
          clientId,
          definitionId,
          selectedVersionId,
        )
        setVersion(reloaded)
        setDraft(reloaded.sourceJson)
        const stored = parseStoredReport(reloaded.validationReportJson)
        // A draft edit clears the stored report; keep a report the engine just
        // returned rather than blanking the panel behind the user.
        if (stored) setEngineReport(stored)
      } catch {
        // The aggregate reload already reported anything fatal; a version that
        // vanished is covered by the version-level error state.
      }
    }
    onChanged?.()
  }, [clientId, definitionId, loadDefinition, onChanged, selectedVersionId])

  /* ---- Draft editing ------------------------------------------------- */

  async function handleSave() {
    if (pending) return
    if (!version) {
      // Unreachable through the UI (the bar is disabled while loading); kept as a
      // deterministic refusal so a programmatic click can never be silently ignored.
      toast({
        title: t("testdef.action.unavailable"),
        description: t("testdef.reason.loading"),
        variant: "warning",
      })
      return
    }
    const local = validateDefinitionSource(draft)
    const syntaxFailure = local.errors.find((f) =>
      f.ruleId.startsWith("FE-JSON"),
    )
    if (syntaxFailure) {
      setDraftError(syntaxFailure.message)
      return
    }
    // The edited source owns its schemaVersion: it must be supported, the DTO
    // must match it, and a stored 1.1 draft must never slide back to 1.0.
    const parsed = parseDefinitionSource(draft)
    if (!parsed.ok) {
      setDraftError(parsed.finding.message)
      return
    }
    const resolved = resolveSaveSchemaVersion(
      parsed.value,
      version.schemaVersion,
    )
    if (!resolved.ok) {
      setDraftError(resolved.message)
      return
    }
    setDraftError(null)
    setCanvasSaveState("saving")
    setCanvasSaveError(null)
    setPending("save")
    try {
      await apiEditTestDefinitionDraft(clientId, definitionId, version.id, {
        versionLock: version.versionLock,
        sourceJson: draft,
        schemaVersion: resolved.schemaVersion,
      })
      toast({
        title: t("testdef.detail.savedTitle"),
        description: t("testdef.detail.savedDesc"),
        variant: "success",
      })
      await refreshFromServer()
      setCanvasSaveState("saved")
    } catch (err) {
      const failure = mapTestDefinitionFailure(err)
      if (failure.kind === "unauthenticated") {
        onUnauthorized()
        return
      }
      // A failed save must never reload the draft automatically: the edited
      // source remains available for retry, copy, or an explicit reload.
      setCanvasSaveState("failed")
      setCanvasSaveError(failure.message)
      toast({
        title: t("testdef.detail.saveFailedTitle"),
        description: failure.message,
        variant: "error",
      })
    } finally {
      setPending(null)
    }
  }

  function handleFormat() {
    const formatted = formatDefinitionSource(draft)
    if (formatted === null) {
      setDraftError(t("testdef.detail.jsonInvalid"))
      return
    }
    setDraft(formatted)
    setDraftError(null)
  }

  function handleCanvasChange(stepId: string, patch: Parameters<typeof applyCanvasPatch>[3]) {
    if (!canvasPlan) return
    const next = applyCanvasPatch(draft, canvasPlan.refs, stepId, patch)
    if (next === null) return
    setDraft(next)
    setDraftError(null)
    setCanvasSaveState("idle")
    setCanvasSaveError(null)
  }

  function discardCanvasChanges() {
    if (!version) return
    setDraft(version.sourceJson)
    setDraftError(null)
    setCanvasSaveState("idle")
    setCanvasSaveError(null)
  }

  function openSourceEditor() {
    sourceEditorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    document.getElementById("testdef-source-editor")?.focus()
  }

  /* ---- Structured per-item deletion (DRAFT only) --------------------- */

  /* Deleting an Action or Expected result is an ordinary local edit to the
     draft source: it removes one array entry, re-serializes, and leaves the
     existing dirty/Save machinery to persist it through the same PUT. It never
     mutates a non-DRAFT version, because the controls that call it only render
     while `editable` is true. */
  function handleDeleteItem() {
    if (!deleteTarget) return
    const parsed = parseDefinitionSource(draft)
    if (!parsed.ok || typeof parsed.value !== "object" || parsed.value === null) {
      setDeleteTarget(null)
      return
    }
    const doc = parsed.value as Record<string, unknown>
    const key = deleteTarget.kind === "step" ? "steps" : "expectedOutcomes"
    const current = Array.isArray(doc[key]) ? [...(doc[key] as unknown[])] : []
    if (deleteTarget.index < 0 || deleteTarget.index >= current.length) {
      setDeleteTarget(null)
      return
    }
    current.splice(deleteTarget.index, 1)
    doc[key] = current
    setDraft(`${JSON.stringify(doc, null, 2)}\n`)
    setDraftError(null)
    setDeleteTarget(null)
  }


  /* ---- Lifecycle transitions ---------------------------------------- */

  async function runSimpleAction(
    action: Extract<LifecycleAction, "validate" | "approve" | "archive" | "newVersion">,
  ) {
    if (pending) return
    if (!version) {
      // Unreachable through the UI (the bar is disabled while loading); kept as a
      // deterministic refusal so a programmatic click can never be silently ignored.
      toast({
        title: t("testdef.action.unavailable"),
        description: t("testdef.reason.loading"),
        variant: "warning",
      })
      return
    }
    setPending(action)
    try {
      if (action === "validate") {
        const result = await apiValidateTestDefinitionVersion(
          clientId,
          definitionId,
          version.id,
        )
        setEngineReport(result.validationReport)
        toast({
          title: result.valid
            ? t("testdef.validated.title")
            : t("testdef.validated.invalidTitle"),
          description: result.valid
            ? undefined
            : t("testdef.validated.invalidDesc"),
          variant: result.valid ? "success" : "warning",
        })
      } else if (action === "approve") {
        await apiApproveTestDefinitionVersion(
          clientId,
          definitionId,
          version.id,
        )
        toast({ title: t("testdef.approved.title"), variant: "success" })
      } else if (action === "archive") {
        await apiArchiveTestDefinitionVersion(
          clientId,
          definitionId,
          version.id,
        )
        toast({ title: t("testdef.archived.title"), variant: "success" })
      } else {
        const created = await apiCreateTestDefinitionVersion(
          clientId,
          definitionId,
          version.id,
        )
        toast({
          title: t("testdef.newVersion.title"),
          description: t("testdef.newVersion.desc", {
            version: created.versionNumber,
          }),
          variant: "success",
        })
        setRun(null)
        setSelectedVersionId(created.versionId)
      }
      await refreshFromServer()
    } catch (err) {
      handleFailure(err, t("testdef.actionFailed"))
    } finally {
      setPending(null)
      setConfirm(null)
    }
  }

  /**
   * Operational activation (Draft-Activation phase): moves the reviewed test out of
   * Drafts & Reviews into Active Tests against the version on screen.
   *
   * Not admin-only, no Flow and no proving required. The engine is authoritative and idempotent:
   * a repeat returns `alreadyActive` and never creates a duplicate. On success we re-read from the
   * server so the ACTIVE marker and the Active/Drafts lists reflect the new state.
   */
  async function handleActivate() {
    if (pending) return
    if (!version) {
      toast({
        title: t("testdef.action.unavailable"),
        description: t("testdef.reason.loading"),
        variant: "warning",
      })
      return
    }
    setPending("activate")
    try {
      const result = await apiActivateTestDefinitionVersion(
        clientId,
        definitionId,
        version.id,
      )
      toast({
        title: result.alreadyActive
          ? t("testdef.activated.alreadyTitle")
          : t("testdef.activated.title"),
        description: result.alreadyActive ? undefined : t("testdef.activated.desc"),
        variant: "success",
      })
      await refreshFromServer()
    } catch (err) {
      handleFailure(err, t("testdef.activated.failedTitle"))
    } finally {
      setPending(null)
    }
  }

  /**
   * Permanently deletes a Draft (a test never activated and not archived). The backend
   * enforces the lifecycle guard; an Active/Archived test is refused with a 409 that
   * surfaces here as a toast, leaving the item intact. On success we leave the detail
   * view and refresh the list.
   */
  async function handleDeleteDraft() {
    if (pending) return
    setPending("deleteDraft")
    try {
      await apiDeleteTestDefinition(clientId, definitionId)
      toast({
        title: t("testdef.deleted.title"),
        description: t("testdef.deleted.desc"),
        variant: "success",
      })
      setConfirm(null)
      onChanged?.()
      onBack()
    } catch (err) {
      handleFailure(err, t("testdef.deleted.failedTitle"))
    } finally {
      setPending(null)
    }
  }

  /**
   * Archives an ACTIVE test (aggregate-level): removes it from Active Tests while
   * preserving versions, run history and evidence. The backend rejects a Draft or an
   * already-archived test (409). On success we leave the detail view and refresh.
   */
  async function handleArchiveTest() {
    if (pending) return
    setPending("archiveTest")
    try {
      await apiArchiveTestDefinition(clientId, definitionId)
      toast({
        title: t("testdef.archivedTest.title"),
        description: t("testdef.archivedTest.desc"),
        variant: "success",
      })
      setConfirm(null)
      onChanged?.()
      onBack()
    } catch (err) {
      handleFailure(err, t("testdef.archivedTest.failedTitle"))
    } finally {
      setPending(null)
    }
  }

  /* ---- Trial / Proving (idempotent executions) ---------------------- */

  /**
   * Trial and Proving are the two idempotent operations.
   *
   * One gesture owns one key for its whole life: the registry refuses a second
   * dispatch while the first is in flight, keeps the key when the outcome is
   * unknown so a retry replays rather than re-runs, and drops it only once the
   * engine has answered definitively.
   */
  async function runExecution(purpose: "TRIAL" | "PROVING") {
    if (pending) return
    if (!version) {
      // Unreachable through the UI (the bar is disabled while loading); kept as a
      // deterministic refusal so a programmatic click can never be silently ignored.
      toast({
        title: t("testdef.action.unavailable"),
        description: t("testdef.reason.loading"),
        variant: "warning",
      })
      return
    }
    const identity: OperationIdentity = { purpose, versionId: version.id }
    const key = idempotencyRef.current.acquire(identity)
    if (key === null) return

    setPending(purpose === "TRIAL" ? "trial" : "proving")
    setRun(null)
    try {
      const response =
        purpose === "TRIAL"
          ? await apiExecuteTestDefinitionTrial(
              clientId,
              definitionId,
              version.id,
              key,
            )
          : await apiExecuteTestDefinitionProving(
              clientId,
              definitionId,
              version.id,
              key,
            )

      idempotencyRef.current.settle(identity)
      setRun(runViewFromExecutionResponse(response))
      await refreshFromServer()
    } catch (err) {
      const failure = mapTestDefinitionFailure(err)
      if (failure.retrySameKey) {
        // The engine may or may not have applied it; the key is kept so the next
        // attempt is a replay of the same operation.
        idempotencyRef.current.holdForRetry(identity)
      } else {
        idempotencyRef.current.settle(identity)
      }
      handleFailure(err, t("testdef.actionFailed"))
    } finally {
      setPending(null)
      setConfirm(null)
    }
  }

  /** Re-reads the stored run so evidence metadata appears after an execution. */
  async function refreshRun() {
    if (!run || runRefreshing) return
    setRunRefreshing(true)
    try {
      const details = await apiGetTestDefinitionRun(
        clientId,
        definitionId,
        run.runId,
      )
      setRun(runViewFromDetails(details))
    } catch (err) {
      handleFailure(err, t("testdef.run.loadFailed"))
    } finally {
      setRunRefreshing(false)
    }
  }

  function requestBack() {
    if (dirty) {
      setConfirm("leave")
      return
    }
    onBack()
  }

  /* ---- Render -------------------------------------------------------- */

  if (loadError && definition === null) {
    return (
      <div className="space-y-4">
        <BackButton label={t("testdef.back")} onClick={onBack} />
        <ErrorState
          title={t("testdef.detail.loadFailed")}
          description={loadError}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      </div>
    )
  }

  if (!definition) {
    return (
      <div className="space-y-4">
        <BackButton label={t("testdef.back")} onClick={onBack} />
        <Card className="flex items-center justify-center px-6 py-16">
          <p role="status" className="text-[13px] text-slate-400">
            {t("common.loading")}
          </p>
        </Card>
      </div>
    )
  }

  const versionLabel = version
    ? t("testdef.versionNumber", { number: version.versionNumber })
    : "—"
  const busy = pending !== null

  function actionButton(
    action: LifecycleAction,
    label: string,
    busyLabel: string,
    variant: "primary" | "secondary" | "outline" | "danger",
    onPress: () => void,
  ) {
    const info = availabilityOf(availability, action)
    if (!info.visible) return null
    const isPending = pending === action
    // While the active version is loading the buttons stay in place (no layout
    // shift) but disabled with a visible reason — handlers can never silently
    // ignore a click, because none reaches them.
    const gated = lifecycleGate.disabled
    const reason = gated ? lifecycleGate.reason : info.reason
    return (
      <Button
        key={action}
        variant={variant}
        size="sm"
        data-action={action}
        disabled={!info.enabled || gated || (busy && !isPending)}
        loading={isPending}
        title={reason ?? undefined}
        aria-describedby={reason ? `testdef-reason-${action}` : undefined}
        onClick={onPress}
      >
        {isPending ? busyLabel : label}
      </Button>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <BackButton label={t("testdef.back")} onClick={requestBack} />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-navy">
              {definition.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {version && <LifecycleBadge status={version.status} />}
              {definition.activatedAt != null && <ActiveBadge />}
              <span className="text-[12px] text-slate-400">{versionLabel}</span>
              {dirty && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                  {t("testdef.detail.unsavedBadge")}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {definition.isArchived && (
        <div
          role="status"
          className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-[13px] text-slate-600"
        >
          {t("testdef.detail.archivedReadOnly")}
        </div>
      )}

      {/* Lifecycle actions. READY has no control by design: the engine reaches it
          only through a passing proving run. */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          {actionButton(
            "activate",
            t("testdef.action.activate"),
            t("testdef.action.activating"),
            "primary",
            () => void handleActivate(),
          )}
          {actionButton(
            "validate",
            t("testdef.action.validate"),
            t("testdef.action.validating"),
            "secondary",
            () => void runSimpleAction("validate"),
          )}
          {actionButton(
            "trial",
            t("testdef.action.trial"),
            t("testdef.action.trialRunning"),
            "secondary",
            () => void runExecution("TRIAL"),
          )}
          {actionButton(
            "approve",
            t("testdef.action.approve"),
            t("testdef.action.approving"),
            "primary",
            () => setConfirm("approve"),
          )}
          {actionButton(
            "proving",
            t("testdef.action.proving"),
            t("testdef.action.provingRunning"),
            "primary",
            () => setConfirm("proving"),
          )}
          {actionButton(
            "archive",
            t("testdef.action.archive"),
            t("testdef.action.archiving"),
            "danger",
            () => setConfirm("archive"),
          )}
          {actionButton(
            "newVersion",
            t("testdef.action.newVersion"),
            t("testdef.action.newVersionWorking"),
            "outline",
            () => void runSimpleAction("newVersion"),
          )}
          {actionButton(
            "schedule",
            t("testdef.action.schedule"),
            t("testdef.action.schedule"),
            "outline",
            () => setScheduleOpen(true),
          )}
          {/* Add to Flow is a definition-level association, not a version lifecycle
              step: offered whenever the definition is not archived. */}
          {!definition.isArchived && (
            <Button
              variant="outline"
              size="sm"
              data-action="addToFlow"
              disabled={busy}
              onClick={() => setAddToFlowOpen(true)}
            >
              {t("testdef.action.addToFlow")}
            </Button>
          )}
          {/* Delete Draft: only a test that has never been activated and is not
              archived can be permanently deleted. Active tests are archived instead
              (the backend also enforces this). */}
          {!definition.isArchived && definition.activatedAt == null && (
            <Button
              variant="danger"
              size="sm"
              data-action="deleteDraft"
              disabled={busy}
              loading={pending === "deleteDraft"}
              onClick={() => setConfirm("deleteDraft")}
            >
              {t("testdef.action.deleteDraft")}
            </Button>
          )}
          {/* Archive test: an ACTIVE test is removed from Active Tests (not deleted);
              versions, run history and evidence are preserved. */}
          {!definition.isArchived && definition.activatedAt != null && (
            <Button
              variant="danger"
              size="sm"
              data-action="archiveTest"
              disabled={busy}
              loading={pending === "archiveTest"}
              onClick={() => setConfirm("archiveTest")}
            >
              {t("testdef.action.archiveTest")}
            </Button>
          )}
        </div>
        {availability
          .filter(
            (info) =>
              info.visible &&
              ((!info.enabled && info.reason) || lifecycleGate.disabled),
          )
          .map((info) => (
            <p
              key={info.action}
              id={`testdef-reason-${info.action}`}
              className="mt-2 text-[11px] text-slate-400"
            >
              {t(`testdef.action.${info.action}`)}:{" "}
              {(lifecycleGate.disabled ? lifecycleGate.reason : info.reason) ??
                info.reason}
            </p>
          ))}
        <p className="mt-2 text-[11px] text-slate-400">
          {t("testdef.readyHint")}
        </p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Metadata */}
        <Card className="p-5">
          <SectionHeading>{t("testdef.detail.metadata")}</SectionHeading>
          <div className="divide-y divide-slate-200">
            <MetaRow label={t("testdef.th.client")}>
              {clientName || `#${definition.clientId}`}
            </MetaRow>
            <MetaRow label={t("testdef.th.flow")}>
              <span className="font-mono text-[12px]" dir="ltr">
                {definition.flowId == null
                  ? t("testdef.noFlow")
                  : t("testdef.flowNumber", { id: definition.flowId })}
              </span>
            </MetaRow>
            <MetaRow label={t("testdef.detail.activation")}>
              {definition.activatedAt == null ? (
                <span className="text-slate-400">{t("testdef.detail.notActivated")}</span>
              ) : (
                <span className="inline-flex items-center gap-2">
                  <ActiveBadge />
                  <span className="text-[12px] text-slate-500">
                    {formatTimestamp(definition.activatedAt, locale)}
                  </span>
                </span>
              )}
            </MetaRow>
            <MetaRow label={t("testdef.th.implementation")}>
              {t("testdef.implementation.testDefinition")}
            </MetaRow>
            <MetaRow label={t("testdef.detail.created")}>
              {formatTimestamp(definition.createdAt, locale)}
            </MetaRow>
            <MetaRow label={t("testdef.th.updated")}>
              {formatTimestamp(definition.updatedAt, locale)}
            </MetaRow>
            <MetaRow label={t("testdef.detail.provingRun")}>
              {version?.provingRunId == null ? (
                t("testdef.detail.provingRunNone")
              ) : (
                <span className="font-mono text-[12px]" dir="ltr">
                  #{version.provingRunId}
                </span>
              )}
            </MetaRow>
          </div>
          {definition.description && (
            <p className="mt-3 border-t border-slate-200 pt-3 text-[13px] text-slate-600">
              {definition.description}
            </p>
          )}
        </Card>

        {/* Version history */}
        <Card className="p-5 lg:col-span-2">
          <SectionHeading>{t("testdef.detail.versions")}</SectionHeading>
          {definition.versions.length === 0 ? (
            <p className="text-[13px] text-slate-500">
              {t("testdef.noVersions")}
            </p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {definition.versions.map((entry) => {
                const active = entry.id === selectedVersionId
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      aria-current={active ? "true" : undefined}
                      onClick={() => {
                        if (dirty && !active) {
                          setConfirm("leave")
                          return
                        }
                        setRun(null)
                        setSelectedVersionId(entry.id)
                      }}
                      className={cx(
                        "flex w-full flex-wrap items-center justify-between gap-3 px-2 py-2.5 text-start transition-colors",
                        active ? "bg-brand-50" : "hover:bg-slate-50",
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className="font-mono text-[12px] text-slate-500"
                          dir="ltr"
                        >
                          {t("testdef.versionNumber", {
                            number: entry.versionNumber,
                          })}
                        </span>
                        <LifecycleBadge status={entry.status} />
                      </span>
                      <span className="flex items-center gap-4 text-[11px] text-slate-400">
                        <span>
                          {t("testdef.detail.versionLock")} {entry.versionLock}
                        </span>
                        <span>
                          {formatTimestamp(
                            entry.updatedAt ?? entry.createdAt,
                            locale,
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Source */}
      {versionError ? (
        <ErrorState
          title={t("testdef.detail.versionLoadFailed")}
          description={versionError}
        />
      ) : version === null ? (
        <Card className="flex items-center justify-center px-6 py-12">
          <p role="status" className="text-[13px] text-slate-400">
            {t("common.loading")}
          </p>
        </Card>
      ) : (
        <>
          <TestPlanCanvas
            loadState={canvasLoadState}
            plan={canvasPlan?.plan ?? null}
            lifecycle={canvasLifecycle}
            selectedStepId={canvasSelectedStepId}
            onSelectStep={setCanvasSelectedStepId}
            hasUnsavedChanges={dirty}
            saveState={canvasSaveState}
            saveErrorMessage={canvasSaveError ?? undefined}
            validationState={canvasValidationState}
            issues={canvasValidationIssues}
            onChangeStep={handleCanvasChange}
            onValidate={() => void runSimpleAction("validate")}
            onSaveDraft={() => void handleSave()}
            onDiscardChanges={discardCanvasChanges}
            onConfirmPlan={() => setConfirm("approve")}
            onRetryLoad={() => setReloadKey((key) => key + 1)}
            onReloadLatest={() => {
              setCanvasSaveState("idle")
              setCanvasSaveError(null)
              void refreshFromServer()
            }}
            onOpenJson={openSourceEditor}
            onDismissSaveFeedback={() => {
              setCanvasSaveState("idle")
              setCanvasSaveError(null)
            }}
            locale={locale === "ar" ? "ar" : "en"}
          />
          {editable && structure && (
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                <SectionHeading>
                  {t("testdef.detail.actionsHeading")}
                </SectionHeading>
              </div>
              <p className="mb-3 text-[11px] text-slate-400">
                {t("testdef.detail.structuredHint")}
              </p>
              {structure.steps.length === 0 ? (
                <p className="text-[13px] text-slate-400">
                  {t("testdef.detail.noActions")}
                </p>
              ) : (
                <ol className="space-y-1.5">
                  {structure.steps.map((step, index) => (
                    <li
                      key={`step-${index}`}
                      data-testid={`action-row-${index}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-surface px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 text-[12px] font-semibold tabular-nums text-slate-400">
                          {index + 1}
                        </span>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                          {opcodeLabel((step as Record<string, unknown>)?.action)}
                        </span>
                        <span className="truncate text-[13px] text-slate-600">
                          {stepDetail(step)}
                        </span>
                      </div>
                      <Button
                        variant="danger"
                        size="sm"
                        data-testid={`delete-action-${index}`}
                        aria-label={t("testdef.detail.deleteActionAria", {
                          n: index + 1,
                        })}
                        onClick={() =>
                          setDeleteTarget({ kind: "step", index })
                        }
                      >
                        {t("testdef.detail.deleteItem")}
                      </Button>
                    </li>
                  ))}
                </ol>
              )}

              <div className="mt-5 pb-1">
                <SectionHeading>
                  {t("testdef.detail.expectedResultsHeading")}
                </SectionHeading>
              </div>
              {structure.outcomes.length === 0 ? (
                <p className="text-[13px] text-slate-400">
                  {t("testdef.detail.noExpectedResults")}
                </p>
              ) : (
                <ol className="space-y-1.5">
                  {structure.outcomes.map((outcome, index) => (
                    <li
                      key={`outcome-${index}`}
                      data-testid={`outcome-row-${index}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-surface px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 text-[12px] font-semibold tabular-nums text-slate-400">
                          {index + 1}
                        </span>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                          {opcodeLabel(
                            (outcome as Record<string, unknown>)?.action,
                          )}
                        </span>
                        <span className="truncate text-[13px] text-slate-600">
                          {stepDetail(outcome)}
                        </span>
                      </div>
                      <Button
                        variant="danger"
                        size="sm"
                        data-testid={`delete-outcome-${index}`}
                        aria-label={t("testdef.detail.deleteOutcomeAria", {
                          n: index + 1,
                        })}
                        onClick={() =>
                          setDeleteTarget({ kind: "outcome", index })
                        }
                      >
                        {t("testdef.detail.deleteItem")}
                      </Button>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          )}

          <div ref={sourceEditorRef}>
          <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionHeading>{t("testdef.detail.source")}</SectionHeading>
            {editable && (
              <div className="flex items-center gap-2 pb-3">
                <Button variant="ghost" size="sm" onClick={handleFormat}>
                  {t("testdef.create.format")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!dirty || busy}
                  onClick={() => {
                    setDraft(version.sourceJson)
                    setDraftError(null)
                  }}
                >
                  {t("testdef.detail.revert")}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!dirty || (busy && pending !== "save")}
                  loading={pending === "save"}
                  onClick={() => void handleSave()}
                >
                  {pending === "save"
                    ? t("testdef.detail.saving")
                    : t("testdef.detail.save")}
                </Button>
              </div>
            )}
          </div>
          <label htmlFor="testdef-source-editor" className="sr-only">
            {t("testdef.detail.source")}
          </label>
          <JsonEditor
            id="testdef-source-editor"
            rows={18}
            value={draft}
            readOnly={!editable}
            disabled={!editable}
            error={Boolean(draftError)}
            aria-describedby={
              draftError
                ? "testdef-draft-error"
                : editable
                  ? undefined
                  : "testdef-readonly-hint"
            }
            onChange={(e) => {
              setDraft(e.target.value)
              setDraftError(null)
            }}
          />
          {draftError ? (
            <div className="mt-1.5">
              <FieldError id="testdef-draft-error">{draftError}</FieldError>
            </div>
          ) : (
            !editable && (
              <p
                id="testdef-readonly-hint"
                className="mt-1.5 text-[11px] text-slate-400"
              >
                {definition.isArchived
                  ? t("testdef.detail.archivedReadOnly")
                  : t("testdef.detail.readOnly")}
              </p>
            )
          )}
        </Card>
        </div>
        </>
      )}

      {/* Validation: the local pre-check while editing, and the engine's report. */}
      {editable &&
        dirty &&
        (() => {
          const local = validateDefinitionSource(draft)
          return (
            <ValidationFindings
              title={t("testdef.validation.localTitle")}
              hint={t("testdef.validation.localHint")}
              valid={local.valid}
              errors={local.errors}
              warnings={local.warnings}
            />
          )
        })()}

      <ValidationFindings
        title={t("testdef.validation.engineTitle")}
        valid={engineReport?.valid ?? false}
        errors={engineReport?.errors ?? []}
        warnings={engineReport?.warnings ?? []}
        emptyLabel={
          engineReport
            ? t("testdef.validation.passed")
            : t("testdef.validation.notRunYet")
        }
      />

      <TestDefinitionRunPanel
        clientId={clientId}
        definitionId={definitionId}
        run={run}
        running={pending === "trial" || pending === "proving"}
        onRefresh={run ? () => void refreshRun() : undefined}
        refreshing={runRefreshing}
      />

      {/* Confirmations for the sensitive steps and for discarding a dirty draft. */}
      <ConfirmDialog
        open={confirm === "approve"}
        title={t("testdef.confirm.approveTitle")}
        description={t("testdef.confirm.approveDesc", {
          name: definition.name,
          version: version?.versionNumber ?? "",
        })}
        confirmLabel={t("testdef.action.approve")}
        busyLabel={t("testdef.action.approving")}
        busy={pending === "approve"}
        onConfirm={() => void runSimpleAction("approve")}
        onCancel={() => setConfirm(null)}
      />

      <ConfirmDialog
        open={confirm === "proving"}
        title={t("testdef.confirm.provingTitle")}
        description={t("testdef.confirm.provingDesc", {
          name: definition.name,
          version: version?.versionNumber ?? "",
        })}
        confirmLabel={t("testdef.action.proving")}
        busyLabel={t("testdef.action.provingRunning")}
        busy={pending === "proving"}
        onConfirm={() => void runExecution("PROVING")}
        onCancel={() => setConfirm(null)}
      />

      <ConfirmDialog
        open={confirm === "archive"}
        tone="danger"
        title={t("testdef.confirm.archiveTitle")}
        description={t("testdef.confirm.archiveDesc", {
          name: definition.name,
        })}
        confirmLabel={t("testdef.action.archive")}
        busyLabel={t("testdef.action.archiving")}
        busy={pending === "archive"}
        onConfirm={() => void runSimpleAction("archive")}
        onCancel={() => setConfirm(null)}
      />

      <ConfirmDialog
        open={confirm === "deleteDraft"}
        tone="danger"
        title={t("testdef.confirm.deleteDraftTitle")}
        description={t("testdef.confirm.deleteDraftDesc", {
          name: definition.name,
        })}
        confirmLabel={t("testdef.action.deleteDraft")}
        busyLabel={t("testdef.action.deletingDraft")}
        busy={pending === "deleteDraft"}
        onConfirm={() => void handleDeleteDraft()}
        onCancel={() => setConfirm(null)}
      />

      <ConfirmDialog
        open={confirm === "archiveTest"}
        tone="danger"
        title={t("testdef.confirm.archiveTestTitle")}
        description={t("testdef.confirm.archiveTestDesc", {
          name: definition.name,
        })}
        confirmLabel={t("testdef.action.archiveTest")}
        busyLabel={t("testdef.action.archivingTest")}
        busy={pending === "archiveTest"}
        onConfirm={() => void handleArchiveTest()}
        onCancel={() => setConfirm(null)}
      />

      <ConfirmDialog
        open={confirm === "leave"}
        tone="danger"
        title={t("testdef.detail.unsavedTitle")}
        description={t("testdef.detail.unsavedDesc")}
        confirmLabel={t("testdef.detail.unsavedConfirm")}
        cancelLabel={t("testdef.detail.unsavedStay")}
        onConfirm={() => {
          setConfirm(null)
          if (version) setDraft(version.sourceJson)
          onBack()
        }}
        onCancel={() => setConfirm(null)}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        tone="danger"
        title={t(
          deleteTarget?.kind === "outcome"
            ? "testdef.confirm.deleteOutcomeTitle"
            : "testdef.confirm.deleteActionTitle",
        )}
        description={t(
          deleteTarget?.kind === "outcome"
            ? "testdef.confirm.deleteOutcomeDesc"
            : "testdef.confirm.deleteActionDesc",
        )}
        confirmLabel={t("testdef.detail.deleteItem")}
        onConfirm={handleDeleteItem}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Scheduling is independent of the version on screen: the engine resolves
          the version when the trigger fires, so opening this does not touch the
          draft and does not need the unsaved-changes guard. */}
      <ScheduleDefinitionModal
        open={scheduleOpen}
        clientId={clientId}
        definitionId={definitionId}
        definitionName={definition.name}
        onClose={() => setScheduleOpen(false)}
      />

      {/* Add to Flow binds the definition to an existing flow or creates a new one and binds it,
          reusing the existing flow endpoints. It changes the aggregate's flowId, so on success the
          detail view reloads to show the new membership. */}
      <AddToFlowModal
        open={addToFlowOpen}
        clientId={clientId}
        definitionId={definitionId}
        definitionName={definition.name}
        definitionDescription={definition.description}
        currentFlowId={definition.flowId}
        onClose={() => setAddToFlowOpen(false)}
        onUnauthorized={onUnauthorized}
        onAdded={() => {
          setAddToFlowOpen(false)
          void refreshFromServer()
        }}
      />
    </div>
  )
}

export default TestDefinitionDetail
