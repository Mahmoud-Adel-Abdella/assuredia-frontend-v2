# Test Plan Canvas — handoff

The Canvas is now integrated into `TestDefinitionDetail` through
`testPlanCanvasAdapter.ts`. The hash route remains a development preview for
isolated visual checks only; it is not the product integration path.

## Files / tree
```
test-plan-canvas/
  index.ts                 exports TestPlanCanvas + types
  types.ts                 presentation contract (props, view models)
  strings.ts               EN/AR copy (swap for the app's i18n keys)
  shared.tsx               Chip, icons, <Code> (always-LTR locators/URLs)
  TestPlanCanvas.tsx       header, action bar, feedback, layout, drawer, dialogs
  StepList.tsx             connected step cards
  StepInspector.tsx        per-action fields, binding panel, masked values
  TestPlanCanvasPreview.tsx / previewFixtures.ts   development preview only
```

## Props (see types.ts) — controlled component
Data in: `loadState`, `plan` (PlanView), `lifecycle`, `selectedStepId`, `hasUnsavedChanges`, `saveState`, `saveErrorMessage?`, `validationState`, `issues`, `locale`, `layout`.
Callbacks out: `onSelectStep`, `onChangeStep(id, {label|value|expected})`, `onValidate`, `onSaveDraft`, `onDiscardChanges`, `onConfirmPlan`, `onRetryLoad?`, `onBack?`, `onOpenJson?`, `onResolveBinding?`, `onDismissSaveFeedback?`.

## Mapping guide
| Prop | Map from |
|---|---|
| `plan.name/steps[]` | Test Definition (`definitionSourceJson`) parsed in the parent; one `PlanStepView` per canonical step, in order |
| `step.action` | canonical action; only navigate/click/fill/assert are shown (map others out or extend deliberately) |
| `step.locator` / `binding` | existing element-binding data, if supplied; omit `binding` when unknown (renders "Not reported", never "verified") |
| `step.sensitive` | existing secret/credential flag. Do NOT pass the value; pass `sensitiveValueSet` |
| `lifecycle` | existing status + permission + "can continue" logic; `confirmLabel` = existing continue action label |
| `issues` | existing validation result, mapped to `{stepId, field, message}` |
| `onChangeStep` | apply patch to the local edit buffer, then rebuild JSON on save |

## Assumptions / open questions
- No Figma file for the existing Test Definition detail / Review-Confirm screens was reachable; patterns were taken from `primitives.tsx`, `TestDetails.tsx` and `CreateTestPage.tsx` (Review view).
- Canonical step schema unknown: fields limited to label, URL/value, expected, read-only locator. Confirm names and whether `request`/`wait` steps must appear.
- Lifecycle tones (Draft/In Review) are not in `StatusBadge`'s `AppStatus`; canvas uses a local `Chip` with the same recipe. Prefer extending StatusBadge.
- Existing `Modal` portals outside the canvas, so its title does not inherit `dir`; set `document.documentElement.dir` for AR (app convention unknown).
- Existing primitives have English-only internals (e.g. Alert, ErrorState "Retry").

## Reuse (not duplicated)
Button, Card, Alert, Modal, Input, Textarea, Skeleton, Spinner, EmptyState, ErrorState, theme tokens, `cx`. Reuse the app shell/navigation, existing JSON editor, and existing confirm lifecycle.

## Integration checklist
1. Keep `<TestPlanCanvas>` inside TestDefinitionDetail and connect the AI Builder
   success "Open plan" target; do not add a new navigation item.
2. Keep the view-model mapper and patch applier in the parent edit buffer.
3. Keep save/validate/confirm on the existing Test Definition APIs.
4. Replace `strings.ts` with the app's i18n and verify RTL.
5. Retain or remove the preview hook only as a development-tooling decision;
   it is not part of the Browser Agent product flow.
