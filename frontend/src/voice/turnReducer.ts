export type VoiceTurnPhase =
  | "idle"
  | "consent_needed"
  | "listening"
  | "transcribing"
  | "thinking"
  | "speaking"
  | "error";

export interface VoiceClarificationChoice {
  id: string;
  label: string;
  answers: Record<string, string>;
  kind?: "expense" | "sale" | "udhaar_sale" | "advance" | "owner_draw";
}

export interface VoiceClarificationState {
  prompt: string;
  transcript: string;
  choices: VoiceClarificationChoice[];
}

export interface VoiceTurnState {
  open: boolean;
  phase: VoiceTurnPhase;
  transcript: string;
  replyText: string;
  errorMessage: string | null;
  pausedForPlayback: boolean;
  clarification: VoiceClarificationState | null;
  audioLevel: number;
  elapsedMs: number;
  micDenied: boolean;
}

export type VoiceTurnAction =
  | { type: "OPEN_DOCK" }
  | { type: "CLOSE_DOCK" }
  | { type: "REQUEST_CONSENT" }
  | { type: "START_LISTENING" }
  | { type: "SET_AUDIO_LEVEL"; level: number }
  | { type: "SET_ELAPSED_MS"; elapsedMs: number }
  | { type: "START_TRANSCRIBING" }
  | { type: "SET_TRANSCRIPT"; transcript: string }
  | { type: "START_THINKING" }
  | { type: "START_SPEAKING"; replyText: string }
  | { type: "FINISH_SPEAKING" }
  | { type: "SET_REPLY"; replyText: string }
  | { type: "SET_CLARIFICATION"; clarification: VoiceClarificationState; replyText?: string }
  | { type: "CLEAR_CLARIFICATION" }
  | { type: "SET_ERROR"; message: string; micDenied?: boolean }
  | { type: "RESET_IDLE" }
  | { type: "PRIVACY_LOCK_RESET" };

export const INITIAL_VOICE_TURN_STATE: VoiceTurnState = {
  open: false,
  phase: "idle",
  transcript: "",
  replyText: "",
  errorMessage: null,
  pausedForPlayback: false,
  clarification: null,
  audioLevel: 0,
  elapsedMs: 0,
  micDenied: false,
};

export function voiceTurnReducer(
  state: VoiceTurnState,
  action: VoiceTurnAction,
): VoiceTurnState {
  switch (action.type) {
    case "OPEN_DOCK":
      return { ...state, open: true, errorMessage: null, micDenied: false };
    case "CLOSE_DOCK":
      return { ...INITIAL_VOICE_TURN_STATE };
    case "REQUEST_CONSENT":
      return {
        ...state,
        open: true,
        phase: "consent_needed",
        errorMessage: null,
        micDenied: false,
        pausedForPlayback: false,
      };
    case "START_LISTENING":
      return {
        ...state,
        open: true,
        phase: "listening",
        transcript: "",
        errorMessage: null,
        micDenied: false,
        clarification: null,
        audioLevel: 0,
        elapsedMs: 0,
        pausedForPlayback: false,
      };
    case "SET_AUDIO_LEVEL":
      return state.audioLevel === action.level ? state : { ...state, audioLevel: action.level };
    case "SET_ELAPSED_MS":
      return { ...state, elapsedMs: action.elapsedMs };
    case "START_TRANSCRIBING":
      return {
        ...state,
        phase: "transcribing",
        errorMessage: null,
        audioLevel: 0,
      };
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
      return {
        ...state,
        replyText: action.replyText,
        phase: "idle",
        pausedForPlayback: false,
      };
    case "SET_CLARIFICATION":
      return {
        ...state,
        phase: "idle",
        pausedForPlayback: false,
        errorMessage: null,
        clarification: action.clarification,
        replyText: action.replyText ?? action.clarification.prompt,
      };
    case "CLEAR_CLARIFICATION":
      return { ...state, clarification: null };
    case "SET_ERROR":
      return {
        ...state,
        phase: "error",
        errorMessage: action.message,
        micDenied: Boolean(action.micDenied),
        audioLevel: 0,
        pausedForPlayback: false,
      };
    case "RESET_IDLE":
      return {
        ...state,
        phase: "idle",
        pausedForPlayback: false,
        audioLevel: 0,
        errorMessage: null,
      };
    case "PRIVACY_LOCK_RESET":
      return { ...INITIAL_VOICE_TURN_STATE };
    default:
      return state;
  }
}
