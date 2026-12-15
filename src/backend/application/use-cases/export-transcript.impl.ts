import type { ExportFormat } from '@shared/types/transcription.type';
import type {
  ExportTranscriptResult,
  IExportTranscriptUseCase,
} from '@domain/use-cases/transcription.use-case';
import type { ITranscriptionJobRepositoryPort } from '@domain/ports/job-repository.port';
import { NotFoundError } from '@domain/errors/domain.error';
import { formatTranscriptForExport } from '@domain/services/transcript-exporter.service';

export class ExportTranscriptImpl implements IExportTranscriptUseCase {
  constructor(private readonly repository: ITranscriptionJobRepositoryPort) {}

  async execute(jobId: string, format: ExportFormat): Promise<ExportTranscriptResult> {
    const detail = await this.repository.findJobDetailById(jobId);
    if (!detail) {
      throw new NotFoundError(`No existe el trabajo "${jobId}".`);
    }
    return formatTranscriptForExport(detail, format);
  }
}
