import test from "node:test"
import assert from "node:assert/strict"
import React from "react"
import {
  actAsync,
  button,
  cleanup,
  click,
  doubleClick,
  flush,
  mount,
  optionalButton,
  pressKey,
  queryAll,
  setValue,
  stubFetch,
  textOf,
  type StubRoute,
} from "./harness"
import { TestDefinitionDetail } from "../TestDefinitionDetail"
import {
  CLIENT_ID,
  CLIENT_NAME,
  DEFINITION_ID,
  PATHS,
  RUN_ID,
  VALID_SOURCE,
  VERSION_ID,
  details,
  executionResult,
  invalidReport,
  runDetails,
  validReport,
  version,
  versionSummary,
} from "./fixtures"
import type { TestDefinitionStatus } from "../../../lib/api"

/** Routes that answer the two GETs the detail view always makes. */
function baseRoutes(status: TestDefinitionStatus, extra: Partial<Parameters<typeof version>[1]> = {}): StubRoute[] {
  return [
    { match: PATHS.version, method: "GET", json: version(status, extra) },
    { match: PATHS.definition, method: "GET", json: details(status) },
  ]
}

async function renderDetail(
  routes: StubRoute[],
  overrides: Partial<Parameters<typeof TestDefinitionDetail>[0]> = {},
) {
  const stub = stubFetch(routes)
  const view = await mount(
    React.createElement(TestDefinitionDetail, {
      clientId: CLIENT_ID,
      clientName: CLIENT_NAME,
      definitionId: DEFINITION_ID,
      isAdmin: true,
      onBack: () => {},
      onUnauthorized: () => {},
      ...overrides,
    }),
  )
  await flush(5)
  return { ...view, stub }
}

function editor(root: ParentNode): HTMLTextAreaElement {
  const found = root.querySelector<HTMLTextAreaElement>("#testdef-source-editor")
  if (!found) throw new Error("The source editor is not rendered")
  return found
}

function actionButton(root: ParentNode, action: string): HTMLButtonElement | null {
  return root.querySelector<HTMLButtonElement>(`button[data-action="${action}"]`)
}

/** The structured Action / Expected-result rows the DRAFT editor renders. */
function actionRows(root: ParentNode): HTMLElement[] {
  return queryAll(root, '[data-testid^="action-row-"]')
}
function outcomeRows(root: ParentNode): HTMLElement[] {
  return queryAll(root, '[data-testid^="outcome-row-"]')
}
function testid(root: ParentNode, id: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(`[data-testid="${id}"]`)
  if (!el) throw new Error(`No element with data-testid="${id}"`)
  return el
}
/** The open ConfirmDialog's primary (danger) button, or null when none is open. */
function confirmActionButton(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>('[data-confirm-action="true"]')
}
/** The parsed definition currently in the source editor. */
function editorDoc(root: ParentNode): { steps: unknown[]; expectedOutcomes: unknown[] } {
  return JSON.parse(editor(root).value)
}

