<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import type { EnhancementStrategyUsed, ExportFormat } from '@shared/types/transcription.type';
import { useTranscribeStore } from '@frontend/stores/transcribe.store';
import { buildExportDownloadUrl } from '@frontend/services/transcribe-api.service';
import SynchronizedMediaPlayer from '@frontend/components/SynchronizedMediaPlayer.vue';
import ActorTimelineComparison from '@frontend/components/ActorTimelineComparison.vue';
import DiarizedTranscriptList from '@frontend/components/DiarizedTranscriptList.vue';

const props = defineProps<{
  jobId: string;
}>();

const store = useTranscribeStore();
const playerRef = ref<InstanceType<typeof SynchronizedMediaPlayer> | null>(null);
const currentTimeSeconds = ref(0);
const selectedActorIds = ref<string[]>([]);

const detail = computed(() =>
  store.activeJob?.summary.jobId === props.jobId ? store.activeJob : null,
);

onMounted(() => {
  void store.loadJobDetail(props.jobId);
});

watch(
  () => props.jobId,
  (nextId) => {
    selectedActorIds.value = [];
    currentTimeSeconds.value = 0;
    void store.loadJobDetail(nextId);
  },
);

function handleToggleActor(actorId: string): void {
  if (selectedActorIds.value.includes(actorId)) {
    selectedActorIds.value = selectedActorIds.value.filter((id) => id !== actorId);
  } else {
    selectedActorIds.value = [...selectedActorIds.value, actorId];
  }
}

function handleSeekTo(seconds: number): void {
  playerRef.value?.seekTo(seconds);
}

async function handleRenameActor(payload: { actorId: string; displayName: string }): Promise<void> {
  await store.renameActor(props.jobId, payload.actorId, payload.displayName);
}

async function handleMergeActors(payload: {
  sourceActorId: string;
  targetActorId: string;
}): Promise<void> {
  await store.mergeActors(props.jobId, payload.sourceActorId, payload.targetActorId);
  selectedActorIds.value = [];
}

function exportHref(format: ExportFormat): string {
  return buildExportDownloadUrl(props.jobId, format);
}

function enhancementHumanLabel(strategy: EnhancementStrategyUsed | null): string {
  if (strategy === 'OMLX_STS_AND_FFMPEG') return 'Voces aclaradas (avanzado)';
  if (strategy === 'FFMPEG_DSP_ONLY') return 'Voces aclaradas';
  return 'Audio original';
}
</script>

<template>
  <div class="studioPage_wrapper">
    <div class="studioPage_topNav">
      <RouterLink to="/" class="j5Button_secondary studioPage_backLink">
        ← Volver a grabaciones
      </RouterLink>

      <div v-if="detail?.summary.stage === 'COMPLETED'" class="studioPage_exportGroup">
        <span class="studioPage_exportLabel">Descargar:</span>
        <a :href="exportHref('markdown')" class="j5Button_secondary" download>Documento</a>
        <a :href="exportHref('txt')" class="j5Button_secondary" download>Texto</a>
        <a :href="exportHref('srt')" class="j5Button_secondary" download>Subtítulos</a>
        <a :href="exportHref('json')" class="j5Button_secondary" download>JSON</a>
      </div>
    </div>

    <p v-if="store.errorMessage" class="studioPage_errorBox">{{ store.errorMessage }}</p>

    <template v-if="detail">
      <header class="studioPage_headerCard">
        <h1 class="studioPage_title">{{ detail.summary.originalFileName }}</h1>
        <div class="studioPage_metaPills">
          <span class="studioPage_pill">
            {{ detail.summary.mediaKind === 'VIDEO' ? 'Video' : 'Audio' }}
          </span>
          <span v-if="detail.summary.durationFormatted" class="studioPage_pill">
            Duración {{ detail.summary.durationFormatted }}
          </span>
          <span v-if="detail.summary.stage === 'COMPLETED'" class="studioPage_pill studioPage_pill--accent">
            {{ detail.actors.length }} {{ detail.actors.length === 1 ? 'participante' : 'participantes' }}
          </span>
          <span v-if="detail.summary.enhancementUsed" class="studioPage_pill">
            {{ enhancementHumanLabel(detail.summary.enhancementUsed) }}
          </span>
        </div>

        <p v-if="detail.summary.warningMessage" class="studioPage_infoNote">
          {{ detail.summary.warningMessage }}
        </p>

        <div
          v-if="detail.summary.stage !== 'COMPLETED' && detail.summary.stage !== 'FAILED'"
          class="studioPage_progressBox"
        >
          <div class="studioPage_progressHeader">
            <strong>{{ detail.summary.stageDetailMessage }}</strong>
            <span>{{ detail.summary.progressPercent }}%</span>
          </div>
          <div class="studioPage_progressTrack">
            <div
              class="studioPage_progressFill"
              :style="{ width: `${detail.summary.progressPercent}%` }"
            ></div>
          </div>
        </div>

        <p v-if="detail.summary.stage === 'FAILED'" class="studioPage_errorBox">
          No fue posible completar esta transcripción. Intenta subir el archivo nuevamente.
        </p>
      </header>

      <div v-if="detail.summary.stage === 'COMPLETED'" class="studioPage_workspaceGrid">
        <aside class="studioPage_sidebar">
          <SynchronizedMediaPlayer
            ref="playerRef"
            :media-kind="detail.summary.mediaKind"
            :original-media-url="detail.originalMediaUrl"
            :enhanced-audio-url="detail.enhancedAudioUrl"
            @time-change="(sec) => (currentTimeSeconds = sec)"
          />

          <ActorTimelineComparison
            :actors="detail.actors"
            :total-duration-seconds="detail.summary.durationSeconds ?? 0"
            :current-time-seconds="currentTimeSeconds"
            :selected-actor-ids="selectedActorIds"
            @toggle-actor="handleToggleActor"
            @seek-to="handleSeekTo"
            @rename-actor="handleRenameActor"
            @merge-actors="handleMergeActors"
          />
        </aside>

        <div class="studioPage_transcriptColumn">
          <DiarizedTranscriptList
            :actors="detail.actors"
            :turns="detail.turns"
            :current-time-seconds="currentTimeSeconds"
            :selected-actor-ids="selectedActorIds"
            @seek-to="handleSeekTo"
            @clear-actor-filter="selectedActorIds = []"
          />
        </div>
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.studioPage_wrapper {
  animation: fadeSlideUp 0.3s ease;
}

