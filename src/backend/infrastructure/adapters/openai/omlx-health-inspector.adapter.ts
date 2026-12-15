import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  AiModelCapabilityStatus,
  AiServerHealthReport,
} from '@shared/types/transcription.type';
import type { IAiHealthInspectorPort } from '@domain/ports/job-events.port';
import type { AppConfig } from '@infrastructure/config/env.config';

type ModelStatusEntry = {
  id: string;
  loaded?: boolean;
  engine_type?: string;
  model_type?: string;
};

export class OmlxHealthInspectorAdapter implements IAiHealthInspectorPort {
  constructor(private readonly config: AppConfig) {}

  async inspect(): Promise<AiServerHealthReport> {
    const checkedAt = new Date().toISOString();
    const headers: Record<string, string> = {};
    if (this.config.aiApiKey) {
      headers.Authorization = `Bearer ${this.config.aiApiKey}`;
    }

    try {
      const models = await this.fetchRemoteModels(headers);
      const byId = new Map(models.map((item) => [item.id, item]));

      const resolveCapability = (targetId: string): AiModelCapabilityStatus => {
        const match =
          byId.get(targetId) ??
          models.find((m) => m.id.toLowerCase().includes(targetId.toLowerCase()));
        return {
          id: targetId,
          installed: Boolean(match),
          loaded: Boolean(match?.loaded),
          engineType: match?.engine_type ?? match?.model_type ?? null,
        };
      };

      const remoteEnhanceModel = resolveCapability(this.config.aiEnhanceModel);
      const hasLocalMlxAudio =
        Boolean(process.env.MLX_AUDIO_PYTHON?.trim()) ||
        existsSync(resolve(process.cwd(), '.venv/bin/python'));
      const enhanceModel: AiModelCapabilityStatus = remoteEnhanceModel.installed
        ? remoteEnhanceModel
        : hasLocalMlxAudio
          ? {
              id: this.config.aiEnhanceModel,
              installed: true,
              loaded: true,
              engineType: 'mlx-audio (local)',
            }
          : remoteEnhanceModel;
      const transcribeModel = resolveCapability(this.config.aiTranscribeModel);
      const fallbackTranscribeModel = resolveCapability(this.config.aiTranscribeFallbackModel);
      const actorLlmModel = resolveCapability(this.config.aiActorLlmModel);

      const recommendations: string[] = [];
      if (!enhanceModel.installed) {
        recommendations.push(
          'La reducción avanzada de ruido no está activa en el servidor de IA; se usará la limpieza estándar de voz automáticamente.',
        );
      }
      if (!transcribeModel.installed) {
        recommendations.push(
          'El modelo de separación de participantes no está disponible; las grabaciones se transcribirán con una sola voz.',
        );
      }

      return {
        reachable: true,
        baseUrl: this.config.aiBaseUrl,
        checkedAt,
        errorMessage: null,
        installedModelIds: models.map((m) => m.id),
        enhanceModel,
        transcribeModel,
        fallbackTranscribeModel,
        actorLlmModel,
        recommendations,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const emptyStatus = (id: string): AiModelCapabilityStatus => ({
        id,
        installed: false,
        loaded: false,
        engineType: null,
      });

      return {
        reachable: false,
        baseUrl: this.config.aiBaseUrl,
        checkedAt,
        errorMessage: message,
        installedModelIds: [],
        enhanceModel: emptyStatus(this.config.aiEnhanceModel),
        transcribeModel: emptyStatus(this.config.aiTranscribeModel),
        fallbackTranscribeModel: emptyStatus(this.config.aiTranscribeFallbackModel),
        actorLlmModel: emptyStatus(this.config.aiActorLlmModel),
        recommendations: [
          `Verifica que oMLX esté activo y alcanzable en ${this.config.aiBaseUrl}.`,
        ],
      };
    }
  }

  private async fetchRemoteModels(headers: Record<string, string>): Promise<ModelStatusEntry[]> {
    const statusRes = await fetch(`${this.config.aiBaseUrl}/models/status`, {
      headers,
      signal: AbortSignal.timeout(5000),
    });

    if (statusRes.ok) {
      const payload = (await statusRes.json()) as { models?: ModelStatusEntry[] };
      if (Array.isArray(payload.models)) {
        return payload.models;
      }
    }

    const standardRes = await fetch(`${this.config.aiBaseUrl}/models`, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
    if (!standardRes.ok) {
      throw new Error(`HTTP ${standardRes.status}`);
    }
    const standardPayload = (await standardRes.json()) as { data?: ModelStatusEntry[] };
    return Array.isArray(standardPayload.data) ? standardPayload.data : [];
  }
}
