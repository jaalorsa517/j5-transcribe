<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { EnhancementMode, JobStage } from '@shared/types/transcription.type';
import { useTranscribeStore } from '@frontend/stores/transcribe.store';
import UploadDropzonePanel from '@frontend/components/UploadDropzonePanel.vue';

const router = useRouter();
const store = useTranscribeStore();
const confirmingDeleteId = ref<string | null>(null);

async function confirmDelete(jobId: string): Promise<void> {
  confirmingDeleteId.value = null;
  await store.removeJob(jobId);
}

onMounted(() => {
  void store.refreshJobs();
});

async function handleSubmitMedia(payload: {
  file: File;
  languageHint: string;
  enhanceMode: EnhancementMode;
}): Promise<void> {
  const created = await store.submitNewMedia(payload);
  if (created) {
    await router.push(`/jobs/${created.jobId}`);
  }
}

function stageLabel(stage: JobStage): string {
  const labels: Record<JobStage, string> = {
    QUEUED: 'En espera',
    EXTRACTING_AUDIO: 'Preparando audio',
    ENHANCING_VOICE: 'Aclarando voces',
    TRANSCRIBING_DIARIZING: 'Transcribiendo',
    ENRICHING_ACTORS: 'Identificando nombres',
    COMPLETED: 'Lista',
    FAILED: 'Con error',
  };
  return labels[stage];
}

function formatDateReadable(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat('es-CO', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoDate));
  } catch {
    return '';
  }
}
</script>

<template>
  <div class="dashboardPage_wrapper">
    <UploadDropzonePanel
      :is-uploading="store.isUploading"
      :upload-progress-percent="store.uploadProgressPercent"
      @submit="handleSubmitMedia"
    />

    <p v-if="store.errorMessage" class="dashboardPage_errorBanner">
      {{ store.errorMessage }}
    </p>

    <section class="jobHistory_section">
      <div class="jobHistory_header">
        <div>
          <h2 class="jobHistory_title">Tus grabaciones</h2>
          <span class="jobHistory_count">
            {{ store.jobs.length }} {{ store.jobs.length === 1 ? 'archivo guardado' : 'archivos guardados' }}
          </span>
        </div>
        <button type="button" class="j5Button_secondary" @click="store.refreshJobs()">
          Actualizar
        </button>
      </div>

      <div v-if="store.jobs.length === 0" class="jobHistory_empty">
        <p class="jobHistory_emptyTitle">Aún no tienes transcripciones guardadas</p>
        <p class="jobHistory_emptySub">
          Sube una grabación arriba y aparecerá aquí automáticamente.
        </p>
      </div>

      <div v-else class="jobHistory_grid">
        <article v-for="job in store.jobs" :key="job.jobId" class="jobHistory_card">
          <div class="jobHistory_cardTop">
            <span class="jobHistory_mediaTag">
              {{ job.mediaKind === 'VIDEO' ? 'Video' : 'Audio' }}
            </span>
            <span
              class="jobHistory_stageBadge"
              :class="{
                'jobHistory_stageBadge--done': job.stage === 'COMPLETED',
                'jobHistory_stageBadge--error': job.stage === 'FAILED',
              }"
            >
              {{ stageLabel(job.stage) }}
            </span>
          </div>

          <h3 class="jobHistory_fileName" :title="job.originalFileName">
            {{ job.originalFileName }}
          </h3>

          <div class="jobHistory_metaRow">
            <span v-if="job.durationFormatted">{{ job.durationFormatted }}</span>
            <span v-if="job.stage === 'COMPLETED'">
              {{ job.actorCount }} {{ job.actorCount === 1 ? 'participante' : 'participantes' }}
            </span>
            <span>{{ formatDateReadable(job.createdAt) }}</span>
          </div>

          <p
            v-if="job.stage !== 'COMPLETED'"
            class="jobHistory_statusLine"
          >
            {{ job.stageDetailMessage }}
          </p>

          <div v-if="job.stage !== 'COMPLETED' && job.stage !== 'FAILED'" class="jobHistory_bar">
            <div
              class="jobHistory_barFill"
              :style="{ width: `${job.progressPercent}%` }"
            ></div>
          </div>

          <div class="jobHistory_cardFooter">
            <template v-if="confirmingDeleteId === job.jobId">
              <span class="jobHistory_confirmText">¿Eliminar grabación?</span>
              <div class="jobHistory_confirmActions">
                <button
                  type="button"
                  class="j5Button_ghost"
                  @click="confirmingDeleteId = null"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  class="jobHistory_confirmDeleteBtn"
                  @click="confirmDelete(job.jobId)"
                >
                  Sí, eliminar
                </button>
              </div>
            </template>
            <template v-else>
              <button
                type="button"
                class="j5Button_primary jobHistory_openBtn"
                @click="router.push(`/jobs/${job.jobId}`)"
              >
                Ver transcripción
              </button>
              <button
                type="button"
                class="j5Button_danger"
                @click="confirmingDeleteId = job.jobId"
              >
                Eliminar
              </button>
            </template>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style lang="scss" scoped>
