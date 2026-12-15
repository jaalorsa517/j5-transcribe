import type { TimeIntervalFormatted } from '@shared/types/transcription.type';

export function formatSecondsToClock(totalSeconds: number, forceHours = false): string {
  const safeSeconds = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  if (hours > 0 || forceHours) {
    const hh = String(hours).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  return `${mm}:${ss}`;
}

export function formatDurationHuman(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.round(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

export function formatSecondsToSubtitleClock(totalSeconds: number, separator: ',' | '.'): string {
  const safe = Math.max(0, Number.isFinite(totalSeconds) ? totalSeconds : 0);
  const totalMs = Math.round(safe * 1000);
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

export function buildTimeInterval(
  startSeconds: number,
  endSeconds: number,
  forceHours = false,
): TimeIntervalFormatted {
  const safeStart = Math.max(0, Number.isFinite(startSeconds) ? startSeconds : 0);
  const safeEnd = Math.max(safeStart, Number.isFinite(endSeconds) ? endSeconds : safeStart);
  const durationSeconds = Math.max(0, Number((safeEnd - safeStart).toFixed(2)));

  return {
    startSeconds: Number(safeStart.toFixed(2)),
    endSeconds: Number(safeEnd.toFixed(2)),
    durationSeconds,
    startFormatted: formatSecondsToClock(safeStart, forceHours),
    endFormatted: formatSecondsToClock(safeEnd, forceHours),
  };
}
