import { useId, type ReactNode } from "react"
import { Alert, Button, Card, cx, FormField, Input, Spinner, Textarea } from "../primitives"
import strings from "./strings"
import type { BrowserAgentProps, BrowserAgentState } from "./types"

const ACTION_LIMIT = 20
const TIME_LIMIT = 5 * 60

const tone: Record<BrowserAgentState["status"], string> = {
  idle: "bg-slate-100 text-slate-600",
  occupied: "bg-amber-50 text-amber-800",
  running: "bg-brand-50 text-brand-300",
  reconnecting: "bg-amber-50 text-amber-800",
  draft: "bg-emerald-50 text-emerald-700",
  blocked: "bg-amber-50 text-amber-800",
  failed: "bg-red-50 text-red-800",
  cancelled: "bg-slate-100 text-slate-600",
}

const icons = {
  browser: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm-1 5h18M7 7.5h.01m3 0h.01",
  play: "m9 5 11 7-11 7z",
  stop: "M6 6h12v12H6z",
  check: "m5 12 4 4L19 6",
  plan: "M7 3h7l4 4v14H7zM14 3v5h4M10 12h5m-5 4h5",
}

function Icon({ name, className = "size-4" }: { name: keyof typeof icons; className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[name]} />
    </svg>
  )
}

