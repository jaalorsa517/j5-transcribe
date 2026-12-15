<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import type { MediaKind } from '@shared/types/transcription.type';

const props = defineProps<{
  mediaKind: MediaKind;
  originalMediaUrl: string;
  enhancedAudioUrl: string | null;
}>();

const emit = defineEmits<{
  (event: 'timeChange', currentSeconds: number): void;
}>();

const activeTrack = ref<'original' | 'enhanced'>(props.enhancedAudioUrl ? 'enhanced' : 'original');
const mediaElementRef = ref<HTMLMediaElement | null>(null);
const lastKnownTime = ref(0);

const currentSourceUrl = computed(() =>
  activeTrack.value === 'enhanced' && props.enhancedAudioUrl
    ? props.enhancedAudioUrl
    : props.originalMediaUrl,
);

const shouldRenderVideo = computed(
  () => props.mediaKind === 'VIDEO' && activeTrack.value === 'original',
);

async function switchTrack(nextTrack: 'original' | 'enhanced'): Promise<void> {
  if (nextTrack === activeTrack.value) return;
  const el = mediaElementRef.value;
  const wasPlaying = Boolean(el && !el.paused);
  lastKnownTime.value = el ? el.currentTime : lastKnownTime.value;
  activeTrack.value = nextTrack;

  await nextTick();
  const nextEl = mediaElementRef.value;
  if (!nextEl) return;

  const restorePosition = () => {
    nextEl.currentTime = lastKnownTime.value;
    if (wasPlaying) {
      void nextEl.play().catch(() => {});
    }
    nextEl.removeEventListener('loadedmetadata', restorePosition);
  };
  nextEl.addEventListener('loadedmetadata', restorePosition);
  nextEl.load();
}

function handleTimeUpdate(event: Event): void {
  const el = event.target as HTMLMediaElement;
  lastKnownTime.value = el.currentTime;
  emit('timeChange', el.currentTime);
}

function seekTo(seconds: number): void {
  const el = mediaElementRef.value;
  if (!el) return;
  el.currentTime = Math.max(0, seconds);
  void el.play().catch(() => {});
}

defineExpose({ seekTo });
</script>

<template>
  <section class="mediaStage_card">
    <div class="mediaStage_header">
      <span class="mediaStage_label">Reproducción</span>
      <div class="mediaStage_trackSwitch">
        <button
          type="button"
          class="mediaStage_trackButton"
          :class="{ 'mediaStage_trackButton--selected': activeTrack === 'original' }"
          @click="switchTrack('original')"
        >
          {{ mediaKind === 'VIDEO' ? 'Video original' : 'Audio original' }}
        </button>
        <button
          v-if="enhancedAudioUrl"
          type="button"
          class="mediaStage_trackButton"
          :class="{ 'mediaStage_trackButton--selected': activeTrack === 'enhanced' }"
          @click="switchTrack('enhanced')"
        >
          Voces claras
        </button>
      </div>
    </div>

    <div class="mediaStage_viewport">
      <video
        v-if="shouldRenderVideo"
        ref="mediaElementRef"
        :src="currentSourceUrl"
        controls
        preload="metadata"
        class="mediaStage_videoElement"
        @timeupdate="handleTimeUpdate"
      ></video>

      <div v-else class="mediaStage_audioWrap">
        <p class="mediaStage_audioHint">
          {{
            activeTrack === 'enhanced'
              ? 'Escuchando versión con ruido reducido y voces aclaradas.'
              : 'Escuchando pista de audio original.'
          }}
        </p>
        <audio
          ref="mediaElementRef"
          :src="currentSourceUrl"
          controls
          preload="metadata"
          class="mediaStage_audioElement"
          @timeupdate="handleTimeUpdate"
        ></audio>
      </div>
    </div>
  </section>
</template>

<style lang="scss" scoped>
.mediaStage_card {
  background-color: var(--color-white);
  border: 1px solid var(--color-gray-border);
  border-radius: var(--radius-card);
  padding: 18px;
  box-shadow: var(--shadow);
}

.mediaStage_header {
  @include Flex(row, space-between, center);
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
}

.mediaStage_label {
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--color-primary);
}

.mediaStage_trackSwitch {
  display: inline-flex;
  padding: 3px;
  background-color: var(--color-surface-subtle);
  border-radius: 999px;
  gap: 2px;
}

.mediaStage_trackButton {
  padding: 6px 13px;
  border: none;
  border-radius: 999px;
  background-color: transparent;
  color: var(--color-gray-dark);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.18s ease, color 0.18s ease, box-shadow 0.18s ease;

  &--selected {
    background-color: var(--color-white);
    color: var(--color-primary-deep);
    box-shadow: 0 2px 6px rgba(6, 61, 27, 0.12);
  }
}

.mediaStage_videoElement {
  width: 100%;
  max-height: 280px;
  border-radius: 12px;
  background-color: #101511;
  display: block;
}

.mediaStage_audioWrap {
  background-color: var(--color-surface);
  border-radius: 14px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.mediaStage_audioHint {
  font-size: 0.82rem;
  color: var(--color-gray-dark);
}

.mediaStage_audioElement {
  width: 100%;
}
</style>
