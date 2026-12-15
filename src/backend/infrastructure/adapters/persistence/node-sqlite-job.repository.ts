import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  ActorProfile,
  EnhancementMode,
  EnhancementStrategyUsed,
  JobStage,
  MediaKind,
  TranscriptTurn,
  TranscriptionJobDetail,
  TranscriptionJobSummary,
  WordTimestamp,
} from '@shared/types/transcription.type';
import type { ITranscriptionJobRepositoryPort } from '@domain/ports/job-repository.port';
import type {
  CompletedJobPersistenceInput,
  CreateJobRecordInput,
  StoredJobEntity,
  UpdateJobStageInput,
} from '@domain/types/media-pipeline.type';
import { buildTimeInterval } from '@domain/services/time-formatter.service';

type JobRow = {
  job_id: string;
  original_file_name: string;
  stored_original_path: string;
  stored_enhanced_path: string | null;
  media_kind: MediaKind;
  mime_type: string;
  file_size_bytes: number;
  duration_seconds: number | null;
  duration_formatted: string | null;
  language_hint: string;
  detected_language: string | null;
  enhance_mode: EnhancementMode;
  stage: JobStage;
  progress_percent: number;
  stage_detail_message: string;
  enhancement_used: EnhancementStrategyUsed | null;
  has_diarization_warning: number;
  warning_message: string | null;
  error_message: string | null;
  actor_count: number;
  turn_count: number;
  created_at: string;
  updated_at: string;
};

type ActorRow = {
  actor_id: string;
  raw_speaker_tag: string;
  display_name: string;
  suggested_name: string | null;
  color_token: string;
  total_spoken_seconds: number;
  total_spoken_formatted: string;
  participation_percentage: number;
  turn_count: number;
};

type TurnRow = {
  turn_id: string;
  job_id: string;
  actor_id: string;
  text: string;
  start_seconds: number;
  end_seconds: number;
  words_json: string;
};

