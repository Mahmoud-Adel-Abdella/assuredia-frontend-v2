import React, { useEffect, useRef, useState } from "react"
import { Button, cx } from "../primitives"
import TestPlanCanvas from "./TestPlanCanvas"
import { FIXTURE_ISSUES, FIXTURE_LIFECYCLE, FIXTURE_PLAN } from "./previewFixtures"
import type { CanvasLoadState, LifecycleView, Locale, PlanView, SaveState, StepPatch, ValidationIssue, ValidationState } from "./types"

type Scenario = "default" | "missing" | "editing" | "saving" | "failed" | "loading" | "empty" | "unavailable" | "readonly"

const SCENARIOS: { key: Scenario; label: string }[] = [
  { key: "default", label: "Default" },
  { key: "missing", label: "Missing binding" },
  { key: "editing", label: "Unsaved edits" },
  { key: "saving", label: "Saving" },
  { key: "failed", label: "Save failed" },
  { key: "loading", label: "Loading" },
  { key: "empty", label: "Empty" },
  { key: "unavailable", label: "Unavailable" },
  { key: "readonly", label: "Read-only" },
]

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v))

function withEdit(p: PlanView): PlanView {
  const c = clone(p)
  c.steps[1].label = "Add first product to cart (from listing)"
  return c
}

function withMissing(p: PlanView): PlanView {
  const c = clone(p)
  c.steps[4].binding = { status: "missing" }
  c.steps[5].binding = { status: "unresolved", message: "Placeholder: element could not be matched on the current page." }
  c.steps[5].expected = ""
  return c
}

