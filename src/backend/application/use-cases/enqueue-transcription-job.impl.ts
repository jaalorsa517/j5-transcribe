import type { TranscriptionJobSummary } from '@shared/types/transcription.type';
import type { CreateJobRecordInput } from '@domain/types/media-pipeline.type';
import type { IEnqueueTranscriptionJobUseCase } from '@domain/use-cases/transcription.use-case';
import type { ITranscriptionJobRepositoryPort } from '@domain/ports/job-repository.port';
import type { IJobProgressNotifierPort, IJobQueuePort } from '@domain/ports/job-events.port';
import { ValidationError } from '@domain/errors/domain.error';

export class EnqueueTranscriptionJobImpl implements IEnqueueTranscriptionJobUseCase {
  constructor(
    private readonly repository: ITranscriptionJobRepositoryPort,
    private readonly queue: IJobQueuePort,
    private readonly notifier: IJobProgressNotifierPort,
  ) {}

  async execute(input: CreateJobRecordInput): Promise<TranscriptionJobSummary> {
    if (!input.originalFileName.trim()) {
      throw new ValidationError('El nombre del archivo es obligatorio.');
    }
    if (input.fileSizeBytes <= 0) {
      throw new ValidationError('El archivo cargado está vacío.');
    }

    const summary = await this.repository.createJob(input);

    this.notifier.emitProgress({
      jobId: summary.jobId,
      stage: 'QUEUED',
      progressPercent: 2,
      stageDetailMessage: 'Archivo recibido. Preparando procesamiento...',
      timestamp: new Date().toISOString(),
    });

    this.queue.enqueue(summary.jobId);
    return summary;
  }
}
