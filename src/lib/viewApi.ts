// Svelte 工具栏与 Pixi StageView 之间的命令桥
export interface ViewControls {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
  reset: () => void;
}

let current: ViewControls | null = null;

export function registerViewControls(c: ViewControls | null): void {
  current = c;
}

export function viewControls(): ViewControls | null {
  return current;
}
