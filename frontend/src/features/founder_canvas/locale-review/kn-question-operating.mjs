// Inactive review only. The previously checked Kannada 142-string draft is unchanged.
// Native read-aloud targets: "ಘಟಕಗಳಿಗೆ", review vs completion, and unknown local prices.
const canvasDelta = Object.freeze({
  costRowFor: "ಒಟ್ಟು ({n} ಘಟಕಗಳಿಗೆ)",
});

const customerDelta = Object.freeze({
  reviewAgain: "ಪ್ರಯತ್ನ ಅಥವಾ ಖರೀದಿಸುವವರ ಗುಂಪು ಬದಲಾಗಿದೆ. ಏನು ತೋರಿಸಬೇಕು, ಏನು ಗಮನಿಸಬೇಕು ಅನ್ನೋದನ್ನು ಮತ್ತೆ ನೋಡಿ.",
});

const question = Object.freeze({
  entry: "ವ್ಯಾಪಾರದ ಬಗ್ಗೆ ಪ್ರಶ್ನೆ ಕೇಳಿ (ಬೇಕಿದ್ದರೆ)",
  label: "ಅಭ್ಯಾಸಕ್ಕೆ ನಿಮ್ಮ ಪ್ರಶ್ನೆ",
  note: "ಕಲ್ಪಿತ ವಿವರಗಳನ್ನು ಬಳಸಿ. ನಿಜವಾದ ಹೆಸರು, ಸಂಪರ್ಕದ ವಿವರ ಅಥವಾ ಪೂರ್ಣ ವಿಳಾಸ ಬೇಡ.",
  submit: "ಈ ಪ್ರಶ್ನೆಯನ್ನು ನೋಡಿ",
  clear: "ಪ್ರಶ್ನೆಯನ್ನು ಅಳಿಸಿ",
  empty: "ಒಂದು ಪ್ರಶ್ನೆ ಬರೆಯಬಹುದು ಅಥವಾ ಖಾಲಿ ಬಿಡಬಹುದು.",
  addIdea: "ಈ ಅಭ್ಯಾಸ ಮಾಡಲು, ಒಂದು ಚಿಕ್ಕ ಕಲ್ಪಿತ ವ್ಯಾಪಾರದ ಯೋಚನೆ ಬರೆಯಿರಿ. ಆಮೇಲೆ ಪ್ರಶ್ನೆಯನ್ನು ಮತ್ತೆ ನೋಡಿ.",
  addIdeaAction: "ಅಭ್ಯಾಸಕ್ಕೆ ಯೋಚನೆ ಸೇರಿಸಿ",
  notAnswer: "ಇದು ಅಭ್ಯಾಸಕ್ಕೆ ಒಂದು ಸಲಹೆ ಮಾತ್ರ. ನಿಮ್ಮ ಪ್ರಶ್ನೆಗೆ ಉತ್ತರವಲ್ಲ.",
  offline: "ಇಂಟರ್ನೆಟ್ ಇಲ್ಲದ ಈ ಅಭ್ಯಾಸದಲ್ಲಿ ಇದಕ್ಕೆ ಉತ್ತರ ಕೊಡಲು ಆಗುವುದಿಲ್ಲ.",
  mixed: "ಒಂದೊಂದು ನಿರ್ಧಾರದ ಬಗ್ಗೆ ಪ್ರತ್ಯೇಕವಾಗಿ ಕೇಳಿ ನೋಡಿ.",
  unrelated: "ಇಲ್ಲಿ ವ್ಯಾಪಾರದ ಅಭ್ಯಾಸಕ್ಕೆ ಸಂಬಂಧಿಸಿದ ಕೆಲವು ಪ್ರಶ್ನೆಗಳಿಗೆ ಮಾತ್ರ ಸಹಾಯ ಮಾಡಬಹುದು.",
  evidence: "ಇದಕ್ಕೆ ಈಗಿನ, ಪರಿಶೀಲಿಸಿದ ಮಾಹಿತಿ ಬೇಕು.",
  unknown: "ಏನು ನಿರ್ಧರಿಸಬೇಕು ಅನ್ನೋದನ್ನು ಹೇಳಿ ನೋಡಿ, ಅಥವಾ ಪ್ರಶ್ನೆ ಇಲ್ಲದೆ ಮುಂದುವರಿಯಿರಿ.",
  firstCustomer: "ಒಂದು ಗುಂಪಿನ ಜನರಿಗೆ ಏನು ತೋರಿಸಬೇಕು, ಏನು ಗಮನಿಸಬೇಕು ಎಂದು ಯೋಜಿಸಬಹುದು. ಇದು ನಿಮಗಾಗಿ ಖರೀದಿಸುವವರನ್ನು ಹುಡುಕಿಕೊಡುವುದಿಲ್ಲ.",
  assumptionEstimate: "ಚಿಕ್ಕ ಪ್ರಯತ್ನಕ್ಕೆ ನೀವೇ ಆರಿಸಿದ ಖರ್ಚುಗಳನ್ನು ಸೇರಿಸಿ ಲೆಕ್ಕ ಹಾಕಬಹುದು. ಎಷ್ಟು ಬೆಲೆಗೆ ಮಾರಬೇಕು ಅಥವಾ ನಿಮ್ಮ ಊರಿನಲ್ಲಿ ಯಾವ ದರವಿದೆ ಅನ್ನೋದನ್ನು ಇದು ಹೇಳುವುದಿಲ್ಲ.",
  writtenQuoteTerms: "ಇಂಟರ್ನೆಟ್ ಇಲ್ಲದೆ ಈಗಿನ ಸ್ಥಳೀಯ ಬೆಲೆ ಹೇಳಲು ಆಗುವುದಿಲ್ಲ. ಬರೆದು ಕೊಟ್ಟ ಒಂದು ಬೆಲೆ ವಿವರದಲ್ಲಿರುವ ಷರತ್ತುಗಳನ್ನು ನೋಡಿ ಅಭ್ಯಾಸ ಮಾಡಬಹುದು. ಅದನ್ನು ಖಚಿತಪಡಿಸಿದ ಬೆಲೆ ಎಂದುಕೊಳ್ಳಬೇಡಿ.",
  chooseFirst: "ಮೊದಲ ಗ್ರಾಹಕರ ಅಭ್ಯಾಸಕ್ಕೆ ಮುಂದುವರಿಯಿರಿ",
  chooseEstimate: "ಪ್ರಯತ್ನದ ಖರ್ಚಿನ ಅಂದಾಜಿಗೆ ಮುಂದುವರಿಯಿರಿ",
  chooseQuote: "ಬರೆದು ಕೊಟ್ಟ ಬೆಲೆ ವಿವರ ನೋಡಲು ಮುಂದುವರಿಯಿರಿ",
  trialFirst: "ನಿಮ್ಮ ಚಿಕ್ಕ ಪ್ರಯತ್ನವನ್ನು ಬರೆಯಿರಿ. ಆಮೇಲೆ ಮೊದಲ ಗ್ರಾಹಕರ ಅಭ್ಯಾಸ ಆರಿಸಿ.",
  trialEstimate: "ನಿಮ್ಮ ಚಿಕ್ಕ ಪ್ರಯತ್ನವನ್ನು ಬರೆಯಿರಿ. ಆಮೇಲೆ «ಖರ್ಚು ಎಷ್ಟಾಗಬಹುದು ಎಂದು ನೋಡಿ» ಆಯ್ಕೆ ಮಾಡಿ.",
  trialQuote: "ನಿಮ್ಮ ಚಿಕ್ಕ ಪ್ರಯತ್ನವನ್ನು ಬರೆಯಿರಿ. «ಖರ್ಚು ಎಷ್ಟಾಗಬಹುದು ಎಂದು ನೋಡಿ» ಆಯ್ಕೆ ಮಾಡಿ, ನಂತರ «ಬರೆದು ಕೊಟ್ಟ ಬೆಲೆ ವಿವರಗಳನ್ನು ನೋಡಿ» ತೆರೆಯಿರಿ. ಮೊದಲು ಖರ್ಚುಗಳನ್ನು ಬರೆಯಬೇಕಿಲ್ಲ.",
});

