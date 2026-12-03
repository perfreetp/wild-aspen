/** 视图场景分发：Pixi 舞台与 SVG/DXF 导出共用同一套线图项 */
import type { ViewId, ViewScene, LayoutModel } from './types';
import { buildPlanScene } from './scenes-plan';
import { buildSectionScene, buildElevationScene, buildWallsScene } from './scenes-views';

export const VIEW_TITLES: Record<ViewId, string> = {
  plan: '平面排布图',
  section: '剖切图',
  elevation: '正立面',
  walls: '四壁砌法',
};

export function buildSceneFor(view: ViewId, model: LayoutModel, selectedId: string | null): ViewScene {
  switch (view) {
    case 'plan': return buildPlanScene(model, selectedId);
    case 'section': return buildSectionScene(model, selectedId);
    case 'elevation': return buildElevationScene(model, selectedId);
    case 'walls': return buildWallsScene(model, selectedId);
  }
}
