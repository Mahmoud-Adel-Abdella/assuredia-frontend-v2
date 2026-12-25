import React from "react"
import { cx } from "../primitives"
import { ActionIcon, BINDING_TONE, Chip, Code } from "./shared"
import type { CanvasStrings } from "./strings"
import type { PlanStepView, ValidationIssue } from "./types"

function summarize(step: PlanStepView): React.ReactNode {
  switch (step.action) {
    case "navigate":
      return step.value ? <Code>{step.value}</Code> : null
    case "click":
      return step.locator ? <Code>{step.locator.value}</Code> : null
    case "fill":
      return step.locator ? <Code>{step.locator.value}</Code> : null
    case "assert":
      return step.expected ?? null
  }
}

function StepCard({
  step, selected, issues, onSelect, t, isLast,
}: {
  step: PlanStepView
  selected: boolean
  issues: ValidationIssue[]
  onSelect: () => void
  t: CanvasStrings
  isLast: boolean
}) {
  const needsBinding = Boolean(step.needsElement ?? step.action !== "navigate") && step.binding && step.binding.status !== "resolved"
  const hasIssue = issues.length > 0
  const attention = hasIssue || needsBinding
  const summary = summarize(step)

  return (
    <li className="relative flex gap-3">
      {/* Rail: number + connector */}
      <div className="flex w-7 shrink-0 flex-col items-center">
        <span
          className={cx(
            "z-10 flex size-7 items-center justify-center rounded-full border text-[12px] font-bold tabular-nums",
            selected
              ? "border-brand-900 bg-brand-900 text-white"
              : hasIssue
                ? "border-red-200 bg-red-50 text-red-700"
                : "border-slate-200 bg-surface text-slate-500",
          )}
        >
          {step.order}
        </span>
        {!isLast && <span className="my-1 w-px flex-1 bg-slate-200" aria-hidden />}
      </div>

      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "step" : undefined}
        className={cx(
          "group relative mb-3 min-w-0 flex-1 rounded-xl border bg-surface p-3.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400",
          selected
            ? "border-brand-900 shadow-[var(--shadow-subtle)] ring-1 ring-brand-900/30"
            : hasIssue
              ? "border-red-200 hover:border-red-400"
              : needsBinding
                ? "border-amber-200 hover:border-amber-400"
                : "border-slate-200 hover:border-slate-300",
        )}
      >
        {selected && <span className="absolute inset-y-3 start-0 w-[3px] rounded-e bg-brand-900" aria-hidden />}
        <div className="flex items-start gap-3">
          <span className={cx("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg", selected ? "bg-brand-50 text-brand-300" : "bg-slate-100 text-slate-500")}>
            <ActionIcon action={step.action} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{step.actionLabel ?? t.actions[step.action] ?? "Other action"}</span>
              {needsBinding && step.binding && (
                <Chip tone={BINDING_TONE[step.binding.status]}>{t.binding[step.binding.status]}</Chip>
              )}
              {Boolean(step.needsElement ?? step.action !== "navigate") && step.binding?.status === "resolved" && (
                <Chip tone="success">{t.binding.resolved}</Chip>
              )}
              {step.sensitive && <Chip tone="neutral" dot={false}>{t.sensitive}</Chip>}
            </div>
            <p className="mt-0.5 truncate text-[14px] font-semibold text-navy">{step.label}</p>
            {summary && <p className="mt-0.5 truncate text-[12px] text-slate-500">{summary}</p>}
            {attention && (
              <p className={cx("mt-2 text-[12px]", hasIssue ? "text-red-700" : "text-amber-700")}>
                {hasIssue ? issues[0].message : step.binding?.message ?? t.bindingMsg[step.binding!.status as "missing" | "unresolved" | "unknown"]}
              </p>
            )}
          </div>
          <svg className="mt-2 size-4 shrink-0 text-slate-300 group-hover:text-slate-400 rtl:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M9 6l6 6-6 6" />
          </svg>
        </div>
      </button>
    </li>
  )
}

export function StepList({
  steps, selectedStepId, issues, onSelect, t,
}: {
  steps: PlanStepView[]
  selectedStepId: string | null
  issues: ValidationIssue[]
  onSelect: (id: string) => void
  t: CanvasStrings
}) {
  return (
    <ol aria-label={t.steps} className="list-none">
      {steps.map((s, i) => (
        <StepCard
          key={s.id}
          step={s}
          selected={s.id === selectedStepId}
          issues={issues.filter((x) => x.stepId === s.id)}
          onSelect={() => onSelect(s.id)}
          t={t}
          isLast={i === steps.length - 1}
        />
      ))}
    </ol>
  )
}
