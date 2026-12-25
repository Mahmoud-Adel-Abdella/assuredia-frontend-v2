import React, { useState } from "react"
import { Alert, Button, Card, Input, Textarea, cx } from "../primitives"
import { ActionIcon, BINDING_TONE, Chip, Code, Icon } from "./shared"
import type { CanvasStrings } from "./strings"
import type { PlanStepView, StepPatch, ValidationIssue } from "./types"

function Field({
  id, label, mode, hint, error, t, children,
}: {
  id: string; label: string; mode: "editable" | "readonly"; hint?: string; error?: string; t: CanvasStrings; children: React.ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-[12px] font-semibold text-slate-500">{label}</label>
        <span className={cx("text-[10px] font-semibold uppercase tracking-wide", mode === "editable" ? "text-brand-300" : "text-slate-400")}>
          {mode === "editable" ? t.editable : t.readOnly}
        </span>
      </div>
      {children}
      {error ? (
        <p className="flex items-center gap-1 text-[11px] text-error"><Icon name="alert" className="size-3 shrink-0" />{error}</p>
      ) : (
        hint && <p className="text-[11px] text-slate-400">{hint}</p>
      )}
    </div>
  )
}

function SensitiveValueField({
  step, disabled, error, t, onChange,
}: { step: PlanStepView; disabled: boolean; error?: string; t: CanvasStrings; onChange: (v: string) => void }) {
  // The replacement is held locally and forwarded once; it is never read back from props.
  const [draft, setDraft] = useState("")
  return (
    <Field id={`val-${step.id}`} label={t.inputValue} mode="editable" error={error} hint={t.sensitiveNote} t={t}>
      <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-[12px] text-slate-500">
        <Icon name="lock" className="size-3.5 shrink-0" />
        <span className="font-mono tracking-widest" aria-hidden>••••••••••</span>
        <span className="truncate">{step.sensitiveValueSet ? t.sensitiveSet : ""}</span>
      </div>
      <Input
        id={`val-${step.id}`}
        type="password"
        autoComplete="new-password"
        value={draft}
        disabled={disabled}
        placeholder={t.replaceValue}
        error={error}
        onChange={(e) => { setDraft(e.target.value); onChange(e.target.value) }}
      />
    </Field>
  )
}

export function StepInspector({
  step, editable, busy, issues, t, onChange, onResolveBinding, onOpenJson, onClose,
}: {
  step: PlanStepView | null
  editable: boolean
  busy: boolean
  issues: ValidationIssue[]
  t: CanvasStrings
  onChange: (id: string, patch: StepPatch) => void
  onResolveBinding?: (id: string) => void
  onOpenJson?: () => void
  onClose?: () => void
}) {
  if (!step) {
    return (
      <Card className="flex flex-col items-center px-6 py-12 text-center">
        <p className="text-sm font-semibold text-slate-800">{t.selectStep}</p>
        <p className="mt-1 max-w-[240px] text-[13px] text-slate-500">{t.selectStepHint}</p>
      </Card>
    )
  }

  const disabled = !editable || busy
  const err = (f: ValidationIssue["field"]) => issues.find((i) => i.field === f)?.message
  const generalIssues = issues.filter((i) => !i.field)
  const needsElement = step.needsElement ?? step.action !== "navigate"
  const b = step.binding
  const bindingOk = b?.status === "resolved"

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start gap-3 border-b border-slate-200 px-5 py-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-300">
          <ActionIcon action={step.action} className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            {t.step} {step.order} · {step.actionLabel ?? t.actions[step.action] ?? "Other action"}
          </p>
          <h2 className="truncate font-display text-[15px] font-bold text-navy">{step.label}</h2>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label={t.close} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <Icon name="close" className="size-5" />
          </button>
        )}
      </div>

      <div className="space-y-5 px-5 py-5">
        {generalIssues.map((i) => (
          <Alert key={i.id} tone="error" title={i.message} />
        ))}

        {/* Binding status */}
        {needsElement && (
          <section aria-label={t.binding[b?.status ?? "unknown"]} className={cx("rounded-xl border p-3.5", bindingOk ? "border-slate-200 bg-elevated" : b?.status === "missing" ? "border-red-200 bg-red-50/60" : "border-amber-200 bg-amber-50/60")}>
            <div className="flex items-center justify-between gap-2">
              <Chip tone={BINDING_TONE[b?.status ?? "unknown"]}>{t.binding[b?.status ?? "unknown"]}</Chip>
              {!bindingOk && onResolveBinding && (
                <Button size="sm" variant="secondary" onClick={() => onResolveBinding(step.id)}>{t.fixBinding}</Button>
              )}
            </div>
            {!bindingOk && (
              <p className="mt-2 text-[12px] text-slate-700">
                {b?.message ?? t.bindingMsg[(b?.status ?? "unknown") as "missing" | "unresolved" | "unknown"]}
              </p>
            )}
          </section>
        )}
        {!needsElement && <p className="text-[12px] text-slate-400">{t.bindingNone}</p>}

        {/* Editable */}
        <Field id={`label-${step.id}`} label={t.label} mode="editable" hint={t.labelHint} error={err("label")} t={t}>
          <Input id={`label-${step.id}`} value={step.label} disabled={disabled} error={err("label")} onChange={(e) => onChange(step.id, { label: e.target.value })} />
        </Field>

        {step.action === "navigate" && (
          <Field id={`val-${step.id}`} label={t.url} mode="editable" error={err("value")} t={t}>
            <Input id={`val-${step.id}`} dir="ltr" className="font-mono" value={step.value ?? ""} disabled={disabled} error={err("value")} onChange={(e) => onChange(step.id, { value: e.target.value })} />
          </Field>
        )}

        {step.action === "fill" && (step.sensitive ? (
          <SensitiveValueField key={step.id} step={step} disabled={disabled} error={err("value")} t={t} onChange={(v) => onChange(step.id, { value: v })} />
        ) : (
          <Field id={`val-${step.id}`} label={t.inputValue} mode="editable" error={err("value")} t={t}>
            <Input id={`val-${step.id}`} value={step.value ?? ""} disabled={disabled} error={err("value")} onChange={(e) => onChange(step.id, { value: e.target.value })} />
          </Field>
        ))}

        {step.action === "assert" && (
          <Field id={`exp-${step.id}`} label={t.expected} mode="editable" error={err("expected")} t={t}>
            <Textarea id={`exp-${step.id}`} rows={3} value={step.expected ?? ""} disabled={disabled} error={err("expected")} onChange={(e) => onChange(step.id, { expected: e.target.value })} />
          </Field>
        )}

        {/* Read-only */}
        {needsElement && (
          <Field id={`loc-${step.id}`} label={t.locator} mode="readonly" hint={t.locatorHint} error={err("locator")} t={t}>
            <div id={`loc-${step.id}`} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
              {step.locator ? (
                <>
                  {step.locator.strategy && <span className="me-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500">{step.locator.strategy}</span>}
                  <Code className="break-all">{step.locator.value}</Code>
                </>
              ) : (
                <span className="text-[12px] text-slate-400">{t.noLocator}</span>
              )}
            </div>
          </Field>
        )}
      </div>

      {onOpenJson && (
        <div className="border-t border-slate-200 px-5 py-3">
          <Button variant="link" size="sm" icon={<Icon name="code" className="size-3.5" />} onClick={onOpenJson}>{t.openJson}</Button>
        </div>
      )}
    </Card>
  )
}
