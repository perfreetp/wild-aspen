// 应用入口: 引入全局样式与根组件(各面板组件在 sat-app 内 import 并注册)。
import './styles.css';
import './components/sat-app';
import { engine } from './core/engine';

// 自动化验证/评审脚本可用的调试钩子(只读状态 + 关键操作)
declare global {
  interface Window {
    __satcloud?: {
      engine: typeof engine;
      getState: () => ReturnType<typeof engine.debugState>;
      selectBlock: (id: string | null) => void;
      setStopT: (id: string, t: number) => void;
      setCloudThreshold: (v: number) => void;
      setSlice: (p: Partial<typeof engine.slice>) => void;
      setComparePos: (pos: number) => void;
      exportReport: () => Promise<string>;
    };
  }
}

window.__satcloud = {
  engine,
  getState: () => engine.debugState(),
  selectBlock: (id) => engine.selectBlock(id),
  setStopT: (id, t) => engine.setStopT(id, t),
  setCloudThreshold: (v) => engine.setSegmentParams({ btTh: v }),
  setSlice: (p) => engine.setSlice(p),
  setComparePos: (pos) => engine.setCompare({ pos }),
  exportReport: () => engine.exportReport(),
};
