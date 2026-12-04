import type {
  FragmentSpec,
  GoodsSpec,
  ManifoldInstance,
  ManifoldObj,
  MeshData,
  SurveySpec,
  Vec3,
} from '../types';

/**
 * 基于 manifold-3d 的实体工厂:所有墓室实体直接由布尔/挤出/球差构造,
 * 从源头保证水密流形,后续剖切 ofMesh 不会再遇到 NotManifold。
 */

const identity = (): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** 列主序 mat4:平移 * 旋转Y * 缩放。 */
function composeTRS(translation: Vec3, rotY: number, scale: Vec3): number[] {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const [sx, sy, sz] = scale;
  // 旋转Y列主序,再叠加缩放与平移
  return [
    c * sx, 0, -s * sx, 0,
    0, sy, 0, 0,
    s * sz, 0, c * sz, 0,
    translation[0], translation[1], translation[2], 1,
  ];
}

/** 由局部坐标轴(单位向量)与半尺寸组矩阵,用于穹顶切向贴片。 */
function frameMatrix(center: Vec3, ex: Vec3, ey: Vec3, ez: Vec3, half: Vec3): number[] {
  return [
    ex[0] * half[0] * 2, ex[1] * half[0] * 2, ex[2] * half[0] * 2, 0,
    ey[0] * half[1] * 2, ey[1] * half[1] * 2, ey[2] * half[1] * 2, 0,
    ez[0] * half[2] * 2, ez[1] * half[2] * 2, ez[2] * half[2] * 2, 0,
    center[0], center[1], center[2], 1,
  ];
}

export function toMeshData(obj: ManifoldObj): MeshData {
  const g = obj.getMesh();
  const n = g.vertProperties.length / g.numProp;
  const vertices = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    vertices[i * 3] = g.vertProperties[i * g.numProp];
    vertices[i * 3 + 1] = g.vertProperties[i * g.numProp + 1];
    vertices[i * 3 + 2] = g.vertProperties[i * g.numProp + 2];
  }
  return { vertices, triangles: g.triVerts.slice() };
}

export class SolidFactory {
  constructor(private M: ManifoldInstance) {}

  box(min: Vec3, max: Vec3): MeshData {
    const size: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    const center: Vec3 = [
      (min[0] + max[0]) / 2,
      (min[1] + max[1]) / 2,
      (min[2] + max[2]) / 2,
    ];
    const solid = this.M.Manifold.cube(size, true).translate(center);
    return toMeshData(solid);
  }

