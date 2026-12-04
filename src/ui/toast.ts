// <app-toast>：全局轻提示
import { UiComponent, defineComponent } from './base';
import { engine } from '../core/engine';

class AppToast extends UiComponent {
  protected template(): string {
    return `<div class="toast" data-toast hidden></div>`;
  }
  protected update(): void {
    const el = this.q<HTMLElement>('[data-toast]');
    const msg = engine.state.toast;
    if (msg) {
      el.textContent = msg;
      el.hidden = false;
      el.classList.add('show');
    } else {
      el.classList.remove('show');
      setTimeout(() => {
        if (!engine.state.toast) el.hidden = true;
      }, 250);
    }
  }
}

defineComponent('app-toast', AppToast);
