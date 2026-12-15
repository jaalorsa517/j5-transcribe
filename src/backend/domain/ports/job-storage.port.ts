export type JobWorkspacePaths = {
  jobDir: string;
  extractedWavPath: string;
  enhancedWavPath: string;
  chunksDir: string;
};

export interface IJobStoragePort {
  ensureJobWorkspacePaths(jobId: string): Promise<JobWorkspacePaths>;
  removeTemporaryDirectory(dirPath: string): Promise<void>;
  removeJobDirectory(jobId: string): Promise<void>;
}
