import React from "react"
import { cx } from "../primitives"
import type { BindingStatus, StepAction } from "./types"

type Tone = "success" | "warning" | "error" | "neutral" | "info"

const TONES: Record<Tone, string> = {
  success: "bg-emerald-50 text-emerald-700 ring-emerald-600/10",
  warning: "bg-amber-50 text-amber-700 ring-amber-600/10",
  error: "bg-red-50 text-red-700 ring-red-600/10",
  info: "bg-brand-50 text-brand-300 ring-brand-700/10",
  neutral: "bg-slate-100 text-slate-500 ring-slate-400/10",
}
const DOTS: Record<Tone, string> = {
  success: "bg-success", warning: "bg-warning", error: "bg-error", info: "bg-brand-700", neutral: "bg-slate-400",
}

/** Same visual recipe as StatusBadge, for statuses that are not in AppStatus. */
export function Chip({ tone, children, dot = true }: { tone: Tone; children: React.ReactNode; dot?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", TONES[tone])}>
      {dot && <span className={cx("size-1.5 rounded-full", DOTS[tone])} />}
      {children}
    </span>
  )
}

export const BINDING_TONE: Record<BindingStatus, Tone> = {
  resolved: "success", missing: "error", unresolved: "warning", unknown: "neutral",
}

export function ActionIcon({ action, className = "size-4" }: { action: StepAction; className?: string }) {
  const p = { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const }
  switch (action) {
    case "navigate":
      return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18" /></svg>
    case "click":
      return <svg {...p}><path d="M9 9l10 4-4.5 1.5L13 19 9 9z" /><path d="M5 5l2 2M4 10h2M10 4v2" /></svg>
    case "fill":
      return <svg {...p}><rect x="3" y="7" width="18" height="10" rx="2" /><path d="M7 12h5" /></svg>
    case "assert":
      return <svg {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    default:
      return <svg {...p}><path d="M8 7l-5 5 5 5M16 7l5 5-5 5" /></svg>
  }
}

export function Icon({ name, className = "size-4" }: { name: "save" | "check" | "alert" | "chevron" | "back" | "code" | "lock" | "close" | "undo"; className?: string }) {
  const p = { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const }
  switch (name) {
    case "save": return <svg {...p}><path d="M5 4h11l3 3v13H5z" /><path d="M8 4v5h7V4M8 20v-6h8v6" /></svg>
    case "check": return <svg {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    case "alert": return <svg {...p}><path d="M12 8v5M12 16.5v.01" /><path d="M10.3 4l-8 14a2 2 0 001.7 3h16a2 2 0 001.7-3l-8-14a2 2 0 00-3.4 0z" /></svg>
    case "chevron": return <svg {...p}><path d="M9 6l6 6-6 6" /></svg>
    case "back": return <svg {...p}><path d="M15 6l-6 6 6 6" /></svg>
    case "code": return <svg {...p}><path d="M8 7l-5 5 5 5M16 7l5 5-5 5" /></svg>
    case "lock": return <svg {...p}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>
    case "close": return <svg {...p}><path d="M6 6l12 12M18 6L6 18" /></svg>
    case "undo": return <svg {...p}><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 010 12h-3" /></svg>
  }
}

/** Locators, URLs and selectors are always left-to-right, even in RTL. */
export function Code({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={cx("font-mono text-[12px]", className)}>
      {children}
    </bdi>
  )
}
