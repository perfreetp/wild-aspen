import './ui/tomb-app';
import { store } from './state/store';

// 便于调试与自动化测试
(window as unknown as { __store: typeof store }).__store = store;

const css = `
* { box-sizing: border-box; }
:root {
  --bg: #14161a; --panel: #1d2026; --panel2: #23272f; --line: #33383f;
  --fg: #dfe4ea; --dim: #8b939e; --accent: #4d9de0; --ok: #3fb96b;
  --warn: #e0a83c; --bad: #e05252;
}
tomb-app { display: flex; flex-direction: column; height: 100%; font: 13px/1.5 "Microsoft YaHei", "PingFang SC", sans-serif; color: var(--fg); }
.topbar { display: flex; align-items: center; gap: 18px; padding: 8px 14px; background: var(--panel); border-bottom: 1px solid var(--line); }
.brand h1 { font-size: 15px; margin: 0; }
.brand .sub { color: var(--dim); font-size: 11px; }
.steps { display: flex; gap: 6px; margin-left: auto; }
.steps button { background: var(--panel2); color: var(--fg); border: 1px solid var(--line); border-radius: 4px; padding: 6px 12px; cursor: pointer; font-size: 12px; }
.steps button.active { background: var(--accent); border-color: var(--accent); color: #fff; }
.saved { color: var(--dim); font-size: 11px; min-width: 70px; text-align: right; }
.main { flex: 1; display: flex; min-height: 0; }
.left { width: 250px; background: var(--panel); border-right: 1px solid var(--line); overflow-y: auto; }
.right { width: 340px; background: var(--panel); border-left: 1px solid var(--line); overflow-y: auto; }
.viewport { flex: 1; position: relative; min-width: 0; background: #17191d; }
.viewport canvas { position: absolute; inset: 0; display: block; touch-action: none; }
.labels { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.hint { position: absolute; left: 10px; bottom: 8px; background: rgba(20,22,26,.8); padding: 4px 10px; border-radius: 4px; color: var(--dim); font-size: 12px; pointer-events: none; }
.statusbar { padding: 5px 14px; background: var(--panel); border-top: 1px solid var(--line); color: var(--dim); font-size: 12px; }

.art-label { position: absolute; top: 0; left: 0; background: rgba(23,25,29,.82); border: 1px solid var(--line); color: var(--fg); border-radius: 3px; padding: 1px 6px; font-size: 11px; white-space: nowrap; will-change: transform; }
.art-label.selected { border-color: var(--accent); color: #fff; }
.art-label.warn { border-color: var(--warn); color: var(--warn); }
.art-label.danger { border-color: var(--bad); color: #fff; background: rgba(160,30,30,.85); }

.panel-title { font-weight: 600; padding: 10px 12px 6px; }
.panel-sub { font-weight: 600; margin: 12px 0 5px; font-size: 12px; color: var(--fg); }
.panel { padding: 0 12px 16px; }
.dim { color: var(--dim); }
p.dim { margin: 4px 0 8px; font-size: 12px; }
.coord { font-family: Consolas, monospace; font-size: 12px; margin: 2px 0; }
.ok-text { color: var(--ok); }
.bad-text { color: var(--bad); }

.artifact-list ul { list-style: none; margin: 0; padding: 0 6px 10px; }
.art-row { display: flex; align-items: center; gap: 7px; padding: 5px 7px; border-radius: 4px; cursor: pointer; border: 1px solid transparent; flex-wrap: wrap; }
.art-row:hover { background: var(--panel2); }
.art-row.selected { border-color: var(--accent); background: var(--panel2); }
.art-row:not(.placed) { opacity: .62; }
.art-id { font-family: Consolas, monospace; font-weight: 700; color: var(--accent); width: 34px; }
.art-name { flex: 1; }
.layer { font-style: normal; color: var(--dim); font-size: 10px; margin-left: 5px; border: 1px solid var(--line); border-radius: 3px; padding: 0 3px; }
.flag { font-size: 10px; border-radius: 3px; padding: 0 4px; }
.flag.ok { color: var(--ok); border: 1px solid var(--ok); }
.flag.todo { color: var(--dim); border: 1px solid var(--line); }
.flag.warn { color: var(--warn); border: 1px solid var(--warn); margin-right: 3px; }
.art-btns { width: 100%; display: flex; gap: 6px; padding-left: 41px; }
.art-btns button { font-size: 11px; padding: 1px 8px; }

button { background: var(--panel2); color: var(--fg); border: 1px solid var(--line); border-radius: 4px; padding: 4px 10px; cursor: pointer; font-size: 12px; }
button:hover { border-color: var(--accent); }
button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
button.danger:hover { border-color: var(--bad); color: var(--bad); }
button.chip { padding: 1px 8px; font-size: 11px; border-radius: 10px; }

.field-row { display: flex; align-items: center; gap: 8px; margin: 8px 0; flex-wrap: wrap; }
.field-label { color: var(--dim); font-size: 12px; min-width: 52px; }
.radio, .checkbox { display: flex; align-items: center; gap: 4px; font-size: 12px; cursor: pointer; }
input[type=range] { flex: 1; min-width: 100px; accent-color: var(--accent); }
.az-readout { font-family: Consolas, monospace; min-width: 56px; text-align: right; }
.btn-row { display: flex; gap: 8px; margin: 10px 0; flex-wrap: wrap; }

.overlap-list, .mural-list { list-style: none; margin: 4px 0; padding: 0; font-size: 12px; }
.overlap-list li, .mural-list li { padding: 4px 6px; border-left: 3px solid var(--ok); margin-bottom: 4px; background: var(--panel2); }
.overlap-list li.bad, .mural-list li.bad { border-left-color: var(--bad); }
.overlap-list .ok-text, .overlap-list .bad-text { display: block; font-size: 11px; }

.dev-table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin: 4px 0; }
.dev-table th, .dev-table td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; }
.dev-table th { background: var(--panel2); }
.dev-table tr.bad td { color: var(--bad); }

.plate-preview { margin-top: 6px; max-height: 420px; overflow: auto; border: 1px solid var(--line); border-radius: 4px; background: #faf8f2; }
.plate-preview svg { display: block; width: 100%; height: auto; }
`;

const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);
