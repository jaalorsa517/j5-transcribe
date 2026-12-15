import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { IJobStoragePort, JobWorkspacePaths } from '@domain/ports/job-storage.port';

export class LocalJobStorageAdapter implements IJobStoragePort {
  constructor(private readonly dataDir: string) {}

  getJobsRootDir(): string {
    return join(this.dataDir, 'jobs');
  }

  async ensureJobDirectory(jobId: string): Promise<string> {
    const jobDir = join(this.getJobsRootDir(), jobId);
    await mkdir(jobDir, { recursive: true });
    return jobDir;
  }

  async ensureJobWorkspacePaths(jobId: string): Promise<JobWorkspacePaths> {
    const jobDir = await this.ensureJobDirectory(jobId);
    const chunksDir = join(jobDir, 'chunks');
    await mkdir(chunksDir, { recursive: true });

    return {
      jobDir,
      extractedWavPath: join(jobDir, 'extracted.wav'),
      enhancedWavPath: join(jobDir, 'enhanced_voice.wav'),
      chunksDir,
    };
  }

  async removeTemporaryDirectory(dirPath: string): Promise<void> {
    await rm(dirPath, { recursive: true, force: true });
  }

  async removeJobDirectory(jobId: string): Promise<void> {
    const jobDir = join(this.getJobsRootDir(), jobId);
    await rm(jobDir, { recursive: true, force: true });
  }
}
