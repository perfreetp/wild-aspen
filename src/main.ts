import { store } from './store';
import { ParamPanel } from './components/ParamPanel';
import { ViewHost, type ViewCtor } from './components/ViewHost';
import { StatusBar } from './components/StatusBar';
import { ExportBar } from './components/ExportBar';
import { PlanView } from './views/PlanView';
import { SectionView } from './views/SectionView';
import { ElevationView } from './views/ElevationView';
import { WallView } from './views/WallView';

if (!customElements.get('param-panel')) customElements.define('param-panel', ParamPanel);
if (!customElements.get('view-host')) customElements.define('view-host', ViewHost);
if (!customElements.get('status-bar')) customElements.define('status-bar', StatusBar);
if (!customElements.get('export-bar')) customElements.define('export-bar', ExportBar);

function mount(): void {
  document.getElementById('sidebar')!.appendChild(new ParamPanel(store));
  document.getElementById('status')!.appendChild(new StatusBar(store));
  document.getElementById('exportbar')!.appendChild(new ExportBar(store));

  const hosts: { el: string; Ctor: ViewCtor; title: string }[] = [
    { el: 'view-plan', Ctor: PlanView, title: '平面图（俯视 · 拖动红色迹线改切口）' },
    { el: 'view-section', Ctor: SectionView, title: '剖切图（切面砖与灰缝走向）' },
    { el: 'view-elevation', Ctor: ElevationView, title: '正立面（沿墓道方向）' },
    { el: 'view-wall', Ctor: WallView, title: '四壁砌法与交圈' }
  ];

  for (const h of hosts) {
    const host = new ViewHost(store, h.Ctor);
    host.innerHTML = `<span slot="title">${h.title}</span>`;
    document.getElementById(h.el)!.appendChild(host);
  }
}

mount();