.studioPage_topNav {
  @include Flex(row, space-between, center);
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 18px;
}

.studioPage_backLink {
  text-decoration: none;
}

.studioPage_exportGroup {
  @include Flex(row, flex-end, center);
  flex-wrap: wrap;
  gap: 8px;

  a {
    text-decoration: none;
    font-size: 0.82rem;
    padding: 7px 12px;
  }
}

.studioPage_exportLabel {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--color-gray-dark);
}

.studioPage_headerCard {
  background-color: var(--color-white);
  border: 1px solid var(--color-gray-border);
  border-radius: var(--radius-card);
  padding: 22px 24px;
  box-shadow: var(--shadow);
  margin-bottom: 22px;
}

.studioPage_title {
  font-size: 1.55rem;
  color: var(--color-primary-deep);
  margin-bottom: 12px;
  word-break: break-word;
}

.studioPage_metaPills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.studioPage_pill {
  font-size: 0.8rem;
  font-weight: 600;
  padding: 5px 12px;
  border-radius: 999px;
  background-color: var(--color-surface-subtle);
  color: var(--color-gray-dark);

  &--accent {
    background-color: var(--color-gray-light);
    color: var(--color-primary-deep);
  }
}

.studioPage_infoNote {
  margin-top: 14px;
  padding: 10px 14px;
  border-radius: 12px;
  background-color: var(--color-warning-soft);
  color: var(--color-warning);
  font-size: 0.86rem;
}

.studioPage_errorBox {
  margin-top: 12px;
  padding: 12px 16px;
  border-radius: 12px;
  background-color: var(--color-error-soft);
  color: var(--color-error);
  font-weight: 600;
}

.studioPage_progressBox {
  margin-top: 18px;
}

.studioPage_progressHeader {
  @include Flex(row, space-between, center);
  font-size: 0.9rem;
  margin-bottom: 8px;
}

.studioPage_progressTrack {
  height: 10px;
  border-radius: 999px;
  background-color: var(--color-gray-light);
  overflow: hidden;
}

.studioPage_progressFill {
  height: 100%;
  background: linear-gradient(90deg, var(--color-primary), var(--color-second));
  transition: width 0.25s ease;
}

.studioPage_workspaceGrid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 20px;
  align-items: start;

  @include desktopWidth() {
    grid-template-columns: 420px 1fr;
  }
}

.studioPage_sidebar {
  display: flex;
  flex-direction: column;
  gap: 18px;

  @include desktopWidth() {
    position: sticky;
    top: 86px;
  }
}

.studioPage_transcriptColumn {
  min-width: 0;
}
</style>
