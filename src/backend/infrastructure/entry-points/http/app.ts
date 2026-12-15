import { randomUUID } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import Busboy from 'busboy';
import { z } from 'zod';
import type {
  EnhancementMode,
  ExportFormat,
  MediaKind,
} from '@shared/types/transcription.type';
import { DomainError, NotFoundError, ValidationError } from '@domain/errors/domain.error';
import type { AppContainer } from '@infrastructure/config/container.config';

const SAFE_JOB_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

const UpdateActorBodySchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('rename'),
    actorId: z.string().min(1),
    displayName: z.string().min(1).max(80),
  }),
  z.object({
    action: z.literal('merge'),
    sourceActorId: z.string().min(1),
    targetActorId: z.string().min(1),
  }),
]);

function assertSafeJobId(rawId: unknown): string {
  if (typeof rawId !== 'string' || !SAFE_JOB_ID_REGEX.test(rawId)) {
    throw new ValidationError('Identificador de trabajo inválido.');
  }
  return rawId;
}

function inferMediaKind(mimeType: string, fileName: string): MediaKind {
  if (mimeType.startsWith('video/')) return 'VIDEO';
  if (mimeType.startsWith('audio/')) return 'AUDIO';
  const ext = extname(fileName).toLowerCase();
  const videoExtensions = new Set(['.mp4', '.mkv', '.mov', '.webm', '.avi', '.m4v', '.ts']);
  return videoExtensions.has(ext) ? 'VIDEO' : 'AUDIO';
}

function parseEnhanceMode(value: string | undefined, fallback: EnhancementMode): EnhancementMode {
  if (value === 'auto' || value === 'omlx' || value === 'ffmpeg' || value === 'none') {
    return value;
  }
  return fallback;
}

function parseExportFormat(raw: unknown): ExportFormat {
  if (raw === 'markdown' || raw === 'txt' || raw === 'srt' || raw === 'vtt' || raw === 'json') {
    return raw;
  }
  return 'markdown';
}

