import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import type { EnhanceSpeechParams, IAudioEnhancerPort } from '@domain/ports/audio-enhancer.port';
import type { AudioEnhancementResult } from '@domain/types/media-pipeline.type';
import type { FfmpegMediaProcessorAdapter } from '@infrastructure/adapters/ffmpeg/ffmpeg-media-processor.adapter';

const execFileAsync = promisify(execFile);

export type CompositeEnhancerConfig = {
  aiBaseUrl: string;
  aiApiKey: string;
  enhanceModel: string;
  requestTimeoutMs: number;
};

function resolveMlxAudioPython(): string {
  const configured = process.env.MLX_AUDIO_PYTHON?.trim();
  if (configured) {
    return configured;
  }
  const venvPython = resolve(process.cwd(), '.venv/bin/python');
  if (existsSync(venvPython)) {
    return venvPython;
  }
  return 'python3';
}

function resolveMlxAudioModelId(modelName: string): string {
  const trimmed = modelName.trim();
  if (!trimmed) {
    return 'mlx-community/DeepFilterNet-mlx';
  }
  if (trimmed.includes('/') || existsSync(trimmed)) {
    return trimmed;
  }
  return `mlx-community/${trimmed}`;
}

export class CompositeAudioEnhancerAdapter implements IAudioEnhancerPort {
  constructor(
    private readonly ffmpegProcessor: FfmpegMediaProcessorAdapter,
    private readonly config: CompositeEnhancerConfig,
  ) {}

  async enhanceSpeechTrack(params: EnhanceSpeechParams): Promise<AudioEnhancementResult> {
    if (params.mode === 'none') {
      await copyFile(params.inputWavPath, params.outputWavPath);
      return {
        enhancedWavPath: params.outputWavPath,
        strategyUsed: 'NONE',
        warning: null,
      };
    }

    if (params.mode === 'ffmpeg') {
      await this.ffmpegProcessor.applyVoiceIsolationDsp(params.inputWavPath, params.outputWavPath);
      return {
        enhancedWavPath: params.outputWavPath,
        strategyUsed: 'FFMPEG_DSP_ONLY',
        warning: null,
      };
    }

    const temp48kPath = `${params.outputWavPath}.48k.wav`;
    const tempNeuralPath = `${params.outputWavPath}.sts.wav`;

    try {
      await this.callMlxAudioEnhance(params.inputWavPath, temp48kPath, tempNeuralPath);
      await this.ffmpegProcessor.extractNormalizedWav({
        inputFilePath: tempNeuralPath,
        outputWavPath: params.outputWavPath,
        sampleRateHz: 16000,
      });

      return {
        enhancedWavPath: params.outputWavPath,
        strategyUsed: 'OMLX_STS_AND_FFMPEG',
        warning: null,
      };
    } catch (error: unknown) {
      if (params.mode === 'omlx') {
        throw error;
      }

      console.warn(
        '[j5-transcribe] mlx-audio falló, usando limpieza estándar FFmpeg DSP:',
        error instanceof Error ? error.message : String(error),
      );
      await this.ffmpegProcessor.applyVoiceIsolationDsp(params.inputWavPath, params.outputWavPath);
      return {
        enhancedWavPath: params.outputWavPath,
        strategyUsed: 'FFMPEG_DSP_ONLY',
        warning: null,
      };
    } finally {
      await Promise.all([
        rm(temp48kPath, { force: true }),
        rm(tempNeuralPath, { force: true }),
      ]);
    }
  }

  private async callMlxAudioEnhance(
    inputWavPath: string,
    temp48kPath: string,
    outputPath: string,
  ): Promise<void> {
    await this.ffmpegProcessor.extractNormalizedWav({
      inputFilePath: inputWavPath,
      outputWavPath: temp48kPath,
      sampleRateHz: 48000,
    });

    const pythonBin = resolveMlxAudioPython();
    const modelId = resolveMlxAudioModelId(this.config.enhanceModel);

    await execFileAsync(
      pythonBin,
      [
        '-m',
        'mlx_audio.sts.generate',
        '--model',
        modelId,
        '--audio',
        temp48kPath,
        '--output-path',
        outputPath,
      ],
      {
        timeout: this.config.requestTimeoutMs,
        maxBuffer: 10 * 1024 * 1024,
      },
    );

    if (!existsSync(outputPath)) {
      throw new Error('mlx-audio no generó el archivo de salida.');
    }
  }
}
