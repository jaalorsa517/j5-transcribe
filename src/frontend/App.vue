<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink, RouterView } from 'vue-router';
import { useTranscribeStore } from '@frontend/stores/transcribe.store';
import SystemModelHealthBanner from '@frontend/components/SystemModelHealthBanner.vue';

const store = useTranscribeStore();
const showSystemDrawer = ref(false);

onMounted(() => {
  void store.refreshAiHealth();
});
</script>

<template>
  <div class="transcribeApp_shell">
    <header class="transcribeHeader_bar">
      <div class="transcribeHeader_inner">
        <RouterLink to="/" class="transcribeHeader_brandLink">
          <span class="transcribeHeader_brandMark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
              <path
                d="M19 11a7 7 0 0 1-14 0M12 18v3M8 21h8"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
          </span>
          <div class="transcribeHeader_brandText">
            <span class="transcribeHeader_brandTitle">j5-transcribe</span>
            <span class="transcribeHeader_brandSubtitle">jaalorsa · Transcripción inteligente</span>
          </div>
        </RouterLink>

        <div class="transcribeHeader_statusGroup">
          <button
            type="button"
            class="transcribeHeader_statusPill"
            :class="
              store.aiHealth?.reachable
                ? 'transcribeHeader_statusPill--online'
                : 'transcribeHeader_statusPill--offline'
            "
            @click="showSystemDrawer = !showSystemDrawer"
          >
            <span
              class="transcribeHeader_statusDot"
              :class="
                store.aiHealth?.reachable
                  ? 'transcribeHeader_statusDot--online'
                  : 'transcribeHeader_statusDot--offline'
              "
            ></span>
            <span>
              {{ store.aiHealth?.reachable ? 'Asistente de IA listo' : 'Sin conexión con IA' }}
            </span>
          </button>
        </div>
      </div>

      <div v-if="showSystemDrawer" class="transcribeHeader_drawerWrap">
        <div class="transcribeHeader_drawerInner">
          <SystemModelHealthBanner
            :health="store.aiHealth"
            @refresh="store.refreshAiHealth()"
            @close="showSystemDrawer = false"
          />
        </div>
      </div>
    </header>

    <main class="transcribeApp_main">
      <RouterView />
    </main>
  </div>
</template>

<style lang="scss" scoped>
.transcribeApp_shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.transcribeHeader_bar {
  background-color: rgba(255, 255, 255, 0.84);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--color-gray-border);
  position: sticky;
  top: 0;
  z-index: 30;
}

.transcribeHeader_inner {
  max-width: $max-width;
  margin: 0 auto;
  padding: 14px 24px;
  @include Flex(row, space-between, center);
  gap: 16px;
}

.transcribeHeader_brandLink {
  @include Flex(row, flex-start, center);
  gap: 12px;
  text-decoration: none;
  color: var(--color-font-dark);
}

.transcribeHeader_brandMark {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--color-primary) 0%, var(--color-second) 100%);
  color: var(--color-white);
  @include Flex(row, center, center);
  box-shadow: 0 6px 16px -4px rgba(0, 137, 55, 0.45);
}

.transcribeHeader_brandText {
  display: flex;
  flex-direction: column;
}

.transcribeHeader_brandTitle {
  font-family: var(--font-title);
  font-size: 1.28rem;
  font-weight: 700;
  color: var(--color-primary-deep);
  line-height: 1.1;
}

.transcribeHeader_brandSubtitle {
  font-size: 0.76rem;
  color: var(--color-gray-dark);
  letter-spacing: 0.02em;
}

.transcribeHeader_statusPill {
  @include Flex(row, center, center);
  gap: 8px;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid var(--color-gray-border);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.15s ease, background-color 0.2s ease;

  &:hover {
    transform: translateY(-1px);
  }

  &--online {
    background-color: var(--color-gray-light);
    color: var(--color-primary-deep);
    border-color: rgba(0, 137, 55, 0.2);
  }

  &--offline {
    background-color: var(--color-error-soft);
    color: var(--color-error);
    border-color: rgba(161, 22, 22, 0.2);
  }
}

.transcribeHeader_statusDot {
  width: 8px;
  height: 8px;
  border-radius: 50%;

  &--online {
    background-color: var(--color-primary);
    animation: gentlePulse 2.4s infinite;
  }

  &--offline {
    background-color: var(--color-error);
  }
}

.transcribeHeader_drawerWrap {
  border-top: 1px solid var(--color-gray-border);
  background-color: var(--color-white);
  animation: fadeSlideUp 0.18s ease;
}

.transcribeHeader_drawerInner {
  max-width: $max-width;
  margin: 0 auto;
  padding: 16px 24px 20px;
}

.transcribeApp_main {
  flex: 1;
  width: 100%;
  max-width: $max-width;
  margin: 0 auto;
  padding: 28px 24px 56px;
}
</style>
