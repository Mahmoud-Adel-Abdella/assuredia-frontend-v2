import test from "node:test"
import assert from "node:assert/strict"
import React from "react"
import "../../testdefinitions/__tests__/domEnvironment"
import { button, cleanup, click, flush, mount, textOf, stubFetch } from "../../testdefinitions/__tests__/harness"
import { CreateTestPage } from "../../CreateTestPage"
import { setToken } from "../../../lib/api"

const CLIENT_ID = 7
const ACTIVE_KEY = `assuredia.browserAgent.activeRun.${CLIENT_ID}`

test("a reload during an active run reattaches to the durable run and can cancel it", async (t) => {
  setToken("browser-agent-ui-test")
  window.sessionStorage.clear()
  window.sessionStorage.setItem(ACTIVE_KEY, "run-1")
  t.afterEach(() => {
    cleanup()
    window.sessionStorage.clear()
  })

  const stub = stubFetch([
    {
      match: `/dashboard-api/clients/${CLIENT_ID}/browser-agent/runs/run-1/cancel`,
      method: "POST",
      json: { runId: "run-1", state: "CANCELLED" },
    },
    {
      match: `/dashboard-api/clients/${CLIENT_ID}/browser-agent/runs/run-1`,
      method: "GET",
      json: {
        runId: "run-1",
        state: "EXPLORING",
        intent: "Open the catalog page",
        actionCount: 2,
        blockedCode: null,
        draft: null,
        events: [
          { id: 1, type: "EXPLORING", message: "Starting local fixture exploration", details: null, createdAt: "2026-12-25T12:00:00Z" },
          { id: 2, type: "ACTION", message: "Opened the registered fixture", details: "http://127.0.0.1:18771", createdAt: "2026-12-25T12:00:00Z" },
          { id: 3, type: "OBSERVATION", message: "Fixture page observed", details: "Local catalog ready", createdAt: "2026-12-25T12:00:03Z" },
        ],
      },
    },
    {
      match: `/dashboard-api/clients/${CLIENT_ID}`,
      method: "GET",
      json: { client: { id: CLIENT_ID, client_name: "Fixture", base_url: "http://127.0.0.1:18771" }, flows: [] },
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
    await flush(10)

    assert.ok(stub.requests.some((request) =>
      request.method === "GET" && request.url.includes("/browser-agent/runs/run-1")))
    assert.equal(stub.requests.some((request) =>
      request.method === "POST" && request.url.endsWith("/browser-agent/runs")), false,
      "reload must reattach, not start a second run")
    assert.ok(textOf(view.container).includes("Fixture page observed"))
    assert.ok(textOf(view.container).includes("Exploring"))

    await click(button(view.container, "Cancel run"))
    await flush(8)

    const cancel = stub.requests.find((request) =>
      request.method === "POST" && request.url.includes("/browser-agent/runs/run-1/cancel"))
    assert.ok(cancel, "the resumed run can be cancelled")
    assert.equal(window.sessionStorage.getItem(ACTIVE_KEY), null)
    assert.ok(textOf(view.container).includes("Exploration cancelled"))
  } finally {
    stub.restore()
  }
})
