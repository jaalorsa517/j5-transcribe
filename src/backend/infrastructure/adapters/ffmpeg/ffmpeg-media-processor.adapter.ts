import { spawn } from 'node:child_process';
import { join } from 'node:path';
import type {
  ExtractNormalizedWavParams,
  IMediaProcessorPort,
  SplitAudioParams,
} from '@domain/ports/media-processor.port';
import type { AudioChunk, MediaProbeInfo } from '@domain/types/media-pipeline.type';

type CommandResult = {
  stdout: string;
  stderr: string;
};

function runBinary(binaryPath: string, args: string[]): Promise<CommandResult> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(binaryPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      rejectPromise(new Error(`No se pudo ejecutar "${binaryPath}": ${err.message}`));
    });
    child.on('close', (code) => {
      if (code === 0) {
        resolvePromise({ stdout, stderr });
      } else {
        rejectPromise(
          new Error(`"${binaryPath}" terminó con código ${String(code)}: ${stderr.slice(-600)}`),
        );
      }
    });
  });
}

export class FfmpegMediaProcessorAdapter implements IMediaProcessorPort {
  constructor(
    private readonly ffmpegPath: string,
    private readonly ffprobePath: string,
  ) {}

  async probeMedia(inputFilePath: string): Promise<MediaProbeInfo> {
    const { stdout } = await runBinary(this.ffprobePath, [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      inputFilePath,
    ]);

    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        sample_rate?: string;
        channels?: number;
        duration?: string;
      }>;
    };

    const streams = parsed.streams ?? [];
    const audioStream = streams.find((stream) => stream.codec_type === 'audio');
    const videoStream = streams.find((stream) => stream.codec_type === 'video');

    const durationRaw =
      parsed.format?.duration ?? audioStream?.duration ?? videoStream?.duration ?? '0';
    const durationSeconds = Number.parseFloat(durationRaw);

    return {
      durationSeconds: Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0,
      hasVideo: Boolean(videoStream),
      hasAudio: Boolean(audioStream),
      audioCodec: audioStream?.codec_name ?? null,
      sampleRateHz: audioStream?.sample_rate ? Number.parseInt(audioStream.sample_rate, 10) : null,
      channels: audioStream?.channels ?? null,
    };
  }

  async extractNormalizedWav(params: ExtractNormalizedWavParams): Promise<void> {
    await runBinary(this.ffmpegPath, [
      '-y',
      '-i',
      params.inputFilePath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      String(params.sampleRateHz),
      '-c:a',
      'pcm_s16le',
      params.outputWavPath,
    ]);
  }

  async splitBySilenceWithOverlap(params: SplitAudioParams): Promise<AudioChunk[]> {
    const silenceMidpoints = await this.detectSilenceMidpoints(params.inputWavPath);
    const cutPoints = this.computeOptimalCutPoints(
      params.durationSeconds,
      params.targetChunkSeconds,
      silenceMidpoints,
    );

    const boundaries = [0, ...cutPoints, params.durationSeconds];
    const chunks: AudioChunk[] = [];

    for (let i = 0; i < boundaries.length - 1; i += 1) {
      const logicalStart = boundaries[i];
      const logicalEnd = boundaries[i + 1];
      const offsetSeconds = i === 0 ? 0 : Math.max(0, logicalStart - params.overlapSeconds);
      const chunkDuration = Math.max(0.5, logicalEnd - offsetSeconds);
      const chunkPath = join(params.outputDir, `chunk_${String(i).padStart(3, '0')}.wav`);

      await runBinary(this.ffmpegPath, [
        '-y',
        '-ss',
        offsetSeconds.toFixed(3),
        '-t',
        chunkDuration.toFixed(3),
        '-i',
        params.inputWavPath,
        '-ac',
        '1',
        '-ar',
        '16000',
        '-c:a',
        'pcm_s16le',
        chunkPath,
      ]);

      chunks.push({
        chunkIndex: i,
        filePath: chunkPath,
        offsetSeconds: Number(offsetSeconds.toFixed(2)),
        durationSeconds: Number(chunkDuration.toFixed(2)),
        overlapStartSeconds: Number(offsetSeconds.toFixed(2)),
      });
    }

    return chunks;
  }

  async applyVoiceIsolationDsp(inputWavPath: string, outputWavPath: string): Promise<void> {
    const filterChain = [
      'highpass=f=85',
      'lowpass=f=7600',
      'afftdn=nf=-25:nt=w',
      'dynaudnorm=p=0.9:s=5',
      'loudnorm=I=-16:TP=-1.5:LRA=11',
    ].join(',');

    await runBinary(this.ffmpegPath, [
      '-y',
      '-i',
      inputWavPath,
      '-af',
      filterChain,
      '-ac',
      '1',
      '-ar',
      '16000',
      '-c:a',
      'pcm_s16le',
      outputWavPath,
    ]);
  }

  private async detectSilenceMidpoints(wavPath: string): Promise<number[]> {
    const { stderr } = await runBinary(this.ffmpegPath, [
      '-i',
      wavPath,
      '-af',
      'silencedetect=noise=-32dB:d=0.45',
      '-f',
      'null',
      '-',
    ]);

    const midpoints: number[] = [];
    let currentStart: number | null = null;

    for (const line of stderr.split('\n')) {
      const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
      if (startMatch) {
        currentStart = Number.parseFloat(startMatch[1]);
        continue;
      }
      const endMatch = line.match(/silence_end:\s*([0-9.]+)/);
      if (endMatch && currentStart !== null) {
        const endVal = Number.parseFloat(endMatch[1]);
        if (Number.isFinite(endVal) && endVal >= currentStart) {
          midpoints.push((currentStart + endVal) / 2);
        }
        currentStart = null;
      }
    }

    return midpoints;
  }

  private computeOptimalCutPoints(
    totalDuration: number,
    targetChunkSeconds: number,
    silenceMidpoints: number[],
  ): number[] {
    const cuts: number[] = [];
    let cursor = targetChunkSeconds;
    const searchWindow = Math.min(90, targetChunkSeconds * 0.15);

    while (cursor < totalDuration - Math.min(60, targetChunkSeconds * 0.2)) {
      let bestCut = cursor;
      let bestDistance = Number.POSITIVE_INFINITY;

      for (const silencePoint of silenceMidpoints) {
        const distance = Math.abs(silencePoint - cursor);
        if (distance <= searchWindow && distance < bestDistance) {
          bestDistance = distance;
          bestCut = silencePoint;
        }
      }

      cuts.push(Number(bestCut.toFixed(2)));
      cursor = bestCut + targetChunkSeconds;
    }

    return cuts;
  }
}
