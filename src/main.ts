/**
 * 应用入口：原生 TypeScript + Web Components，PixiJS 负责结构示意渲染。
 * 各 UI 模块在 import 时注册自定义元素。
 */
import './styles.css';
import './ui/dome-studio';
import { store } from './ui/store';

// 调试 / 自动化驱动句柄（不影响界面）
declare global {
  interface Window {
    __domeStudio?: { store: typeof store };
  }
}
window.__domeStudio = { store };

const app = document.getElementById('app');
if (app) {
  app.innerHTML = '<dome-studio></dome-studio>';
} else {
  document.body.innerHTML = '<dome-studio></dome-studio>';
}
