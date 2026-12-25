// PREVIEW-ONLY fixtures. Never import from production integration code.
import type { LifecycleView, PlanView, ValidationIssue } from "./types"

export const FIXTURE_PLAN: PlanView = {
  name: "Checkout — guest purchase",
  description: "Guest adds an item and completes checkout.",
  versionLabel: "v2 draft",
  targetApp: "Northwind Web",
  steps: [
    { id: "s1", order: 1, action: "navigate", label: "Open storefront", value: "https://shop.northwind.example/" },
    { id: "s2", order: 2, action: "click", label: "Add first product to cart", locator: { strategy: "role", value: "button[name='Add to cart']" }, binding: { status: "resolved" } },
    { id: "s3", order: 3, action: "fill", label: "Enter shipping postcode", locator: { strategy: "css", value: "#shipping-postcode" }, value: "10115", binding: { status: "resolved" } },
    { id: "s4", order: 4, action: "fill", label: "Enter account password", locator: { strategy: "css", value: "#account-password" }, sensitive: true, sensitiveValueSet: true, binding: { status: "resolved" } },
    { id: "s5", order: 5, action: "click", label: "Place order", locator: { strategy: "role", value: "button[name='Place order']" }, binding: { status: "resolved" } },
    { id: "s6", order: 6, action: "assert", label: "Order confirmation is shown", locator: { strategy: "text", value: "Thank you for your order" }, expected: "Confirmation heading is visible", binding: { status: "resolved" } },
  ],
}

export const FIXTURE_LIFECYCLE: LifecycleView = {
  label: "Draft", tone: "neutral", editable: true, canConfirm: true, confirmLabel: "Submit for Review",
}

export const FIXTURE_ISSUES: ValidationIssue[] = [
  { id: "i1", stepId: "s6", field: "expected", message: "Expected result is required for assertions." },
]
