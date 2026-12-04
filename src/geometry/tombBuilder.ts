import type {
  BuiltLayer,
  FragmentSpec,
  LayerId,
  ManifoldInstance,
  MeshData,
  SurveySpec,
  TombBuildResult,
  Vec3,
} from '../types';
import { fragments as fragmentSpecs, goods as goodsSpecs, survey as S } from '../data/survey';
import { SolidFactory } from './solids';

const CURVE_SEGMENTS = 36;

/* ------------------------------------------------------------------ */
/* 五个图层各自独立建实体;全部经 manifold 构造,保证水密可剖切          */
/* ------------------------------------------------------------------ */

function buildBrickLayer(F: SolidFactory): BuiltLayer {
  const c = S.chamber;
  const p = S.passage;
  const t = c.wallThickness;
  const meshes: BuiltLayer['meshes'] = [];

  // 直墙实心墙段
  meshes.push({ id: 'brick-west-wall', label: '西壁券砖墙身', mesh: F.box([c.xMin - t, c.floorY, c.zMin], [c.xMin, c.springY, c.zMax]) });
  meshes.push({ id: 'brick-east-wall', label: '东壁券砖墙身', mesh: F.box([c.xMax, c.floorY, c.zMin], [c.xMax + t, c.springY, c.zMax]) });

  // 前壁:左右门垛 + 门额
  const doorHalf = p.halfWidth;
  const doorTop = p.groundY - 0.5;
  meshes.push({ id: 'brick-front-jamb-l', label: '前壁左门垛', mesh: F.box([c.xMin - t, c.floorY, c.zMin - t], [-doorHalf, doorTop, c.zMin]) });
  meshes.push({ id: 'brick-front-jamb-r', label: '前壁右门垛', mesh: F.box([doorHalf, c.floorY, c.zMin - t], [c.xMax + t, doorTop, c.zMin]) });
  meshes.push({ id: 'brick-front-lintel', label: '前门额券', mesh: F.box([c.xMin - t, doorTop, c.zMin - t], [c.xMax + t, c.springY, c.zMin]) });
  meshes.push({ id: 'brick-rear-wall', label: '后壁券砖墙身', mesh: F.box([c.xMin - t, c.floorY, c.zMax], [c.xMax + t, c.springY, c.zMax + t]) });

  // 起券筒拱(半环截面挤出)
  const vaultZ1 = c.domeCenterZ - c.domeInnerR * 0.92;
  meshes.push({
    id: 'brick-barrel-vault',
    label: '起券筒拱',
    mesh: F.barrelVault({
      z0: c.zMin,
      z1: vaultZ1,
      springY: c.springY,
      innerR: c.innerR,
      thickness: c.wallThickness,
      segments: CURVE_SEGMENTS,
    }),
  });

  // 穹窿顶(球差 + 半空间,带鼓圈)
  meshes.push({
    id: 'brick-dome',
    label: '穹窿顶',
    mesh: F.dome({
      centerY: c.springY,
      centerZ: c.domeCenterZ,
      innerR: c.domeInnerR,
      thickness: c.domeShellThickness,
      drumHeight: 0.4,
      segments: CURVE_SEGMENTS,
    }),
  });

  // 墓道衬砌(错切坡道管壳)
  meshes.push({
    id: 'brick-passage',
    label: '墓道衬砌',
    mesh: F.slopedTube({
      z0: p.zStart,
      z1: p.zEnd,
      floorStartY: p.floorStartY,
      floorEndY: p.floorEndY,
      topY: p.groundY,
      outerHalfW: p.halfWidth + p.liningThickness,
      innerHalfW: p.halfWidth,
    }),
  });

  // 墓道口封墙(矩形环挤出)
  const ow = p.halfWidth + p.liningThickness;
  meshes.push({
    id: 'brick-passage-mouth',
    label: '墓道口封墙',
    mesh: F.ringBox({
      z0: p.zStart - p.liningThickness,
      z1: p.zStart,
      outer: { x0: -ow, x1: ow, y0: p.floorStartY - p.liningThickness, y1: p.groundY },
      inner: { x0: -p.halfWidth, x1: p.halfWidth, y0: p.floorStartY, y1: p.groundY - 0.05 },
    }),
  });

  return { layer: 'brick', meshes };
}

