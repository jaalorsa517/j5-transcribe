<script setup lang="ts">
import { ref } from 'vue';
import type { EnhancementMode } from '@shared/types/transcription.type';

defineProps<{
  isUploading: boolean;
  uploadProgressPercent: number;
}>();

const emit = defineEmits<{
  (
    event: 'submit',
    payload: { file: File; languageHint: string; enhanceMode: EnhancementMode },
  ): void;
}>();

const selectedFile = ref<File | null>(null);
const languageHint = ref('es');
const enhanceMode = ref<EnhancementMode>('auto');
const isDragging = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function handleFileChange(event: Event): void {
  const target = event.target as HTMLInputElement;
  selectedFile.value = target.files?.[0] ?? null;
}

function handleDrop(event: DragEvent): void {
  isDragging.value = false;
  const dropped = event.dataTransfer?.files?.[0];
  if (dropped) {
    selectedFile.value = dropped;
  }
}

function clearFile(): void {
  selectedFile.value = null;
  if (fileInputRef.value) {
    fileInputRef.value.value = '';
  }
}

function handleSubmit(): void {
  if (!selectedFile.value) return;
  emit('submit', {
    file: selectedFile.value,
    languageHint: languageHint.value,
    enhanceMode: enhanceMode.value,
  });
  clearFile();
}
</script>

<template>
  <section class="uploadHero_layout">
    <div class="uploadHero_mainCard">
      <div class="uploadHero_heading">
        <span class="uploadHero_eyebrow">Nuevo análisis de grabación</span>
        <h1 class="uploadHero_title">Convierte tus reuniones en diálogos claros por persona</h1>
        <p class="uploadHero_subtitle">
          Sube un video o audio. Limpiamos el ruido de fondo, identificamos quién habla y marcamos
          el minuto y segundo exacto de cada intervención.
        </p>
      </div>

      <div
        class="uploadPanel_dropzone"
        :class="{
          'uploadPanel_dropzone--dragging': isDragging,
          'uploadPanel_dropzone--hasFile': Boolean(selectedFile),
        }"
        @dragover.prevent="isDragging = true"
        @dragleave.prevent="isDragging = false"
        @drop.prevent="handleDrop"
        @click="fileInputRef?.click()"
      >
        <input
          ref="fileInputRef"
          type="file"
          accept="video/*,audio/*,.mkv,.mov,.mp4,.webm,.mp3,.m4a,.wav,.ogg,.flac"
          class="uploadPanel_fileInput"
          @change="handleFileChange"
        />

        <div class="uploadPanel_iconCircle" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
            <path
              d="M12 16V4m0 0-4 4m4-4 4 4"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            <path
              d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
        </div>

        <div v-if="selectedFile" class="uploadPanel_selectedInfo">
          <strong class="uploadPanel_fileName">{{ selectedFile.name }}</strong>
          <span class="uploadPanel_fileMeta">
            {{ formatFileSize(selectedFile.size) }} · Listo para procesar
          </span>
        </div>
        <div v-else class="uploadPanel_placeholder">
          <strong class="uploadPanel_placeholderLead">Arrastra tu video o audio aquí</strong>
          <span class="uploadPanel_placeholderHint">
            o haz clic para buscar en tu equipo · MP4, MOV, MKV, MP3, WAV, M4A
          </span>
        </div>
      </div>

      <div class="uploadPanel_controlsRow">
        <label class="uploadPanel_field">
          <span class="uploadPanel_fieldLabel">Idioma de la reunión</span>
          <select v-model="languageHint" class="uploadPanel_select">
            <option value="es">Español</option>
            <option value="en">Inglés</option>
            <option value="auto">Detectar automáticamente</option>
          </select>
        </label>

        <label class="uploadPanel_field">
          <span class="uploadPanel_fieldLabel">Claridad de voz</span>
          <select v-model="enhanceMode" class="uploadPanel_select">
            <option value="auto">Limpieza automática (recomendado)</option>
            <option value="ffmpeg">Limpieza estándar rápida</option>
            <option value="none">Mantener audio original</option>
          </select>
        </label>

        <button
          type="button"
          class="j5Button_primary uploadPanel_submitButton"
          :disabled="!selectedFile || isUploading"
          @click="handleSubmit"
        >
          {{ isUploading ? `Subiendo ${uploadProgressPercent}%...` : 'Comenzar transcripción' }}
        </button>
      </div>

      <div v-if="isUploading" class="uploadPanel_progressTrack">
        <div
          class="uploadPanel_progressFill"
          :style="{ width: `${uploadProgressPercent}%` }"
        ></div>
      </div>
    </div>

    <aside class="uploadHero_guideCard">
      <h2 class="uploadHero_guideTitle">Qué obtendrás</h2>
      <ol class="uploadHero_stepsList">
        <li class="uploadHero_stepItem">
          <span class="uploadHero_stepNumber">1</span>
          <div>
            <strong>Voces más claras</strong>
            <p>Reducimos ruido ambiente y nivelamos el volumen para que cada voz se escuche nítida.</p>
          </div>
        </li>
        <li class="uploadHero_stepItem">
          <span class="uploadHero_stepNumber">2</span>
          <div>
            <strong>Participantes separados</strong>
            <p>Identificamos quién interviene en cada momento y te permitimos poner sus nombres reales.</p>
          </div>
        </li>
        <li class="uploadHero_stepItem">
          <span class="uploadHero_stepNumber">3</span>
          <div>
            <strong>Minutos y segundos clicables</strong>
            <p>Salta al instante al segundo exacto del video o audio y descarga en texto o subtítulos.</p>
          </div>
        </li>
      </ol>
      <p class="uploadHero_storageNote">
        Tus transcripciones se guardan de forma permanente en la base de datos local de este servidor.
      </p>
    </aside>
  </section>
