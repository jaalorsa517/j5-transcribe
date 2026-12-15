import type {
  ActorProfile,
  EnhancementMode,
  EnhancementStrategyUsed,
  JobStage,
  MediaKind,
  TranscriptTurn,
  TranscriptionJobSummary,
  WordTimestamp,
} from '@shared/types/transcription.type';

export type MediaProbeInfo = {
  durationSeconds: number;
  hasVideo: boolean;
  hasAudio: boolean;
  audioCodec: string | null;
  sampleRateHz: number | null;
  channels: number | null;
};

export type AudioChunk = {
  chunkIndex: number;
  filePath: string;
  offsetSeconds: number;
  durationSeconds: number;
  overlapStartSeconds: number;
};

export type DiarizedRawSegment = {
  rawSpeakerTag: string;
  startSeconds: number;
  endSeconds: number;
  text: string;
  words: WordTimestamp[];
};

export type ChunkTranscriptionResult = {
  detectedLanguage: string | null;
  isSpeakerDifferentiated: boolean;
  warning: string | null;
  segments: DiarizedRawSegment[];
};

export type AudioEnhancementResult = {
  enhancedWavPath: string;
  strategyUsed: EnhancementStrategyUsed;
  warning: string | null;
};

export type ActorNameSuggestion = {
  actorId: string;
  suggestedName: string;
  confidence: 'high' | 'medium' | 'low';
};

export type CreateJobRecordInput = {
  jobId: string;
  originalFileName: string;
  storedOriginalPath: string;
  mediaKind: MediaKind;
  mimeType: string;
  fileSizeBytes: number;
  languageHint: string;
  enhanceMode: EnhancementMode;
};

export type StoredJobEntity = {
  summary: TranscriptionJobSummary;
  storedOriginalPath: string;
  storedEnhancedPath: string | null;
};

export type CompletedJobPersistenceInput = {
  jobId: string;
  durationSeconds: number;
  durationFormatted: string;
  detectedLanguage: string | null;
  storedEnhancedPath: string | null;
  enhancementUsed: EnhancementStrategyUsed;
  hasDiarizationWarning: boolean;
  warningMessage: string | null;
  actors: ActorProfile[];
  turns: TranscriptTurn[];
};

export type UpdateJobStageInput = {
  jobId: string;
  stage: JobStage;
  progressPercent: number;
  stageDetailMessage: string;
  durationSeconds?: number;
  durationFormatted?: string;
  errorMessage?: string | null;
};
