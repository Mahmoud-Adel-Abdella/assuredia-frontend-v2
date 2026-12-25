import type { BindingStatus, Locale, StepAction } from "./types"

type Dict = {
  plan: string; steps: string; step: string; back: string; target: string; app: string
  inspector: string; selectStep: string; selectStepHint: string; close: string; editable: string; readOnly: string
  actions: Record<Exclude<StepAction, "other">, string> & Partial<Record<"other", string>>
  binding: Record<BindingStatus, string>
  bindingMsg: Record<Exclude<BindingStatus, "resolved">, string>
  bindingNone: string; fixBinding: string; openJson: string
  needsAttention: string; attentionCount: (n: number) => string
  label: string; labelHint: string; url: string; locator: string; locatorHint: string
  inputValue: string; expected: string; sensitive: string; sensitiveSet: string; sensitiveNote: string; replaceValue: string
  noLocator: string; noTarget: string
  validate: string; validating: string; validOk: string; invalidTitle: (n: number) => string; goToStep: string
  unsaved: string; savedAt: string; saveDraft: string; saving: string; discard: string; confirmPlan: string
  saveVsConfirm: string; draftOnly: string
  discardTitle: string; discardBody: string; discardKeep: string; discardDo: string
  confirmTitle: string; confirmBody: string; confirmNoRun: string; confirmCancel: string; confirmGo: string
  confirmBlockedUnsaved: string; confirmBlockedInvalid: string
  saveOkTitle: string; saveOkBody: string; saveFailTitle: string; saveFailBody: string; retry: string
  readOnlyTitle: string; readOnlyBody: string
  emptyTitle: string; emptyBody: string; unavailTitle: string; unavailBody: string
  loadingPlan: string; stepsCount: (n: number) => string
}

const en: Dict = {
  plan: "Test plan", steps: "Steps", step: "Step", back: "Back to test", target: "Target", app: "Application",
  inspector: "Step inspector", selectStep: "Select a step", selectStepHint: "Choose a step to review or edit its properties.",
  close: "Close", editable: "Editable", readOnly: "Read-only",
  actions: { navigate: "Navigate", click: "Click", fill: "Fill field", assert: "Assert", other: "Other action" },
  binding: { resolved: "Bound", missing: "Missing binding", unresolved: "Unresolved", unknown: "Not reported" },
  bindingMsg: {
    missing: "This step needs an element binding before the plan can be confirmed.",
    unresolved: "The element binding for this step could not be resolved.",
    unknown: "No binding information was supplied for this step.",
  },
  bindingNone: "No element required", fixBinding: "Resolve binding", openJson: "View definition JSON",
  needsAttention: "Needs attention", attentionCount: (n) => `${n} ${n === 1 ? "step needs" : "steps need"} attention`,
  label: "Step label", labelHint: "Shown in the plan and in review.", url: "URL", locator: "Element locator",
  locatorHint: "Defined by the element binding. Edit it where bindings are managed.",
  inputValue: "Input value", expected: "Expected result", sensitive: "Sensitive", sensitiveSet: "A value is stored for this step",
  sensitiveNote: "Sensitive values are never displayed. Enter a new value to replace the stored one.",
  replaceValue: "Enter replacement value", noLocator: "No locator in definition", noTarget: "No target",
  validate: "Validate", validating: "Validating", validOk: "Definition is valid",
  invalidTitle: (n) => `${n} validation ${n === 1 ? "issue" : "issues"} found`, goToStep: "Go to step",
  unsaved: "Unsaved plan edits", savedAt: "Draft saved", saveDraft: "Save draft", saving: "Saving", discard: "Discard changes",
  confirmPlan: "Confirm plan",
  saveVsConfirm: "Saving keeps this as an editable draft. Confirming moves the test forward in its lifecycle.",
  draftOnly: "Neither action runs the test.",
  discardTitle: "Discard unsaved changes?", discardBody: "Your edits since the last saved draft will be lost. The saved draft is not affected.",
  discardKeep: "Keep editing", discardDo: "Discard changes",
  confirmTitle: "Confirm this test plan?",
  confirmBody: "This continues the test through the existing review flow.",
  confirmNoRun: "Confirming does not run the test.", confirmCancel: "Not yet", confirmGo: "Confirm plan",
  confirmBlockedUnsaved: "Save your draft before confirming.", confirmBlockedInvalid: "Resolve validation issues before confirming.",
  saveOkTitle: "Draft saved", saveOkBody: "Your changes are saved to the draft. The plan is not confirmed yet.",
  saveFailTitle: "Could not save draft", saveFailBody: "Your edits are still here. Try again, or discard them.", retry: "Try again",
  readOnlyTitle: "This plan is read-only", readOnlyBody: "The current lifecycle stage does not allow edits.",
  emptyTitle: "No steps in this plan", emptyBody: "This test definition has no steps to display yet.",
  unavailTitle: "Plan unavailable", unavailBody: "The test plan could not be loaded.",
  loadingPlan: "Loading test plan", stepsCount: (n) => `${n} ${n === 1 ? "step" : "steps"}`,
}