  /**
   * 筒拱券壳:半圆环截面(外弧+内弧反向闭合)沿 Z 挤出。
   * 截面位于 XY,挤出后平移到起券线。
   */
  barrelVault(opts: {
    z0: number;
    z1: number;
    springY: number;
    innerR: number;
    thickness: number;
    segments: number;
  }): MeshData {
    const { z0, z1, springY, innerR, thickness, segments } = opts;
    const outerR = innerR + thickness;
    const arc = (r: number, ccw: boolean) => {
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= segments; i++) {
        const t = (i / segments) * Math.PI;
        pts.push({ x: r * Math.cos(t), y: r * Math.sin(t) });
      }
      return ccw ? pts : pts.reverse();
    };
    const section = [...arc(outerR, true), ...arc(innerR, false)];
    const solid = this.M.Manifold.extrude([section], z1 - z0).translate([0, springY, z0]);
    return toMeshData(solid);
  }

  /** 半球穹窿壳 + 鼓圈:球差取壳,半空间取半球,鼓圈为圆柱壳并集。 */
  dome(opts: {
    centerY: number;
    centerZ: number;
    innerR: number;
    thickness: number;
    drumHeight: number;
    segments: number;
  }): MeshData {
    const { centerY, centerZ, innerR, thickness, drumHeight, segments } = opts;
    const outerR = innerR + thickness;
    const sphereShell = this.M.Manifold.sphere(outerR, segments).subtract(
      this.M.Manifold.sphere(innerR, segments),
    );
    // 保留 y >= -drumHeight 的部分(半球 + 鼓圈高度),盒壁远大于球径
    const span = outerR * 4;
    const halfSpace = this.M.Manifold.cube([span, span, span], true).translate([
      0,
      span / 2 - drumHeight,
      0,
    ]);
    const withDrum = sphereShell.intersect(halfSpace);
    const solid = withDrum.translate([0, centerY, centerZ]);
    return toMeshData(solid);
  }

  /**
   * 变高度矩形管壳(墓道):矩形环截面挤出后做错切(底面坡道),
   * 再用半空间削平顶口保持地面标高。
   */
  slopedTube(opts: {
    z0: number;
    z1: number;
    floorStartY: number;
    floorEndY: number;
    topY: number;
    outerHalfW: number;
    innerHalfW: number;
  }): MeshData {
    const { z0, z1, floorStartY, floorEndY, topY, outerHalfW, innerHalfW } = opts;
    const length = z1 - z0;
    const height = topY - floorStartY + 2;
    const outer = [
      { x: -outerHalfW, y: 0 },
      { x: outerHalfW, y: 0 },
      { x: outerHalfW, y: height },
      { x: -outerHalfW, y: height },
    ];
    const inner = [
      { x: -innerHalfW, y: 0.25 },
      { x: -innerHalfW, y: height - 0.25 },
      { x: innerHalfW, y: height - 0.25 },
      { x: innerHalfW, y: 0.25 },
    ].reverse();
    const straight = this.M.Manifold.extrude([outer, inner], length);
    // 错切:y' = y + k*z,使底面从 floorStartY 降到 floorEndY
    const k = (floorEndY - floorStartY) / length;
    const shear = identity();
    shear[5] = 1;
    shear[7] = k; // 列主序:第2列第1行
    const sheared = straight.transform(shear).translate([0, floorStartY, z0]);
    // 顶口削平到 topY
    const spanX = outerHalfW * 4;
    const spanZ = Math.abs(length) + 4;
    const spanY = height + Math.abs(k * length) + 4;
    const topCut = this.M.Manifold.cube([spanX, spanY, spanZ], true).translate([
      0,
      topY - spanY / 2,
      (z0 + z1) / 2,
    ]);
    return toMeshData(sheared.intersect(topCut));
  }

  /** 矩形环管(墓道口封墙、门额等带洞墙段)。 */
  ringBox(opts: {
    z0: number;
    z1: number;
    outer: { x0: number; x1: number; y0: number; y1: number };
    inner: { x0: number; x1: number; y0: number; y1: number };
  }): MeshData {
    const { z0, z1, outer, inner } = opts;
    const outerPts = [
      { x: outer.x0, y: outer.y0 },
      { x: outer.x1, y: outer.y0 },
      { x: outer.x1, y: outer.y1 },
      { x: outer.x0, y: outer.y1 },
    ];
    const innerPts = [
      { x: inner.x0, y: inner.y0 },
      { x: inner.x0, y: inner.y1 },
      { x: inner.x1, y: inner.y1 },
      { x: inner.x1, y: inner.y0 },
    ];
    const solid = this.M.Manifold.extrude([outerPts, innerPts], z1 - z0).translate([
      0,
      0,
      z0,
    ]);
    return toMeshData(solid);
  }

  /** 随葬品:基础实体并集后整体定位。 */
  goods(spec: GoodsSpec): MeshData {
    const cyl = (h: number, r0: number, r1: number, y: number) =>
      this.M.Manifold.cylinder(h, r0, r1, 20, false).translate([0, y, 0]);
    let solid: ManifoldObj;
    switch (spec.kind) {
      case 'pottery': {
        const parts = [
          cyl(0.12, 0.16, 0.24, 0.06),
          cyl(0.22, 0.24, 0.26, 0.23),
          cyl(0.16, 0.26, 0.15, 0.42),
          cyl(0.08, 0.15, 0.17, 0.54),
        ];
        solid = parts.reduce((a, b) => a.add(b));
        break;
      }
      case 'lamp': {
        solid = cyl(0.08, 0.18, 0.12, 0.04).add(cyl(0.08, 0.05, 0.16, 0.12));
        break;
      }
      case 'figurine': {
        solid = cyl(0.32, 0.13, 0.1, 0.16)
          .add(cyl(0.1, 0.08, 0.07, 0.37))
          .add(this.M.Manifold.sphere(0.09, 16).translate([0, 0.49, 0]));
        break;
      }
      case 'bronze': {
        solid = cyl(0.04, 0.2, 0.2, 0.02);
        break;
      }
      case 'stone':
      default: {
        solid = this.M.Manifold.cube([0.8, 0.08, 0.5], false).translate([-0.4, 0.28, -0.25])
          .add(this.M.Manifold.cube([0.12, 0.28, 0.08], false).translate([-0.32, 0, -0.2]))
          .add(this.M.Manifold.cube([0.12, 0.28, 0.08], false).translate([0.2, 0, 0.12]));
        break;
      }
    }
    const [cx, , cz] = spec.position;
    const placed = solid.transform(
      composeTRS([cx, spec.position[1], cz], spec.rotationY, [spec.scale, spec.scale, spec.scale]),
    );
    return toMeshData(placed);
  }

  /** 穹顶残片:球面上的切向薄板(实体盒随球面切向定向)。 */
  domeFragment(frag: FragmentSpec, survey: SurveySpec): MeshData {
    const c = survey.chamber;
    const th = survey.fragmentThickness;
    const r = c.domeInnerR - survey.plasterThickness * 2 - th / 2;
    const phi = frag.v;
    const theta = frag.u;
    const center: Vec3 = [
      r * Math.sin(phi) * Math.cos(theta),
      c.springY + r * Math.cos(phi),
      c.domeCenterZ + r * Math.sin(phi) * Math.sin(theta),
    ];
    // 球面切向基:径向 ez、纬线向 ex、经线向 ey
    const radial: Vec3 = [
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(theta),
    ];
    const eTheta: Vec3 = [-Math.sin(theta), 0, Math.cos(theta)];
    const ePhi: Vec3 = [
      Math.cos(phi) * Math.cos(theta),
      -Math.sin(phi),
      Math.cos(phi) * Math.sin(theta),
    ];
    const solid = this.M.Manifold.cube(1, true).transform(
      frameMatrix(center, eTheta, ePhi, radial, [frag.width / 2, frag.height / 2, th / 2]),
    );
    return toMeshData(solid);
  }
}
