import { createRouter, createWebHistory } from 'vue-router';
import DashboardView from '@frontend/views/DashboardView.vue';
import TranscriptionStudioView from '@frontend/views/TranscriptionStudioView.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'dashboard',
      component: DashboardView,
    },
    {
      path: '/jobs/:jobId',
      name: 'studio',
      component: TranscriptionStudioView,
      props: true,
    },
  ],
});