export class NodeSqliteJobRepositoryAdapter implements ITranscriptionJobRepositoryPort {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initializeSchema();
  }

  close(): void {
    this.db.close();
  }

  async createJob(input: CreateJobRecordInput): Promise<TranscriptionJobSummary> {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      INSERT INTO jobs (
        job_id, original_file_name, stored_original_path, stored_enhanced_path,
        media_kind, mime_type, file_size_bytes, duration_seconds, duration_formatted,
        language_hint, detected_language, enhance_mode, stage, progress_percent,
        stage_detail_message, enhancement_used, has_diarization_warning,
        warning_message, error_message, actor_count, turn_count, created_at, updated_at
      ) VALUES (
        ?, ?, ?, NULL,
        ?, ?, ?, NULL, NULL,
        ?, NULL, ?, 'QUEUED', 2,
        'En espera para iniciar...', NULL, 0,
        NULL, NULL, 0, 0, ?, ?
      )
    `);

    stmt.run(
      input.jobId,
      input.originalFileName,
      input.storedOriginalPath,
      input.mediaKind,
      input.mimeType,
      input.fileSizeBytes,
      input.languageHint,
      input.enhanceMode,
      now,
      now,
    );

    const row = this.db
      .prepare('SELECT * FROM jobs WHERE job_id = ?')
      .get(input.jobId) as unknown as JobRow;

    return this.mapJobRowToSummary(row);
  }

  async updateStage(input: UpdateJobStageInput): Promise<void> {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(`
      UPDATE jobs
      SET
        stage = ?,
        progress_percent = ?,
        stage_detail_message = ?,
        duration_seconds = COALESCE(?, duration_seconds),
        duration_formatted = COALESCE(?, duration_formatted),
        error_message = COALESCE(?, error_message),
        updated_at = ?
      WHERE job_id = ?
    `);

    stmt.run(
      input.stage,
      input.progressPercent,
      input.stageDetailMessage,
      input.durationSeconds ?? null,
      input.durationFormatted ?? null,
      input.errorMessage ?? null,
      now,
      input.jobId,
    );
  }

  async saveCompletedTranscript(input: CompletedJobPersistenceInput): Promise<void> {
    const now = new Date().toISOString();
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(`
          UPDATE jobs
          SET
            duration_seconds = ?,
            duration_formatted = ?,
            detected_language = ?,
            stored_enhanced_path = ?,
            enhancement_used = ?,
            has_diarization_warning = ?,
            warning_message = ?,
            error_message = NULL,
            stage = 'COMPLETED',
            progress_percent = 100,
            stage_detail_message = ?,
            actor_count = ?,
            turn_count = ?,
            updated_at = ?
          WHERE job_id = ?
        `)
        .run(
          input.durationSeconds,
          input.durationFormatted,
          input.detectedLanguage,
          input.storedEnhancedPath,
          input.enhancementUsed,
          input.hasDiarizationWarning ? 1 : 0,
          input.warningMessage,
          `Completado: ${input.actors.length} actor(es), ${input.turns.length} intervenciones.`,
          input.actors.length,
          input.turns.length,
          now,
          input.jobId,
        );

      this.writeActorsAndTurnsInsideTx(input.jobId, input.actors, input.turns);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  async replaceActorsAndTurns(
    jobId: string,
    actors: ActorProfile[],
    turns: TranscriptTurn[],
  ): Promise<void> {
    const now = new Date().toISOString();
    this.db.exec('BEGIN');
    try {
      this.writeActorsAndTurnsInsideTx(jobId, actors, turns);
      this.db
        .prepare('UPDATE jobs SET actor_count = ?, turn_count = ?, updated_at = ? WHERE job_id = ?')
        .run(actors.length, turns.length, now, jobId);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  async findStoredJobById(jobId: string): Promise<StoredJobEntity | null> {
    const row = this.db
      .prepare('SELECT * FROM jobs WHERE job_id = ?')
      .get(jobId) as unknown as JobRow | undefined;

    if (!row) return null;

    return {
      summary: this.mapJobRowToSummary(row),
      storedOriginalPath: row.stored_original_path,
      storedEnhancedPath: row.stored_enhanced_path,
    };
  }

  async findJobDetailById(jobId: string): Promise<TranscriptionJobDetail | null> {
    const row = this.db
      .prepare('SELECT * FROM jobs WHERE job_id = ?')
      .get(jobId) as unknown as JobRow | undefined;

    if (!row) return null;

    const summary = this.mapJobRowToSummary(row);
    const forceHours = (row.duration_seconds ?? 0) >= 3600;

    const turnRows = this.db
      .prepare('SELECT * FROM job_turns WHERE job_id = ? ORDER BY start_seconds ASC, rowid ASC')
      .all(jobId) as unknown as TurnRow[];

    const turns: TranscriptTurn[] = turnRows.map((turnRow) => ({
      turnId: turnRow.turn_id,
      jobId: turnRow.job_id,
      actorId: turnRow.actor_id,
      text: turnRow.text,
      timing: buildTimeInterval(turnRow.start_seconds, turnRow.end_seconds, forceHours),
      words: JSON.parse(turnRow.words_json || '[]') as WordTimestamp[],
    }));

    const turnsByActor = new Map<string, TranscriptTurn[]>();
    for (const turn of turns) {
      const list = turnsByActor.get(turn.actorId) ?? [];
      list.push(turn);
      turnsByActor.set(turn.actorId, list);
    }

    const actorRows = this.db
      .prepare('SELECT * FROM job_actors WHERE job_id = ? ORDER BY total_spoken_seconds DESC')
      .all(jobId) as unknown as ActorRow[];

    const actors: ActorProfile[] = actorRows.map((actorRow) => ({
      actorId: actorRow.actor_id,
      rawSpeakerTag: actorRow.raw_speaker_tag,
      displayName: actorRow.display_name,
      suggestedName: actorRow.suggested_name,
      colorToken: actorRow.color_token,
      totalSpokenSeconds: actorRow.total_spoken_seconds,
      totalSpokenFormatted: actorRow.total_spoken_formatted,
      participationPercentage: actorRow.participation_percentage,
      turnCount: actorRow.turn_count,
      activeMinuteRanges: (turnsByActor.get(actorRow.actor_id) ?? []).map((t) => t.timing),
    }));

    return {
      summary,
      actors,
      turns,
      originalMediaUrl: `/api/jobs/${jobId}/media/original`,
      enhancedAudioUrl: row.stored_enhanced_path ? `/api/jobs/${jobId}/media/enhanced` : null,
    };
  }

  async listJobs(): Promise<TranscriptionJobSummary[]> {
    const rows = this.db
      .prepare('SELECT * FROM jobs ORDER BY created_at DESC')
      .all() as unknown as JobRow[];

    return rows.map((row) => this.mapJobRowToSummary(row));
  }

  async listIncompleteJobIds(): Promise<string[]> {
    const rows = this.db
      .prepare("SELECT job_id FROM jobs WHERE stage NOT IN ('COMPLETED', 'FAILED') ORDER BY created_at ASC")
      .all() as unknown as Array<{ job_id: string }>;

    return rows.map((row) => row.job_id);
  }

  async deleteJob(jobId: string): Promise<void> {
    this.db.prepare('DELETE FROM jobs WHERE job_id = ?').run(jobId);
  }

  private writeActorsAndTurnsInsideTx(
    jobId: string,
    actors: ActorProfile[],
    turns: TranscriptTurn[],
  ): void {
    this.db.prepare('DELETE FROM job_turns WHERE job_id = ?').run(jobId);
    this.db.prepare('DELETE FROM job_actors WHERE job_id = ?').run(jobId);

    const insertActor = this.db.prepare(`
      INSERT INTO job_actors (
        job_id, actor_id, raw_speaker_tag, display_name, suggested_name,
        color_token, total_spoken_seconds, total_spoken_formatted,
        participation_percentage, turn_count
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const actor of actors) {
      insertActor.run(
        jobId,
        actor.actorId,
        actor.rawSpeakerTag,
        actor.displayName,
        actor.suggestedName,
        actor.colorToken,
        actor.totalSpokenSeconds,
        actor.totalSpokenFormatted,
        actor.participationPercentage,
        actor.turnCount,
      );
    }

    const insertTurn = this.db.prepare(`
      INSERT INTO job_turns (
        turn_id, job_id, actor_id, text, start_seconds, end_seconds, words_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const turn of turns) {
      insertTurn.run(
        turn.turnId,
        jobId,
        turn.actorId,
        turn.text,
        turn.timing.startSeconds,
        turn.timing.endSeconds,
        JSON.stringify(turn.words),
      );
    }
  }

  private mapJobRowToSummary(row: JobRow): TranscriptionJobSummary {
    return {
      jobId: row.job_id,
      originalFileName: row.original_file_name,
      mediaKind: row.media_kind,
      mimeType: row.mime_type,
      fileSizeBytes: row.file_size_bytes,
      durationSeconds: row.duration_seconds,
      durationFormatted: row.duration_formatted,
      languageHint: row.language_hint,
      detectedLanguage: row.detected_language,
      enhanceMode: row.enhance_mode,
      stage: row.stage,
      progressPercent: row.progress_percent,
      stageDetailMessage: row.stage_detail_message,
      enhancementUsed: row.enhancement_used,
      hasDiarizationWarning: row.has_diarization_warning === 1,
      warningMessage: row.warning_message,
      errorMessage: row.error_message,
      actorCount: row.actor_count,
      turnCount: row.turn_count,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private initializeSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS jobs (
        job_id TEXT PRIMARY KEY,
        original_file_name TEXT NOT NULL,
        stored_original_path TEXT NOT NULL,
        stored_enhanced_path TEXT,
        media_kind TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size_bytes INTEGER NOT NULL,
        duration_seconds REAL,
        duration_formatted TEXT,
        language_hint TEXT NOT NULL,
        detected_language TEXT,
        enhance_mode TEXT NOT NULL,
        stage TEXT NOT NULL,
        progress_percent INTEGER NOT NULL,
        stage_detail_message TEXT NOT NULL,
        enhancement_used TEXT,
        has_diarization_warning INTEGER NOT NULL DEFAULT 0,
        warning_message TEXT,
        error_message TEXT,
        actor_count INTEGER NOT NULL DEFAULT 0,
        turn_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS job_actors (
        job_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        raw_speaker_tag TEXT NOT NULL,
        display_name TEXT NOT NULL,
        suggested_name TEXT,
        color_token TEXT NOT NULL,
        total_spoken_seconds REAL NOT NULL,
        total_spoken_formatted TEXT NOT NULL,
        participation_percentage REAL NOT NULL,
        turn_count INTEGER NOT NULL,
        PRIMARY KEY (job_id, actor_id),
        FOREIGN KEY (job_id) REFERENCES jobs(job_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS job_turns (
        turn_id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        text TEXT NOT NULL,
        start_seconds REAL NOT NULL,
        end_seconds REAL NOT NULL,
        words_json TEXT NOT NULL,
        FOREIGN KEY (job_id) REFERENCES jobs(job_id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_job_turns_job_time
        ON job_turns (job_id, start_seconds);
    `);
  }
}
