import { openAsBlob } from 'node:fs';
import { copyFile, writeFile } from 'node:fs/promises';
import type { EnhanceSpeechParams, IAudioEnhancerPort } from '@domain/ports/audio-enhancer.port';
import type { AudioEnhancementResult } from '@domain/types/media-pipeline.type';
import type { FfmpegMediaProcessorAdapter } from '@infrastructure/adapters/ffmpeg/ffmpeg-media-processor.adapter';

export type CompositeEnhancerConfig = {
  aiBaseUrl: string;
  aiApiKey: string;
  enhanceModel: string;
  requestTimeoutMs: number;
};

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

    try {
      const tempNeuralPath = `${params.outputWavPath}.sts.wav`;
      await this.callOmlxAudioProcess(params.inputWavPath, tempNeuralPath);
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

      await this.ffmpegProcessor.applyVoiceIsolationDsp(params.inputWavPath, params.outputWavPath);
      return {
        enhancedWavPath: params.outputWavPath,
        strategyUsed: 'FFMPEG_DSP_ONLY',
        warning: null,
      };
    }
  }

  private async callOmlxAudioProcess(inputWavPath: string, outputPath: string): Promise<void> {
    const fileBlob = await openAsBlob(inputWavPath, { type: 'audio/wav' });
    const form = new FormData();
    form.append('file', fileBlob, 'audio.wav');
    form.append('model', this.config.enhanceModel);

    const headers: Record<string, string> = {};
    if (this.config.aiApiKey) {
      headers.Authorization = `Bearer ${this.config.aiApiKey}`;
    }

    const response = await fetch(`${this.config.aiBaseUrl}/audio/process`, {
      method: 'POST',
      headers,
      body: form,
      signal: AbortSignal.timeout(this.config.requestTimeoutMs),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`HTTP ${response.status} ${errorText.slice(0, 180)}`);
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength < 64) {
      throw new Error('Respuesta vacía desde /v1/audio/process.');
    }
    await writeFile(outputPath, bytes);
  }
}
