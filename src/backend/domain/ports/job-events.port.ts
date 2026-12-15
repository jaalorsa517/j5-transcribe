import type { AiServerHealthReport, JobProgressEvent } from '@shared/types/transcription.type';

export type JobProgressListener = (event: JobProgressEvent) => void;

export interface IJobProgressNotifierPort {
  emitProgress(event: JobProgressEvent): void;
  subscribe(jobId: string, listener: JobProgressListener): () => void;
}

export interface IJobQueuePort {
  enqueue(jobId: string): void;
}

export interface IAiHealthInspectorPort {
  inspect(): Promise<AiServerHealthReport>;
}