function buildPitLayer(F: SolidFactory): BuiltLayer {
  const c = S.chamber;
  const p = S.passage;
  const m = S.pit.margin;
  const top = S.pit.topY;
  const bottom = p.floorStartY - 1.0;
  const meshes: BuiltLayer['meshes'] = [];
  const ox0 = c.xMin - c.wallThickness - m;
  const ox1 = c.xMax + c.wallThickness + m;
  const oz0 = c.zMin - c.wallThickness - m;
  const oz1 = c.zMax + c.wallThickness + m;
  meshes.push({ id: 'pit-chamber-west', label: '墓室西侧生土', mesh: F.box([ox0, bottom, oz0], [c.xMin - c.wallThickness, top, oz1]) });
  meshes.push({ id: 'pit-chamber-east', label: '墓室东侧生土', mesh: F.box([c.xMax + c.wallThickness, bottom, oz0], [ox1, top, oz1]) });
  meshes.push({ id: 'pit-chamber-rear', label: '墓室后端生土', mesh: F.box([c.xMin - c.wallThickness, bottom, oz1], [c.xMax + c.wallThickness, top, c.zMax + c.wallThickness + m]) });
  meshes.push({ id: 'pit-chamber-front', label: '墓门上方覆土', mesh: F.box([c.xMin - c.wallThickness, c.springY, oz0], [c.xMax + c.wallThickness, top, c.domeCenterZ - c.domeInnerR]) });
  meshes.push({ id: 'pit-chamber-floor', label: '墓室底板生土', mesh: F.box([ox0, bottom, oz0], [ox1, c.floorY, oz1]) });
  const domeTop = c.springY + c.domeInnerR + c.domeShellThickness;
  meshes.push({ id: 'pit-dome-cap', label: '穹窿顶覆土', mesh: F.box([ox0, domeTop, c.domeCenterZ - c.domeInnerR - m], [ox1, top, c.domeCenterZ + c.domeInnerR + m]) });
  const ow = p.halfWidth + p.liningThickness;
  meshes.push({ id: 'pit-passage-west', label: '墓道西侧沟槽土', mesh: F.box([-ow - m, bottom, p.zStart], [-ow, top, p.zEnd]) });
  meshes.push({ id: 'pit-passage-east', label: '墓道东侧沟槽土', mesh: F.box([ow, bottom, p.zStart], [ow + m, top, p.zEnd]) });
  // 坡道底部生土:用斜顶盒近似(错切管的下侧)
  meshes.push({
    id: 'pit-passage-floor',
    label: '墓道底部生土',
    mesh: F.slopedTube({
      z0: p.zStart,
      z1: p.zEnd,
      floorStartY: p.floorStartY - 0.6,
      floorEndY: p.floorEndY - 0.6,
      topY: p.floorStartY,
      outerHalfW: ow,
      innerHalfW: ow - 0.02,
    }),
  });
  return { layer: 'pit', meshes };
}

function buildPlasterLayer(F: SolidFactory): BuiltLayer {
  const c = S.chamber;
  const pt = S.plasterThickness;
  const meshes: BuiltLayer['meshes'] = [];
  meshes.push({ id: 'plaster-west', label: '西壁白灰地仗', mesh: F.box([c.xMin - pt, c.floorY + 0.05, c.zMin + 0.05], [c.xMin, c.springY - 0.05, c.zMax - 0.05]) });
  meshes.push({ id: 'plaster-east', label: '东壁白灰地仗', mesh: F.box([c.xMax, c.floorY + 0.05, c.zMin + 0.05], [c.xMax + pt, c.springY - 0.05, c.zMax - 0.05]) });
  meshes.push({ id: 'plaster-rear', label: '后壁白灰地仗', mesh: F.box([c.xMin + 0.05, c.floorY + 0.05, c.zMax], [c.xMax - 0.05, c.springY - 0.05, c.zMax + pt]) });
  const doorHalf = S.passage.halfWidth;
  meshes.push({ id: 'plaster-front-l', label: '前壁左地仗', mesh: F.box([c.xMin + 0.05, c.floorY + 0.05, c.zMin - pt], [-doorHalf - 0.05, c.springY - 0.05, c.zMin]) });
  meshes.push({ id: 'plaster-front-r', label: '前壁右地仗', mesh: F.box([doorHalf + 0.05, c.floorY + 0.05, c.zMin - pt], [c.xMax - 0.05, c.springY - 0.05, c.zMin]) });
  const vaultZ1 = c.domeCenterZ - c.domeInnerR * 0.92;
  meshes.push({
    id: 'plaster-vault',
    label: '筒拱白灰地仗',
    mesh: F.barrelVault({
      z0: c.zMin + 0.02,
      z1: vaultZ1,
      springY: c.springY,
      innerR: c.innerR - pt * 2,
      thickness: pt,
      segments: CURVE_SEGMENTS,
    }),
  });
  meshes.push({
    id: 'plaster-dome',
    label: '穹窿白灰地仗',
    mesh: F.dome({
      centerY: c.springY,
      centerZ: c.domeCenterZ,
      innerR: c.domeInnerR - pt * 2,
      thickness: pt,
      drumHeight: 0.05,
      segments: CURVE_SEGMENTS,
    }),
  });
  return { layer: 'plaster', meshes };
}

