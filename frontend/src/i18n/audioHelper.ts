import {
  audioController,
  containsSpokenAmount,
  type AudioPlaybackOptions,
} from "../voice/audioController";

export type PlaybackOptions = AudioPlaybackOptions;

export { containsSpokenAmount };

export function speakText(text: string, options: PlaybackOptions): string {
  return audioController.speakText(text, options);
}

export async function playServerTts(
  text: string,
  options: PlaybackOptions,
): Promise<{ text: string; provider: string }> {
  const res = await audioController.playServerTts(text, options);
  return { text: res.text, provider: res.provider };
}

export function repeatLastSpoken(slowMode?: boolean): string {
  return audioController.repeatLastSpoken(slowMode);
}

export function stopSpeaking(clearHistory = false): void {
  audioController.stop(clearHistory);
}
