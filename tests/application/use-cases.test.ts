import { describe, expect, it, vi } from 'vitest';
import type { ITranscriptionJobRepositoryPort } from '@domain/ports/job-repository.port';
import type { IMediaProcessorPort } from '@domain/ports/media-processor.port';
import type { IAudioEnhancerPort } from '@domain/ports/audio-enhancer.port';
import type { ISpeechDiarizedTranscriberPort } from '@domain/ports/speech-transcriber.port';
import type { IActorIntelligencePort } from '@domain/ports/actor-intelligence.port';
import type { IJobStoragePort } from '@domain/ports/job-storage.port';
import type { IJobProgressNotifierPort } from '@domain/ports/job-events.port';
import { ProcessTranscriptionJobImpl } from '@application/use-cases/process-transcription-job.impl';
import { UpdateActorsImpl } from '@application/use-cases/update-actors.impl';
import type { TranscriptionJobDetail } from '@shared/types/transcription.type';

describe('Application Use Cases', () => {
  it('orchestrates extraction, enhancement, diarized transcription and actor name suggestions', async () => {
    const savedPayloads: unknown[] = [];

    const repository: ITranscriptionJobRepositoryPort = {
      createJob: vi.fn(),
      updateStage: vi.fn().mockResolvedValue(undefined),
      saveCompletedTranscript: vi.fn(async (input) => {
        savedPayloads.push(input);
      }),
      findStoredJobById: vi.fn().mockResolvedValue({
        storedOriginalPath: '/tmp/original.mp4',
        storedEnhancedPath: null,
        summary: {
          jobId: 'job_abc12345',
          originalFileName: 'meeting.mp4',
          mediaKind: 'VIDEO',
          mimeType: 'video/mp4',
          fileSizeBytes: 4096,
          durationSeconds: null,
          durationFormatted: null,
          languageHint: 'es',
          detectedLanguage: null,
          enhanceMode: 'auto',
          stage: 'QUEUED',
          progressPercent: 2,
          stageDetailMessage: 'En cola',
          enhancementUsed: null,
          hasDiarizationWarning: false,
          warningMessage: null,
          errorMessage: null,
          actorCount: 0,
          turnCount: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      }),
      findJobDetailById: vi.fn(),
      listJobs: vi.fn(),
      replaceActorsAndTurns: vi.fn(),
      listIncompleteJobIds: vi.fn(),
      deleteJob: vi.fn(),
    };

    const mediaProcessor: IMediaProcessorPort = {
      probeMedia: vi.fn().mockResolvedValue({
        durationSeconds: 95,
        hasVideo: true,
        hasAudio: true,
        audioCodec: 'aac',
        sampleRateHz: 48000,
        channels: 2,
      }),
      extractNormalizedWav: vi.fn().mockResolvedValue(undefined),
      splitBySilenceWithOverlap: vi.fn(),
    };

    const audioEnhancer: IAudioEnhancerPort = {
      enhanceSpeechTrack: vi.fn().mockResolvedValue({
        enhancedWavPath: '/tmp/enhanced.wav',
        strategyUsed: 'OMLX_STS_AND_FFMPEG',
        warning: null,
      }),
    };

    const transcriber: ISpeechDiarizedTranscriberPort = {
      transcribeAudioChunk: vi.fn().mockResolvedValue({
        detectedLanguage: 'es',
        isSpeakerDifferentiated: true,
        warning: null,
        segments: [
          { rawSpeakerTag: 'SPEAKER_00', startSeconds: 1, endSeconds: 11, text: 'Hola Ana, empezamos.', words: [] },
          { rawSpeakerTag: 'SPEAKER_01', startSeconds: 12, endSeconds: 22, text: 'Claro Jaime, vamos.', words: [] },
        ],
      }),
    };

    const actorIntelligence: IActorIntelligencePort = {
      suggestActorNames: vi.fn().mockResolvedValue([
        { actorId: 'ACTOR_01', suggestedName: 'Jaime', confidence: 'high' },
        { actorId: 'ACTOR_02', suggestedName: 'Ana', confidence: 'high' },
      ]),
    };

    const storage: IJobStoragePort = {
      ensureJobWorkspacePaths: vi.fn().mockResolvedValue({
        jobDir: '/tmp/job',
        extractedWavPath: '/tmp/job/extracted.wav',
        enhancedWavPath: '/tmp/job/enhanced.wav',
        chunksDir: '/tmp/job/chunks',
      }),
      removeTemporaryDirectory: vi.fn().mockResolvedValue(undefined),
      removeJobDirectory: vi.fn().mockResolvedValue(undefined),
    };

    const emittedStages: string[] = [];
    const notifier: IJobProgressNotifierPort = {
      emitProgress: vi.fn((event) => emittedStages.push(event.stage)),
      subscribe: vi.fn(),
    };

    const useCase = new ProcessTranscriptionJobImpl(
      repository,
      mediaProcessor,
      audioEnhancer,
      transcriber,
      actorIntelligence,
      storage,
      notifier,
      {
        maxSinglePassSeconds: 2700,
        chunkTargetSeconds: 900,
        chunkOverlapSeconds: 30,
        enableActorNameInference: true,
      },
    );

    await useCase.execute('job_abc12345');

    expect(emittedStages).toContain('EXTRACTING_AUDIO');
    expect(emittedStages).toContain('ENHANCING_VOICE');
    expect(emittedStages).toContain('TRANSCRIBING_DIARIZING');
    expect(emittedStages).toContain('ENRICHING_ACTORS');
    expect(emittedStages[emittedStages.length - 1]).toBe('COMPLETED');
    expect(savedPayloads).toHaveLength(1);
    const saved = savedPayloads[0] as { actors: Array<{ suggestedName: string | null }> };
    expect(saved.actors.map((a) => a.suggestedName)).toEqual(['Jaime', 'Ana']);
  });

  it('merges two actors and recalculates spoken metrics', async () => {
    let currentDetail: TranscriptionJobDetail = {
      summary: {
        jobId: 'job_merge_01',
        originalFileName: 'call.wav',
        mediaKind: 'AUDIO',
        mimeType: 'audio/wav',
        fileSizeBytes: 1000,
        durationSeconds: 60,
        durationFormatted: '01:00',
        languageHint: 'es',
        detectedLanguage: 'es',
        enhanceMode: 'ffmpeg',
        stage: 'COMPLETED',
        progressPercent: 100,
        stageDetailMessage: 'Completado',
        enhancementUsed: 'FFMPEG_DSP_ONLY',
        hasDiarizationWarning: false,
        warningMessage: null,
        errorMessage: null,
        actorCount: 2,
        turnCount: 2,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      actors: [
        {
          actorId: 'ACTOR_01',
          rawSpeakerTag: 'SPEAKER_00',
          displayName: 'Carlos',
          suggestedName: null,
          colorToken: '#008937',
          totalSpokenSeconds: 20,
          totalSpokenFormatted: '20s',
          participationPercentage: 50,
          turnCount: 1,
          activeMinuteRanges: [],
        },
        {
          actorId: 'ACTOR_02',
          rawSpeakerTag: 'SPEAKER_01',
          displayName: 'Actor 2',
          suggestedName: null,
          colorToken: '#1d6fa5',
          totalSpokenSeconds: 20,
          totalSpokenFormatted: '20s',
          participationPercentage: 50,
          turnCount: 1,
          activeMinuteRanges: [],
        },
      ],
      turns: [
        {
          turnId: 't1',
          jobId: 'job_merge_01',
          actorId: 'ACTOR_01',
          text: 'Primera parte',
          timing: { startSeconds: 0, endSeconds: 20, durationSeconds: 20, startFormatted: '00:00', endFormatted: '00:20' },
          words: [],
        },
        {
          turnId: 't2',
          jobId: 'job_merge_01',
          actorId: 'ACTOR_02',
          text: 'Segunda parte',
          timing: { startSeconds: 25, endSeconds: 45, durationSeconds: 20, startFormatted: '00:25', endFormatted: '00:45' },
          words: [],
        },
      ],
      originalMediaUrl: '/api/jobs/job_merge_01/media/original',
      enhancedAudioUrl: null,
    };

    const repository: ITranscriptionJobRepositoryPort = {
      createJob: vi.fn(),
      updateStage: vi.fn(),
      saveCompletedTranscript: vi.fn(),
      findStoredJobById: vi.fn(),
      findJobDetailById: vi.fn(async () => currentDetail),
      listJobs: vi.fn(),
      replaceActorsAndTurns: vi.fn(async (_jobId, actors, turns) => {
        currentDetail = { ...currentDetail, actors, turns };
      }),
      listIncompleteJobIds: vi.fn(),
      deleteJob: vi.fn(),
    };

    const useCase = new UpdateActorsImpl(repository);
    const result = await useCase.execute({
      action: 'merge',
      jobId: 'job_merge_01',
      sourceActorId: 'ACTOR_02',
      targetActorId: 'ACTOR_01',
    });

    expect(result.actors).toHaveLength(1);
    expect(result.actors[0].displayName).toBe('Carlos');
    expect(result.actors[0].totalSpokenSeconds).toBe(40);
    expect(result.actors[0].participationPercentage).toBe(100);
    expect(result.turns.every((t) => t.actorId === 'ACTOR_01')).toBe(true);
  });
});
