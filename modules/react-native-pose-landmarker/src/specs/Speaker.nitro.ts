import type { HybridObject } from 'react-native-nitro-modules';

/** Thin wrapper around the platform text-to-speech engine (Android TextToSpeech, iOS AVSpeechSynthesizer). */
export interface Speaker extends HybridObject<{ android: 'kotlin'; ios: 'swift' }> {
  /** Speaks `text`, replacing anything currently being spoken. */
  speak(text: string): void;
  /** Stops any speech in progress. */
  stop(): void;
}
