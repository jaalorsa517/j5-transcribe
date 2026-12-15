import type {
  ExportFormat,
  TranscriptionJobDetail,
} from '@shared/types/transcription.type';
import type { ExportTranscriptResult } from '@domain/use-cases/transcription.use-case';
import { formatSecondsToSubtitleClock } from '@domain/services/time-formatter.service';

function sanitizeBaseName(originalFileName: string): string {
  const withoutExt = originalFileName.replace(/\.[^/.]+$/, '');
  const clean = withoutExt.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return clean || 'transcripcion';
}

export function formatTranscriptForExport(
  detail: TranscriptionJobDetail,
  format: ExportFormat,
): ExportTranscriptResult {
  const baseName = sanitizeBaseName(detail.summary.originalFileName);
  const actorNameById = new Map(detail.actors.map((actor) => [actor.actorId, actor.displayName]));

  if (format === 'json') {
    return {
      fileName: `${baseName}.json`,
      mimeType: 'application/json; charset=utf-8',
      content: JSON.stringify(
        {
          fileName: detail.summary.originalFileName,
          durationFormatted: detail.summary.durationFormatted,
          detectedLanguage: detail.summary.detectedLanguage,
          actors: detail.actors,
          turns: detail.turns.map((turn) => ({
            actor: actorNameById.get(turn.actorId) ?? turn.actorId,
            actorId: turn.actorId,
            start: turn.timing.startFormatted,
            end: turn.timing.endFormatted,
            startSeconds: turn.timing.startSeconds,
            endSeconds: turn.timing.endSeconds,
            text: turn.text,
          })),
        },
        null,
        2,
      ),
    };
  }

  if (format === 'srt') {
    const blocks = detail.turns.map((turn, idx) => {
      const actor = actorNameById.get(turn.actorId) ?? turn.actorId;
      const start = formatSecondsToSubtitleClock(turn.timing.startSeconds, ',');
      const end = formatSecondsToSubtitleClock(turn.timing.endSeconds, ',');
      return `${idx + 1}\n${start} --> ${end}\n[${actor}] ${turn.text}`;
    });
    return {
      fileName: `${baseName}.srt`,
      mimeType: 'application/x-subrip; charset=utf-8',
      content: `${blocks.join('\n\n')}\n`,
    };
  }

  if (format === 'vtt') {
    const blocks = detail.turns.map((turn) => {
      const actor = actorNameById.get(turn.actorId) ?? turn.actorId;
      const start = formatSecondsToSubtitleClock(turn.timing.startSeconds, '.');
      const end = formatSecondsToSubtitleClock(turn.timing.endSeconds, '.');
      return `${start} --> ${end}\n<v ${actor}>${turn.text}`;
    });
    return {
      fileName: `${baseName}.vtt`,
      mimeType: 'text/vtt; charset=utf-8',
      content: `WEBVTT\n\n${blocks.join('\n\n')}\n`,
    };
  }

  if (format === 'txt') {
    const lines = detail.turns.map((turn) => {
      const actor = actorNameById.get(turn.actorId) ?? turn.actorId;
      return `[${turn.timing.startFormatted} - ${turn.timing.endFormatted}] ${actor}: ${turn.text}`;
    });
    return {
      fileName: `${baseName}.txt`,
      mimeType: 'text/plain; charset=utf-8',
      content: `${lines.join('\n')}\n`,
    };
  }

  const actorRows = detail.actors
    .map(
      (actor) =>
        `| ${actor.displayName} | ${actor.totalSpokenFormatted} | ${actor.participationPercentage}% | ${actor.turnCount} |`,
    )
    .join('\n');

  const transcriptLines = detail.turns
    .map((turn) => {
      const actor = actorNameById.get(turn.actorId) ?? turn.actorId;
      return `- **[${turn.timing.startFormatted} – ${turn.timing.endFormatted}] ${actor}:** ${turn.text}`;
    })
    .join('\n');

  const md = [
    `# Transcripción: ${detail.summary.originalFileName}`,
    '',
    `- **Duración total:** ${detail.summary.durationFormatted ?? 'N/D'}`,
    `- **Idioma detectado:** ${detail.summary.detectedLanguage ?? detail.summary.languageHint}`,
    `- **Actores detectados:** ${detail.actors.length}`,
    '',
    '## Participación por Actor',
    '',
    '| Actor | Tiempo Hablado | Participación | Intervenciones |',
    '| :--- | :--- | :--- | :--- |',
    actorRows,
    '',
    '## Transcripción por Minutos y Segundos',
    '',
    transcriptLines,
    '',
  ].join('\n');

  return {
    fileName: `${baseName}.md`,
    mimeType: 'text/markdown; charset=utf-8',
    content: md,
  };
}
