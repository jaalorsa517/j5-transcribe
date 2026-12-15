import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { FfmpegMediaProcessorAdapter } from '@infrastructure/adapters/ffmpeg/ffmpeg-media-processor.adapter';
import { createAppContainer, type AppContainer } from '@infrastructure/config/container.config';
import { createHttpApp } from '@infrastructure/entry-points/http/app';

describe('Infrastructure Integration: FFmpeg + Express 5 + SQLite', () => {
  let tempDir: string;
  let sampleMp4Path: string;
  let container: AppContainer;

  beforeAll(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'j5-transcribe-test-'));
    sampleMp4Path = join(tempDir, 'sample_meeting.mp4');

    const ffmpegGen = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=160x120:d=2',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=2',
        '-c:v',
        'libx264',
        '-t',
        '2',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        sampleMp4Path,
      ],
      { stdio: 'pipe' },
    );

    if (ffmpegGen.status !== 0) {
      throw new Error(`No se pudo generar MP4 sintético: ${ffmpegGen.stderr.toString()}`);
    }

    container = createAppContainer({
      port: 0,
      host: '127.0.0.1',
      dataDir: join(tempDir, 'data'),
      ffmpegPath: 'ffmpeg',
      ffprobePath: 'ffprobe',
      aiBaseUrl: 'http://127.0.0.1:9/v1',
      aiApiKey: '',
      aiEnhanceModel: 'DeepFilterNet-mlx',
      aiEnhanceMode: 'ffmpeg',
      aiTranscribeModel: 'VibeVoice-ASR-4bit',
      aiTranscribeFallbackModel: 'whisper-large-v3-turbo',
      aiActorLlmModel: 'Qwen3.5-9B-MLX-4bit',
      aiEnableActorNameInference: false,
      maxSinglePassSeconds: 2700,
      chunkTargetSeconds: 900,
      chunkOverlapSeconds: 30,
      aiRequestTimeoutMs: 2000,
    });
  });

  afterAll(() => {
    container.shutdown();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('probes MP4, extracts normalized WAV and applies FFmpeg DSP voice filter', async () => {
    const adapter = new FfmpegMediaProcessorAdapter('ffmpeg', 'ffprobe');
    const probe = await adapter.probeMedia(sampleMp4Path);

    expect(probe.hasVideo).toBe(true);
    expect(probe.hasAudio).toBe(true);
    expect(probe.durationSeconds).toBeGreaterThan(1.5);

    const extractedPath = join(tempDir, 'extracted.wav');
    const cleanPath = join(tempDir, 'clean.wav');

    await adapter.extractNormalizedWav({
      inputFilePath: sampleMp4Path,
      outputWavPath: extractedPath,
      sampleRateHz: 16000,
    });
    await adapter.applyVoiceIsolationDsp(extractedPath, cleanPath);

    expect(statSync(extractedPath).size).toBeGreaterThan(10_000);
    expect(statSync(cleanPath).size).toBeGreaterThan(10_000);
  });

  it('streams multipart upload, serves HTTP 206 Partial Content Range and lists jobs', async () => {
    const app = createHttpApp(container);

    const uploadRes = await request(app)
      .post('/api/jobs')
      .field('languageHint', 'es')
      .field('enhanceMode', 'ffmpeg')
      .attach('file', sampleMp4Path);

    expect(uploadRes.status).toBe(202);
    expect(uploadRes.body.jobId).toBeTruthy();
    expect(uploadRes.body.mediaKind).toBe('VIDEO');

    const jobId = uploadRes.body.jobId as string;

    const listRes = await request(app).get('/api/jobs');
    expect(listRes.status).toBe(200);
    expect(listRes.body.items.some((item: { jobId: string }) => item.jobId === jobId)).toBe(true);

    const rangeRes = await request(app)
      .get(`/api/jobs/${jobId}/media/original`)
      .set('Range', 'bytes=0-63');

    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers['accept-ranges']).toBe('bytes');
    expect(rangeRes.headers['content-range']).toMatch(/^bytes 0-63\//);
  });
});
