import { defineStore } from 'pinia';
import { ref } from 'vue';
import type {
  AiServerHealthReport,
  EnhancementMode,
  JobProgressEvent,
  TranscriptionJobDetail,
  TranscriptionJobSummary,
} from '@shared/types/transcription.type';
import {
  deleteJobRequest,
  fetchAiHealth,
  fetchJobDetail,
  fetchJobsList,
  mergeActorsRequest,
  renameActorRequest,
  uploadMediaJob,
} from '@frontend/services/transcribe-api.service';

export const useTranscribeStore = defineStore('transcribe', () => {
  const aiHealth = ref<AiServerHealthReport | null>(null);
  const jobs = ref<TranscriptionJobSummary[]>([]);
  const activeJob = ref<TranscriptionJobDetail | null>(null);
  const isUploading = ref(false);
  const uploadProgressPercent = ref(0);
  const errorMessage = ref<string | null>(null);

  const activeEventSources = new Map<string, EventSource>();

  async function refreshAiHealth(): Promise<void> {
    try {
      aiHealth.value = await fetchAiHealth();
    } catch {
      aiHealth.value = null;
    }
  }

  async function refreshJobs(): Promise<void> {
    errorMessage.value = null;
    try {
      jobs.value = await fetchJobsList();
      for (const job of jobs.value) {
        if (job.stage !== 'COMPLETED' && job.stage !== 'FAILED') {
          subscribeToJobProgress(job.jobId);
        }
      }
    } catch (error: unknown) {
      errorMessage.value = error instanceof Error ? error.message : String(error);
    }
  }

  async function loadJobDetail(jobId: string): Promise<void> {
    errorMessage.value = null;
    try {
      activeJob.value = await fetchJobDetail(jobId);
      if (
        activeJob.value.summary.stage !== 'COMPLETED' &&
        activeJob.value.summary.stage !== 'FAILED'
      ) {
        subscribeToJobProgress(jobId);
      }
    } catch (error: unknown) {
      errorMessage.value = error instanceof Error ? error.message : String(error);
    }
  }

  async function submitNewMedia(params: {
    file: File;
    languageHint: string;
    enhanceMode: EnhancementMode;
  }): Promise<TranscriptionJobSummary | null> {
    isUploading.value = true;
    uploadProgressPercent.value = 0;
    errorMessage.value = null;

    try {
      const created = await uploadMediaJob({
        ...params,
        onUploadProgress: (pct) => {
          uploadProgressPercent.value = pct;
        },
      });
      jobs.value = [created, ...jobs.value];
      subscribeToJobProgress(created.jobId);
      return created;
    } catch (error: unknown) {
      errorMessage.value = error instanceof Error ? error.message : String(error);
      return null;
    } finally {
      isUploading.value = false;
    }
  }

  function subscribeToJobProgress(jobId: string): void {
    if (activeEventSources.has(jobId)) {
      return;
    }
    const source = new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/events`);
    activeEventSources.set(jobId, source);

    source.onmessage = async (event) => {
      try {
        const payload = JSON.parse(event.data) as JobProgressEvent;
        jobs.value = jobs.value.map((job) =>
          job.jobId === payload.jobId
            ? {
                ...job,
                stage: payload.stage,
                progressPercent: payload.progressPercent,
                stageDetailMessage: payload.stageDetailMessage,
                updatedAt: payload.timestamp,
              }
            : job,
        );

        if (activeJob.value?.summary.jobId === payload.jobId) {
          activeJob.value = {
            ...activeJob.value,
            summary: {
              ...activeJob.value.summary,
              stage: payload.stage,
              progressPercent: payload.progressPercent,
              stageDetailMessage: payload.stageDetailMessage,
              updatedAt: payload.timestamp,
            },
          };
        }

        if (payload.stage === 'COMPLETED' || payload.stage === 'FAILED') {
          source.close();
          activeEventSources.delete(jobId);
          await refreshJobs();
          if (activeJob.value?.summary.jobId === payload.jobId) {
            await loadJobDetail(payload.jobId);
          }
        }
      } catch {
        // Ignorar mensaje malformado
      }
    };

    source.onerror = () => {
      source.close();
      activeEventSources.delete(jobId);
    };
  }

  async function renameActor(jobId: string, actorId: string, displayName: string): Promise<void> {
    activeJob.value = await renameActorRequest(jobId, actorId, displayName);
  }

  async function mergeActors(
    jobId: string,
    sourceActorId: string,
    targetActorId: string,
  ): Promise<void> {
    activeJob.value = await mergeActorsRequest(jobId, sourceActorId, targetActorId);
  }

  async function removeJob(jobId: string): Promise<void> {
    const existingSource = activeEventSources.get(jobId);
    if (existingSource) {
      existingSource.close();
      activeEventSources.delete(jobId);
    }
    await deleteJobRequest(jobId);
    jobs.value = jobs.value.filter((item) => item.jobId !== jobId);
    if (activeJob.value?.summary.jobId === jobId) {
      activeJob.value = null;
    }
  }

  return {
    aiHealth,
    jobs,
    activeJob,
    isUploading,
    uploadProgressPercent,
    errorMessage,
    refreshAiHealth,
    refreshJobs,
    loadJobDetail,
    submitNewMedia,
    renameActor,
    mergeActors,
    removeJob,
  };
});
