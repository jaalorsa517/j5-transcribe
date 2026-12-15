import { EventEmitter } from 'node:events';
import type { JobProgressEvent } from '@shared/types/transcription.type';
import type {
  IJobProgressNotifierPort,
  JobProgressListener,
} from '@domain/ports/job-events.port';

export class InMemoryJobProgressNotifierAdapter implements IJobProgressNotifierPort {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
  }

  emitProgress(event: JobProgressEvent): void {
    this.emitter.emit(`job:${event.jobId}`, event);
    this.emitter.emit('job:*', event);
  }

  subscribe(jobId: string, listener: JobProgressListener): () => void {
    const channel = `job:${jobId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }
}
