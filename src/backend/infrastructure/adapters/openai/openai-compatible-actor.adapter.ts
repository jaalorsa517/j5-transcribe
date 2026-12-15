import { z } from 'zod';
import type {
  IActorIntelligencePort,
  SuggestActorNamesParams,
} from '@domain/ports/actor-intelligence.port';
import type { ActorNameSuggestion } from '@domain/types/media-pipeline.type';

export type OpenAIActorLlmConfig = {
  aiBaseUrl: string;
  aiApiKey: string;
  model: string;
  requestTimeoutMs: number;
};

const SuggestionsResponseSchema = z.object({
  suggestions: z.array(
    z.object({
      actorId: z.string().min(1),
      suggestedName: z.string().min(1).max(60),
      confidence: z.enum(['high', 'medium', 'low']),
    }),
  ),
});

export class OpenAICompatibleActorAdapter implements IActorIntelligencePort {
  constructor(private readonly config: OpenAIActorLlmConfig) {}

  async suggestActorNames(params: SuggestActorNamesParams): Promise<ActorNameSuggestion[]> {
    const validActorIds = new Set(params.actors.map((a) => a.actorId));
    const dialogueExcerpt = params.turns
      .map((turn) => `[${turn.timing.startFormatted}] ${turn.actorId}: ${turn.text}`)
      .join('\n');

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.config.aiApiKey) {
      headers.Authorization = `Bearer ${this.config.aiApiKey}`;
    }

    const response = await fetch(`${this.config.aiBaseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(Math.min(this.config.requestTimeoutMs, 60_000)),
      body: JSON.stringify({
        model: this.config.model,
        temperature: 0.1,
        response_format: {
          type: 'json_object',
        },
        messages: [
          {
            role: 'system',
            content:
              'Eres un analizador de transcripciones. Solo si los hablantes se presentan o se llaman por nombre propio en el diálogo, devuelve JSON con {"suggestions":[{"actorId":"ACTOR_01","suggestedName":"Nombre","confidence":"high|medium|low"}]}. Si no hay evidencia clara de nombres, devuelve {"suggestions":[]}. Nunca inventes nombres.',
          },
          {
            role: 'user',
            content: `Actores presentes: ${Array.from(validActorIds).join(', ')}\n\nFragmento:\n${dialogueExcerpt}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      return [];
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = json.choices?.[0]?.message?.content;
    if (!rawContent) {
      return [];
    }

    const parsedJson = JSON.parse(rawContent) as unknown;
    const validated = SuggestionsResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
      return [];
    }

    return validated.data.suggestions.filter((item) => validActorIds.has(item.actorId));
  }
}
