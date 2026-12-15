import { join } from 'node:path';
import type { IAiHealthInspectorPort, IJobProgressNotifierPort } from '@domain/ports/job-events.port';
import type { ITranscriptionJobRepositoryPort } from '@domain/ports/job-repository.port';
import type {
  IDeleteTranscriptionJobUseCase,
  IEnqueueTranscriptionJobUseCase,
  IExportTranscriptUseCase,
  IGetTranscriptionJobUseCase,
  IListTranscriptionJobsUseCase,
  IProcessTranscriptionJobUseCase,
  IUpdateActorsUseCase,
} from '@domain/use-cases/transcription.use-case';
import { EnqueueTranscriptionJobImpl } from '@application/use-cases/enqueue-transcription-job.impl';
import { ProcessTranscriptionJobImpl } from '@application/use-cases/process-transcription-job.impl';
import {
  DeleteTranscriptionJobImpl,
  GetTranscriptionJobImpl,
  ListTranscriptionJobsImpl,
} from '@application/use-cases/query-transcription-jobs.impl';
import { UpdateActorsImpl } from '@application/use-cases/update-actors.impl';
import { ExportTranscriptImpl } from '@application/use-cases/export-transcript.impl';
import type { AppConfig } from '@infrastructure/config/env.config';
import { LocalJobStorageAdapter } from '@infrastructure/adapters/storage/local-job-storage.adapter';
import { FfmpegMediaProcessorAdapter } from '@infrastructure/adapters/ffmpeg/ffmpeg-media-processor.adapter';
import { CompositeAudioEnhancerAdapter } from '@infrastructure/adapters/audio-enhancer/composite-audio-enhancer.adapter';
import { OpenAICompatibleTranscriberAdapter } from '@infrastructure/adapters/openai/openai-compatible-transcriber.adapter';
import { OpenAICompatibleActorAdapter } from '@infrastructure/adapters/openai/openai-compatible-actor.adapter';
import { OmlxHealthInspectorAdapter } from '@infrastructure/adapters/openai/omlx-health-inspector.adapter';
import { NodeSqliteJobRepositoryAdapter } from '@infrastructure/adapters/persistence/node-sqlite-job.repository';
import { InMemoryJobProgressNotifierAdapter } from '@infrastructure/adapters/events/in-memory-job-notifier.adapter';
import { FifoAsyncJobQueueAdapter } from '@infrastructure/adapters/worker/fifo-async-job-queue.adapter';

export type AppContainer = {
  config: AppConfig;
  storage: LocalJobStorageAdapter;
  repository: ITranscriptionJobRepositoryPort;
  notifier: IJobProgressNotifierPort;
  healthInspector: IAiHealthInspectorPort;
  enqueueJobUseCase: IEnqueueTranscriptionJobUseCase;
  processJobUseCase: IProcessTranscriptionJobUseCase;
  getJobUseCase: IGetTranscriptionJobUseCase;
  listJobsUseCase: IListTranscriptionJobsUseCase;
  updateActorsUseCase: IUpdateActorsUseCase;
  exportTranscriptUseCase: IExportTranscriptUseCase;
  deleteJobUseCase: IDeleteTranscriptionJobUseCase;
  recoverPendingJobs: () => Promise<void>;
  shutdown: () => void;
};

export function createAppContainer(config: AppConfig): AppContainer {
  const storage = new LocalJobStorageAdapter(config.dataDir);
  const repository = new NodeSqliteJobRepositoryAdapter(join(config.dataDir, 'j5-transcribe.sqlite'));
  const notifier = new InMemoryJobProgressNotifierAdapter();
  const queue = new FifoAsyncJobQueueAdapter();

  const mediaProcessor = new FfmpegMediaProcessorAdapter(config.ffmpegPath, config.ffprobePath);
  const audioEnhancer = new CompositeAudioEnhancerAdapter(mediaProcessor, {
    aiBaseUrl: config.aiBaseUrl,
    aiApiKey: config.aiApiKey,
    enhanceModel: config.aiEnhanceModel,
    requestTimeoutMs: config.aiRequestTimeoutMs,
  });
  const transcriber = new OpenAICompatibleTranscriberAdapter({
    aiBaseUrl: config.aiBaseUrl,
    aiApiKey: config.aiApiKey,
    primaryDiarizedModel: config.aiTranscribeModel,
    fallbackSttModel: config.aiTranscribeFallbackModel,
    requestTimeoutMs: config.aiRequestTimeoutMs,
  });
  const actorIntelligence = new OpenAICompatibleActorAdapter({
    aiBaseUrl: config.aiBaseUrl,
    aiApiKey: config.aiApiKey,
    model: config.aiActorLlmModel,
    requestTimeoutMs: config.aiRequestTimeoutMs,
  });
  const healthInspector = new OmlxHealthInspectorAdapter(config);

  const enqueueJobUseCase = new EnqueueTranscriptionJobImpl(repository, queue, notifier);
  const processJobUseCase = new ProcessTranscriptionJobImpl(
    repository,
    mediaProcessor,
    audioEnhancer,
    transcriber,
    actorIntelligence,
    storage,
    notifier,
    {
      maxSinglePassSeconds: config.maxSinglePassSeconds,
      chunkTargetSeconds: config.chunkTargetSeconds,
      chunkOverlapSeconds: config.chunkOverlapSeconds,
      enableActorNameInference: config.aiEnableActorNameInference,
    },
  );

  queue.bindProcessor((jobId) => processJobUseCase.execute(jobId));

  const getJobUseCase = new GetTranscriptionJobImpl(repository);
  const listJobsUseCase = new ListTranscriptionJobsImpl(repository);
  const updateActorsUseCase = new UpdateActorsImpl(repository);
  const exportTranscriptUseCase = new ExportTranscriptImpl(repository);
  const deleteJobUseCase = new DeleteTranscriptionJobImpl(repository, storage);

  return {
    config,
    storage,
    repository,
    notifier,
    healthInspector,
    enqueueJobUseCase,
    processJobUseCase,
    getJobUseCase,
    listJobsUseCase,
    updateActorsUseCase,
    exportTranscriptUseCase,
    deleteJobUseCase,
    recoverPendingJobs: async () => {
      const pendingIds = await repository.listIncompleteJobIds();
      for (const jobId of pendingIds) {
        queue.enqueue(jobId);
      }
    },
    shutdown: () => {
      repository.close();
    },
  };
}