export function createHttpApp(container: AppContainer, clientDistDir?: string): express.Express {
  const app = express();

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health/ai', async (_req: Request, res: Response) => {
    const report = await container.healthInspector.inspect();
    res.status(200).json(report);
  });

  app.get('/api/jobs', async (_req: Request, res: Response) => {
    const jobs = await container.listJobsUseCase.execute();
    res.status(200).json({ items: jobs });
  });

  app.post('/api/jobs', async (req: Request, res: Response) => {
    const contentType = req.headers['content-type'] ?? '';
    if (!contentType.includes('multipart/form-data')) {
      throw new ValidationError('Se requiere carga multipart/form-data con el archivo multimedia.');
    }

    const jobId = randomUUID();
    const jobDir = await container.storage.ensureJobDirectory(jobId);

    const uploaded = await new Promise<{
      originalFileName: string;
      storedOriginalPath: string;
      mimeType: string;
      fileSizeBytes: number;
      languageHint: string;
      enhanceMode: EnhancementMode;
    }>((resolveUpload, rejectUpload) => {
      const busboy = Busboy({ headers: req.headers });
      let languageHint = 'auto';
      let enhanceMode: EnhancementMode = container.config.aiEnhanceMode;
      let fileFound = false;
      let originalFileName = '';
      let storedOriginalPath = '';
      let mimeType = 'application/octet-stream';
      let fileSizeBytes = 0;
      let writeFinishedPromise: Promise<void> | null = null;

      busboy.on('field', (fieldName: string, value: string) => {
        if (fieldName === 'languageHint' && value.trim()) {
          languageHint = value.trim();
        } else if (fieldName === 'enhanceMode') {
          enhanceMode = parseEnhanceMode(value.trim(), container.config.aiEnhanceMode);
        }
      });

      busboy.on('file', (fieldName, stream, info) => {
        if (fieldName !== 'file' || fileFound) {
          stream.resume();
          return;
        }
        fileFound = true;
        originalFileName = info.filename || 'grabacion.bin';
        mimeType = info.mimeType || 'application/octet-stream';
        const safeExt = extname(originalFileName).replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
        storedOriginalPath = join(jobDir, `original${safeExt}`);

        const writer = createWriteStream(storedOriginalPath);
        writeFinishedPromise = new Promise<void>((resStream, rejStream) => {
          stream.on('data', (chunk: Buffer) => {
            fileSizeBytes += chunk.byteLength;
          });
          stream.on('error', rejStream);
          writer.on('error', rejStream);
          writer.on('finish', resStream);
        });

        stream.pipe(writer);
      });

      busboy.on('error', rejectUpload);
      busboy.on('finish', async () => {
        try {
          if (!fileFound || !writeFinishedPromise) {
            rejectUpload(new ValidationError('No se adjuntó ningún archivo en el campo "file".'));
            return;
          }
          await writeFinishedPromise;
          resolveUpload({
            originalFileName,
            storedOriginalPath,
            mimeType,
            fileSizeBytes,
            languageHint,
            enhanceMode,
          });
        } catch (err) {
          rejectUpload(err);
        }
      });

      req.pipe(busboy);
    });

    const summary = await container.enqueueJobUseCase.execute({
      jobId,
      originalFileName: uploaded.originalFileName,
      storedOriginalPath: uploaded.storedOriginalPath,
      mediaKind: inferMediaKind(uploaded.mimeType, uploaded.originalFileName),
      mimeType: uploaded.mimeType,
      fileSizeBytes: uploaded.fileSizeBytes,
      languageHint: uploaded.languageHint,
      enhanceMode: uploaded.enhanceMode,
    });

    res.status(202).json(summary);
  });

  app.get('/api/jobs/:jobId', async (req: Request, res: Response) => {
    const jobId = assertSafeJobId(req.params.jobId);
    const detail = await container.getJobUseCase.execute(jobId);
    res.status(200).json(detail);
  });

  app.delete('/api/jobs/:jobId', async (req: Request, res: Response) => {
    const jobId = assertSafeJobId(req.params.jobId);
    await container.deleteJobUseCase.execute(jobId);
    res.status(200).json({ deleted: true, jobId });
  });

  app.patch('/api/jobs/:jobId/actors', async (req: Request, res: Response) => {
    const jobId = assertSafeJobId(req.params.jobId);
    const parsed = UpdateActorBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError('Payload inválido para actualizar actores.');
    }

    const updated =
      parsed.data.action === 'rename'
        ? await container.updateActorsUseCase.execute({
            action: 'rename',
            jobId,
            actorId: parsed.data.actorId,
            displayName: parsed.data.displayName,
          })
        : await container.updateActorsUseCase.execute({
            action: 'merge',
            jobId,
            sourceActorId: parsed.data.sourceActorId,
            targetActorId: parsed.data.targetActorId,
          });

    res.status(200).json(updated);
  });

  app.get('/api/jobs/:jobId/export', async (req: Request, res: Response) => {
    const jobId = assertSafeJobId(req.params.jobId);
    const format = parseExportFormat(req.query.format);
    const result = await container.exportTranscriptUseCase.execute(jobId, format);

    res.setHeader('Content-Type', result.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);
    res.status(200).send(result.content);
  });

  app.get('/api/jobs/:jobId/media/:track', async (req: Request, res: Response) => {
    const jobId = assertSafeJobId(req.params.jobId);
    const track = req.params.track;
    const stored = await container.repository.findStoredJobById(jobId);
    if (!stored) {
      throw new NotFoundError(`Trabajo "${jobId}" no encontrado.`);
    }

    const targetPath =
      track === 'enhanced' ? stored.storedEnhancedPath : stored.storedOriginalPath;

    if (!targetPath || !existsSync(targetPath)) {
      throw new NotFoundError(`Pista multimedia "${String(track)}" no disponible.`);
    }

    res.sendFile(basename(targetPath), {
      root: dirname(targetPath),
      acceptRanges: true,
    });
  });

  app.get('/api/jobs/:jobId/events', async (req: Request, res: Response) => {
    const jobId = assertSafeJobId(req.params.jobId);
    const stored = await container.repository.findStoredJobById(jobId);
    if (!stored) {
      throw new NotFoundError(`Trabajo "${jobId}" no encontrado.`);
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const writeEvent = (payload: unknown) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    writeEvent({
      jobId,
      stage: stored.summary.stage,
      progressPercent: stored.summary.progressPercent,
      stageDetailMessage: stored.summary.stageDetailMessage,
      timestamp: stored.summary.updatedAt,
    });

    const unsubscribe = container.notifier.subscribe(jobId, (event) => {
      writeEvent(event);
      if (event.stage === 'COMPLETED' || event.stage === 'FAILED') {
        unsubscribe();
        res.end();
      }
    });

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  if (clientDistDir && existsSync(clientDistDir)) {
    const resolvedDist = resolve(clientDistDir);
    app.use(express.static(resolvedDist));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile('index.html', { root: resolvedDist });
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof DomainError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : 'Error interno del servidor.';
    res.status(500).json({ error: message });
  });

  return app;
}