.dashboardPage_errorBanner {
  background-color: var(--color-error-soft);
  color: var(--color-error);
  border: 1px solid rgba(161, 22, 22, 0.25);
  border-radius: 14px;
  padding: 14px 18px;
  margin-bottom: 20px;
  font-weight: 600;
}

.jobHistory_section {
  animation: fadeSlideUp 0.45s ease;
}

.jobHistory_header {
  @include Flex(row, space-between, flex-end);
  margin-bottom: 16px;
}

.jobHistory_title {
  font-size: 1.45rem;
  color: var(--color-primary-deep);
}

.jobHistory_count {
  font-size: 0.84rem;
  color: var(--color-gray-dark);
}

.jobHistory_empty {
  background-color: var(--color-white);
  border: 1px solid var(--color-gray-border);
  border-radius: var(--radius-card);
  padding: 44px 20px;
  text-align: center;
  box-shadow: var(--shadow);
}

.jobHistory_emptyTitle {
  font-family: var(--font-title);
  font-size: 1.15rem;
  color: var(--color-font-dark);
  margin-bottom: 4px;
}

.jobHistory_emptySub {
  font-size: 0.88rem;
  color: var(--color-gray-dark);
}

.jobHistory_grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;

  @include tabletWidth() {
    grid-template-columns: repeat(2, 1fr);
  }

  @include desktopWidth() {
    grid-template-columns: repeat(3, 1fr);
  }
}

.jobHistory_card {
  background-color: var(--color-white);
  border: 1px solid var(--color-gray-border);
  border-radius: var(--radius-card);
  padding: 20px;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  gap: 12px;
  transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-hover);
    border-color: rgba(0, 137, 55, 0.25);
  }
}

.jobHistory_cardTop {
  @include Flex(row, space-between, center);
  gap: 8px;
}

.jobHistory_mediaTag {
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-gray-dark);
  background-color: var(--color-surface-subtle);
  padding: 4px 10px;
  border-radius: 999px;
}

.jobHistory_stageBadge {
  font-size: 0.76rem;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 999px;
  background-color: var(--color-warning-soft);
  color: var(--color-warning);

  &--done {
    background-color: var(--color-gray-light);
    color: var(--color-primary-deep);
  }

  &--error {
    background-color: var(--color-error-soft);
    color: var(--color-error);
  }
}

.jobHistory_fileName {
  font-family: var(--font-principal);
  font-size: 1.02rem;
  font-weight: 700;
  color: var(--color-font-dark);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.jobHistory_metaRow {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 0.82rem;
  color: var(--color-gray-dark);
}

.jobHistory_statusLine {
  font-size: 0.82rem;
  color: var(--color-gray-dark);
}

.jobHistory_bar {
  height: 6px;
  border-radius: 999px;
  background-color: var(--color-gray-light);
  overflow: hidden;
}

.jobHistory_barFill {
  height: 100%;
  background: linear-gradient(90deg, var(--color-primary), var(--color-second));
  transition: width 0.25s ease;
}

.jobHistory_cardFooter {
  margin-top: auto;
  padding-top: 8px;
  @include Flex(row, space-between, center);
  gap: 8px;
}

.jobHistory_openBtn {
  flex: 1;
  padding: 9px 14px;
  font-size: 0.86rem;
}

.jobHistory_confirmText {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--color-error);
}

.jobHistory_confirmActions {
  @include Flex(row, flex-end, center);
  gap: 6px;
}

.jobHistory_confirmDeleteBtn {
  padding: 7px 12px;
  border-radius: 10px;
  border: 1px solid var(--color-error);
  background-color: var(--color-error);
  color: var(--color-white);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: filter 0.15s ease;

  &:hover {
    filter: brightness(1.08);
  }
}
</style>
