import test from "node:test"
import assert from "node:assert/strict"
import {
  apiCancelBrowserAgentRun,
  apiStartBrowserAgent,
  browserAgentApiErrorExamples,
  browserAgentRunStateExamples,
} from "./browserAgent"

test("Part A API examples cover every persisted run state and every draft has an observed assertion", () => {
  assert.deepEqual(
    Object.values(browserAgentRunStateExamples).map((run) => run.state).sort(),
    ["BLOCKED", "CANCELLED", "DRAFT", "EXPLORING", "QUEUED"],
  )
  const draft = browserAgentRunStateExamples.draft
  assert.equal(draft.draft?.status, "DRAFT")
  assert.ok(draft.draft?.assertions.length)
  assert.equal(draft.draft?.assertions[0]?.observed, true)
  assert.equal(browserAgentRunStateExamples.blocked.draft, null)
})

test("Browser Agent start and cancel send the typed Part A request routes", async () => {
  const previousFetch = globalThis.fetch
  const calls: Array<{ url: string; method: string; body?: unknown }> = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    })
    return new Response(JSON.stringify({ runId: "11111111-1111-4111-8111-111111111111", state: "QUEUED" }), {
      status: 202,
      headers: { "content-type": "application/json" },
    })
  }) as typeof fetch
  try {
    await apiStartBrowserAgent(42, "Open the fixture catalog")
    await apiCancelBrowserAgentRun(42, "11111111-1111-4111-8111-111111111111")
    assert.deepEqual(calls, [
      {
        url: "/dashboard-api/clients/42/browser-agent/runs",
        method: "POST",
        body: { intent: "Open the fixture catalog" },
      },
      {
        url: "/dashboard-api/clients/42/browser-agent/runs/11111111-1111-4111-8111-111111111111/cancel",
        method: "POST",
        body: undefined,
      },
    ])
  } finally {
    globalThis.fetch = previousFetch
  }
})

test("typed API error examples include local fixture, busy slot, and terminal-run cases", () => {
  assert.equal(browserAgentApiErrorExamples.localFixtureRequired.code, "LOCAL_FIXTURE_REQUIRED")
  assert.equal(browserAgentApiErrorExamples.slotBusy.code, "SLOT_BUSY")
  assert.equal(browserAgentApiErrorExamples.runNotActive.code, "RUN_NOT_ACTIVE")
})
