import type {
  ActorProfile,
  TranscriptTurn,
  TranscriptionJobDetail,
  TranscriptionJobSummary,
} from '@shared/types/transcription.type';
import type {
  CompletedJobPersistenceInput,
  CreateJobRecordInput,
  StoredJobEntity,
  UpdateJobStageInput,
} from '@domain/types/media-pipeline.type';

export interface ITranscriptionJobRepositoryPort {
  createJob(input: CreateJobRecordInput): Promise<TranscriptionJobSummary>;
  updateStage(input: UpdateJobStageInput): Promise<void>;
  saveCompletedTranscript(input: CompletedJobPersistenceInput): Promise<void>;
  findStoredJobById(jobId: string): Promise<StoredJobEntity | null>;
  findJobDetailById(jobId: string): Promise<TranscriptionJobDetail | null>;
  listJobs(): Promise<TranscriptionJobSummary[]>;
  replaceActorsAndTurns(jobId: string, actors: ActorProfile[], turns: TranscriptTurn[]): Promise<void>;
  listIncompleteJobIds(): Promise<string[]>;
  deleteJob(jobId: string): Promise<void>;
}
