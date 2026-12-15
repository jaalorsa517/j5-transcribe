import type { AudioChunk, ChunkTranscriptionResult } from '@domain/types/media-pipeline.type';

export type TranscribeChunkParams = {
  chunk: AudioChunk;
  languageHint?: string;
  promptContext?: string;
};

export interface ISpeechDiarizedTranscriberPort {
  transcribeAudioChunk(params: TranscribeChunkParams): Promise<ChunkTranscriptionResult>;
}
