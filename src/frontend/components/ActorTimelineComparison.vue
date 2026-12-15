<script setup lang="ts">
import { ref } from 'vue';
import type { ActorProfile } from '@shared/types/transcription.type';

const props = defineProps<{
  actors: ActorProfile[];
  totalDurationSeconds: number;
  currentTimeSeconds: number;
  selectedActorIds: string[];
}>();

const emit = defineEmits<{
  (event: 'toggleActor', actorId: string): void;
  (event: 'seekTo', seconds: number): void;
  (event: 'renameActor', payload: { actorId: string; displayName: string }): void;
  (event: 'mergeActors', payload: { sourceActorId: string; targetActorId: string }): void;
}>();

const editingActorId = ref<string | null>(null);
const draftName = ref('');
const showMergePanel = ref(false);
const mergeSourceId = ref('');
const mergeTargetId = ref('');

function actorInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

function startEdit(actor: ActorProfile): void {
  editingActorId.value = actor.actorId;
  draftName.value = actor.displayName;
}

function saveEdit(actorId: string): void {
  const clean = draftName.value.trim();
  if (clean) {
    emit('renameActor', { actorId, displayName: clean });
  }
  editingActorId.value = null;
}

function applySuggestedName(actor: ActorProfile): void {
  if (!actor.suggestedName) return;
  emit('renameActor', { actorId: actor.actorId, displayName: actor.suggestedName });
}

function submitMerge(): void {
  if (!mergeSourceId.value || !mergeTargetId.value || mergeSourceId.value === mergeTargetId.value) {
    return;
  }
  emit('mergeActors', {
    sourceActorId: mergeSourceId.value,
    targetActorId: mergeTargetId.value,
  });
  mergeSourceId.value = '';
  mergeTargetId.value = '';
  showMergePanel.value = false;
}

function computeLeftPercent(startSeconds: number): number {
  if (props.totalDurationSeconds <= 0) return 0;
  return Math.min(97.5, Math.max(0, (startSeconds / props.totalDurationSeconds) * 100));
}

function computeWidthPercent(startSeconds: number, durationSeconds: number): number {
  if (props.totalDurationSeconds <= 0) return 0;
  const left = computeLeftPercent(startSeconds);
  const rawWidth = (durationSeconds / props.totalDurationSeconds) * 100;
  return Math.min(100 - left, Math.max(2.5, rawWidth));
}
</script>

<template>
  <section class="actorComparison_card">
    <div class="actorComparison_header">
      <div>
        <span class="actorComparison_eyebrow">Participantes</span>
        <h2 class="actorComparison_title">Quién habló y en qué minutos</h2>
      </div>
      <button
        v-if="actors.length > 1"
        type="button"
        class="j5Button_ghost"
        @click="showMergePanel = !showMergePanel"
      >
        {{ showMergePanel ? 'Ocultar unión' : 'Unir voces' }}
      </button>
    </div>

    <div v-if="showMergePanel && actors.length > 1" class="actorComparison_mergeBox">
      <p class="actorComparison_mergeHint">
        Si una misma persona apareció dividida en dos voces, únelas aquí:
      </p>
      <div class="actorComparison_mergeControls">
        <select v-model="mergeSourceId" class="actorComparison_select">
          <option value="">Elegir voz duplicada...</option>
          <option v-for="actor in actors" :key="`src_${actor.actorId}`" :value="actor.actorId">
            {{ actor.displayName }}
          </option>
        </select>
        <select v-model="mergeTargetId" class="actorComparison_select">
          <option value="">Unir con...</option>
          <option v-for="actor in actors" :key="`dst_${actor.actorId}`" :value="actor.actorId">
            {{ actor.displayName }}
          </option>
        </select>
        <button
          type="button"
          class="j5Button_primary"
          :disabled="!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId"
          @click="submitMerge"
        >
          Unir
        </button>
      </div>
    </div>

    <div class="actorComparison_list">
      <article
        v-for="actor in actors"
        :key="actor.actorId"
        class="actorComparison_actorCard"
        :class="{
          'actorComparison_actorCard--selected': selectedActorIds.includes(actor.actorId),
        }"
      >
        <div class="actorComparison_topRow">
          <button
            type="button"
            class="actorComparison_avatarBtn"
            :style="{ backgroundColor: actor.colorToken }"
            :title="`Filtrar intervenciones de ${actor.displayName}`"
            @click="emit('toggleActor', actor.actorId)"
          >
            {{ actorInitial(actor.displayName) }}
          </button>

          <div v-if="editingActorId === actor.actorId" class="actorComparison_editBox">
            <input
              v-model="draftName"
              type="text"
              class="actorComparison_editInput"
              @keyup.enter="saveEdit(actor.actorId)"
            />
            <button type="button" class="j5Button_primary" @click="saveEdit(actor.actorId)">
              OK
            </button>
          </div>
          <div v-else class="actorComparison_identity">
            <button
              type="button"
              class="actorComparison_nameBtn"
              @click="emit('toggleActor', actor.actorId)"
            >
              <strong>{{ actor.displayName }}</strong>
              <span class="actorComparison_stats">
                {{ actor.totalSpokenFormatted }} · {{ actor.participationPercentage }}%
              </span>
            </button>
            <button type="button" class="actorComparison_renameBtn" @click="startEdit(actor)">
              Editar
            </button>
          </div>
        </div>

        <div
          v-if="actor.suggestedName && actor.suggestedName !== actor.displayName"
          class="actorComparison_suggestion"
        >
          <span>¿Se llama <strong>{{ actor.suggestedName }}</strong>?</span>
          <button type="button" class="actorComparison_renameBtn" @click="applySuggestedName(actor)">
            Usar nombre
          </button>
        </div>

        <!-- Carril interactivo de minutos de este participante -->
        <div class="actorComparison_laneTrack">
          <div class="actorComparison_laneInner">
            <div
              class="actorComparison_playhead"
              :style="{ left: `${computeLeftPercent(currentTimeSeconds)}%` }"
            ></div>
            <button
              v-for="(range, idx) in actor.activeMinuteRanges"
              :key="`${actor.actorId}_${idx}`"
              type="button"
              class="actorComparison_timeSegment"
              :title="`${actor.displayName}: ${range.startFormatted} – ${range.endFormatted}`"
              :style="{
                left: `${computeLeftPercent(range.startSeconds)}%`,
                width: `${computeWidthPercent(range.startSeconds, range.durationSeconds)}%`,
                backgroundColor: actor.colorToken,
              }"
              @click="emit('seekTo', range.startSeconds)"
            ></button>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>

