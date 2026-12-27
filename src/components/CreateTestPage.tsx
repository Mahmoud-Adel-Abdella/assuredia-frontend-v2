import React, { useRef, useState } from "react"
import { TestCreationWizard } from "./testcreation/TestCreationWizard"
import { ManualEditorFlow } from "./testcreation/ManualEditorFlow"
import { AiBuilderPage } from "./planner/AiBuilderPage"
import type { JourneyType } from "../lib/testCreation"
import BrowserAgentHost, { type BrowserAgentStartRequest } from "./browseragent/BrowserAgentHost"

type CreateTestPageProps = {
  clientId: number
  onOpenDefinition: (id: number) => void
  onViewDrafts: () => void
  onViewRequests: () => void
  onUnauthorized: () => void
  /** Opens Settings → Secure Credentials (PR10C.5 credential selector CTA). */
  onOpenSettingsCredentials?: () => void
}

/** The existing composer is the Browser Agent start screen. */
export function CreateTestPage({
  clientId,
  onOpenDefinition,
  onViewDrafts,
  onViewRequests,
  onUnauthorized,
  onOpenSettingsCredentials,
}: CreateTestPageProps) {
  const [manualJourney, setManualJourney] = useState<JourneyType | null>(null)
  const [manualRequestOpen, setManualRequestOpen] = useState(false)
  const [startRequest, setStartRequest] = useState<BrowserAgentStartRequest | null>(null)
  const startSequence = useRef(0)

  if (manualRequestOpen) {
    return (
      <TestCreationWizard
        clientId={clientId}
        initialMethod="MANUAL_REQUEST"
        onExit={() => setManualRequestOpen(false)}
        onViewRequests={onViewRequests}
        onOpenDefinition={onOpenDefinition}
        onUnauthorized={onUnauthorized}
      />
    )
  }

  if (manualJourney != null) {
    return (
      <ManualEditorFlow
        clientId={clientId}
        initialJourneyType={manualJourney}
        onBack={() => setManualJourney(null)}
        onOpenDefinition={onOpenDefinition}
        onViewDrafts={onViewDrafts}
        onUnauthorized={onUnauthorized}
        onOpenSettingsCredentials={onOpenSettingsCredentials}
      />
    )
  }

  if (startRequest) {
    return (
      <BrowserAgentHost
        clientId={clientId}
        onUnauthorized={onUnauthorized}
        startRequest={startRequest}
      />
    )
  }

  return (
    <AiBuilderPage
      clientId={clientId}
      onOpenDefinition={onOpenDefinition}
      onViewDrafts={onViewDrafts}
      onViewRequests={onViewRequests}
      onUnauthorized={onUnauthorized}
      onOpenSettingsCredentials={onOpenSettingsCredentials}
      onOpenManualEditor={setManualJourney}
      onOpenManualRequest={() => setManualRequestOpen(true)}
      onStartBrowserAgent={(intent) => {
        startSequence.current += 1
        setStartRequest({ id: startSequence.current, intent })
      }}
    />
  )
}

export default CreateTestPage