/** 平面残片定位盒(含登记/人工归位偏移)。 */
export function flatBoxFor(
  spec: FragmentSpec,
  survey: SurveySpec,
): { min: Vec3; max: Vec3 } {
  const c = survey.chamber;
  const th = survey.fragmentThickness;
  const n = spec.initialNudge;
  const du = n?.du ?? 0;
  const dv = n?.dv ?? 0;
  const dn = n?.dn ?? 0;
  const u = spec.u + du;
  const v = spec.v + dv;
  const w = spec.width / 2;
  const h = spec.height / 2;
  const face = survey.plasterThickness + th + dn;
  switch (spec.surface) {
    case 'west-wall':
      return { min: [c.xMin - face, v - h, u - w], max: [c.xMin - face + th, v + h, u + w] };
    case 'east-wall':
      return { min: [c.xMax + face - th, v - h, u - w], max: [c.xMax + face, v + h, u + w] };
    case 'rear-wall':
      return { min: [u - w, v - h, c.zMax + face - th], max: [u + w, v + h, c.zMax + face] };
    case 'front-wall':
      return { min: [u - w, v - h, c.zMin - face], max: [u + w, v + h, c.zMin - face + th] };
    default:
      throw new Error(`非平面壁面: ${spec.surface}`);
  }
}

function buildFragmentLayer(F: SolidFactory): BuiltLayer {
  const meshes: BuiltLayer['meshes'] = [];
  for (const f of fragmentSpecs) {
    const mesh: MeshData =
      f.surface === 'dome'
        ? F.domeFragment(f, S)
        : F.box(...((): [Vec3, Vec3] => {
            const { min, max } = flatBoxFor(f, S);
            return [min, max];
          })());
    meshes.push({ id: `frag-${f.id}`, label: `壁画残片 ${f.id}`, mesh });
  }
  return { layer: 'fragments', meshes };
}

function buildGoodsLayer(F: SolidFactory): BuiltLayer {
  const meshes: BuiltLayer['meshes'] = [];
  for (const g of goodsSpecs) {
    meshes.push({ id: `goods-${g.id}`, label: g.label, mesh: F.goods(g) });
  }
  return { layer: 'goods', meshes };
}

/* ------------------------------------------------------------------ */

export async function buildTomb(M: ManifoldInstance): Promise<TombBuildResult> {
  const F = new SolidFactory(M);
  const layers: Record<LayerId, BuiltLayer> = {
    pit: buildPitLayer(F),
    brick: buildBrickLayer(F),
    plaster: buildPlasterLayer(F),
    fragments: buildFragmentLayer(F),
    goods: buildGoodsLayer(F),
  };
  const all: number[] = [];
  for (const layer of Object.values(layers)) {
    for (const e of layer.meshes) {
      for (let i = 0; i < e.mesh.vertices.length; i += 3) {
        all.push(e.mesh.vertices[i], e.mesh.vertices[i + 1], e.mesh.vertices[i + 2]);
      }
    }
  }
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < all.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], all[i + k]);
      max[k] = Math.max(max[k], all[i + k]);
    }
  }
  return { layers, fragments: fragmentSpecs, goods: goodsSpecs, survey: S, bounds: { min, max } };
}
