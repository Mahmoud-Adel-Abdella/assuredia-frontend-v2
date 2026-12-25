import assert from "node:assert/strict"
import test from "node:test"
import {
  applyCanvasPatch,
  canvasIssues,
  canvasPlanFromSource,
} from "../testPlanCanvasAdapter"

const SOURCE = JSON.stringify({
  schemaVersion: "1.1",
  metadata: { name: "Sign in" },
  variables: { account: { sensitive: true } },
  steps: [
    { id: "open", action: "ui.navigate", name: "Open sign in", url: "/sign-in" },
    { id: "secret", action: "ui.fill", name: "Enter password", locator: { strategy: "label", value: "Password" }, value: "${config.password}" },
    { id: "request", action: "api.request", name: "Profile request", method: "GET", url: "/api/profile", headers: { Accept: "application/json" } },
  ],
  expectedOutcomes: [{ id: "title", action: "ui.assertTitle", name: "Title", expected: "Home" }],
}, null, 2)

test("Canvas adapter presents canonical source without exposing a sensitive fill value", () => {
  const canvas = canvasPlanFromSource(SOURCE, "Fallback", "v1")
  assert.ok(canvas)
  assert.equal(canvas.plan.steps.length, 4)
  assert.equal(canvas.plan.steps[0].action, "navigate")
  assert.equal(canvas.plan.steps[1].sensitive, true)
  assert.equal(canvas.plan.steps[1].value, undefined)
  assert.equal(canvas.plan.steps[1].binding?.status, "unknown")
  assert.equal(canvas.plan.steps[2].action, "other")
  assert.equal(JSON.stringify(canvas.plan).includes("${config.password}"), false)
})

test("Canvas adapter patches only supported fields and retains canonical fields", () => {
  const canvas = canvasPlanFromSource(SOURCE, "Fallback")
  assert.ok(canvas)
  const next = applyCanvasPatch(SOURCE, canvas.refs, "steps:0", { value: "/welcome", label: "Open welcome" })
  assert.ok(next)
  const document = JSON.parse(next)
  assert.equal(document.steps[0].url, "/welcome")
  assert.equal(document.steps[0].name, "Open welcome")
  assert.deepEqual(document.steps[2].headers, { Accept: "application/json" })
  assert.deepEqual(document.variables, { account: { sensitive: true } })

  const replacement = applyCanvasPatch(next, canvas.refs, "steps:1", { value: "replacement" })
  assert.ok(replacement)
  assert.equal(JSON.parse(replacement).steps[1].value, "replacement")
})

test("Canvas adapter maps validation pointers to the selected canvas item", () => {
  assert.deepEqual(canvasIssues([
    { ruleId: "E", code: "SCHEMA_INVALID", jsonPointer: "/steps/1/locator/value", message: "Bad locator" },
    { ruleId: "O", code: "SCHEMA_INVALID", jsonPointer: "/expectedOutcomes/0/expected", message: "Expected value required" },
  ]), [
    { id: "E-0", stepId: "steps:1", field: "locator", message: "Bad locator" },
    { id: "O-1", stepId: "expectedOutcomes:0", field: "expected", message: "Expected value required" },
  ])
})