const ar: Dict = {
  plan: "خطة الاختبار", steps: "الخطوات", step: "الخطوة", back: "العودة إلى الاختبار", target: "الهدف", app: "التطبيق",
  inspector: "مفتش الخطوة", selectStep: "اختر خطوة", selectStepHint: "اختر خطوة لمراجعة خصائصها أو تعديلها.",
  close: "إغلاق", editable: "قابل للتعديل", readOnly: "للقراءة فقط",
  actions: { navigate: "انتقال", click: "نقر", fill: "تعبئة حقل", assert: "تحقق" },
  binding: { resolved: "مرتبط", missing: "ربط مفقود", unresolved: "غير محلول", unknown: "غير مُبلَّغ" },
  bindingMsg: {
    missing: "تحتاج هذه الخطوة إلى ربط بعنصر قبل تأكيد الخطة.",
    unresolved: "تعذّر حل ربط العنصر لهذه الخطوة.",
    unknown: "لم تتوفر معلومات الربط لهذه الخطوة.",
  },
  bindingNone: "لا يلزم عنصر", fixBinding: "حل الربط", openJson: "عرض JSON للتعريف",
  needsAttention: "تحتاج إلى انتباه", attentionCount: (n) => `${n} ${n === 1 ? "خطوة تحتاج" : "خطوات تحتاج"} إلى انتباه`,
  label: "تسمية الخطوة", labelHint: "تظهر في الخطة وفي المراجعة.", url: "الرابط", locator: "محدد العنصر",
  locatorHint: "يتحدد عبر ربط العنصر. عدّله من حيث تُدار الروابط.",
  inputValue: "قيمة الإدخال", expected: "النتيجة المتوقعة", sensitive: "حساس", sensitiveSet: "توجد قيمة محفوظة لهذه الخطوة",
  sensitiveNote: "لا تُعرض القيم الحساسة أبدًا. أدخل قيمة جديدة لاستبدال المحفوظة.",
  replaceValue: "أدخل قيمة بديلة", noLocator: "لا يوجد محدد في التعريف", noTarget: "بلا هدف",
  validate: "تحقق من الصحة", validating: "جارٍ التحقق", validOk: "التعريف صالح",
  invalidTitle: (n) => `تم العثور على ${n} من المشكلات`, goToStep: "انتقل إلى الخطوة",
  unsaved: "تغييرات غير محفوظة", savedAt: "تم حفظ المسودة", saveDraft: "حفظ المسودة", saving: "جارٍ الحفظ", discard: "تجاهل التغييرات",
  confirmPlan: "تأكيد الخطة",
  saveVsConfirm: "الحفظ يُبقي الاختبار مسودة قابلة للتعديل. التأكيد ينقل الاختبار إلى المرحلة التالية.",
  draftOnly: "لا يؤدي أي منهما إلى تشغيل الاختبار.",
  discardTitle: "تجاهل التغييرات غير المحفوظة؟", discardBody: "ستفقد تعديلاتك منذ آخر مسودة محفوظة. المسودة المحفوظة لن تتأثر.",
  discardKeep: "متابعة التعديل", discardDo: "تجاهل التغييرات",
  confirmTitle: "تأكيد خطة الاختبار هذه؟",
  confirmBody: "سيتابع هذا الاختبار عبر مسار المراجعة الحالي.",
  confirmNoRun: "التأكيد لا يشغّل الاختبار.", confirmCancel: "ليس الآن", confirmGo: "تأكيد الخطة",
  confirmBlockedUnsaved: "احفظ المسودة قبل التأكيد.", confirmBlockedInvalid: "عالج مشكلات التحقق قبل التأكيد.",
  saveOkTitle: "تم حفظ المسودة", saveOkBody: "حُفظت تغييراتك في المسودة. لم تُؤكَّد الخطة بعد.",
  saveFailTitle: "تعذّر حفظ المسودة", saveFailBody: "تعديلاتك ما تزال هنا. حاول مرة أخرى أو تجاهلها.", retry: "حاول مرة أخرى",
  readOnlyTitle: "هذه الخطة للقراءة فقط", readOnlyBody: "مرحلة دورة الحياة الحالية لا تسمح بالتعديل.",
  emptyTitle: "لا توجد خطوات في هذه الخطة", emptyBody: "لا تحتوي تعريفات هذا الاختبار على خطوات لعرضها بعد.",
  unavailTitle: "الخطة غير متاحة", unavailBody: "تعذّر تحميل خطة الاختبار.",
  loadingPlan: "جارٍ تحميل خطة الاختبار", stepsCount: (n) => `${n} خطوات`,
}

export const STRINGS: Record<Locale, Dict> = { en, ar }
export type CanvasStrings = Dict
