export type JobStage =
  | 'QUEUED'
  | 'EXTRACTING_AUDIO'
  | 'ENHANCING_VOICE'
  | 'TRANSCRIBING_DIARIZING'
  | 'ENRICHING_ACTORS'
  | 'COMPLETED'
  | 'FAILED';

export type MediaKind = 'VIDEO' | 'AUDIO';

export type EnhancementMode = 'auto' | 'omlx' | 'ffmpeg' | 'none';

export type EnhancementStrategyUsed = 'OMLX_STS_AND_FFMPEG' | 'FFMPEG_DSP_ONLY' | 'NONE';

export type ExportFormat = 'markdown' | 'txt' | 'srt' | 'vtt' | 'json';

export type TimeIntervalFormatted = {
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
  startFormatted: string;
  endFormatted: string;
};

export type ActorProfile = {
  actorId: string;
  rawSpeakerTag: string;
  displayName: string;
  suggestedName: string | null;
  colorToken: string;
  totalSpokenSeconds: number;
  totalSpokenFormatted: string;
  participationPercentage: number;
  turnCount: number;
  activeMinuteRanges: TimeIntervalFormatted[];
};

export type WordTimestamp = {
  word: string;
  startSeconds: number;
  endSeconds: number;
  confidence: number | null;
};

export type TranscriptTurn = {
  turnId: string;
  jobId: string;
  actorId: string;
  text: string;
  timing: TimeIntervalFormatted;
  words: WordTimestamp[];
};

export type TranscriptionJobSummary = {
  jobId: string;
  originalFileName: string;
  mediaKind: MediaKind;
  mimeType: string;
  fileSizeBytes: number;
  durationSeconds: number | null;
  durationFormatted: string | null;
  languageHint: string;
  detectedLanguage: string | null;
  enhanceMode: EnhancementMode;
  stage: JobStage;
  progressPercent: number;
  stageDetailMessage: string;
  enhancementUsed: EnhancementStrategyUsed | null;
  hasDiarizationWarning: boolean;
  warningMessage: string | null;
  errorMessage: string | null;
  actorCount: number;
  turnCount: number;
  createdAt: string;
  updatedAt: string;
};

export type TranscriptionJobDetail = {
  summary: TranscriptionJobSummary;
  actors: ActorProfile[];
  turns: TranscriptTurn[];
  originalMediaUrl: string;
  enhancedAudioUrl: string | null;
};

export type JobProgressEvent = {
  jobId: string;
  stage: JobStage;
  progressPercent: number;
  stageDetailMessage: string;
  timestamp: string;
};

export type AiModelCapabilityStatus = {
  id: string;
  installed: boolean;
  loaded: boolean;
  engineType: string | null;
};

export type AiServerHealthReport = {
  reachable: boolean;
  baseUrl: string;
  checkedAt: string;
  errorMessage: string | null;
  installedModelIds: string[];
  enhanceModel: AiModelCapabilityStatus;
  transcribeModel: AiModelCapabilityStatus;
  fallbackTranscribeModel: AiModelCapabilityStatus;
  actorLlmModel: AiModelCapabilityStatus;
  recommendations: string[];
};