test("Test Definition detail, editor and lifecycle", async (t) => {
  let restore: (() => void) | null = null
  t.afterEach(() => {
    restore?.()
    restore = null
    cleanup()
  })

  await t.test("9. A DRAFT is editable and saves with the server's version lock", async () => {
    const saved = { definitionId: DEFINITION_ID, versionId: VERSION_ID, versionNumber: 1, status: "DRAFT", versionLock: 2, updated: true }
    const view = await renderDetail([
      { match: PATHS.version, method: "PUT", json: saved },
      ...baseRoutes("DRAFT"),
    ])
    restore = view.stub.restore

    const area = editor(view.container)
    assert.equal(area.disabled, false)
    assert.equal(area.readOnly, false)

    const next = VALID_SOURCE.replace("Checkout happy path", "Checkout happy path v2")
    await setValue(area, next)
    assert.match(textOf(view.container), /Unsaved changes/)

    await click(button(view.container, "Save draft"))
    await flush(5)

    const put = view.stub.requests.find((r) => r.method === "PUT")
    assert.ok(put, "saving must PUT the version")
    assert.deepEqual(put.body, { versionLock: 1, sourceJson: next, schemaVersion: "1.0" })
    // The server is re-read after a save rather than the UI assuming success.
    assert.ok(view.stub.requests.filter((r) => r.method === "GET").length >= 4)
  })

  await t.test("9b. A dirty draft can be discarded back to the server's copy", async () => {
    const view = await renderDetail(baseRoutes("DRAFT"))
    restore = view.stub.restore

    await setValue(editor(view.container), '{"schemaVersion":"1.0"}')
    assert.match(textOf(view.container), /Unsaved changes/)

    await click(button(view.container, "Discard changes"))
    assert.equal(editor(view.container).value, VALID_SOURCE)
    assert.ok(!textOf(view.container).includes("Unsaved changes"))
  })

  await t.test("9c. Broken JSON is refused before the request is made", async () => {
    const view = await renderDetail(baseRoutes("DRAFT"))
    restore = view.stub.restore

    await setValue(editor(view.container), "{ not json")
    await click(button(view.container, "Save draft"))
    await flush()

    assert.equal(view.stub.requests.filter((r) => r.method === "PUT").length, 0)
    assert.ok(view.container.querySelector("#testdef-draft-error"))
  })

  await t.test("9d. Deleting the first Action removes it and persists via the existing PUT", async () => {
    const saved = { definitionId: DEFINITION_ID, versionId: VERSION_ID, versionNumber: 1, status: "DRAFT", versionLock: 2, updated: true }
    const view = await renderDetail([
      { match: PATHS.version, method: "PUT", json: saved },
      ...baseRoutes("DRAFT"),
    ])
    restore = view.stub.restore

    assert.equal(actionRows(view.container).length, 3, "three actions to begin with")

    await click(testid(view.container, "delete-action-0"))
    await click(confirmActionButton()!) // confirm the danger dialog
    await flush(3)

    const doc = editorDoc(view.container)
    assert.equal(doc.steps.length, 2, "the deleted action is gone from the draft")
    assert.equal((doc.steps[0] as { action: string }).action, "ui.fill", "the fill is now first")
    assert.equal(doc.expectedOutcomes.length, 1, "expected results are untouched")

    await click(button(view.container, "Save draft"))
    await flush(5)

    const put = view.stub.requests.find((r) => r.method === "PUT")
    assert.ok(put, "the delete persists through the existing draft PUT")
    const body = put.body as { sourceJson: string; versionLock: number; schemaVersion: string }
    const sent = JSON.parse(body.sourceJson) as { steps: { action: string }[] }
    assert.equal(sent.steps.length, 2)
    assert.equal(sent.steps.some((s) => s.action === "ui.navigate"), false)
    assert.equal(body.versionLock, 1, "the server's optimistic lock is reused")
  })

  await t.test("9e. Deleting a middle Action keeps the surrounding actions and renumbers", async () => {
    const view = await renderDetail(baseRoutes("DRAFT"))
    restore = view.stub.restore

    await click(testid(view.container, "delete-action-1")) // the ui.fill
    await click(confirmActionButton()!)
    await flush(3)

    const doc = editorDoc(view.container)
    assert.deepEqual(
      doc.steps.map((s) => (s as { action: string }).action),
      ["ui.navigate", "ui.click"],
    )
    // Rows renumber from the array index: two rows remain, the first is the navigate.
    assert.equal(actionRows(view.container).length, 2)
    assert.match(textOf(testid(view.container, "action-row-0")), /1.*UI_NAVIGATE/)
  })

  await t.test("9f. Deleting the last Action leaves the earlier actions intact", async () => {
    const view = await renderDetail(baseRoutes("DRAFT"))
    restore = view.stub.restore

    await click(testid(view.container, "delete-action-2")) // the ui.click
    await click(confirmActionButton()!)
    await flush(3)

    const doc = editorDoc(view.container)
    assert.deepEqual(
      doc.steps.map((s) => (s as { action: string }).action),
      ["ui.navigate", "ui.fill"],
    )
  })

  await t.test("9g. Deleting an Expected result removes only the assertion, not any Action", async () => {
    const view = await renderDetail(baseRoutes("DRAFT"))
    restore = view.stub.restore

    assert.equal(outcomeRows(view.container).length, 1)

    await click(testid(view.container, "delete-outcome-0"))
    await click(confirmActionButton()!)
    await flush(3)

    const doc = editorDoc(view.container)
    assert.equal(doc.steps.length, 3, "every Action survives an Expected-result deletion")
    assert.equal(doc.expectedOutcomes.length, 0, "only the expected result was removed")
  })

  await t.test("9h. Cancelling a delete leaves the draft unchanged", async () => {
    const view = await renderDetail(baseRoutes("DRAFT"))
    restore = view.stub.restore

    await click(testid(view.container, "delete-action-0"))
    const dialog = document.querySelector('[role="dialog"]')
    assert.ok(dialog, "the confirmation dialog opens")
    await click(dialog!.querySelector("button")!) // the first button is Cancel
    await flush(3)

    assert.equal(document.querySelector('[role="dialog"]'), null, "the dialog closes")
    assert.equal(editorDoc(view.container).steps.length, 3, "nothing was deleted")
    assert.equal(view.stub.requests.filter((r) => r.method === "PUT").length, 0)
  })

  await t.test("9i. A failed save keeps the deleted state and surfaces the error", async () => {
    const view = await renderDetail([
      { match: PATHS.version, method: "PUT", networkError: true },
      ...baseRoutes("DRAFT"),
    ])
    restore = view.stub.restore

    await click(testid(view.container, "delete-action-0"))
    await click(confirmActionButton()!)
    await flush(3)
    await click(button(view.container, "Save draft"))
    await flush(5)

    assert.ok(
      view.stub.requests.some((r) => r.method === "PUT"),
      "the save was attempted",
    )
    assert.match(textOf(document.body), /Could not save the draft/)
    assert.equal(editorDoc(view.container).steps.length, 2, "the local deletion is preserved after a failed save")
  })

  await t.test("9j. A READY (active) version exposes no delete controls", async () => {
    const view = await renderDetail(baseRoutes("READY"))
    restore = view.stub.restore

    assert.equal(editor(view.container).readOnly, true, "content is read-only once out of DRAFT")
    assert.equal(actionRows(view.container).length, 0, "no structured Action rows for a non-DRAFT version")
    assert.equal(
      queryAll(view.container, '[data-testid^="delete-action-"]').length,
      0,
      "no per-Action delete controls on a READY/active version",
    )
    assert.equal(
      queryAll(view.container, '[data-testid^="delete-outcome-"]').length,
      0,
      "no per-Expected-result delete controls on a READY/active version",
    )
  })

  await t.test("10. A 409 on save preserves local edits until the user explicitly reloads", async () => {
    const view = await renderDetail([
      {
        match: PATHS.version,
        method: "PUT",
        status: 409,
        json: { error: "Version 1 is VALIDATED and cannot be edited. Create a new version instead." },
      },
      ...baseRoutes("DRAFT"),
    ])
    restore = view.stub.restore

    await setValue(editor(view.container), VALID_SOURCE.replace("Checkout", "Changed"))
    const getsBefore = view.stub.requests.filter((r) => r.method === "GET").length
    await click(button(view.container, "Save draft"))
    await flush(6)

    assert.match(textOf(document.body), /cannot be edited/)
    assert.match(editor(view.container).value, /Changed/)
    assert.equal(
      view.stub.requests.filter((r) => r.method === "GET").length,
      getsBefore,
      "a conflict must not overwrite the local draft automatically",
    )
    await click(button(view.container, "Reload latest"))
    await flush(5)
    assert.ok(view.stub.requests.filter((r) => r.method === "GET").length > getsBefore)
  })

  await t.test("11. Validate reports the engine's report and the new status", async () => {
    const view = await renderDetail([
      // The initial read is a DRAFT; after validating, the engine reports VALIDATED
      // with the report it persisted.
      { match: PATHS.version, method: "GET", json: version("DRAFT"), once: true },
      { match: PATHS.definition, method: "GET", json: details("DRAFT"), once: true },
      {
        match: `${PATHS.version}/validate`,
        method: "POST",
        json: { definitionId: DEFINITION_ID, versionId: VERSION_ID, versionNumber: 1, status: "VALIDATED", valid: true, validationReport: validReport() },
      },
      { match: PATHS.version, method: "GET", json: version("VALIDATED", { validationReportJson: JSON.stringify(validReport()) }) },
      { match: PATHS.definition, method: "GET", json: details("VALIDATED") },
    ])
    restore = view.stub.restore

    const validate = actionButton(view.container, "validate")
    assert.ok(validate)
    assert.equal(validate.disabled, false, "a DRAFT must be validatable")
    await click(validate)
    await flush(6)

    assert.ok(view.stub.requests.some((r) => r.url.endsWith("/validate") && r.method === "POST"))
    assert.match(textOf(view.container), /Engine validation/)
    assert.match(textOf(view.container), /No problems found/)
    // The status shown comes from the re-read, not from an optimistic guess.
    assert.ok(view.container.querySelector('[data-testid="testdef-status-VALIDATED"]'))
  })

  await t.test("12. A failing validation keeps DRAFT and lists the findings", async () => {
    const view = await renderDetail([
      {
        match: `${PATHS.version}/validate`,
        method: "POST",
        json: { definitionId: DEFINITION_ID, versionId: VERSION_ID, versionNumber: 1, status: "DRAFT", valid: false, validationReport: invalidReport() },
      },
      { match: PATHS.version, method: "GET", json: version("DRAFT", { validationReportJson: JSON.stringify(invalidReport()) }) },
      { match: PATHS.definition, method: "GET", json: details("DRAFT") },
    ])
    restore = view.stub.restore

    await click(actionButton(view.container, "validate")!)
    await flush(6)

    const body = textOf(view.container)
    assert.match(body, /url is required for ui\.navigate/)
    assert.match(body, /1 error/)
    assert.ok(
      queryAll(view.container, "code").some((c) => c.textContent === "/steps/0/url"),
      "the engine's JSON pointer is shown so the author can find the node",
    )
    // The version is still a DRAFT, so it stays editable.
    assert.equal(editor(view.container).disabled, false)
    assert.ok(view.container.querySelector('[data-testid="testdef-status-DRAFT"]'))
  })

  await t.test("13. A trial sends one idempotency key and renders the run", async () => {
    const view = await renderDetail([
      { match: `${PATHS.version}/trial`, method: "POST", json: executionResult("TRIAL") },
      ...baseRoutes("VALIDATED"),
    ])
    restore = view.stub.restore

    await click(actionButton(view.container, "trial")!)
    await flush(6)

    const trial = view.stub.requests.find((r) => r.url.endsWith("/trial"))
    assert.ok(trial)
    const key = trial.headers["Idempotency-Key"]
    assert.ok(key && key.length >= 32, "a trial must carry a generated idempotency key")

    const body = textOf(view.container)
    assert.match(body, /Run result/)
    assert.match(body, /run-def-abc123|#512/)
    assert.ok(view.container.querySelector('[data-testid="testdef-run-status-PASSED"]'))
    assert.match(body, /UI_NAVIGATE/)
    assert.match(body, /Expected outcome/)
    // A fresh execution has no artifact list; the panel says so rather than
    // claiming the run produced no evidence.
    assert.match(body, /Refresh the run to list it/)
  })

  await t.test("14. A failed trial shows the failure and its sanitized reason", async () => {
    const failed = executionResult("TRIAL", {
      status: "FAILED",
      terminatingReasonCode: "ASSERTION_FAILED",
      outcomeResults: [
        {
          stepIndex: 0,
          stepAddress: "expectedOutcomes[0]",
          opcode: "UI_ASSERT_TEXT",
          status: "FAILED",
          reasonCode: "ASSERTION_FAILED",
          sanitizedMessage: "Expected \"Thank you\" but found \"Payment declined\"",
          expectedValue: "Thank you",
          actualValue: "Payment declined",
          effectiveTimeoutMs: 10000,
          elapsedMs: 120,
          screenshotPath: "step-0.png",
        },
      ],
    })
    const view = await renderDetail([
      { match: `${PATHS.version}/trial`, method: "POST", json: failed },
      ...baseRoutes("VALIDATED"),
    ])
    restore = view.stub.restore

    await click(actionButton(view.container, "trial")!)
    await flush(6)

    assert.ok(view.container.querySelector('[data-testid="testdef-run-status-FAILED"]'))
    assert.match(textOf(view.container), /Payment declined/)
    assert.match(textOf(view.container), /ASSERTION_FAILED/)
  })

  await t.test("15. A trial that errors surfaces a safe message and no run", async () => {
    const view = await renderDetail([
      {
        match: `${PATHS.version}/trial`,
        method: "POST",
        status: 500,
        json: { error: "java.sql.SQLException at engine.Repo.insert(Repo.java:118)" },
      },
      ...baseRoutes("VALIDATED"),
    ])
    restore = view.stub.restore

    await click(actionButton(view.container, "trial")!)
    await flush(6)

    const shown = textOf(document.body)
    assert.ok(!shown.includes("SQLException"), "no server internals may reach the screen")
    assert.ok(!shown.includes("Repo.java"))
    assert.ok(!shown.includes("Run result"), "a failed dispatch must not render a run")
  })

  await t.test("16. Two rapid clicks on Run trial dispatch exactly one execution", async () => {
    let resolveTrial: ((value: Response) => void) | null = null
    const trialCalls: { key: string | undefined }[] = []
    const original = globalThis.fetch
    restore = () => {
      globalThis.fetch = original
    }
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      const url = String(input)
      const method = (init?.method ?? "GET").toUpperCase()
      if (method === "GET") {
        const json = url.includes("/versions/") ? version("VALIDATED") : details("VALIDATED")
        return new Response(JSON.stringify(json), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      }
      trialCalls.push({ key: (init?.headers as Record<string, string>)?.["Idempotency-Key"] })
      return new Promise<Response>((resolve) => {
        resolveTrial = resolve
      })
    }) as typeof fetch

    const view = await mount(
      React.createElement(TestDefinitionDetail, {
        clientId: CLIENT_ID,
        clientName: CLIENT_NAME,
        definitionId: DEFINITION_ID,
        isAdmin: true,
        onBack: () => {},
        onUnauthorized: () => {},
      }),
    )
    await flush(5)

    await doubleClick(actionButton(view.container, "trial")!)
    assert.equal(trialCalls.length, 1, "a double click must produce one run, not two")

    // A third click while the request is still in flight is refused as well.
    await click(actionButton(view.container, "trial")!)
    assert.equal(trialCalls.length, 1)

    await actAsync(() => {
      resolveTrial?.(
        new Response(JSON.stringify(executionResult("TRIAL")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
    })
    assert.match(textOf(view.container), /Run result/)
  })

  await t.test("17. A replayed trial is presented as the original run, not a new one", async () => {
    const view = await renderDetail([
      // The engine answers a completed key with the stored run-details shape.
      { match: `${PATHS.version}/trial`, method: "POST", json: runDetails() },
      ...baseRoutes("VALIDATED"),
    ])
    restore = view.stub.restore

    await click(actionButton(view.container, "trial")!)
    await flush(6)

    const body = textOf(view.container)
    assert.match(body, /Replayed result/)
    assert.match(body, /run-def-abc123/)
    // The stored run carries its evidence, so the artifact list is real here.
    assert.match(body, /step-0\.png/)
  })

  await t.test("29. After a network failure the retry reuses the same idempotency key", async () => {
    const keys: (string | undefined)[] = []
    let failNext = true
    const original = globalThis.fetch
    restore = () => {
      globalThis.fetch = original
    }
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      const url = String(input)
      const method = (init?.method ?? "GET").toUpperCase()
      if (method === "GET") {
        const json = url.includes("/versions/") ? version("VALIDATED") : details("VALIDATED")
        return new Response(JSON.stringify(json), { status: 200, headers: { "Content-Type": "application/json" } })
      }
      keys.push((init?.headers as Record<string, string>)?.["Idempotency-Key"])
      if (failNext) {
        failNext = false
        // The request left, but no response came back: the outcome is unknown.
        throw new TypeError("Failed to fetch")
      }
      return new Response(JSON.stringify(runDetails()), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    }) as typeof fetch

    const view = await mount(
      React.createElement(TestDefinitionDetail, {
        clientId: CLIENT_ID,
        clientName: CLIENT_NAME,
        definitionId: DEFINITION_ID,
        isAdmin: true,
        onBack: () => {},
        onUnauthorized: () => {},
      }),
    )
    await flush(5)

    await click(actionButton(view.container, "trial")!)
    await flush(6)
    assert.equal(keys.length, 1)

    await click(actionButton(view.container, "trial")!)
    await flush(6)

    assert.equal(keys.length, 2)
    assert.equal(keys[0], keys[1], "the retry must replay the same operation, not start a second run")
    assert.match(textOf(view.container), /Replayed result/)
  })

  await t.test("18. An admin sees the admin-only steps in the states that allow them", async () => {
    const view = await renderDetail(baseRoutes("VALIDATED"))
    restore = view.stub.restore

    assert.ok(actionButton(view.container, "approve"), "approve is an admin control")
    assert.equal(actionButton(view.container, "approve")!.disabled, false)
    assert.ok(actionButton(view.container, "proving"), "proving is visible even before APPROVED")
    assert.equal(actionButton(view.container, "proving")!.disabled, true)
    assert.equal(actionButton(view.container, "trial")!.disabled, false)

    // A disabled control explains itself instead of silently doing nothing.
    const reason = view.container.querySelector("#testdef-reason-proving")
    assert.ok(reason)
    assert.match(textOf(reason), /Not available while this version is Validated/)
    assert.equal(actionButton(view.container, "proving")!.getAttribute("aria-describedby"), "testdef-reason-proving")
  })

  await t.test("19. A non-admin never sees approve, proving or archive", async () => {
    const view = await renderDetail(baseRoutes("APPROVED"), { isAdmin: false })
    restore = view.stub.restore

    assert.equal(actionButton(view.container, "approve"), null)
    assert.equal(actionButton(view.container, "proving"), null)
    assert.equal(actionButton(view.container, "archive"), null)
    // What they may still do stays available.
    assert.ok(actionButton(view.container, "trial"))
    assert.equal(actionButton(view.container, "trial")!.disabled, false)
    assert.ok(actionButton(view.container, "newVersion"))
  })

  await t.test("20. Approve is confirmed first, then re-read from the server", async () => {
    const view = await renderDetail([
      { match: PATHS.version, method: "GET", json: version("VALIDATED"), once: true },
      { match: PATHS.definition, method: "GET", json: details("VALIDATED"), once: true },
      {
        match: `${PATHS.version}/approve`,
        method: "POST",
        json: { definitionId: DEFINITION_ID, versionId: VERSION_ID, versionNumber: 1, status: "APPROVED" },
      },
      { match: PATHS.version, method: "GET", json: version("APPROVED") },
      { match: PATHS.definition, method: "GET", json: details("APPROVED") },
    ])
    restore = view.stub.restore

    await click(actionButton(view.container, "approve")!)
    // Nothing is sent until the dialog is confirmed.
    assert.equal(view.stub.requests.filter((r) => r.method === "POST").length, 0)

    const dialog = document.body.querySelector('[role="dialog"]')
    assert.ok(dialog, "a sensitive step must ask first")
    assert.match(textOf(dialog), /Approve this version\?/)

    await click(button(dialog, "Approve"))
    await flush(6)

    assert.ok(view.stub.requests.some((r) => r.url.endsWith("/approve") && r.method === "POST"))
    assert.ok(view.container.querySelector('[data-testid="testdef-status-APPROVED"]'))
    assert.equal(document.body.querySelector('[role="dialog"]'), null, "the dialog closes once it is done")
  })

  await t.test("A confirmation can be abandoned without sending anything", async () => {
    const view = await renderDetail(baseRoutes("VALIDATED"))
    restore = view.stub.restore

    await click(actionButton(view.container, "approve")!)
    const dialog = document.body.querySelector('[role="dialog"]')
    assert.ok(dialog)
    await click(button(dialog, "Cancel"))

    assert.equal(document.body.querySelector('[role="dialog"]'), null)
    assert.equal(view.stub.requests.filter((r) => r.method === "POST").length, 0)
  })

  await t.test("21. A passing proving run reports READY, taken from the engine", async () => {
    const view = await renderDetail([
      { match: PATHS.version, method: "GET", json: version("APPROVED"), once: true },
      { match: PATHS.definition, method: "GET", json: details("APPROVED"), once: true },
      {
        match: `${PATHS.version}/proving`,
        method: "POST",
        json: executionResult("PROVING", { becameReady: true, currentStatus: "READY" }),
      },
      { match: PATHS.version, method: "GET", json: version("READY", { provingRunId: RUN_ID }) },
      { match: PATHS.definition, method: "GET", json: details("READY") },
    ])
    restore = view.stub.restore

    await click(actionButton(view.container, "proving")!)
    const dialog = document.body.querySelector('[role="dialog"]')
    assert.ok(dialog)
    assert.match(textOf(dialog), /real environment/)
    await click(button(dialog, "Run proving"))
    await flush(6)

    const body = textOf(view.container)
    assert.match(body, /The proving run passed and the version is now READY/)
    assert.ok(view.container.querySelector('[data-testid="testdef-status-READY"]'))
    // READY has no control of its own — it is only ever a consequence.
    assert.equal(actionButton(view.container, "ready"), null)
    // The proving run is recorded against the version.
    assert.match(body, new RegExp(`#${RUN_ID}`))
  })

  await t.test("22. A failing proving run leaves the version APPROVED", async () => {
    const view = await renderDetail([
      { match: PATHS.version, method: "GET", json: version("APPROVED"), once: true },
      { match: PATHS.definition, method: "GET", json: details("APPROVED"), once: true },
      {
        match: `${PATHS.version}/proving`,
        method: "POST",
        json: executionResult("PROVING", {
          status: "FAILED",
          terminatingReasonCode: "ASSERTION_FAILED",
          becameReady: false,
          currentStatus: "APPROVED",
        }),
      },
      ...baseRoutes("APPROVED"),
    ])
    restore = view.stub.restore

    await click(actionButton(view.container, "proving")!)
    await click(button(document.body.querySelector('[role="dialog"]')!, "Run proving"))
    await flush(6)

    const body = textOf(view.container)
    assert.match(body, /did not pass, so the version stays APPROVED/)
    assert.ok(view.container.querySelector('[data-testid="testdef-status-APPROVED"]'))
    assert.equal(view.container.querySelector('[data-testid="testdef-status-READY"]'), null)
    assert.ok(view.container.querySelector('[data-testid="testdef-run-status-FAILED"]'))
    // Archive stays unavailable because the version never became READY.
    assert.equal(actionButton(view.container, "archive")!.disabled, true)
  })

  await t.test("23. Archive is a danger confirmation and freezes the definition", async () => {
    const view = await renderDetail([
      { match: PATHS.version, method: "GET", json: version("READY"), once: true },
      { match: PATHS.definition, method: "GET", json: details("READY"), once: true },
      {
        match: `${PATHS.version}/archive`,
        method: "POST",
        json: { definitionId: DEFINITION_ID, versionId: VERSION_ID, versionNumber: 1, status: "ARCHIVED", aggregateArchived: true },
      },
      { match: PATHS.version, method: "GET", json: version("ARCHIVED") },
      { match: PATHS.definition, method: "GET", json: details("ARCHIVED") },
    ])
    restore = view.stub.restore

    await click(actionButton(view.container, "archive")!)
    const dialog = document.body.querySelector('[role="dialog"]')
    assert.ok(dialog)
    assert.match(textOf(dialog), /permanent/)
    await click(button(dialog, "Archive"))
    await flush(6)

    assert.ok(view.stub.requests.some((r) => r.url.endsWith("/archive") && r.method === "POST"))
    assert.ok(view.container.querySelector('[data-testid="testdef-status-ARCHIVED"]'))
  })

  await t.test("24. An ARCHIVED definition is read-only and offers nothing", async () => {
    const view = await renderDetail(baseRoutes("ARCHIVED"))
    restore = view.stub.restore

    assert.equal(editor(view.container).disabled, true)
    assert.equal(editor(view.container).readOnly, true)
    assert.equal(optionalButton(view.container, "Save draft"), null)
    assert.equal(optionalButton(view.container, "Discard changes"), null)

    for (const action of ["validate", "trial", "approve", "proving", "archive", "newVersion", "activate"]) {
      const control = actionButton(view.container, action)
      if (control) assert.equal(control.disabled, true, `${action} must be disabled once archived`)
    }
    // Add to Flow is hidden entirely for an archived definition.
    assert.equal(actionButton(view.container, "addToFlow"), null)
    assert.match(textOf(view.container), /archived and cannot be changed or executed/)
  })

  await t.test("Draft-Activation: a reviewed test can be activated, and the marker is shown", async () => {
    const activatedDetails = {
      ...details("DRAFT"),
      activatedAt: "2026-08-30T12:00:00Z",
      activatedBy: 11,
      activeVersionId: VERSION_ID,
    }
    const view = await renderDetail([
      {
        match: `${PATHS.version}/activate`,
        method: "POST",
        json: {
          definitionId: DEFINITION_ID,
          activeVersionId: VERSION_ID,
          versionNumber: 1,
          activatedAt: "2026-08-30T12:00:00Z",
          activatedBy: 11,
          versionStatus: "DRAFT",
          active: true,
          alreadyActive: false,
        },
      },
      // Version route first: PATHS.version contains PATHS.definition as a substring, so the
      // version GET must be matched before the definition GET. The initial load is a plain DRAFT;
      // only the post-activation reload is activated.
      { match: PATHS.version, method: "GET", json: version("DRAFT") },
      { match: PATHS.definition, method: "GET", json: details("DRAFT"), once: true },
      { match: PATHS.definition, method: "GET", json: activatedDetails },
    ])
    restore = view.stub.restore

    const activate = actionButton(view.container, "activate")
    assert.ok(activate, "a DRAFT that is not yet active must offer Activate")
    assert.equal(activate.disabled, false, "activation needs no admin, flow or proving")

    await click(activate)
    await flush(6)

    const post = view.stub.requests.find((r) => r.method === "POST" && r.url.endsWith("/activate"))
    assert.ok(post, "clicking Activate must POST the version's activate route")
    assert.ok(
      view.container.querySelector('[data-testid="testdef-active-badge"]'),
      "the ACTIVE marker must be shown after activation",
    )
  })

  await t.test("Draft-Activation: an already-active test disables the Activate control", async () => {
    const activeDetails = {
      ...details("DRAFT"),
      activatedAt: "2026-08-30T12:00:00Z",
      activatedBy: 11,
      activeVersionId: VERSION_ID,
    }
    const view = await renderDetail([
      { match: PATHS.version, method: "GET", json: version("DRAFT") },
      { match: PATHS.definition, method: "GET", json: activeDetails },
    ])
    restore = view.stub.restore

    const activate = actionButton(view.container, "activate")
    assert.ok(activate)
    assert.equal(activate.disabled, true, "an already-active test must not offer a duplicate activation")
  })

  await t.test("Draft-Activation: Add to Flow opens a dialog offering existing and new flow", async () => {
    const view = await renderDetail([
      ...baseRoutes("DRAFT"),
      { match: `/dashboard-api/clients/${CLIENT_ID}`, method: "GET", json: {
        client: { id: CLIENT_ID, client_name: CLIENT_NAME },
        flows: [
          { id: 300, flow_name: "Checkout", is_active: true, scheduler_id: null, cron_expression: null, scheduler_active: null, webhook_url: null, only_tests: null, next_run_at: null, last_run_at: null, is_running: null },
        ],
      } },
    ])
    restore = view.stub.restore

    const add = actionButton(view.container, "addToFlow")
    assert.ok(add, "a non-archived definition must offer Add to Flow")
    await click(add)
    await flush(5)

    // The modal renders through a portal to document.body, not inside the detail container.
    assert.ok(
      document.querySelector('[data-testid="add-to-flow-mode-existing"]'),
      "the dialog must offer the existing-flow choice",
    )
    assert.ok(
      document.querySelector('[data-testid="add-to-flow-mode-new"]'),
      "the dialog must offer the create-new-flow choice",
    )
  })
})
