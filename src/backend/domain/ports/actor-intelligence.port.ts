import type { ActorProfile, TranscriptTurn } from '@shared/types/transcription.type';
import type { ActorNameSuggestion } from '@domain/types/media-pipeline.type';

export type SuggestActorNamesParams = {
  actors: ActorProfile[];
  turns: TranscriptTurn[];
};

export interface IActorIntelligencePort {
  suggestActorNames(params: SuggestActorNamesParams): Promise<ActorNameSuggestion[]>;
}
