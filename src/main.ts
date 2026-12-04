// 应用入口：注册全部 Web Components，启动引擎（manifold 初始化 + 首次重建）
import './styles/app.css';

// 先注册各业务面板，再注册承载它们的 right-panel
import './ui/catalogPanel';
import './ui/rigPanel';
import './ui/layersPanel';
import './ui/analysisPanel';
import './ui/deliverPanel';
import './ui/surveyPanel';
import './ui/photoViewer';
import './ui/topbar';
import './ui/toast';
import './ui/drillDock';
import './ui/viewport3d';
import './ui/rightPanel';

import { engine } from './core/engine';

// 暴露到控制台便于现场调试（可选）
declare global {
  interface Window {
    __camonet?: { engine: typeof engine };
  }
}
window.__camonet = { engine };

engine.start();
