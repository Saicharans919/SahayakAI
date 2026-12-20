/* Kannada COST HOST COPY DRAFT ONLY. Not an active language pack.
 * Covers the pinned cost entry shell and its example, not the editable cost
 * view, number handling, quote engine, or optional cash comparison.
 * Native-language, rendered UI, device and speech review remain pending.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessKannadaCostShellDraft = draft;
})(globalThis, function createKannadaCostShellDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "ಭಾಷೆ",
    reset: "ನಿಲ್ಲಿಸಿ, ವಿವರಗಳನ್ನು ಅಳಿಸಿ",
    tag: "ಖರ್ಚಿನ ಅಭ್ಯಾಸ",
    title: "ಒಂದು ಸಣ್ಣ ಪ್ರಯತ್ನಕ್ಕೆ ಎಷ್ಟು ಖರ್ಚಾಗಬಹುದು?",
    notice: "ಇದು ಕಲ್ಪಿತ ಅಭ್ಯಾಸ ಮಾತ್ರ. ಇವು ನಿಜವಾದ ಬೆಲೆಗಳು, ಖರ್ಚುಗಳು ಅಥವಾ ಬಿಲ್‌ಗಳಲ್ಲ.",
    offline: "ಇಂಟರ್‌ನೆಟ್ ಬೇಕಿಲ್ಲ",
    idea: "ಯಾವ ವ್ಯಾಪಾರದ ಖರ್ಚನ್ನು ಅಂದಾಜಿಸಬೇಕು?",
    ideaHelp: "ನಿಮ್ಮ ಯೋಚನೆಯನ್ನು ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಬರೆಯಿರಿ. ಯಾವ ಕಲ್ಪಿತ ವ್ಯಾಪಾರವಾದರೂ ಸರಿ.",
    ideaHint: "ಉದಾ: ಚಿಕ್ಕ ಕಾರ್ಯಕ್ರಮಗಳಿಗೆ ಫಲಕಗಳನ್ನು ಬಾಡಿಗೆಗೆ ಕೊಡುವುದು",
    start: "ನನ್ನ ಖರ್ಚಿನ ಅಭ್ಯಾಸ ಆರಂಭಿಸಿ",
    example: "ಖರ್ಚಿನ ಒಂದು ಕಲ್ಪಿತ ಉದಾಹರಣೆ ಪ್ರಯತ್ನಿಸಿ",
    workTitle: "ಈ ಅಭ್ಯಾಸದ ಖರ್ಚುಗಳು",
    edit: "ಯೋಚನೆಯನ್ನು ಬದಲಿಸಿ",
    workHint: "ಬೆಲೆ ಗೊತ್ತಿಲ್ಲದಿದ್ದರೆ ಖಾಲಿ ಬಿಡಿ. ಗೊತ್ತಿಲ್ಲ ಎಂದರೆ ಶೂನ್ಯ ಅಲ್ಲ.",
    privacy: "ಕಲ್ಪಿತ ವಿವರಗಳನ್ನು ಮಾತ್ರ ಬಳಸಿ. ಹೆಸರು, ಫೋನ್ ಸಂಖ್ಯೆ, ಪೂರ್ಣ ವಿಳಾಸ ಅಥವಾ ಖಾತೆ ವಿವರಗಳನ್ನು ಬರೆಯಬೇಡಿ.",
    limits: "ಏನನ್ನೂ ಉಳಿಸುವುದಿಲ್ಲ, ಕಳುಹಿಸುವುದಿಲ್ಲ ಅಥವಾ ಹಣ ಪಾವತಿಸುವುದಿಲ್ಲ. ಪುಟ ಮುಚ್ಚಿದಾಗ ಅಥವಾ ರಿಫ್ರೆಶ್ ಮಾಡಿದಾಗ ಅಭ್ಯಾಸದ ವಿವರಗಳು ಅಳಿಯುತ್ತವೆ.",
    needed: "ಕಲ್ಪಿತ ವ್ಯಾಪಾರದ ಯೋಚನೆ ಬರೆಯಿರಿ ಅಥವಾ ಬೇಕಿದ್ದರೆ ಉದಾಹರಣೆಯನ್ನು ಪ್ರಯತ್ನಿಸಿ.",
    private: "ಆ ವಿವರವನ್ನು ಅಳಿಸಲಾಗಿದೆ. ಹೆಸರು, ಸಂಪರ್ಕ ಅಥವಾ ಖಾತೆ ವಿವರ ಇಲ್ಲದೆ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    invalid: "ಸರಳ ಮಾತಿನಲ್ಲಿ ಒಂದು ಚಿಕ್ಕ ಸಾಲು ಬರೆಯಿರಿ.",
    notLoaded: "ಅಭ್ಯಾಸದ ಕಡತಗಳನ್ನು ಅವುಗಳ ಮೂಲ ಫೋಲ್ಡರ್‌ಗಳಲ್ಲೇ ಇಟ್ಟು ಈ ಪುಟವನ್ನು ಮತ್ತೆ ತೆರೆಯಿರಿ.",
    cleared: "ಅಭ್ಯಾಸದ ವಿವರಗಳನ್ನು ಅಳಿಸಲಾಗಿದೆ. ಏನನ್ನೂ ಉಳಿಸಿಲ್ಲ.",
    edited: "ಹಿಂದಿನ ಅಭ್ಯಾಸದ ಖರ್ಚಿನ ವಿವರಗಳನ್ನು ಅಳಿಸಲಾಗಿದೆ.",
    exampleIdea: "ಚಿಕ್ಕ ಕಾರ್ಯಕ್ರಮಗಳಿಗೆ ಪ್ರದರ್ಶನ ಫಲಕಗಳನ್ನು ಬಾಡಿಗೆಗೆ ಕೊಡುವುದು",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | ಖರ್ಚಿನ ಅಭ್ಯಾಸ",
    noScript: "ಈ ಅಭ್ಯಾಸ ಬಳಸಲು JavaScript ಬೇಕು.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "kn",
    localeName: "ಕನ್ನಡ",
    surface: "business-cost-shell",
    sourceFile: "frontend/business-cost-practice/app.js",
    markupFile: "frontend/business-cost-practice/index.html",
    sourceRevision: "34aa9ede99c0995cf18471111c4ddb78ca053a25",
    status: "unreviewed_copy_draft",
    copy, staticCopy, lookup,
  });
});
