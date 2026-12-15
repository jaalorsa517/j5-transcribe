import type { AudioChunk, MediaProbeInfo } from '@domain/types/media-pipeline.type';

export type ExtractNormalizedWavParams = {
  inputFilePath: string;
  outputWavPath: string;
  sampleRateHz: number;
};

export type SplitAudioParams = {
  inputWavPath: string;
  outputDir: string;
  durationSeconds: number;
  targetChunkSeconds: number;
  overlapSeconds: number;
};

export interface IMediaProcessorPort {
  probeMedia(inputFilePath: string): Promise<MediaProbeInfo>;
  extractNormalizedWav(params: ExtractNormalizedWavParams): Promise<void>;
  splitBySilenceWithOverlap(params: SplitAudioParams): Promise<AudioChunk[]>;
}
