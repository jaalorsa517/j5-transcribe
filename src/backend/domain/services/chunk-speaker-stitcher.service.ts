import type { DiarizedRawSegment } from '@domain/types/media-pipeline.type';

export type ChunkSegmentBatch = {
  offsetSeconds: number;
  overlapStartSeconds: number;
  segments: DiarizedRawSegment[];
};

const MICRO_PAUSE_MERGE_THRESHOLD_SECONDS = 0.65;

function computeOverlapDuration(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

function shiftSegmentToGlobalTime(segment: DiarizedRawSegment, offsetSeconds: number): DiarizedRawSegment {
  return {
    rawSpeakerTag: segment.rawSpeakerTag || 'SPEAKER_00',
    startSeconds: Number((segment.startSeconds + offsetSeconds).toFixed(2)),
    endSeconds: Number((segment.endSeconds + offsetSeconds).toFixed(2)),
    text: segment.text.trim(),
    words: segment.words.map((word) => ({
      ...word,
      startSeconds: Number((word.startSeconds + offsetSeconds).toFixed(2)),
      endSeconds: Number((word.endSeconds + offsetSeconds).toFixed(2)),
    })),
  };
}

/**
 * Reconcilia etiquetas de hablante entre fragmentos con solapamiento acústico
 * para evitar inversiones de identidad (ej. SPEAKER_00 <-> SPEAKER_01) en audios largos.
 */
export function stitchDiarizedChunks(batches: ChunkSegmentBatch[]): DiarizedRawSegment[] {
  if (batches.length === 0) {
    return [];
  }

  const stitched: DiarizedRawSegment[] = [];
  let nextGlobalIndex = 0;

  const ensureGlobalSpeaker = (
    localToGlobal: Map<string, string>,
    localTag: string,
    usedGlobalTags: Set<string>,
  ): string => {
    const existing = localToGlobal.get(localTag);
    if (existing) {
      return existing;
    }
    let candidate = `SPEAKER_${String(nextGlobalIndex).padStart(2, '0')}`;
    while (usedGlobalTags.has(candidate)) {
      nextGlobalIndex += 1;
      candidate = `SPEAKER_${String(nextGlobalIndex).padStart(2, '0')}`;
    }
    nextGlobalIndex += 1;
    usedGlobalTags.add(candidate);
    localToGlobal.set(localTag, candidate);
    return candidate;
  };

  const globalSpeakerTags = new Set<string>();

  for (let batchIdx = 0; batchIdx < batches.length; batchIdx += 1) {
    const batch = batches[batchIdx];
    const shifted = batch.segments
      .map((seg) => shiftSegmentToGlobalTime(seg, batch.offsetSeconds))
      .filter((seg) => seg.text.length > 0)
      .sort((a, b) => a.startSeconds - b.startSeconds);

    if (shifted.length === 0) {
      continue;
    }

    const localToGlobal = new Map<string, string>();

    if (batchIdx === 0) {
      for (const seg of shifted) {
        const mapped = ensureGlobalSpeaker(localToGlobal, seg.rawSpeakerTag, globalSpeakerTags);
        stitched.push({ ...seg, rawSpeakerTag: mapped });
      }
      continue;
    }

    const overlapStart = batch.overlapStartSeconds;
    const overlapEnd = Math.max(
      overlapStart,
      stitched.length > 0 ? stitched[stitched.length - 1].endSeconds : overlapStart,
    );

    // Matriz de solapamiento: localTag -> globalTag -> segundos compartidos
    const overlapScores = new Map<string, Map<string, number>>();
    const prevOverlapSegments = stitched.filter((seg) => seg.endSeconds > overlapStart);
    const currOverlapSegments = shifted.filter((seg) => seg.startSeconds < overlapEnd);

    for (const currSeg of currOverlapSegments) {
      for (const prevSeg of prevOverlapSegments) {
        const overlap = computeOverlapDuration(
          currSeg.startSeconds,
          currSeg.endSeconds,
          prevSeg.startSeconds,
          prevSeg.endSeconds,
        );
        if (overlap <= 0) {
          continue;
        }
        const byGlobal = overlapScores.get(currSeg.rawSpeakerTag) ?? new Map<string, number>();
        byGlobal.set(prevSeg.rawSpeakerTag, (byGlobal.get(prevSeg.rawSpeakerTag) ?? 0) + overlap);
        overlapScores.set(currSeg.rawSpeakerTag, byGlobal);
      }
    }

    // Asignación greedy por mayor solapamiento acumulado (evita mapear dos locales al mismo global)
    const candidatePairs: Array<{ localTag: string; globalTag: string; score: number }> = [];
    for (const [localTag, byGlobal] of overlapScores.entries()) {
      for (const [globalTag, score] of byGlobal.entries()) {
        candidatePairs.push({ localTag, globalTag, score });
      }
    }
    candidatePairs.sort((a, b) => b.score - a.score);

    const assignedGlobalInBatch = new Set<string>();
    for (const pair of candidatePairs) {
      if (localToGlobal.has(pair.localTag) || assignedGlobalInBatch.has(pair.globalTag)) {
        continue;
      }
      localToGlobal.set(pair.localTag, pair.globalTag);
      assignedGlobalInBatch.add(pair.globalTag);
    }

    const boundaryMidpoint = overlapStart + (overlapEnd - overlapStart) / 2;
    for (const seg of shifted) {
      const segMid = (seg.startSeconds + seg.endSeconds) / 2;
      if (overlapEnd > overlapStart && segMid < boundaryMidpoint) {
        continue;
      }
      const mapped = ensureGlobalSpeaker(localToGlobal, seg.rawSpeakerTag, globalSpeakerTags);
      stitched.push({ ...seg, rawSpeakerTag: mapped });
    }
  }

  return mergeConsecutiveSameSpeakerSegments(stitched);
}

export function mergeConsecutiveSameSpeakerSegments(
  segments: DiarizedRawSegment[],
): DiarizedRawSegment[] {
  if (segments.length === 0) {
    return [];
  }

  const ordered = [...segments].sort((a, b) => a.startSeconds - b.startSeconds);
  const merged: DiarizedRawSegment[] = [{ ...ordered[0], words: [...ordered[0].words] }];

  for (let i = 1; i < ordered.length; i += 1) {
    const current = ordered[i];
    const last = merged[merged.length - 1];
    const gap = current.startSeconds - last.endSeconds;

    if (
      current.rawSpeakerTag === last.rawSpeakerTag &&
      gap >= -0.25 &&
      gap <= MICRO_PAUSE_MERGE_THRESHOLD_SECONDS
    ) {
      last.endSeconds = Math.max(last.endSeconds, current.endSeconds);
      last.text = `${last.text} ${current.text}`.replace(/\s+/g, ' ').trim();
      last.words = [...last.words, ...current.words];
    } else {
      merged.push({ ...current, words: [...current.words] });
    }
  }

  return merged;
}
