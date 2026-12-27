import test from "node:test"
import assert from "node:assert/strict"
import React from "react"
import "../../testdefinitions/__tests__/domEnvironment"
import { button, cleanup, click, flush, mount, setValue, stubFetch, textOf } from "../../testdefinitions/__tests__/harness"
import { CreateTestPage } from "../../CreateTestPage"
import { setToken } from "../../../lib/api"

const CLIENT_ID = 7

test("AI Test Builder entry starts Browser Agent with its existing safe UI composer", async (t) => {
  setToken("browser-agent-ui-test")
  t.afterEach(() => cleanup())

  const stub = stubFetch([
    {
      match: `/dashboard-api/clients/${CLIENT_ID}/browser-agent/runs/run-1`,
      method: "GET",
      json: {
        runId: "run-1",
        state: "BLOCKED",
        intent: "Check product search and filters",
        actionCount: 1,
        blockedCode: "WRITE_BLOCKED",
        draft: null,
        events: [],
      },
    },
    {
      match: `/dashboard-api/clients/${CLIENT_ID}`,
      method: "GET",
      json: { client: { id: CLIENT_ID, client_name: "Fixture", base_url: "http://127.0.0.1:4173" }, flows: [] },
    },
    {
      match: `/dashboard-api/clients/${CLIENT_ID}/browser-agent/runs`,
      method: "POST",
      json: { runId: "run-1", state: "QUEUED" },
    },
  ])

  try {
    const view = await mount(React.createElement(CreateTestPage, {
      clientId: CLIENT_ID,
      onOpenDefinition: () => {},
      onViewDrafts: () => {},
      onViewRequests: () => {},
      onUnauthorized: () => {},
      onOpenSettingsCredentials: () => {},
    }))
    await flush()

    const credential = button(view.container, "Add credential")
    assert.equal(credential.disabled, true)
    assert.equal(button(view.container, "Backend Check").disabled, true)
    assert.equal(button(view.container, "End-to-End").disabled, true)
    assert.ok(button(view.container, "Test product search and filters"))
    assert.equal(view.container.textContent?.includes("Verify user sign-in"), false)
    assert.equal(view.container.textContent?.includes("Test checkout flow"), false)
    assert.ok(view.container.textContent?.includes("Other ways to create a test"))
    assert.ok(view.container.textContent?.includes("Advanced Options"))

    const intent = view.container.querySelector<HTMLTextAreaElement>("#ai-intent-textarea")
    assert.ok(intent)
    await setValue(intent, "Check product search and filters")
    await click(button(view.container, "Build Test"))
    await flush(8)

    const start = stub.requests.find((request) =>
      request.url.includes("/browser-agent/runs") && request.method === "POST")
    assert.ok(start, "Build Test starts a Browser Agent run")
    assert.deepEqual(start.body, { intent: "Check product search and filters" })
    assert.equal(stub.requests.some((request) => request.url.includes("/test-plans")), false)
    assert.equal(stub.requests.some((request) => request.url.includes("/credentials")), false)
    assert.ok(textOf(view.container).includes("blocked"), "the run replaces the start screen with its Browser Agent state")
    view.unmount()
  } finally {
    stub.restore()
  }
})
