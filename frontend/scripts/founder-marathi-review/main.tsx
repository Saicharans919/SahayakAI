import { useState } from "react";
import { createRoot } from "react-dom/client";
import "@review-anek-devanagari";
import "../../src/styles/tokens.css";
import "./review.css";
import { FounderPlanReviewPanel, type OperatingReviewLabels, type PlanReviewLabels } from "../../src/features/founder_canvas/plan-review";
import type { PlanReview } from "../../src/features/founder_canvas/plan-review-model";
import type { OperatingDraft } from "../../src/features/founder_canvas/operating-plan-model";

// Only checked label maps, not the drafts or resolver, enter this browser graph.
type MarathiReviewLabels = ReturnType<typeof import("./labels.mjs").resolveMarathiPlanReviewLabels>;
type DecisionLabels = NonNullable<Parameters<typeof FounderPlanReviewPanel>[0]["decisionLabels"]>;
declare const __MARATHI_REVIEW_LABELS__: MarathiReviewLabels;
type ExactLabels<Expected, Actual> = Exclude<keyof Actual, keyof Expected> extends never ? Expected : never;

const { planReview: copy, operatingPlan: operatingCopy, decisionLabels } = __MARATHI_REVIEW_LABELS__ satisfies {
  planReview: ExactLabels<PlanReviewLabels, MarathiReviewLabels["planReview"]>;
  operatingPlan: ExactLabels<OperatingReviewLabels, MarathiReviewLabels["operatingPlan"]>;
  decisionLabels: ExactLabels<DecisionLabels, MarathiReviewLabels["decisionLabels"]>;
};

type ScenarioData = Readonly<{
  label: string;
  view: PlanReview;
  operatingStatus: OperatingDraft["status"] | "notStarted";
}>;
const sample = {
  idea: "पुठ्ठ्याचे छोटे पुस्तक-आधार बनवून पाहायचे.",
  trial: "जुन्या पुठ्ठ्यातून एक नमुना बनवायचा.\nतो पुस्तकाला नीट आधार देतो का ते पाहायचं.",
  signal: "नमुना पाहणारे लोक तो स्वतः वापरून पाहायला मागतात का?",
};
const noSignal = { ...sample, signal: null };
const scenarios = {
  notStarted: { label: "अंदाज लिहिलेला नाही", operatingStatus: "notStarted",
    view: { fields: noSignal, reviewed: false, costs: "notStarted", next: "pickBuyer" } },
  incomplete: { label: "अंदाज अपुरा आहे", operatingStatus: "unchecked",
    view: { fields: noSignal, reviewed: false, costs: "incomplete", next: "pickSignal" } },
  entered: { label: "सरावाचा अंदाज लिहिला आहे", operatingStatus: "self_reviewed",
    view: { fields: sample, reviewed: true, costs: "entered", next: "watchSignal" } },
  skipped: { label: "अंदाज वगळला आहे", operatingStatus: "skipped",
    view: { fields: noSignal, reviewed: false, costs: "skipped", next: "pickSignal" } },
  masked: { label: "रकमा आणि बेतातला मजकूर लपवला आहे", operatingStatus: "self_reviewed",
    view: { fields: null, reviewed: true, costs: "entered", next: "watchSignal" } },
} as const satisfies Readonly<Record<string, ScenarioData>>;
type Scenario = keyof typeof scenarios;
function isScenario(value: string): value is Scenario {
  return Object.hasOwn(scenarios, value);
}

function MarathiPlanReviewOnly() {
  const [scenario, setScenario] = useState<Scenario>("incomplete");
  const [skipSample, setSkipSample] = useState(false);
  const [selectedAction, setSelectedAction] = useState<string | null>(null);
  const { view: source, operatingStatus } = scenarios[scenario];
  const view: PlanReview = skipSample
    ? { ...source, costs: "skipped" }
    : source;
  return (
    <main className="mr-review">
      <div className="mr-review-controls">
        <p><strong>मराठी मजकुराचा मसुदा</strong></p>
        <p>हे फक्त या पानाचा मजकूर पाहण्यासाठी आहे. खाली तयार केलेली काल्पनिक उदाहरणं आहेत. हा पर्याय मुख्य अ‍ॅपमध्ये सुरू केलेला नाही.</p>
        <label htmlFor="mr-review-scenario">कोणतं उदाहरण पाहायचं?</label>
        <select id="mr-review-scenario" value={scenario} onChange={event => {
          if (!isScenario(event.currentTarget.value)) return;
          setScenario(event.currentTarget.value);
          setSkipSample(false);
          setSelectedAction(null);
        }}>
          {Object.entries(scenarios).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
        </select>
        <p id="mr-review-action-note" role="status">{selectedAction
          ? <>निवडलेलं बटण: {selectedAction}. इथून दुसरं पान उघडत नाही.</>
          : "इथली बटणं फक्त या नमुन्यासाठी आहेत. ती अ‍ॅपचं दुसरं पान उघडत नाहीत."}</p>
      </div>
      <section aria-labelledby="mr-review-title" data-review-scenario={scenario}
        className="min-w-0 space-y-4 break-words rounded-2xl border border-borderSubtle bg-canvas px-3 py-4 text-ink sm:px-5">
        <h1 id="mr-review-title" className="text-xl font-extrabold outline-offset-4">{copy.title}</h1>
        <FounderPlanReviewPanel view={view} copy={copy} operatingCopy={operatingCopy} decisionLabels={decisionLabels} operatingStatus={operatingStatus}
          onIdea={() => setSelectedAction(copy.editIdea)} onTrial={() => setSelectedAction(copy.editTrial)}
          onCustomer={() => setSelectedAction(copy.customer)}
          onOperating={view.fields ? () => setSelectedAction(operatingCopy.entry) : undefined}
          onEstimate={view.fields ? () => setSelectedAction(copy.estimate) : undefined}
          onSkip={() => { setSelectedAction(null); setSkipSample(true); }} />
      </section>
    </main>
  );
}

const root = document.getElementById("review-root");
if (!root) throw new Error("Missing dedicated Marathi Plan Review mount");
createRoot(root).render(<MarathiPlanReviewOnly />);
