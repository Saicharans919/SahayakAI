import { audioController, type AudioPlaybackOptions } from "./audioController";

export type VoicePlaybackOptions = AudioPlaybackOptions;

export interface VoicePlaybackController {
  speak: (
    text: string,
    options: VoicePlaybackOptions,
  ) => Promise<{ spoke: boolean; provider: string }>;
  stop: () => void;
}

/**
 * Thin adapter delegating voice playback to the unified singleton audioController
 * so voice replies and card Listen buttons can never overlap or desync Replay.
 */
export function createVoicePlaybackController(): VoicePlaybackController {
  return {
    speak: async (text, options) => {
      const res = await audioController.playServerTts(text, options);
      return { spoke: res.spoke, provider: res.provider };
    },
    stop: () => {
      audioController.stop(false);
    },
  };
}
