import { parseDefinitionSource, type SchemaFinding } from "../../lib/testDefinitionSchema"
import type {
  PlanStepView,
  PlanView,
  StepPatch,
  ValidationIssue,
} from "../test-plan-canvas"

type JsonObject = Record<string, unknown>
type CanvasItemRef = { collection: "steps" | "expectedOutcomes"; index: number }

export type CanvasPlan = {
  plan: PlanView
  refs: Map<string, CanvasItemRef>
}

function object(value: unknown): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : null
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

function locatorView(value: unknown) {
  const locator = object(value)
  if (!locator) return undefined
  const strategy = text(locator.strategy)
  const locatorValue =
    text(locator.value) ??
    text(locator.name) ??
    (text(locator.role) ? `${locator.role}${text(locator.name) ? `: ${locator.name}` : ""}` : undefined)
  return locatorValue ? { strategy, value: locatorValue } : undefined
}

function isSensitiveFill(item: JsonObject): boolean {
  const value = text(item.value) ?? ""
  const locator = object(item.locator)
  const locatorText = [locator?.name, locator?.value, locator?.role]
    .filter((part): part is string => typeof part === "string")
    .join(" ")
  return /\$\{(?:config\.)?(?:password|passwd|secret|token|authorization)\}/i.test(value)
    || /password|passwd|secret|token|authorization/i.test(locatorText)
}

function viewForItem(item: JsonObject, id: string, order: number): PlanStepView {
  const action = text(item.action) ?? "unknown"
  const label = text(item.name) ?? action
  const locator = locatorView(item.locator)
  const sensitive = action === "ui.fill" && isSensitiveFill(item)
  const common = {
    id,
    order,
    label,
    locator,
    needsElement: Boolean(locator),
    binding: locator ? { status: "unknown" as const } : undefined,
  }

  if (action === "ui.navigate") {
    return { ...common, action: "navigate", value: text(item.url) }
  }
  if (action === "ui.click") return { ...common, action: "click" }
  if (action === "ui.fill") {
    return {
      ...common,
      action: "fill",
      value: sensitive ? undefined : text(item.value),
      sensitive,
      sensitiveValueSet: sensitive && Boolean(text(item.value)),
    }
  }
  if (
    action === "ui.assertText" ||
    action === "ui.assertValue" ||
    action === "ui.assertUrl" ||
    action === "ui.assertTitle"
  ) {
    return { ...common, action: "assert", expected: text(item.expected) }
  }
  return { ...common, action: "other", actionLabel: action }
}

/** Builds a presentation-only Canvas plan. No source field is derived or omitted. */
export function canvasPlanFromSource(
  sourceJson: string,
  fallbackName: string,
  versionLabel?: string,
): CanvasPlan | null {
  const parsed = parseDefinitionSource(sourceJson)
  const document = parsed.ok ? object(parsed.value) : null
  if (!document) return null
  const metadata = object(document.metadata)
  const refs = new Map<string, CanvasItemRef>()
  const steps: PlanStepView[] = []
  for (const collection of ["steps", "expectedOutcomes"] as const) {
    const items = Array.isArray(document[collection]) ? document[collection] : []
    items.forEach((raw, index) => {
      const item = object(raw)
      if (!item) return
      const id = `${collection}:${index}`
      refs.set(id, { collection, index })
      steps.push(viewForItem(item, id, steps.length + 1))
    })
  }
  return {
    plan: {
      name: text(metadata?.name) ?? fallbackName,
      description: text(metadata?.description),
      versionLabel,
      steps,
    },
    refs,
  }
}

/** Applies only fields represented by the Canvas, retaining every other source field verbatim. */
export function applyCanvasPatch(
  sourceJson: string,
  refs: Map<string, CanvasItemRef>,
  stepId: string,
  patch: StepPatch,
): string | null {
  const parsed = parseDefinitionSource(sourceJson)
  const document = parsed.ok ? object(parsed.value) : null
  const ref = refs.get(stepId)
  if (!document || !ref) return null
  const items = document[ref.collection]
  if (!Array.isArray(items)) return null
  const item = object(items[ref.index])
  if (!item) return null
  if (patch.label !== undefined) item.name = patch.label
  if (patch.value !== undefined) {
    if (item.action === "ui.navigate") item.url = patch.value
    if (item.action === "ui.fill") item.value = patch.value
  }
  if (
    patch.expected !== undefined &&
    ["ui.assertText", "ui.assertValue", "ui.assertUrl", "ui.assertTitle"].includes(
      String(item.action),
    )
  ) {
    item.expected = patch.expected
  }
  return `${JSON.stringify(document, null, 2)}\n`
}

export function canvasIssues(findings: SchemaFinding[]): ValidationIssue[] {
  return findings.map((finding, index) => {
    const match = finding.jsonPointer.match(/^\/(steps|expectedOutcomes)\/(\d+)(?:\/(.+))?$/)
    const property = match?.[3]?.split("/")[0]
    return {
      id: `${finding.ruleId}-${index}`,
      stepId: match ? `${match[1]}:${match[2]}` : undefined,
      field:
        property === "name"
          ? "label"
          : property === "url" || property === "value"
            ? "value"
            : property === "expected"
              ? "expected"
              : property === "locator"
                ? "locator"
                : undefined,
      message: finding.message,
    }
  })
}
