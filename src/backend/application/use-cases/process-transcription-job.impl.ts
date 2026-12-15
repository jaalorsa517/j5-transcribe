import type { JobStage } from '@shared/types/transcription.type';
import type { AudioChunk } from '@domain/types/media-pipeline.type';
import type { IProcessTranscriptionJobUseCase } from '@domain/use-cases/transcription.use-case';
import type { IMediaProcessorPort } from '@domain/ports/media-processor.port';
import type { IAudioEnhancerPort } from '@domain/ports/audio-enhancer.port';
import type { ISpeechDiarizedTranscriberPort } from '@domain/ports/speech-transcriber.port';
import type { IActorIntelligencePort } from '@domain/ports/actor-intelligence.port';
import type { ITranscriptionJobRepositoryPort } from '@domain/ports/job-repository.port';
import type { IJobProgressNotifierPort } from '@domain/ports/job-events.port';
import type { IJobStoragePort } from '@domain/ports/job-storage.port';
import { formatSecondsToClock } from '@domain/services/time-formatter.service';
import {
  stitchDiarizedChunks,
  type ChunkSegmentBatch,
} from '@domain/services/chunk-speaker-stitcher.service';
import { buildActorsAndTurnsFromSegments } from '@domain/services/actor-metrics.service';

export type ProcessJobPipelineConfig = {
  maxSinglePassSeconds: number;
  chunkTargetSeconds: number;
  chunkOverlapSeconds: number;
  enableActorNameInference: boolean;
};

export class ProcessTranscriptionJobImpl implements IProcessTranscriptionJobUseCase {
  constructor(
    private readonly repository: ITranscriptionJobRepositoryPort,
    private readonly mediaProcessor: IMediaProcessorPort,
    private readonly audioEnhancer: IAudioEnhancerPort,
    private readonly transcriber: ISpeechDiarizedTranscriberPort,
    private readonly actorIntelligence: IActorIntelligencePort,
    private readonly storage: IJobStoragePort,
    private readonly notifier: IJobProgressNotifierPort,
    private readonly config: ProcessJobPipelineConfig,
  ) {}

