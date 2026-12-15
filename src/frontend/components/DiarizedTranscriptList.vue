<script setup lang="ts">
import { computed, ref } from 'vue';
import type { ActorProfile, TranscriptTurn } from '@shared/types/transcription.type';

const props = defineProps<{
  actors: ActorProfile[];
  turns: TranscriptTurn[];
  currentTimeSeconds: number;
  selectedActorIds: string[];
}>();

const emit = defineEmits<{
  (event: 'seekTo', seconds: number): void;
  (event: 'clearActorFilter'): void;
}>();

const searchQuery = ref('');
const fromClockInput = ref('');
const toClockInput = ref('');

const actorById = computed(() => new Map(props.actors.map((a) => [a.actorId, a])));

function parseClockToSeconds(raw: string): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  const parts = clean.split(':').map((part) => Number.parseInt(part, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

const filteredTurns = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  const minSeconds = parseClockToSeconds(fromClockInput.value);
  const maxSeconds = parseClockToSeconds(toClockInput.value);

  return props.turns.filter((turn) => {
    if (props.selectedActorIds.length > 0 && !props.selectedActorIds.includes(turn.actorId)) {
      return false;
    }
    if (minSeconds !== null && turn.timing.endSeconds < minSeconds) {
      return false;
    }
    if (maxSeconds !== null && turn.timing.startSeconds > maxSeconds) {
      return false;
    }
    if (query) {
      const actorName = actorById.value.get(turn.actorId)?.displayName.toLowerCase() ?? '';
      return turn.text.toLowerCase().includes(query) || actorName.includes(query);
    }
    return true;
  });
});

function isTurnPlaying(turn: TranscriptTurn): boolean {
  return (
    props.currentTimeSeconds >= turn.timing.startSeconds &&
    props.currentTimeSeconds <= turn.timing.endSeconds
  );
}

function actorInitial(actorId: string): string {
  const name = actorById.value.get(actorId)?.displayName ?? actorId;
  return name.trim().charAt(0).toUpperCase() || '?';
}
</script>

<template>
  <section class="transcriptFeed_card">
    <div class="transcriptFeed_toolbar">
      <div class="transcriptFeed_titleRow">
        <div>
          <span class="transcriptFeed_eyebrow">Diálogo completo</span>
          <h2 class="transcriptFeed_title">
            Transcripción ({{ filteredTurns.length }} intervenciones)
          </h2>
        </div>
        <button
          v-if="selectedActorIds.length > 0"
          type="button"
          class="j5Button_secondary"
          @click="emit('clearActorFilter')"
        >
          Mostrar todos
        </button>
      </div>

      <div class="transcriptFeed_filters">
        <input
          v-model="searchQuery"
          type="search"
          placeholder="Buscar frase o nombre..."
          class="transcriptFeed_searchInput"
        />
        <input
          v-model="fromClockInput"
          type="text"
          placeholder="Desde 00:00"
          class="transcriptFeed_clockInput"
        />
        <input
          v-model="toClockInput"
          type="text"
          placeholder="Hasta 10:00"
          class="transcriptFeed_clockInput"
        />
      </div>
    </div>

    <div v-if="filteredTurns.length === 0" class="transcriptFeed_empty">
      No se encontraron intervenciones con esos filtros.
    </div>

    <div v-else class="transcriptFeed_list">
      <article
        v-for="turn in filteredTurns"
        :key="turn.turnId"
        class="transcriptFeed_turnItem"
        :class="{ 'transcriptFeed_turnItem--playing': isTurnPlaying(turn) }"
      >
        <div
          class="transcriptFeed_avatar"
          :style="{ backgroundColor: actorById.get(turn.actorId)?.colorToken ?? '#008937' }"
        >
          {{ actorInitial(turn.actorId) }}
        </div>

        <div class="transcriptFeed_body">
          <div class="transcriptFeed_turnMeta">
            <strong class="transcriptFeed_actorName">
              {{ actorById.get(turn.actorId)?.displayName ?? turn.actorId }}
            </strong>

            <button
              type="button"
              class="transcriptFeed_timeButton"
              @click="emit('seekTo', turn.timing.startSeconds)"
            >
              {{ turn.timing.startFormatted }} – {{ turn.timing.endFormatted }}
            </button>
          </div>

          <p class="transcriptFeed_turnText">{{ turn.text }}</p>
        </div>
      </article>
    </div>
  </section>
</template>

<style lang="scss" scoped>
.transcriptFeed_card {
  background-color: var(--color-white);
  border: 1px solid var(--color-gray-border);
  border-radius: var(--radius-card);
  padding: 24px;
  box-shadow: var(--shadow);
}

.transcriptFeed_toolbar {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 18px;
  margin-bottom: 18px;
  border-bottom: 1px solid var(--color-gray-border);
}

.transcriptFeed_titleRow {
  @include Flex(row, space-between, center);
  flex-wrap: wrap;
  gap: 10px;
}

.transcriptFeed_eyebrow {
  display: block;
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--color-primary);
}

.transcriptFeed_title {
  font-size: 1.25rem;
  color: var(--color-primary-deep);
}

.transcriptFeed_filters {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;

  @include tabletWidth() {
    grid-template-columns: 1.8fr 0.65fr 0.65fr;
  }
}

.transcriptFeed_searchInput,
.transcriptFeed_clockInput {
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid var(--color-gray-border);
  background-color: var(--color-surface);
  font-size: 0.9rem;

  &:focus {
    outline: 2px solid rgba(0, 137, 55, 0.2);
    border-color: var(--color-primary);
    background-color: var(--color-white);
  }
}

.transcriptFeed_clockInput {
  font-family: var(--font-mono);
  font-size: 0.84rem;
}

.transcriptFeed_empty {
  text-align: center;
  padding: 36px 20px;
  color: var(--color-gray-dark);
}

.transcriptFeed_list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.transcriptFeed_turnItem {
  display: grid;
  grid-template-columns: 34px 1fr;
  gap: 14px;
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid transparent;
  background-color: var(--color-surface);
  transition: background-color 0.18s ease, border-color 0.18s ease;

  &:hover {
    border-color: var(--color-gray-border);
    background-color: var(--color-white);
  }

  &--playing {
    background-color: var(--color-gray-light);
    border-color: rgba(0, 137, 55, 0.35);
  }
}

.transcriptFeed_avatar {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  color: var(--color-white);
  font-weight: 700;
  font-size: 0.88rem;
  @include Flex(row, center, center);
  margin-top: 2px;
}

.transcriptFeed_body {
  min-width: 0;
}

.transcriptFeed_turnMeta {
  @include Flex(row, flex-start, center);
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 6px;
}

.transcriptFeed_actorName {
  font-size: 0.92rem;
  color: var(--color-font-dark);
}

.transcriptFeed_timeButton {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 0.78rem;
  font-weight: 600;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--color-gray-border);
  background-color: var(--color-white);
  color: var(--color-primary-dark);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    background-color: var(--color-primary);
    border-color: var(--color-primary);
    color: var(--color-white);
  }
}

.transcriptFeed_turnText {
  font-size: 0.96rem;
  color: var(--color-font-dark);
  line-height: 1.62;
}
</style>
