import type { IJobQueuePort } from '@domain/ports/job-events.port';

export type JobProcessorCallback = (jobId: string) => Promise<void>;

/**
 * Cola FIFO persistida mediante SQLite con concurrencia 1 para proteger
 * la memoria unificada del servidor remoto oMLX al procesar archivos grandes.
 */
export class FifoAsyncJobQueueAdapter implements IJobQueuePort {
  private readonly pendingQueue: string[] = [];
  private isRunning = false;
  private processor: JobProcessorCallback | null = null;

  bindProcessor(processor: JobProcessorCallback): void {
    this.processor = processor;
    this.drainNext();
  }

  enqueue(jobId: string): void {
    if (!this.pendingQueue.includes(jobId)) {
      this.pendingQueue.push(jobId);
    }
    this.drainNext();
  }

  private drainNext(): void {
    if (this.isRunning || !this.processor || this.pendingQueue.length === 0) {
      return;
    }

    const nextJobId = this.pendingQueue.shift();
    if (!nextJobId) return;

    this.isRunning = true;
    void this.processor(nextJobId)
      .catch(() => {
        // Los errores se persisten y notifican dentro de ProcessTranscriptionJobImpl.
      })
      .finally(() => {
        this.isRunning = false;
        setImmediate(() => this.drainNext());
      });
  }
}