<style lang="scss" scoped>
.actorComparison_card {
  background-color: var(--color-white);
  border: 1px solid var(--color-gray-border);
  border-radius: var(--radius-card);
  padding: 18px;
  box-shadow: var(--shadow);
}

.actorComparison_header {
  @include Flex(row, space-between, center);
  gap: 10px;
  margin-bottom: 14px;
}

.actorComparison_eyebrow {
  display: block;
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--color-primary);
}

.actorComparison_title {
  font-size: 1.15rem;
  color: var(--color-primary-deep);
}

.actorComparison_mergeBox {
  background-color: var(--color-surface);
  border: 1px solid var(--color-gray-border);
  border-radius: 12px;
  padding: 12px;
  margin-bottom: 14px;
}

.actorComparison_mergeHint {
  font-size: 0.8rem;
  color: var(--color-gray-dark);
  margin-bottom: 8px;
}

.actorComparison_mergeControls {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.actorComparison_select {
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--color-gray-border);
  background-color: var(--color-white);
  font-size: 0.85rem;
}

.actorComparison_list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.actorComparison_actorCard {
  border: 1px solid var(--color-gray-border);
  border-radius: 14px;
  padding: 12px;
  background-color: var(--color-surface);
  transition: border-color 0.18s ease, background-color 0.18s ease;

  &--selected {
    border-color: var(--color-primary);
    background-color: var(--color-gray-light);
  }
}

.actorComparison_topRow {
  @include Flex(row, flex-start, center);
  gap: 10px;
  margin-bottom: 10px;
}

.actorComparison_avatarBtn {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  border: none;
  color: var(--color-white);
  font-weight: 700;
  font-size: 0.88rem;
  cursor: pointer;
  flex-shrink: 0;
  @include Flex(row, center, center);
}

.actorComparison_identity {
  @include Flex(row, space-between, center);
  flex: 1;
  gap: 8px;
  min-width: 0;
}

.actorComparison_nameBtn {
  border: none;
  background: none;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  min-width: 0;

  strong {
    font-size: 0.92rem;
    color: var(--color-font-dark);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.actorComparison_stats {
  font-size: 0.76rem;
  color: var(--color-gray-dark);
}

.actorComparison_renameBtn {
  border: none;
  background: none;
  color: var(--color-primary);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    text-decoration: underline;
  }
}

.actorComparison_editBox {
  @include Flex(row, flex-start, center);
  gap: 6px;
  flex: 1;
}

.actorComparison_editInput {
  flex: 1;
  min-width: 0;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--color-primary);
  background-color: var(--color-white);
  font-size: 0.88rem;
}

.actorComparison_suggestion {
  @include Flex(row, space-between, center);
  font-size: 0.78rem;
  background-color: var(--color-white);
  border-radius: 8px;
  padding: 5px 10px;
  margin-bottom: 8px;
}

.actorComparison_laneTrack {
  width: 100%;
  height: 22px;
  padding: 4px 6px;
  background-color: var(--color-white);
  border: 1px solid var(--color-gray-border);
  border-radius: 999px;
  flex-shrink: 0;
  @include Flex(row, flex-start, center);
}

.actorComparison_laneInner {
  position: relative;
  width: 100%;
  height: 12px;
  border-radius: 999px;
  overflow: hidden;
}

.actorComparison_playhead {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  border-radius: 999px;
  background-color: var(--color-error);
  z-index: 3;
  pointer-events: none;
}

.actorComparison_timeSegment {
  position: absolute;
  top: 0;
  bottom: 0;
  border: none;
  border-radius: 999px;
  opacity: 0.9;
  cursor: pointer;
  transition: opacity 0.15s ease;

  &:hover {
    opacity: 1;
    z-index: 2;
  }
}
</style>
