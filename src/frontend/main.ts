import { createApp } from 'vue';
import { createPinia } from 'pinia';
import '@jaalorsa/j5-components-vue/style.css';
import '@frontend/styles/main.scss';
import App from '@frontend/App.vue';
import { router } from '@frontend/router/index';

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.mount('#app');