const operatingPlan = Object.freeze({
  entry: "ಪ್ರಯತ್ನವನ್ನು ಹೇಗೆ ಮಾಡುವುದು ಎಂದು ಯೋಜಿಸಿ (ಬೇಕಿದ್ದರೆ)",
  title: "ಪ್ರಯತ್ನ ಹೇಗೆ ನಡೆಯಬಹುದು ಎಂದು ಅಭ್ಯಾಸ ಮಾಡೋಣ",
  note: "ಇದು ಕಲ್ಪಿತ ಅಭ್ಯಾಸ ಮಾತ್ರ. ಯಾವುದೇ ಕೆಲಸ ಮಾಡಿಲ್ಲ, ಏನನ್ನೂ ಕಳುಹಿಸಿಲ್ಲ ಅಥವಾ ಕೊಟ್ಟಿಲ್ಲ.",
  stepHelp: "ನಿಮಗೆ ಉಪಯೋಗವಾಗುವ ಹಂತಗಳನ್ನು ಮಾತ್ರ ಬರೆಯಿರಿ. ಉಳಿದವುಗಳನ್ನು ಖಾಲಿ ಬಿಡಬಹುದು.",
  prepare: "ಏನು ಸಿದ್ಧ ಮಾಡಿಕೊಳ್ಳುತ್ತೀರಿ?",
  do: "ಏನು ಮಾಡಿ ನೋಡುತ್ತೀರಿ?",
  handover: "ಹೇಗೆ ತೋರಿಸುತ್ತೀರಿ ಅಥವಾ ಕೊಡುತ್ತೀರಿ?",
  details: "ಜಾಗಗಳು ಅಥವಾ ಒಂದು ಅಡ್ಡಿ (ಬೇಕಿದ್ದರೆ)",
  areaHelp: "ಕಲ್ಪಿತ ಊರು ಅಥವಾ ಮಾರುಕಟ್ಟೆ ಬರೆಯಿರಿ. ಯಾರ ಹೆಸರೂ, ವಿಳಾಸ ಅಥವಾ ಪಿನ್ ಕೋಡ್ ಬೇಡ. ಆ ಎರಡು ಜಾಗಗಳು ಬೇರೆಬೇರೆಯಾಗಿರಬಹುದು.",
  workArea: "ಕೆಲಸ ಎಲ್ಲಿ ಮಾಡುತ್ತೀರಿ?",
  handoverArea: "ಎಲ್ಲಿ ತೋರಿಸುತ್ತೀರಿ ಅಥವಾ ಕೊಡುತ್ತೀರಿ?",
  interruption: "ಪ್ರಯತ್ನಕ್ಕೆ ಯಾವ ಅಡ್ಡಿ ಬರಬಹುದು?",
  response: "ಆಗ ಏನು ಮಾಡುತ್ತೀರಿ?",
  review: "ನನ್ನ ಅಭ್ಯಾಸದ ಯೋಜನೆ ನೋಡಿ",
  summary: "ನೀವೇ ನೋಡಿದ ಅಭ್ಯಾಸದ ಯೋಜನೆ",
  notSet: "ಇನ್ನೂ ಯೋಜಿಸಿಲ್ಲ",
  skip: "ಈ ಅಭ್ಯಾಸದ ಯೋಜನೆಯನ್ನು ಬಿಡಿ",
  back: "ಪ್ರಯತ್ನಕ್ಕೆ ಹಿಂದಿರುಗಿ",
  edit: "ಈ ಅಭ್ಯಾಸದ ಯೋಜನೆಯನ್ನು ಬದಲಿಸಿ",
  missing_step: "ಯೋಜನೆ ನೋಡಲು ಕನಿಷ್ಠ ಒಂದು ಹಂತ ಬರೆಯಿರಿ. ಇಲ್ಲದಿದ್ದರೆ ಈ ಯೋಜನೆಯನ್ನು ಬಿಡಬಹುದು.",
  interruption_needed: "ಈ ಉತ್ತರ ಯಾವ ಅಡ್ಡಿಗೆ ಅಂತ ಬರೆಯಿರಿ. ಇಲ್ಲದಿದ್ದರೆ ಎರಡನ್ನೂ ಖಾಲಿ ಬಿಡಿ.",
  scope_unavailable: "ಯೋಜನೆ ನೋಡುವ ಮೊದಲು ನಿಮ್ಮ ಯೋಚನೆ ಮತ್ತು ಪ್ರಯತ್ನವನ್ನು ಮತ್ತೊಮ್ಮೆ ನೋಡಿ.",
  scope_changed: "ಯೋಚನೆ ಅಥವಾ ಪ್ರಯತ್ನ ಬದಲಾಗಿದೆ. ಹೊಸ ಯೋಜನೆಯನ್ನು ಮತ್ತೆ ನೋಡಿ.",
  skipped: "ಸದ್ಯಕ್ಕೆ ಬಿಟ್ಟಿದ್ದೀರಿ.",
  unknown_field: "ಈ ಅಭ್ಯಾಸದಲ್ಲಿ ಆ ವಿವರ ಇಲ್ಲ.",
  statusLabel: "ಪ್ರಯತ್ನ ನಡೆಸುವ ಅಭ್ಯಾಸ",
  notStarted: "ಇನ್ನೂ ಶುರು ಮಾಡಿಲ್ಲ.",
  unchecked: "ಇನ್ನೂ ಯೋಜನೆಯನ್ನು ನೋಡಿಲ್ಲ.",
  self_reviewed: "ನೀವೇ ಯೋಜನೆಯನ್ನು ನೋಡಿದ್ದೀರಿ. ಯಾವ ಹಂತವೂ ಮುಗಿದಿದೆ ಎಂದು ಗುರುತಿಸಿಲ್ಲ.",
});

const copies = Object.freeze({ canvasDelta, customerDelta, question, operatingPlan });
const unavailable = Object.freeze({ status: "unavailable", text: null });

function lookup(surface, key) {
  if (typeof surface !== "string" || !Object.hasOwn(copies, surface) ||
      typeof key !== "string" || !Object.hasOwn(copies[surface], key)) return unavailable;
  return Object.freeze({ status: "draft_text", text: copies[surface][key] });
}

export const kannadaFounderCanvasQuestionOperatingDraft = Object.freeze({
  locale: "kn",
  localeName: "ಕನ್ನಡ",
  sourceRevision: "709e9b82f0bf94d13a692e7cbc2e90b7611f7347",
  priorRevision: "207cadf90240e1bd1c006c6e0848fd027776b182",
  scope: "react_founder_canvas_question_operating_and_two_copy_additions_only",
  status: "unreviewed_copy_draft",
  copies,
  lookup,
});
