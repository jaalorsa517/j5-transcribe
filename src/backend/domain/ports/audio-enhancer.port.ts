import type { EnhancementMode } from '@shared/types/transcription.type';
import type { AudioEnhancementResult } from '@domain/types/media-pipeline.type';

export type EnhanceSpeechParams = {
  inputWavPath: string;
  outputWavPath: string;
  mode: EnhancementMode;
};

export interface IAudioEnhancerPort {
  enhanceSpeechTrack(params: EnhanceSpeechParams): Promise<AudioEnhancementResult>;
}
