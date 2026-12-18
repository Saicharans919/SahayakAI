export type VoiceTurnPhase =
  | "idle"
  | "consent_needed"
  | "listening"
  | "transcribing"
  | "thinking"
  | "speaking"
  | "error";

export interface VoiceTurnState {
  open: boolean;
  phase: VoiceTurnPhase;
  transcript: string;
  replyText: string;
  errorMessage: string | null;
  pausedForPlayback: boolean;
}

export type VoiceTurnAction =
  | { type: "OPEN_DOCK" }
  | { type: "CLOSE_DOCK" }
  | { type: "REQUEST_CONSENT" }
  | { type: "START_LISTENING" }
  | { type: "START_TRANSCRIBING" }
  | { type: "SET_TRANSCRIPT"; transcript: string }
  | { type: "START_THINKING" }
  | { type: "START_SPEAKING"; replyText: string }
  | { type: "FINISH_SPEAKING" }
  | { type: "SET_REPLY"; replyText: string }
  | { type: "SET_ERROR"; message: string }
  | { type: "RESET_IDLE" }
  | { type: "PRIVACY_LOCK_RESET" };

export const INITIAL_VOICE_TURN_STATE: VoiceTurnState = {
  open: false,
  phase: "idle",
  transcript: "",
  replyText: "",
  errorMessage: null,
  pausedForPlayback: false,
};

export function voiceTurnReducer(
  state: VoiceTurnState,
  action: VoiceTurnAction,
): VoiceTurnState {
  switch (action.type) {
    case "OPEN_DOCK":
      return { ...state, open: true, errorMessage: null };
    case "CLOSE_DOCK":
      return { ...INITIAL_VOICE_TURN_STATE };
    case "REQUEST_CONSENT":
      return {
        ...state,
        open: true,
        phase: "consent_needed",
        errorMessage: null,
        pausedForPlayback: false,
      };
    case "START_LISTENING":
      return {
        ...state,
        open: true,
        phase: "listening",
        transcript: "",
        errorMessage: null,
        pausedForPlayback: false,
      };
    case "START_TRANSCRIBING":
      return { ...state, phase: "transcribing", errorMessage: null };
    case "SET_TRANSCRIPT":
      return { ...state, transcript: action.transcript };
    case "START_THINKING":
      return { ...state, phase: "thinking", errorMessage: null };
    case "START_SPEAKING":
      return {
        ...state,
        phase: "speaking",
        replyText: action.replyText,
        pausedForPlayback: true,
        errorMessage: null,
      };
    case "FINISH_SPEAKING":
      return {
        ...state,
        phase: "idle",
        pausedForPlayback: false,
      };
    case "SET_REPLY":
      return { ...state, replyText: action.replyText, phase: "idle", pausedForPlayback: false };
    case "SET_ERROR":
      return {
        ...state,
        phase: "error",
        errorMessage: action.message,
        pausedForPlayback: false,
      };
    case "RESET_IDLE":
      return { ...state, phase: "idle", pausedForPlayback: false, errorMessage: null };
    case "PRIVACY_LOCK_RESET":
      return { ...INITIAL_VOICE_TURN_STATE };
    default:
      return state;
  }
}
