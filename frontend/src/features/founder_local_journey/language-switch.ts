import type { CanvasLocale } from "../founder_canvas/model";
import { advanceJourney, emptyJourney, type Action, type JourneyState } from "./model";

export type JourneyLanguageFrame = Readonly<{
  journey: JourneyState;
  locale: CanvasLocale;
  requestedLocale: CanvasLocale | null;
}>;

export type JourneyLanguageAction =
  | Readonly<{ type: "journey"; action: Action }>
  | Readonly<{ type: "selectLanguage"; basis: JourneyLanguageFrame; locale: CanvasLocale }>
  | Readonly<{ type: "answerLanguage"; basis: JourneyLanguageFrame; confirm: boolean }>;

export function openJourneyLanguage(locale: CanvasLocale): JourneyLanguageFrame {
  return { journey: emptyJourney(), locale, requestedLocale: null };
}

// Empty controls, routine entry/route choices and rejected text contain no
// substantive practice. Treat a masked session as protected without peeking
// at its contents or bypassing its privacy setting for an immediate switch.
export function mustConfirmLanguageSwitch(journey: JourneyState): boolean {
  return journey.amountsHidden ||
    journey.stage === "observation" || journey.stage === "review" || journey.stage === "practice" || journey.stage === "receipt" ||
    journey.openingLine.text !== "" ||
    Object.values(journey.fields).some(value => value !== "") ||
    Object.values(journey.places).some(place => place.state !== "unknown") ||
    Object.values(journey.numbers).some(value => !!value?.text) ||
    journey.asOf !== "" || journey.cashChoice !== "unknown" || journey.resource !== null ||
    journey.sellingChannel !== null || journey.chosenHypothesis !== null ||
    journey.buyerBasis !== null || journey.buyerCheck !== null;
}

function clearAndSwitch(frame: JourneyLanguageFrame, locale: CanvasLocale): JourneyLanguageFrame {
  return { locale, journey: advanceJourney(frame.journey, { type: "clear" }), requestedLocale: null };
}

export function advanceJourneyLanguage(frame: JourneyLanguageFrame, event: JourneyLanguageAction): JourneyLanguageFrame {
  if (event.type === "journey") {
    const journey = advanceJourney(frame.journey, event.action);
    return journey === frame.journey ? frame : { ...frame, journey, requestedLocale: null };
  }
  if (event.basis !== frame) return frame;
  if (event.type === "selectLanguage") {
    if (event.locale === frame.locale || event.locale === frame.requestedLocale) return frame;
    return mustConfirmLanguageSwitch(frame.journey)
      ? { ...frame, requestedLocale: event.locale }
      : clearAndSwitch(frame, event.locale);
  }
  if (frame.requestedLocale === null) return frame;
  return event.confirm ? clearAndSwitch(frame, frame.requestedLocale) : { ...frame, requestedLocale: null };
}