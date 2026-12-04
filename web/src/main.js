import { createApp } from 'vue';
import { createPinia } from 'pinia';
import ElementPlus from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import * as ElementPlusIconsVue from '@element-plus/icons-vue';

import 'element-plus/dist/index.css';
import './styles/tokens.css';
import './styles/element-theme.css';
import './styles/global.css';

import App from './App.vue';
import router from './router';
import { useUiStore } from './stores/ui';

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);
app.use(router);
app.use(ElementPlus, { locale: zhCn });

for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component);
}

// 启动时把持久化的主题/品牌/缩放同步到 <html>（index.html 内联脚本已先行应用，这里兜底）
const ui = useUiStore(pinia);
ui.hydrate();

app.mount('#app');
