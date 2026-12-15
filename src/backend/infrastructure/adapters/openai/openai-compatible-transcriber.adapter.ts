import { openAsBlob } from 'node:fs';
import type { WordTimestamp } from '@shared/types/transcription.type';
import type {
  ISpeechDiarizedTranscriberPort,
  TranscribeChunkParams,
} from '@domain/ports/speech-transcriber.port';
import type {
  ChunkTranscriptionResult,
  DiarizedRawSegment,
} from '@domain/types/media-pipeline.type';
import { ExternalProviderError } from '@domain/errors/domain.error';

export type OpenAITranscriberConfig = {
  aiBaseUrl: string;
  aiApiKey: string;
  primaryDiarizedModel: string;
  fallbackSttModel: string;
  requestTimeoutMs: number;
};

type RawWordShape = {
  word?: string;
  text?: string;
  start?: number;
  end?: number;
  probability?: number;
};

type RawSegmentShape = {
  speaker?: string;
  speaker_id?: string;
  actor?: string;
  start?: number;
  end?: number;
  text?: string;
  words?: RawWordShape[];
};

type RawTranscriptionPayload = {
  text?: string;
  language?: string;
  duration?: number;
  segments?: RawSegmentShape[];
  utterances?: RawSegmentShape[];
};

function mapWords(rawWords: RawWordShape[] | undefined): WordTimestamp[] {
  if (!Array.isArray(rawWords)) return [];
  return rawWords
    .map((item) => ({
      word: (item.word ?? item.text ?? '').trim(),
      startSeconds: Number(item.start ?? 0),
      endSeconds: Number(item.end ?? item.start ?? 0),
      confidence: typeof item.probability === 'number' ? Number(item.probability.toFixed(3)) : null,
    }))
    .filter((item) => item.word.length > 0);
}

function parseTranscriptionPayload(
  payload: RawTranscriptionPayload,
  fallbackDurationSeconds: number,
  expectDiarization: boolean,
): { segments: DiarizedRawSegment[]; hasSpeakerLabels: boolean; detectedLanguage: string | null } {
  const rawList = Array.isArray(payload.segments)
    ? payload.segments
    : Array.isArray(payload.utterances)
      ? payload.utterances
      : [];

  if (rawList.length > 0) {
    let foundSpeakerTag = false;
    const segments: DiarizedRawSegment[] = rawList
      .map((item) => {
        const speaker = item.speaker ?? item.speaker_id ?? item.actor;
        if (speaker && String(speaker).trim().length > 0) {
          foundSpeakerTag = true;
        }
        return {
          rawSpeakerTag: speaker ? String(speaker).trim() : 'SPEAKER_00',
          startSeconds: Number(item.start ?? 0),
          endSeconds: Number(item.end ?? item.start ?? 0),
          text: String(item.text ?? '').trim(),
          words: mapWords(item.words),
        };
      })
      .filter((item) => item.text.length > 0);

    return {
      segments,
      hasSpeakerLabels: foundSpeakerTag && expectDiarization,
      detectedLanguage: payload.language ?? null,
    };
  }

  const plainText = (payload.text ?? '').trim();
  if (!plainText) {
    return {
      segments: [],
      hasSpeakerLabels: false,
      detectedLanguage: payload.language ?? null,
    };
  }

  return {
    segments: [
      {
        rawSpeakerTag: 'SPEAKER_00',
        startSeconds: 0,
        endSeconds: Number(payload.duration ?? fallbackDurationSeconds),
        text: plainText,
        words: [],
      },
    ],
    hasSpeakerLabels: false,
    detectedLanguage: payload.language ?? null,
  };
}

export class OpenAICompatibleTranscriberAdapter implements ISpeechDiarizedTranscriberPort {
  constructor(private readonly config: OpenAITranscriberConfig) {}

  async transcribeAudioChunk(params: TranscribeChunkParams): Promise<ChunkTranscriptionResult> {
    try {
      const payload = await this.requestTranscription({
        filePath: params.chunk.filePath,
        model: this.config.primaryDiarizedModel,
        responseFormat: 'diarized_json',
        languageHint: params.languageHint,
        promptContext: params.promptContext,
        includeWordTimestamps: false,
      });

      const parsed = parseTranscriptionPayload(payload, params.chunk.durationSeconds, true);
      return {
        detectedLanguage: parsed.detectedLanguage,
        isSpeakerDifferentiated: parsed.hasSpeakerLabels,
        warning: parsed.hasSpeakerLabels
          ? null
          : 'No se detectaron múltiples voces separadas en esta grabación.',
        segments: parsed.segments,
      };
    } catch (primaryError: unknown) {
      if (
        !this.config.fallbackSttModel ||
        this.config.fallbackSttModel === this.config.primaryDiarizedModel
      ) {
        const message = primaryError instanceof Error ? primaryError.message : String(primaryError);
        throw new ExternalProviderError(`Error transcribiendo audio en servidor IA: ${message}`);
      }

      const reason = primaryError instanceof Error ? primaryError.message : String(primaryError);
      console.warn(
        `[j5-transcribe] Modelo primario (${this.config.primaryDiarizedModel}) falló, usando fallback (${this.config.fallbackSttModel}): ${reason}`,
      );

      const fallbackPayload = await this.requestTranscription({
        filePath: params.chunk.filePath,
        model: this.config.fallbackSttModel,
        responseFormat: 'verbose_json',
        languageHint: params.languageHint,
        promptContext: params.promptContext,
        includeWordTimestamps: true,
      });

      const parsed = parseTranscriptionPayload(
        fallbackPayload,
        params.chunk.durationSeconds,
        false,
      );

      return {
        detectedLanguage: parsed.detectedLanguage,
        isSpeakerDifferentiated: false,
        warning:
          'Esta grabación se transcribió en una sola pista de voz porque el reconocimiento de múltiples participantes no estuvo disponible.',
        segments: parsed.segments,
      };
    }
  }

  private async requestTranscription(options: {
    filePath: string;
    model: string;
    responseFormat: 'diarized_json' | 'verbose_json';
    languageHint?: string;
    promptContext?: string;
    includeWordTimestamps: boolean;
  }): Promise<RawTranscriptionPayload> {
    const fileBlob = await openAsBlob(options.filePath, { type: 'audio/wav' });
    const form = new FormData();
    form.append('file', fileBlob, 'chunk.wav');
    form.append('model', options.model);
    form.append('response_format', options.responseFormat);
    form.append('temperature', '0');

    if (options.responseFormat === 'diarized_json') {
      form.append('max_tokens', '32768');
    }
    if (options.includeWordTimestamps) {
      form.append('word_timestamps', 'true');
    }
    if (options.languageHint) {
      form.append('language', options.languageHint);
    }
    if (options.promptContext) {
      form.append('prompt', options.promptContext);
    }

    const headers: Record<string, string> = {};
    if (this.config.aiApiKey) {
      headers.Authorization = `Bearer ${this.config.aiApiKey}`;
    }

    const response = await fetch(`${this.config.aiBaseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers,
      body: form,
      signal: AbortSignal.timeout(this.config.requestTimeoutMs),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`HTTP ${response.status} ${errorText.slice(0, 200)}`);
    }

    return (await response.json()) as RawTranscriptionPayload;
  }
}
