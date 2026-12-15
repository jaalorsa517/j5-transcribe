<script setup lang="ts">
import type { AiServerHealthReport } from '@shared/types/transcription.type';

defineProps<{
  health: AiServerHealthReport | null;
}>();

const emit = defineEmits<{
  (event: 'refresh'): void;
  (event: 'close'): void;
}>();
</script>

<template>
  <section class="healthDrawer_panel">
    <div class="healthDrawer_topRow">
      <div>
        <h2 class="healthDrawer_title">Estado del Asistente de IA</h2>
        <p class="healthDrawer_subtitle">
          Resumen de capacidades activas para limpiar ruido, separar voces y transcribir.
        </p>
      </div>
      <div class="healthDrawer_actions">
        <button type="button" class="j5Button_secondary" @click="emit('refresh')">
          Comprobar de nuevo
        </button>
        <button type="button" class="j5Button_ghost" @click="emit('close')">Cerrar</button>
      </div>
    </div>

    <div v-if="health" class="healthDrawer_grid">
      <div
        class="healthDrawer_item"
        :class="health.enhanceModel.installed ? 'healthDrawer_item--active' : 'healthDrawer_item--standard'"
      >
        <span class="healthDrawer_itemLabel">Limpieza de ruido</span>
        <strong class="healthDrawer_itemValue">
          {{ health.enhanceModel.installed ? 'Limpieza avanzada activa' : 'Limpieza estándar activa' }}
        </strong>
      </div>

      <div
        class="healthDrawer_item"
        :class="health.transcribeModel.installed ? 'healthDrawer_item--active' : 'healthDrawer_item--standard'"
      >
        <span class="healthDrawer_itemLabel">Separación de voces</span>
        <strong class="healthDrawer_itemValue">
          {{
            health.transcribeModel.installed
              ? 'Múltiples participantes listos'
              : 'Transcripción en pista única'
          }}
        </strong>
      </div>

      <div
        class="healthDrawer_item"
        :class="health.actorLlmModel.installed ? 'healthDrawer_item--active' : 'healthDrawer_item--standard'"
      >
        <span class="healthDrawer_itemLabel">Sugerencia de nombres</span>
        <strong class="healthDrawer_itemValue">
          {{ health.actorLlmModel.installed ? 'Disponible' : 'Desactivada' }}
        </strong>
      </div>
    </div>

    <ul v-if="health && health.recommendations.length > 0" class="healthDrawer_notes">
      <li v-for="(tip, idx) in health.recommendations" :key="idx">{{ tip }}</li>
    </ul>
  </section>
</template>

<style lang="scss" scoped>
.healthDrawer_panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.healthDrawer_topRow {
  @include Flex(row, space-between, center);
  flex-wrap: wrap;
  gap: 12px;
}

.healthDrawer_title {
  font-size: 1.05rem;
  color: var(--color-primary-deep);
}

.healthDrawer_subtitle {
  font-size: 0.84rem;
  color: var(--color-gray-dark);
  margin-top: 2px;
}

.healthDrawer_actions {
  @include Flex(row, flex-end, center);
  gap: 8px;
}

.healthDrawer_grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;

  @include tabletWidth() {
    grid-template-columns: repeat(3, 1fr);
  }
}

.healthDrawer_item {
  border-radius: 12px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  border: 1px solid var(--color-gray-border);

  &--active {
    background-color: var(--color-gray-light);
    border-color: rgba(0, 137, 55, 0.25);
  }

  &--standard {
    background-color: var(--color-surface);
  }
}

.healthDrawer_itemLabel {
  font-size: 0.76rem;
  color: var(--color-gray-dark);
}

.healthDrawer_itemValue {
  font-size: 0.9rem;
  color: var(--color-font-dark);
}

.healthDrawer_notes {
  padding-left: 18px;
  font-size: 0.83rem;
  color: var(--color-gray-dark);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
</style>
