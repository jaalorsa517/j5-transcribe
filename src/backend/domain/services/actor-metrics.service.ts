import type {
  ActorProfile,
  TranscriptTurn,
} from '@shared/types/transcription.type';
import type { DiarizedRawSegment } from '@domain/types/media-pipeline.type';
import {
  buildTimeInterval,
  formatDurationHuman,
} from '@domain/services/time-formatter.service';

const ACTOR_PALETTE = [
  '#008937', // Verde primario jaalorsa
  '#1d6fa5', // Azul pizarra técnico
  '#b45309', // Ámbar cálido alto contraste
  '#7c3aed', // Violeta editorial
  '#be123c', // Carmesí contrastado
  '#0f766e', // Verde azulado profundo
  '#438c40', // Verde terciario jaalorsa
  '#4f46e5', // Índigo
];

export function getActorColorToken(index: number): string {
  return ACTOR_PALETTE[index % ACTOR_PALETTE.length];
}

export function buildActorsAndTurnsFromSegments(params: {
  jobId: string;
  segments: DiarizedRawSegment[];
  totalDurationSeconds: number;
  existingDisplayNames?: Map<string, { displayName: string; suggestedName: string | null }>;
}): { actors: ActorProfile[]; turns: TranscriptTurn[] } {
  const forceHours = params.totalDurationSeconds >= 3600;
  const rawToActorId = new Map<string, string>();
  let actorSequence = 0;

  const turns: TranscriptTurn[] = params.segments.map((segment, index) => {
    const rawTag = segment.rawSpeakerTag || 'SPEAKER_00';
    let actorId = rawToActorId.get(rawTag);
    if (!actorId) {
      actorSequence += 1;
      actorId = `ACTOR_${String(actorSequence).padStart(2, '0')}`;
      rawToActorId.set(rawTag, actorId);
    }

    return {
      turnId: `${params.jobId}_turn_${String(index + 1).padStart(4, '0')}`,
      jobId: params.jobId,
      actorId,
      text: segment.text.trim(),
      timing: buildTimeInterval(segment.startSeconds, segment.endSeconds, forceHours),
      words: segment.words,
    };
  });

  const actorMetadata = new Map<string, { rawTag: string; displayName: string; suggestedName: string | null; colorToken: string }>();
  let colorIdx = 0;
  for (const [rawTag, actorId] of rawToActorId.entries()) {
    const preserved = params.existingDisplayNames?.get(actorId);
    actorMetadata.set(actorId, {
      rawTag,
      displayName: preserved?.displayName ?? `Actor ${colorIdx + 1}`,
      suggestedName: preserved?.suggestedName ?? null,
      colorToken: getActorColorToken(colorIdx),
    });
    colorIdx += 1;
  }

  const actors = recalculateActorProfiles(turns, actorMetadata);
  return { actors, turns };
}

export function recalculateActorProfiles(
  turns: TranscriptTurn[],
  metadataByActor: Map<
    string,
    { rawTag: string; displayName: string; suggestedName: string | null; colorToken: string }
  >,
): ActorProfile[] {
  const grouped = new Map<string, TranscriptTurn[]>();
  let totalSpokenAllActors = 0;

  for (const turn of turns) {
    const list = grouped.get(turn.actorId) ?? [];
    list.push(turn);
    grouped.set(turn.actorId, list);
    totalSpokenAllActors += turn.timing.durationSeconds;
  }

  const profiles: ActorProfile[] = [];
  let fallbackIndex = 0;

  for (const [actorId, actorTurns] of grouped.entries()) {
    const meta = metadataByActor.get(actorId) ?? {
      rawTag: actorId,
      displayName: `Actor ${fallbackIndex + 1}`,
      suggestedName: null,
      colorToken: getActorColorToken(fallbackIndex),
    };
    fallbackIndex += 1;

    const totalSpokenSeconds = Number(
      actorTurns.reduce((sum, item) => sum + item.timing.durationSeconds, 0).toFixed(2),
    );
    const participationPercentage =
      totalSpokenAllActors > 0
        ? Number(((totalSpokenSeconds / totalSpokenAllActors) * 100).toFixed(1))
        : 0;

    profiles.push({
      actorId,
      rawSpeakerTag: meta.rawTag,
      displayName: meta.displayName,
      suggestedName: meta.suggestedName,
      colorToken: meta.colorToken,
      totalSpokenSeconds,
      totalSpokenFormatted: formatDurationHuman(totalSpokenSeconds),
      participationPercentage,
      turnCount: actorTurns.length,
      activeMinuteRanges: actorTurns.map((t) => t.timing),
    });
  }

  return profiles.sort((a, b) => b.totalSpokenSeconds - a.totalSpokenSeconds);
}
