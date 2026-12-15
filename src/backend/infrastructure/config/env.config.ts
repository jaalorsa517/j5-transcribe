import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { EnhancementMode } from '@shared/types/transcription.type';

export type AppConfig = {
  port: number;
  host: string;
  dataDir: string;
  ffmpegPath: string;
  ffprobePath: string;
  aiBaseUrl: string;
  aiApiKey: string;
  aiEnhanceModel: string;
  aiEnhanceMode: EnhancementMode;
  aiTranscribeModel: string;
  aiTranscribeFallbackModel: string;
  aiActorLlmModel: string;
  aiEnableActorNameInference: boolean;
  maxSinglePassSeconds: number;
  chunkTargetSeconds: number;
  chunkOverlapSeconds: number;
  aiRequestTimeoutMs: number;
};

function loadOptionalEnvFiles(cwd: string): void {
  const candidates = [resolve(cwd, '.env'), resolve(cwd, '.env.local')];
  for (const filePath of candidates) {
    if (existsSync(filePath) && typeof process.loadEnvFile === 'function') {
      try {
        process.loadEnvFile(filePath);
      } catch {
        // Ignorar archivo .env malformado o inaccesible; se usan defaults y env del sistema.
      }
    }
  }
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseEnhanceMode(raw: string | undefined): EnhancementMode {
  if (raw === 'auto' || raw === 'omlx' || raw === 'ffmpeg' || raw === 'none') {
    return raw;
  }
  return 'auto';
}

export function loadAppConfig(cwd = process.cwd()): AppConfig {
  loadOptionalEnvFiles(cwd);

  const rawBaseUrl = (process.env.AI_BASE_URL || 'http://mac-mini-de-jaime.local:8000/v1').trim();
  const aiBaseUrl = rawBaseUrl.replace(/\/+$/, '');
  const aiApiKey = (process.env.AI_API_KEY || process.env.MAC_LLM_API_KEY || '').trim();

  return {
    port: parsePositiveInt(process.env.PORT, 3500),
    host: (process.env.HOST || '0.0.0.0').trim(),
    dataDir: resolve(cwd, process.env.DATA_DIR || './data'),
    ffmpegPath: (process.env.FFMPEG_PATH || 'ffmpeg').trim(),
    ffprobePath: (process.env.FFPROBE_PATH || 'ffprobe').trim(),
    aiBaseUrl,
    aiApiKey,
    aiEnhanceModel: (process.env.AI_ENHANCE_MODEL || 'DeepFilterNet-mlx').trim(),
    aiEnhanceMode: parseEnhanceMode(process.env.AI_ENHANCE_MODE),
    aiTranscribeModel: (process.env.AI_TRANSCRIBE_MODEL || 'VibeVoice-ASR-4bit').trim(),
    aiTranscribeFallbackModel: (
      process.env.AI_TRANSCRIBE_FALLBACK_MODEL || 'whisper-large-v3-turbo'
    ).trim(),
    aiActorLlmModel: (process.env.AI_ACTOR_LLM_MODEL || 'Qwen3.5-9B-MLX-4bit').trim(),
    aiEnableActorNameInference: process.env.AI_ENABLE_ACTOR_NAME_INFERENCE !== 'false',
    maxSinglePassSeconds: parsePositiveInt(process.env.MAX_SINGLE_PASS_SECONDS, 2700),
    chunkTargetSeconds: parsePositiveInt(process.env.CHUNK_TARGET_SECONDS, 900),
    chunkOverlapSeconds: parsePositiveInt(process.env.CHUNK_OVERLAP_SECONDS, 30),
    aiRequestTimeoutMs: parsePositiveInt(process.env.AI_REQUEST_TIMEOUT_MS, 600_000),
  };
}