  async execute(jobId: string): Promise<void> {
    const stored = await this.repository.findStoredJobById(jobId);
    if (!stored) {
      return;
    }

    const workPaths = await this.storage.ensureJobWorkspacePaths(jobId);

    try {
      await this.transitionStage(
        jobId,
        'EXTRACTING_AUDIO',
        10,
        'Preparando el archivo y extrayendo el audio...',
      );

      const probe = await this.mediaProcessor.probeMedia(stored.storedOriginalPath);
      if (!probe.hasAudio) {
        throw new Error('El archivo subido no contiene audio para transcribir.');
      }

      const durationFormatted = formatSecondsToClock(probe.durationSeconds, probe.durationSeconds >= 3600);
      await this.repository.updateStage({
        jobId,
        stage: 'EXTRACTING_AUDIO',
        progressPercent: 18,
        stageDetailMessage: `Duración detectada: ${durationFormatted}. Preparando pista de voz...`,
        durationSeconds: probe.durationSeconds,
        durationFormatted,
      });

      await this.mediaProcessor.extractNormalizedWav({
        inputFilePath: stored.storedOriginalPath,
        outputWavPath: workPaths.extractedWavPath,
        sampleRateHz: 16000,
      });

      await this.transitionStage(
        jobId,
        'ENHANCING_VOICE',
        30,
        'Aclarando las voces y reduciendo el ruido de fondo...',
      );

      const enhanced = await this.audioEnhancer.enhanceSpeechTrack({
        inputWavPath: workPaths.extractedWavPath,
        outputWavPath: workPaths.enhancedWavPath,
        mode: stored.summary.enhanceMode,
      });

      const warnings: string[] = [];
      if (enhanced.warning) {
        warnings.push(enhanced.warning);
      }

      await this.transitionStage(
        jobId,
        'TRANSCRIBING_DIARIZING',
        42,
        'Organizando la grabación para transcribir e identificar participantes...',
      );

      const chunks: AudioChunk[] =
        probe.durationSeconds <= this.config.maxSinglePassSeconds
          ? [
              {
                chunkIndex: 0,
                filePath: enhanced.enhancedWavPath,
                offsetSeconds: 0,
                durationSeconds: probe.durationSeconds,
                overlapStartSeconds: 0,
              },
            ]
          : await this.mediaProcessor.splitBySilenceWithOverlap({
              inputWavPath: enhanced.enhancedWavPath,
              outputDir: workPaths.chunksDir,
              durationSeconds: probe.durationSeconds,
              targetChunkSeconds: this.config.chunkTargetSeconds,
              overlapSeconds: this.config.chunkOverlapSeconds,
            });

      const batches: ChunkSegmentBatch[] = [];
      let detectedLanguage: string | null = null;
      let anyUnseparatedSpeaker = false;

      for (let i = 0; i < chunks.length; i += 1) {
        const chunk = chunks[i];
        const progress = 45 + Math.round(((i + 0.2) / chunks.length) * 40);
        await this.transitionStage(
          jobId,
          'TRANSCRIBING_DIARIZING',
          Math.min(85, progress),
          chunks.length > 1
            ? `Transcribiendo y separando actores (fragmento ${i + 1} de ${chunks.length})...`
            : 'Transcribiendo audio y separando actores con minutos y segundos...',
        );

        const result = await this.transcriber.transcribeAudioChunk({
          chunk,
          languageHint:
            stored.summary.languageHint && stored.summary.languageHint !== 'auto'
              ? stored.summary.languageHint
              : undefined,
        });

        if (!detectedLanguage && result.detectedLanguage) {
          detectedLanguage = result.detectedLanguage;
        }
        if (!result.isSpeakerDifferentiated) {
          anyUnseparatedSpeaker = true;
        }
        if (result.warning && !warnings.includes(result.warning)) {
          warnings.push(result.warning);
        }

        batches.push({
          offsetSeconds: chunk.offsetSeconds,
          overlapStartSeconds: chunk.overlapStartSeconds,
          segments: result.segments,
        });
      }

      const mergedSegments = stitchDiarizedChunks(batches);
      const { actors, turns } = buildActorsAndTurnsFromSegments({
        jobId,
        segments: mergedSegments,
        totalDurationSeconds: probe.durationSeconds,
      });

      let finalActors = actors;
      if (this.config.enableActorNameInference && actors.length > 1 && turns.length > 0) {
        await this.transitionStage(
          jobId,
          'ENRICHING_ACTORS',
          90,
          'Analizando contexto para sugerir nombres de actores...',
        );
        try {
          const suggestions = await this.actorIntelligence.suggestActorNames({
            actors,
            turns: turns.slice(0, 80),
          });
          const suggestionById = new Map(suggestions.map((s) => [s.actorId, s.suggestedName]));
          finalActors = actors.map((actor) => ({
            ...actor,
            suggestedName: suggestionById.get(actor.actorId) ?? null,
          }));
        } catch {
          // La inferencia de nombres es opcional y nunca debe hacer fallar la transcripción.
        }
      }

      await this.repository.saveCompletedTranscript({
        jobId,
        durationSeconds: probe.durationSeconds,
        durationFormatted,
        detectedLanguage,
        storedEnhancedPath:
          enhanced.strategyUsed === 'NONE' ? null : enhanced.enhancedWavPath,
        enhancementUsed: enhanced.strategyUsed,
        hasDiarizationWarning: anyUnseparatedSpeaker,
        warningMessage: warnings.length > 0 ? warnings.join(' | ') : null,
        actors: finalActors,
        turns,
      });

      this.notifier.emitProgress({
        jobId,
        stage: 'COMPLETED',
        progressPercent: 100,
        stageDetailMessage: `Transcripción finalizada: ${finalActors.length} actor(es) y ${turns.length} intervenciones.`,
        timestamp: new Date().toISOString(),
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      await this.repository.updateStage({
        jobId,
        stage: 'FAILED',
        progressPercent: 100,
        stageDetailMessage: 'Error durante el procesamiento.',
        errorMessage: message,
      });
      this.notifier.emitProgress({
        jobId,
        stage: 'FAILED',
        progressPercent: 100,
        stageDetailMessage: message,
        timestamp: new Date().toISOString(),
      });
    } finally {
      await this.storage.removeTemporaryDirectory(workPaths.chunksDir).catch(() => {});
    }
  }

  private async transitionStage(
    jobId: string,
    stage: JobStage,
    progressPercent: number,
    stageDetailMessage: string,
  ): Promise<void> {
    await this.repository.updateStage({
      jobId,
      stage,
      progressPercent,
      stageDetailMessage,
    });
    this.notifier.emitProgress({
      jobId,
      stage,
      progressPercent,
      stageDetailMessage,
      timestamp: new Date().toISOString(),
    });
  }
}