</template>

<style lang="scss" scoped>
.uploadHero_layout {
  display: grid;
  grid-template-columns: 1fr;
  gap: 20px;
  margin-bottom: 28px;
  animation: fadeSlideUp 0.35s ease;

  @include desktopWidth() {
    grid-template-columns: 1.55fr 0.85fr;
    align-items: stretch;
  }
}

.uploadHero_mainCard {
  background-color: var(--color-white);
  border: 1px solid var(--color-gray-border);
  border-radius: var(--radius-card);
  padding: 28px;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.uploadHero_eyebrow {
  display: inline-block;
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--color-primary);
  margin-bottom: 8px;
}

.uploadHero_title {
  font-size: 1.75rem;
  color: var(--color-primary-deep);
  margin-bottom: 8px;
}

.uploadHero_subtitle {
  font-size: 0.94rem;
  color: var(--color-gray-dark);
  max-width: 60ch;
}

.uploadPanel_dropzone {
  border: 1.5px dashed rgba(0, 137, 55, 0.35);
  border-radius: 16px;
  padding: 30px 20px;
  text-align: center;
  background: linear-gradient(180deg, rgba(229, 242, 227, 0.32) 0%, rgba(255, 255, 255, 0.9) 100%);
  cursor: pointer;
  @include Flex(column, center, center);
  gap: 12px;
  transition: border-color 0.2s ease, background-color 0.2s ease, transform 0.2s ease;

  &:hover,
  &--dragging {
    border-color: var(--color-primary);
    background: var(--color-gray-light);
    transform: translateY(-1px);
  }

  &--hasFile {
    border-style: solid;
    border-color: var(--color-primary);
    background: var(--color-gray-light);
  }
}

.uploadPanel_fileInput {
  display: none;
}

.uploadPanel_iconCircle {
  width: 52px;
  height: 52px;
  border-radius: 16px;
  background-color: var(--color-white);
  color: var(--color-primary);
  @include Flex(row, center, center);
  box-shadow: 0 6px 18px -6px rgba(0, 137, 55, 0.3);
}

.uploadPanel_placeholder,
.uploadPanel_selectedInfo {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.uploadPanel_placeholderLead,
.uploadPanel_fileName {
  font-size: 1rem;
  color: var(--color-primary-deep);
  word-break: break-word;
}

.uploadPanel_placeholderHint,
.uploadPanel_fileMeta {
  font-size: 0.84rem;
  color: var(--color-gray-dark);
}

.uploadPanel_controlsRow {
  display: grid;
  grid-template-columns: 1fr;
  gap: 14px;
  align-items: end;

  @include tabletWidth() {
    grid-template-columns: 0.9fr 1.25fr auto;
  }
}

.uploadPanel_field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.uploadPanel_fieldLabel {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--color-gray-dark);
}

.uploadPanel_select {
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--color-gray-border);
  background-color: var(--color-surface);
  color: var(--color-font-dark);
  font-weight: 500;
  cursor: pointer;

  &:focus {
    outline: 2px solid rgba(0, 137, 55, 0.25);
    border-color: var(--color-primary);
  }
}

.uploadPanel_submitButton {
  height: 44px;
  min-width: 210px;
}

.uploadPanel_progressTrack {
  height: 8px;
  border-radius: 999px;
  background-color: var(--color-gray-light);
  overflow: hidden;
}

.uploadPanel_progressFill {
  height: 100%;
  background: linear-gradient(90deg, var(--color-primary), var(--color-second));
  transition: width 0.2s ease;
}

.uploadHero_guideCard {
  background: linear-gradient(155deg, var(--color-primary-deep) 0%, #0b5a28 65%, #166e31 100%);
  color: var(--color-white);
  border-radius: var(--radius-card);
  padding: 28px 24px;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 20px;
}

.uploadHero_guideTitle {
  color: var(--color-white);
  font-size: 1.35rem;
}

.uploadHero_stepsList {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.uploadHero_stepItem {
  display: grid;
  grid-template-columns: 30px 1fr;
  gap: 12px;
  align-items: start;

  strong {
    display: block;
    font-size: 0.94rem;
    margin-bottom: 2px;
  }

  p {
    font-size: 0.83rem;
    color: rgba(255, 255, 255, 0.82);
    line-height: 1.45;
  }
}

.uploadHero_stepNumber {
  width: 28px;
  height: 28px;
  border-radius: 999px;
  background-color: rgba(141, 193, 36, 0.24);
  border: 1px solid rgba(141, 193, 36, 0.6);
  color: #d8f5a2;
  font-size: 0.82rem;
  font-weight: 700;
  @include Flex(row, center, center);
}

.uploadHero_storageNote {
  font-size: 0.78rem;
  color: rgba(255, 255, 255, 0.75);
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.14);
}
</style>
