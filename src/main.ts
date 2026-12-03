import './styles.css';
import { AppShell } from './components/app-shell';
import { InspectorComponent } from './components/inspector';
import { ShotListComponent } from './components/shot-list';
import { StageCanvasComponent } from './components/stage-canvas';
import { TimelineRulerComponent } from './components/timeline-ruler';
import { ToolbarComponent } from './components/toolbar';

customElements.define('app-shell', AppShell);
customElements.define('toolbar-component', ToolbarComponent);
customElements.define('shot-list-component', ShotListComponent);
customElements.define('stage-canvas-component', StageCanvasComponent);
customElements.define('timeline-ruler-component', TimelineRulerComponent);
customElements.define('inspector-component', InspectorComponent);
