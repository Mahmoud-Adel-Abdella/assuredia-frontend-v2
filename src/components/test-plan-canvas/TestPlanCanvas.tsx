import React, { useEffect, useMemo, useState } from "react"
import { Alert, Button, Card, EmptyState, ErrorState, Modal, Skeleton, Spinner, cx } from "../primitives"
import { Chip, Icon } from "./shared"
import { STRINGS } from "./strings"
import { StepInspector } from "./StepInspector"
import { StepList } from "./StepList"
import type { TestPlanCanvasProps } from "./types"

function useIsWide(layout: TestPlanCanvasProps["layout"]) {
  const query = "(min-width: 1024px)"
  const [wide, setWide] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches,
  )
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return
    const mq = window.matchMedia(query)
    const on = () => setWide(mq.matches)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  if (layout === "wide") return true
  if (layout === "narrow") return false
  return wide
}

function LoadingView({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex gap-3">
            <Skeleton className="size-7" rounded="full" />
            <Skeleton className="h-[72px] flex-1" rounded="lg" />
          </div>
        ))}
      </div>
      <Skeleton className="hidden h-[360px] lg:block" rounded="lg" />
    </div>
  )
}

export default function TestPlanCanvas(props: TestPlanCanvasProps) {
  const {
    loadState, plan, lifecycle, selectedStepId, onSelectStep, hasUnsavedChanges, saveState, saveErrorMessage,
    validationState, issues, onChangeStep, onValidate, onSaveDraft, onDiscardChanges, onConfirmPlan,
    onRetryLoad, onBack, onOpenJson, onResolveBinding, onDismissSaveFeedback, onReloadLatest, locale = "en", layout = "auto",
  } = props
  const t = STRINGS[locale]
  const dir = locale === "ar" ? "rtl" : "ltr"
  const wide = useIsWide(layout)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const steps = plan?.steps ?? []
  const selected = steps.find((s) => s.id === selectedStepId) ?? null
  const saving = saveState === "saving"
  const editable = lifecycle.editable
  const attentionSteps = useMemo(
    () => steps.filter((s) => Boolean(s.needsElement ?? s.action !== "navigate") && s.binding && s.binding.status !== "resolved"),
    [steps],
  )
  const invalid = validationState === "invalid" && issues.length > 0

  const confirmBlock =
    !lifecycle.canConfirm ? lifecycle.confirmUnavailableReason
      : hasUnsavedChanges ? t.confirmBlockedUnsaved
        : invalid ? t.confirmBlockedInvalid
          : undefined

  function select(id: string) {
    onSelectStep(id)
    if (!wide) setDrawerOpen(true)
  }

  const inspector = (onClose?: () => void) => (
    <StepInspector
      step={selected}
      editable={editable}
      busy={saving}
      issues={issues.filter((i) => i.stepId === selected?.id)}
      t={t}
      onChange={onChangeStep}
      onResolveBinding={onResolveBinding}
      onOpenJson={onOpenJson}
      onClose={onClose}
    />
  )

  return (
    <div dir={dir} lang={locale} className="relative space-y-4 text-foreground">
      {/* ── Header ─────────────────────────────────────────────── */}
      <Card>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3 px-5 py-4">
          <div className="min-w-0 flex-1">
            {onBack && (
              <button type="button" onClick={onBack} className="mb-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-slate-500 hover:text-slate-700">
                <Icon name="back" className="size-3.5 rtl:rotate-180" />{t.back}
              </button>
            )}
            {loadState === "loading" || !plan ? (
              <Skeleton className="h-6 w-64" />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-display text-xl font-bold tracking-tight text-navy">{plan.name}</p>
                  <Chip tone={lifecycle.tone}>{lifecycle.label}</Chip>
                  {plan.versionLabel && <span className="font-mono text-[12px] text-slate-400">{plan.versionLabel}</span>}
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[12px] text-slate-500">
                  <span>{t.plan} · {t.stepsCount(steps.length)}</span>
                  {plan.targetApp && <span>{t.app}: {plan.targetApp}</span>}
                  {attentionSteps.length > 0 && <span className="font-semibold text-amber-700">{t.attentionCount(attentionSteps.length)}</span>}
                </p>
              </>
            )}
          </div>
          {onOpenJson && loadState === "ready" && (
            <Button variant="ghost" size="sm" icon={<Icon name="code" className="size-4" />} onClick={onOpenJson}>{t.openJson}</Button>
          )}
        </div>

        {/* Action bar: draft actions vs. confirmation are separate groups */}
        {loadState === "ready" && (
          <div className="border-t border-slate-200 bg-elevated/60 px-5 py-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={onValidate} loading={validationState === "validating"} disabled={saving}>
                  {validationState === "validating" ? t.validating : t.validate}
                </Button>
                {editable && (
                  <>
                    <Button size="sm" variant="ghost" icon={<Icon name="undo" className="size-3.5" />} disabled={!hasUnsavedChanges || saving} onClick={() => setDiscardOpen(true)}>
                      {t.discard}
                    </Button>
                    <Button aria-label="Save changes in canvas" size="sm" variant="outline" icon={<Icon name="save" className="size-3.5" />} loading={saving} disabled={!hasUnsavedChanges} onClick={onSaveDraft}>
                      {saving ? t.saving : t.saveDraft}
                    </Button>
                  </>
                )}
                <span aria-live="polite" className="text-[12px]">
                  {hasUnsavedChanges && !saving && (
                    <span className="inline-flex items-center gap-1.5 font-medium text-amber-700"><span className="size-1.5 rounded-full bg-warning" />{t.unsaved}</span>
                  )}
                  {validationState === "valid" && !hasUnsavedChanges && (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700"><Icon name="check" className="size-3.5" />{t.validOk}</span>
                  )}
                </span>
              </div>

              <div className="ms-auto flex flex-col items-end gap-1 max-sm:w-full max-sm:items-stretch">
                <div className="flex items-center gap-3 max-sm:flex-col-reverse max-sm:items-stretch">
                  {confirmBlock && <span className="text-[11px] text-slate-500 sm:max-w-[220px] sm:text-end">{confirmBlock}</span>}
                  <Button size="sm" variant="primary" disabled={!!confirmBlock || saving || validationState === "validating"} onClick={() => setConfirmOpen(true)}>
                    {lifecycle.confirmLabel ?? t.confirmPlan}
                  </Button>
                </div>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">{t.saveVsConfirm} {t.draftOnly}</p>
          </div>
        )}
      </Card>

      {/* ── Feedback ───────────────────────────────────────────── */}
      {loadState === "ready" && (
        <div className="space-y-3" aria-live="polite">
          {!editable && <Alert tone="info" title={t.readOnlyTitle}>{t.readOnlyBody}</Alert>}
          {saveState === "saved" && <Alert tone="success" title={t.saveOkTitle} onDismiss={onDismissSaveFeedback}>{t.saveOkBody}</Alert>}
          {saveState === "failed" && (
            <Alert tone="error" title={t.saveFailTitle} onDismiss={onDismissSaveFeedback}>
              <p>{saveErrorMessage ?? t.saveFailBody}</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="secondary" onClick={onSaveDraft}>{t.retry}</Button>
                {onReloadLatest && <Button size="sm" variant="outline" onClick={onReloadLatest}>Reload latest</Button>}
                <Button size="sm" variant="ghost" onClick={() => setDiscardOpen(true)}>{t.discard}</Button>
              </div>
            </Alert>
          )}
          {invalid && (
            <Alert tone="error" title={t.invalidTitle(issues.length)}>
              <ul className="mt-1 space-y-1">
                {issues.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-baseline gap-x-2">
                    <span>{i.message}</span>
                    {i.stepId && <button type="button" className="font-semibold underline underline-offset-2" onClick={() => select(i.stepId!)}>{t.goToStep}</button>}
                  </li>
                ))}
              </ul>
            </Alert>
          )}
          {attentionSteps.length > 0 && !invalid && (
            <Alert tone="warning" title={t.attentionCount(attentionSteps.length)}>
              <p>{t.bindingMsg.missing}</p>
              <button type="button" className="mt-1 font-semibold underline underline-offset-2" onClick={() => select(attentionSteps[0].id)}>{t.goToStep} {attentionSteps[0].order}</button>
            </Alert>
          )}
        </div>
      )}

      {/* ── Body ───────────────────────────────────────────────── */}
      {loadState === "loading" && <LoadingView label={t.loadingPlan} />}
      {loadState === "empty" && <Card><EmptyState title={t.emptyTitle} description={t.emptyBody} /></Card>}
      {loadState === "unavailable" && <Card><ErrorState title={t.unavailTitle} description={t.unavailBody} onRetry={onRetryLoad} /></Card>}

      {loadState === "ready" && plan && (
        <div className={cx("grid items-start gap-5", wide && "grid-cols-[minmax(0,1fr)_380px]")}>
          <section aria-label={t.steps}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[12px] font-semibold uppercase tracking-wide text-slate-400">{t.steps}</h2>
              {saving && <span className="inline-flex items-center gap-1.5 text-[12px] text-slate-500"><Spinner size="sm" />{t.saving}</span>}
            </div>
            <StepList steps={steps} selectedStepId={selectedStepId} issues={issues} onSelect={select} t={t} />
          </section>

          {wide && <aside aria-label={t.inspector} className="sticky top-20">{inspector()}</aside>}
        </div>
      )}

      {/* Narrow: inspector as bottom drawer so both sequence and details stay reachable */}
      {!wide && drawerOpen && selected && (
        <div className="fixed inset-0 z-50 flex items-end" role="dialog" aria-modal="true" aria-label={t.inspector}>
          <div className="absolute inset-0 bg-[#020a16]/60 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="relative max-h-[85%] w-full overflow-y-auto rounded-t-2xl bg-background p-2 shadow-2xl">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-300" aria-hidden />
            {inspector(() => setDrawerOpen(false))}
          </div>
        </div>
      )}

      {/* ── Dialogs (existing Modal) ───────────────────────────── */}
      <Modal
        isOpen={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title={t.discardTitle}
        size="sm"
        variant="danger"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDiscardOpen(false)}>{t.discardKeep}</Button>
            <Button variant="danger" size="sm" onClick={() => { setDiscardOpen(false); onDiscardChanges() }}>{t.discardDo}</Button>
          </>
        }
      >
        <p dir={dir} className="text-[13px] text-slate-600">{t.discardBody}</p>
      </Modal>

      <Modal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t.confirmTitle}
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>{t.confirmCancel}</Button>
            <Button variant="primary" size="sm" onClick={() => { setConfirmOpen(false); onConfirmPlan() }}>{lifecycle.confirmLabel ?? t.confirmGo}</Button>
          </>
        }
      >
        <div dir={dir} className="space-y-2 text-[13px] text-slate-600">
          <p>{t.confirmBody}</p>
          <p className="font-semibold text-slate-800">{t.confirmNoRun}</p>
        </div>
      </Modal>
    </div>
  )
}
