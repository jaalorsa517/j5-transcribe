import type {
  ExportFormat,
  TranscriptionJobDetail,
  TranscriptionJobSummary,
} from '@shared/types/transcription.type';
import type { CreateJobRecordInput } from '@domain/types/media-pipeline.type';

export type UpdateActorsCommand =
  | {
      action: 'rename';
      jobId: string;
      actorId: string;
      displayName: string;
    }
  | {
      action: 'merge';
      jobId: string;
      sourceActorId: string;
      targetActorId: string;
    };

export type ExportTranscriptResult = {
  fileName: string;
  mimeType: string;
  content: string;
};

export interface IEnqueueTranscriptionJobUseCase {
  execute(input: CreateJobRecordInput): Promise<TranscriptionJobSummary>;
}

export interface IProcessTranscriptionJobUseCase {
  execute(jobId: string): Promise<void>;
}

export interface IGetTranscriptionJobUseCase {
  execute(jobId: string): Promise<TranscriptionJobDetail>;
}

export interface IListTranscriptionJobsUseCase {
  execute(): Promise<TranscriptionJobSummary[]>;
}

export interface IUpdateActorsUseCase {
  execute(command: UpdateActorsCommand): Promise<TranscriptionJobDetail>;
}

export interface IExportTranscriptUseCase {
  execute(jobId: string, format: ExportFormat): Promise<ExportTranscriptResult>;
}

export interface IDeleteTranscriptionJobUseCase {
  execute(jobId: string): Promise<void>;
}
