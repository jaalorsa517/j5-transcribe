import type { TranscriptionJobDetail, TranscriptionJobSummary } from '@shared/types/transcription.type';
import type {
  IDeleteTranscriptionJobUseCase,
  IGetTranscriptionJobUseCase,
  IListTranscriptionJobsUseCase,
} from '@domain/use-cases/transcription.use-case';
import type { ITranscriptionJobRepositoryPort } from '@domain/ports/job-repository.port';
import type { IJobStoragePort } from '@domain/ports/job-storage.port';
import { NotFoundError } from '@domain/errors/domain.error';

export class GetTranscriptionJobImpl implements IGetTranscriptionJobUseCase {
  constructor(private readonly repository: ITranscriptionJobRepositoryPort) {}

  async execute(jobId: string): Promise<TranscriptionJobDetail> {
    const detail = await this.repository.findJobDetailById(jobId);
    if (!detail) {
      throw new NotFoundError(`No existe el trabajo de transcripción "${jobId}".`);
    }
    return detail;
  }
}

export class ListTranscriptionJobsImpl implements IListTranscriptionJobsUseCase {
  constructor(private readonly repository: ITranscriptionJobRepositoryPort) {}

  async execute(): Promise<TranscriptionJobSummary[]> {
    return this.repository.listJobs();
  }
}

export class DeleteTranscriptionJobImpl implements IDeleteTranscriptionJobUseCase {
  constructor(
    private readonly repository: ITranscriptionJobRepositoryPort,
    private readonly storage: IJobStoragePort,
  ) {}

  async execute(jobId: string): Promise<void> {
    const existing = await this.repository.findStoredJobById(jobId);
    if (!existing) {
      throw new NotFoundError(`No existe el trabajo de transcripción "${jobId}".`);
    }
    await this.repository.deleteJob(jobId);
    await this.storage.removeJobDirectory(jobId);
  }
}
