import { describe, expect, it } from 'vitest';
import {
  buildTimeInterval,
  formatDurationHuman,
  formatSecondsToClock,
  formatSecondsToSubtitleClock,
} from '@domain/services/time-formatter.service';
import { stitchDiarizedChunks } from '@domain/services/chunk-speaker-stitcher.service';
import { buildActorsAndTurnsFromSegments } from '@domain/services/actor-metrics.service';
import { formatTranscriptForExport } from '@domain/services/transcript-exporter.service';
import type { TranscriptionJobDetail } from '@shared/types/transcription.type';

describe('Domain Services: Time Formatter', () => {
  it('formats seconds into MM:SS and HH:MM:SS correctly', () => {
    expect(formatSecondsToClock(0)).toBe('00:00');
    expect(formatSecondsToClock(65)).toBe('01:05');
    expect(formatSecondsToClock(3661)).toBe('01:01:01');
    expect(formatSecondsToClock(65, true)).toBe('00:01:05');
    expect(formatDurationHuman(125)).toBe('2m 5s');
    expect(formatSecondsToSubtitleClock(65.5, ',')).toBe('00:01:05,500');
    expect(formatSecondsToSubtitleClock(65.5, '.')).toBe('00:01:05.500');
  });

  it('builds consistent time intervals', () => {
    const interval = buildTimeInterval(12.25, 42.75);
    expect(interval.durationSeconds).toBe(30.5);
    expect(interval.startFormatted).toBe('00:12');
    expect(interval.endFormatted).toBe('00:42');
  });
});

describe('Domain Services: ChunkSpeakerStitcher', () => {
  it('reconciles flipped speaker labels across overlapping chunks', () => {
    const stitched = stitchDiarizedChunks([
      {
        offsetSeconds: 0,
        overlapStartSeconds: 0,
        segments: [
          { rawSpeakerTag: 'SPEAKER_00', startSeconds: 0, endSeconds: 40, text: 'Inicio de Jaime', words: [] },
          { rawSpeakerTag: 'SPEAKER_01', startSeconds: 42, endSeconds: 60, text: 'Respuesta de Laura en borde', words: [] },
        ],
      },
      {
        offsetSeconds: 30,
        overlapStartSeconds: 30,
        segments: [
          // En el chunk 2 las etiquetas se invierten: Laura pasa a SPEAKER_00 y Jaime a SPEAKER_01
          { rawSpeakerTag: 'SPEAKER_01', startSeconds: 0, endSeconds: 10, text: 'Inicio de Jaime', words: [] },
          { rawSpeakerTag: 'SPEAKER_00', startSeconds: 12, endSeconds: 30, text: 'Respuesta de Laura en borde', words: [] },
          { rawSpeakerTag: 'SPEAKER_00', startSeconds: 32, endSeconds: 50, text: 'Laura continúa hablando', words: [] },
          { rawSpeakerTag: 'SPEAKER_01', startSeconds: 52, endSeconds: 70, text: 'Jaime cierra el punto', words: [] },
        ],
      },
    ]);

    const lauraContinues = stitched.find((s) => s.text.includes('Laura continúa'));
    const jaimeCloses = stitched.find((s) => s.text.includes('Jaime cierra'));

    expect(lauraContinues?.rawSpeakerTag).toBe('SPEAKER_01');
    expect(jaimeCloses?.rawSpeakerTag).toBe('SPEAKER_00');
  });
});

describe('Domain Services: Actor Metrics & Export', () => {
  it('calculates participation percentages and exports SRT/Markdown', () => {
    const { actors, turns } = buildActorsAndTurnsFromSegments({
      jobId: 'job_test_01',
      totalDurationSeconds: 120,
      segments: [
        { rawSpeakerTag: 'SPEAKER_00', startSeconds: 0, endSeconds: 30, text: 'Buenos días equipo.', words: [] },
        { rawSpeakerTag: 'SPEAKER_01', startSeconds: 32, endSeconds: 42, text: 'Hola, todo listo.', words: [] },
      ],
    });

    expect(actors).toHaveLength(2);
    expect(actors[0].totalSpokenSeconds).toBe(30);
    expect(actors[0].participationPercentage).toBe(75);
    expect(actors[1].participationPercentage).toBe(25);
    expect(turns[1].timing.startFormatted).toBe('00:32');

    const detail: TranscriptionJobDetail = {
      summary: {
        jobId: 'job_test_01',
        originalFileName: 'reunion-sprint.mp4',
        mediaKind: 'VIDEO',
        mimeType: 'video/mp4',
        fileSizeBytes: 2048,
        durationSeconds: 120,
        durationFormatted: '02:00',
        languageHint: 'es',
        detectedLanguage: 'es',
        enhanceMode: 'auto',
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
        updatedAt: '2026-01-01T00:01:00.000Z',
      },
      actors,
      turns,
      originalMediaUrl: '/api/jobs/job_test_01/media/original',
      enhancedAudioUrl: '/api/jobs/job_test_01/media/enhanced',
    };

    const srt = formatTranscriptForExport(detail, 'srt');
    expect(srt.fileName).toBe('reunion-sprint.srt');
    expect(srt.content).toContain('00:00:32,000 --> 00:00:42,000');
    expect(srt.content).toContain('[Actor 2] Hola, todo listo.');

    const md = formatTranscriptForExport(detail, 'markdown');
    expect(md.content).toContain('## Participación por Actor');
    expect(md.content).toContain('[00:00 – 00:30] Actor 1:');
  });
});