function clock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`
}

function Usage({ label, value, max, format }: { label: string; value: number; max: number; format: (n: number) => string }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-[13px] font-medium text-slate-600">{label}</span>
        <bdi className="font-mono text-xs font-semibold text-navy">{format(value)} <span className="font-normal text-slate-500">/ {format(max)}</span></bdi>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.max(0, Math.min(value, max))} aria-valuetext={`${format(value)} / ${format(max)}`} className="h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-brand-700 motion-safe:transition-[width]" style={{ width: `${Math.max(0, Math.min(value / max, 1)) * 100}%` }} />
      </div>
    </div>
  )
}

function TimelineRow({ marker, children }: { marker: ReactNode; children: ReactNode }) {
  return (
    <li className="group relative flex min-w-0 gap-3.5 pb-4 last:pb-0">
      <span aria-hidden="true" className="absolute start-[13px] top-7 h-[calc(100%-28px)] w-px bg-slate-200 group-last:hidden" />
      <span aria-hidden="true" className="relative grid size-7 shrink-0 place-items-center rounded-full border border-brand-200 bg-brand-50 font-mono text-[11px] font-semibold text-brand-300">{marker}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  )
}

export default function BrowserAgent({ targetUrl, intent, state, onIntentChange, onStart, onCancel, locale = "en" }: BrowserAgentProps) {
  const id = useId()
  const t = strings[locale]
  const status = state.status
  const setup = status === "idle" || status === "occupied"
  const active = status === "running" || status === "reconnecting"
  const run = "steps" in state ? state : null
  const reason = "reason" in state ? state.reason : undefined
  const message = status === "occupied" ? reason ?? t.occupiedHint : status === "reconnecting" ? t.reconnectHint : status === "cancelled" ? reason ?? t.cancelledHint : reason

  return (
    <section lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-labelledby={`${id}-title`} className="space-y-5 text-start">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3.5">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl border border-brand-200 bg-brand-50 text-brand-300">
            <Icon name="browser" className="size-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{t.section}</p>
            <h1 id={`${id}-title`} className="font-display text-2xl font-bold tracking-tight text-navy sm:text-[28px]">{t.title}</h1>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-500">{t.subtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span role="status" className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold", tone[status])}>
            <span aria-hidden="true" className={cx("size-1.5 rounded-full bg-current", status === "running" && "motion-safe:animate-pulse")} />
            {t[status]}
          </span>
          {active && (
            <Button type="button" onClick={onCancel} loading={state.cancelling} icon={<Icon name="stop" />}>
              {state.cancelling ? t.cancelling : t.cancel}
            </Button>
          )}
        </div>
      </header>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(240px,280px)]">
        <div className="min-w-0 space-y-4">
          {message && (
            <div role={status === "blocked" || status === "failed" ? "alert" : undefined}>
              <Alert title={t[status]} tone={status === "failed" ? "error" : status === "occupied" || status === "blocked" ? "warning" : "info"}>
                <p dir="auto" className="wrap-anywhere">{message}</p>
              </Alert>
            </div>
          )}

          {setup && (
            <Card className="overflow-hidden">
              <form onSubmit={(event) => {
                event.preventDefault()
                if (status === "idle" && targetUrl.trim() && intent.trim()) onStart(intent.trim())
              }}>
                <div className="space-y-5 p-5 sm:p-6">
                  <div>
                    <h2 className="font-display text-base font-bold text-navy">{t.setup}</h2>
                    <p className="mt-1 text-[13px] text-slate-500">{t.setupHint}</p>
                  </div>
                  <FormField label={`${t.target} · ${t.readOnly}`} htmlFor={`${id}-target`}>
                    <Input id={`${id}-target`} readOnly value={targetUrl} dir="ltr" className="w-full font-mono" />
                  </FormField>
                  <FormField label={t.intent} htmlFor={`${id}-intent`} required>
                    <Textarea id={`${id}-intent`} dir={intent ? "auto" : undefined} required rows={5} value={intent} placeholder={t.placeholder} onChange={(event) => onIntentChange(event.target.value)} />
                  </FormField>
                </div>
                <div className="flex justify-end border-t border-slate-200/80 bg-elevated px-5 py-4 sm:px-6">
                  <Button type="submit" variant="primary" disabled={status !== "idle" || !targetUrl.trim() || !intent.trim()} icon={<Icon name="play" />}>{t.start}</Button>
                </div>
              </form>
            </Card>
          )}

          {status === "draft" && (
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4 sm:px-6">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-300"><Icon name="plan" /></span>
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-bold text-navy">{t.draftTitle}</h2>
                    <p dir="auto" className="mt-0.5 text-[13px] text-slate-500 wrap-anywhere">{state.plan.title}</p>
                  </div>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">{t.readOnly}</span>
              </div>
              {state.plan.steps.length ? (
                <ol role="list" className="p-5 sm:p-6">
                  {state.plan.steps.map((step, index) => (
                    <TimelineRow key={step.id} marker={index + 1}>
                      <div className="rounded-xl border border-slate-200/80 px-4 py-3">
                        <p dir="auto" className="text-sm font-semibold text-navy wrap-anywhere">{step.action}</p>
                        <p className="mt-2 text-[11px] font-semibold text-slate-500">{t.expected}</p>
                        {step.assertions.length ? (
                          <ul className="mt-1 list-disc space-y-1 ps-4 text-[13px] text-slate-600">
                            {step.assertions.map((assertion, i) => <li key={i} className="wrap-anywhere"><bdi>{assertion}</bdi></li>)}
                          </ul>
                        ) : <p className="mt-1 text-[13px] text-slate-500">{t.noAssertions}</p>}
                      </div>
                    </TimelineRow>
                  ))}
                </ol>
              ) : <p className="p-5 text-[13px] text-slate-500 sm:px-6">{t.emptyDraft}</p>}
            </Card>
          )}

          {run && (
            <Card className="overflow-hidden">
              <div className="border-b border-slate-200/80 px-5 py-4 sm:px-6">
                <h2 className="font-display text-base font-bold text-navy">{t.timeline}</h2>
                <p className="mt-0.5 text-[13px] text-slate-500">{t.timelineHint}</p>
              </div>
              <div role="log" aria-label={t.timeline} aria-relevant="additions" className="p-5 sm:p-6">
                {run.steps.length > 0 && (
                  <ol role="list">
                    {run.steps.map((step, index) => (
                      <TimelineRow key={step.id} marker={index + 1}>
                        <div className="rounded-xl border border-slate-200/80 bg-elevated px-4 py-3">
                          <div className="flex items-start justify-between gap-3">
                            <h3 dir="auto" className="min-w-0 text-sm font-semibold text-navy wrap-anywhere">{step.title}</h3>
                            <bdi className="shrink-0 font-mono text-[11px] text-slate-500">{clock(step.elapsedSeconds)}</bdi>
                          </div>
                          <dl className="mt-2 space-y-1.5 text-[13px]">
                            {([[t.saw, step.observed], [t.did, step.action], [t.result, step.result]] as const).map(([label, value]) => (
                              <div key={label} className="grid gap-x-3 gap-y-0.5 sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)]">
                                <dt className="font-medium text-slate-500">{label}</dt>
                                <dd className="text-slate-700 wrap-anywhere"><bdi>{value}</bdi></dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      </TimelineRow>
                    ))}
                  </ol>
                )}
                {status === "running" && (
                  <p className={cx("flex items-center gap-2 text-[13px] text-slate-500", run.steps.length > 0 && "mt-4")}>
                    <span aria-hidden="true" className="text-brand-300 motion-reduce:[&>svg]:animate-none"><Spinner size="sm" /></span>
                    {run.steps.length ? t.next : t.waiting}
                  </p>
                )}
                {!run.steps.length && status !== "running" && <p className="text-[13px] text-slate-500">{t.noSteps}</p>}
              </div>
            </Card>
          )}
        </div>

        <aside className="space-y-4">
          {run && (
            <Card className="space-y-3 p-5">
              <h2 className="font-display text-sm font-bold text-navy">{t.context}</h2>
              <dl className="space-y-3 text-[13px]">
                <div><dt className="text-slate-500">{t.target}</dt><dd className="mt-1 font-mono text-xs text-slate-700 wrap-anywhere"><bdi dir="ltr">{targetUrl}</bdi></dd></div>
                <div><dt className="text-slate-500">{t.intent}</dt><dd className="mt-1 text-slate-700 wrap-anywhere"><bdi>{intent}</bdi></dd></div>
              </dl>
            </Card>
          )}
          <Card className="space-y-4 p-5">
            <h2 className="font-display text-sm font-bold text-navy">{t.limits}</h2>
            <Usage label={t.actions} value={run?.actionsUsed ?? 0} max={ACTION_LIMIT} format={String} />
            <Usage label={t.time} value={run?.elapsedSeconds ?? 0} max={TIME_LIMIT} format={clock} />
          </Card>
        </aside>
      </div>
    </section>
  )
}