export default function TestPlanCanvasPreview() {
  const [scenario, setScenario] = useState<Scenario>("default")
  const [locale, setLocale] = useState<Locale>("en")
  const [narrow, setNarrow] = useState(false)
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"))

  const [saved, setSaved] = useState<PlanView>(FIXTURE_PLAN)
  const [plan, setPlan] = useState<PlanView>(FIXTURE_PLAN)
  const [sensitiveDirty, setSensitiveDirty] = useState(false)
  const [loadState, setLoadState] = useState<CanvasLoadState>("ready")
  const [lifecycle, setLifecycle] = useState<LifecycleView>(FIXTURE_LIFECYCLE)
  const [saveState, setSaveState] = useState<SaveState>("idle")
  const [validation, setValidation] = useState<ValidationState>("idle")
  const [issues, setIssues] = useState<ValidationIssue[]>([])
  const [selected, setSelected] = useState<string | null>("s3")
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => { document.documentElement.classList.toggle("dark", dark) }, [dark])
  useEffect(() => { document.documentElement.dir = locale === "ar" ? "rtl" : "ltr" }, [locale])
  useEffect(() => () => { document.documentElement.dir = "ltr"; window.clearTimeout(timer.current) }, [])

  useEffect(() => {
    window.clearTimeout(timer.current)
    const base = FIXTURE_PLAN
    let p = base, ls: LoadStateAlias = "ready", sv: SaveState = "idle", v: ValidationState = "idle", is: ValidationIssue[] = []
    let lc = FIXTURE_LIFECYCLE
    let savedPlan = base
    switch (scenario) {
      case "default": v = "valid"; break
      case "missing": p = withMissing(base); savedPlan = p; v = "invalid"; is = FIXTURE_ISSUES; break
      case "editing": p = withEdit(base); break
      case "saving": p = withEdit(base); sv = "saving"; break
      case "failed": p = withEdit(base); sv = "failed"; break
      case "loading": ls = "loading"; break
      case "empty": ls = "empty"; break
      case "unavailable": ls = "unavailable"; break
      case "readonly": lc = { ...FIXTURE_LIFECYCLE, label: "In Review", tone: "warning", editable: false, canConfirm: false, confirmUnavailableReason: "Placeholder: confirmation is not available in this stage." }; v = "valid"; break
    }
    setPlan(p); setSaved(savedPlan); setLoadState(ls); setSaveState(sv); setValidation(v); setIssues(is); setLifecycle(lc)
    setSensitiveDirty(false); setSelected(scenario === "missing" ? "s6" : "s3")
  }, [scenario])

  const dirty = sensitiveDirty || JSON.stringify(plan) !== JSON.stringify(saved)

  function onChangeStep(id: string, patch: StepPatch) {
    const step = plan.steps.find((s) => s.id === id)
    if (step?.sensitive && patch.value !== undefined) {
      setSensitiveDirty(true)
      const { value: _omit, ...rest } = patch
      patch = rest
    }
    setPlan((p) => ({ ...p, steps: p.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) }))
    setSaveState("idle")
    setValidation("idle")
    setIssues((is) => is.filter((i) => !(i.stepId === id && patch.expected)))
  }

  // Preview-only simulation: the real app wires onSaveDraft / onValidate to its API.
  function onSaveDraft() {
    setSaveState("saving")
    timer.current = window.setTimeout(() => {
      setSaved(plan); setSensitiveDirty(false); setSaveState("saved")
    }, 1100)
  }
  function onValidate() {
    setValidation("validating")
    timer.current = window.setTimeout(() => {
      const missingExpected = plan.steps.find((s) => s.action === "assert" && !s.expected?.trim())
      if (missingExpected) {
        setIssues([{ id: "i1", stepId: missingExpected.id, field: "expected", message: "Expected result is required for assertions." }])
        setValidation("invalid")
      } else { setIssues([]); setValidation("valid") }
    }, 700)
  }

  const canvas = (
    <TestPlanCanvas
      loadState={loadState}
      plan={loadState === "ready" || loadState === "loading" ? plan : loadState === "empty" ? { ...plan, steps: [] } : null}
      lifecycle={lifecycle}
      selectedStepId={selected}
      onSelectStep={setSelected}
      hasUnsavedChanges={dirty}
      saveState={saveState}
      validationState={validation}
      issues={issues}
      onChangeStep={onChangeStep}
      onValidate={onValidate}
      onSaveDraft={onSaveDraft}
      onDiscardChanges={() => { setPlan(saved); setSensitiveDirty(false); setSaveState("idle") }}
      onConfirmPlan={() => setLifecycle({ ...lifecycle, label: "In Review", tone: "warning", editable: false, canConfirm: false, confirmUnavailableReason: "Already submitted." })}
      onRetryLoad={() => setScenario("default")}
      onBack={() => undefined}
      onOpenJson={() => undefined}
      onResolveBinding={() => undefined}
      onDismissSaveFeedback={() => setSaveState("idle")}
      locale={locale}
      layout={narrow ? "narrow" : "wide"}
    />
  )

  return (
    <div className="min-h-full bg-background px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-[1200px]">
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-surface p-3">
          <span className="me-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Preview only</span>
          {SCENARIOS.map((s) => (
            <button key={s.key} onClick={() => setScenario(s.key)} className={cx("rounded-full border px-3 py-1 text-[12px] font-medium transition-colors", scenario === s.key ? "border-brand-900 bg-brand-900 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-100")}>
              {s.label}
            </button>
          ))}
          <span className="ms-auto flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setNarrow((n) => !n)}>{narrow ? "Wide" : "Narrow"}</Button>
            <Button size="sm" variant="secondary" onClick={() => setLocale((l) => (l === "en" ? "ar" : "en"))}>{locale === "en" ? "العربية" : "English"}</Button>
            <Button size="sm" variant="secondary" onClick={() => setDark((d) => !d)}>{dark ? "Light" : "Dark"}</Button>
          </span>
        </div>
        {/* transform makes the narrow frame the containing block for the fixed drawer */}
        <div className={cx(narrow && "mx-auto w-[390px] max-w-full rounded-2xl border border-slate-200 p-3 [transform:translateZ(0)] min-h-[720px] overflow-hidden")}>
          {canvas}
        </div>
      </div>
    </div>
  )
}

type LoadStateAlias = CanvasLoadState
